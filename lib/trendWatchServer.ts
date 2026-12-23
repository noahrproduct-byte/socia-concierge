// Trending's discovery runs (P28.2, Noah 2026-12-03). A run reads the brand's niche accounts on Instagram (free),
// checks recent Reels against the niche (one small text call), ranks them, then watches only the strongest new
// ones (lib/trendWatch.ts pickToWatch), each Reel once for all brands. Runs are:
//   manual     the Refresh button, any brand, cooldown per brand, daily limits per account;
//   automatic  every six hours (app/api/jobs/trend-watch), only for brands whose owner turned it on, active brands
//              first, and never for one not opened in a month; since 2026-12-06 also only for brands a person used
//              in the last two weeks (lib/backgroundAi), with the pause said on Trending.
// Every watch is reserved against the brand, account and SOCIA-wide daily limits before anything is paid
// (lib/trendWatchLimits.ts), and claimed in reel_watches so no two runs pay for the same Reel. What a watch cost is
// recorded on its row and in the owner's AI spend; no customer credits are used. Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { brandWorkspace, type Ctx } from "@/lib/context";
import { createServiceClient } from "@/lib/supabase/service";
import { rateHit } from "@/lib/oauth/runtime";
import { anthropic, modelFor, effortFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { recordAiUsage } from "@/lib/aiUsage";
import { aiBudgetDenied, claudeMicros } from "@/lib/aiSpend";
import { canUseFeature, getEntitlements } from "@/lib/entitlements";
import { getProfile, type BrandDetail } from "@/lib/profile";
import { workspacesByIds } from "@/lib/workspaces";
import { ownAccounts } from "@/lib/ownAccounts";
import { igCompetitorRows } from "@/lib/igCompetitorData";
import { discoverHandles } from "@/lib/discoverRead";
import { readStyleMemory } from "@/lib/discoverStyleLoad";
import { judgeTrending, nicheHandlesFrom, trendNicheOf } from "@/lib/discoverIntel";
import { recentPool, trendingFor } from "@/lib/discoverTrending";
import { rankNiche } from "@/lib/trendNiche";
import { reelKey } from "@/lib/discoverStyle";
import { framesFailedText, readReelFrames } from "@/lib/nicheScan/frames";
import { freshFor } from "@/lib/nicheScan/freshVideo";
import { TREND_LIMITS } from "@/lib/trendWatchLimits";
import { WATCH_SCHEMA, WATCH_SYSTEM, formatKey, pickToWatch, sanitizeWatch, watchInput, type Watch } from "@/lib/trendWatch";
import type { FeedReel } from "@/lib/discoverFeed";
import { openGate, type Gate } from "@/lib/backgroundAi/load";
import type { RunCounts } from "@/lib/backgroundAi/rule";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { saveWatchReferences } from "@/lib/editingKnowledge/references/save";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = SupabaseClient<any, any, any>;
export type RunMode = "manual" | "auto";

/** Where in a Reel the frames are read, seconds; later ones past a short Reel's end just come back empty. */
export const WATCH_TIMES = [0.5, 2, 4, 7, 11, 16] as const;
/** Reels watched at once in one run. */
const AT_ONCE = 3;
const DAY_MS = 86_400_000;

/** The brand's key in trend_discovery: its workspace, or the account's own brand. */
export const brandKeyOf = (ctx: Pick<Ctx, "workspace">): string => ctx.workspace?.id ?? "default";
const dayKey = (now: Date) => now.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// The brand's setting and times
// ---------------------------------------------------------------------------

/** `refreshed_at`: when the newest data behind the brand's trends was read from Instagram (never just "a run happened"). */
export type DiscoveryRow = { auto: boolean; seen_at: string | null; refreshed_at: string | null; auto_at: string | null; manual_at?: string | null };

/** The brand's row; null when there is none yet or the table can't be read. */
export async function discoveryRow(ownerId: string, brandKey: string): Promise<DiscoveryRow | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  const { data, error } = await svc.from("trend_discovery").select("auto, seen_at, refreshed_at, auto_at, manual_at").eq("owner_id", ownerId).eq("brand_key", brandKey).maybeSingle();
  return error ? null : ((data as DiscoveryRow | null) ?? null);
}

/** Change the brand's row (created on first write). Returns false when it couldn't be saved. */
export async function setDiscovery(ownerId: string, brandKey: string, patch: Partial<DiscoveryRow>): Promise<boolean> {
  const svc = createServiceClient();
  if (!svc) return false;
  const { error } = await svc.from("trend_discovery").upsert({ owner_id: ownerId, brand_key: brandKey, ...patch, updated_at: new Date().toISOString() }, { onConflict: "owner_id,brand_key" });
  if (error) console.warn("[trend-watch] discovery row not saved:", error.message);
  return !error;
}

/**
 * Start a manual refresh for the brand: one per cooldown, measured from the last one that started (not a clock
 * window), taken atomically so two clicks can't both run. Returns the minutes to wait when it isn't time yet,
 * and the previous start, to put back if this refresh can't go ahead.
 */
export async function startManual(ownerId: string, brandKey: string, now: Date): Promise<{ ok: true; previous: string | null } | { ok: false; waitMinutes: number | null }> {
  const svc = createServiceClient();
  if (!svc) return { ok: false, waitMinutes: null };
  const mins = TREND_LIMITS.manualCooldownMinutes;
  await svc.from("trend_discovery").upsert({ owner_id: ownerId, brand_key: brandKey }, { onConflict: "owner_id,brand_key", ignoreDuplicates: true });
  const before = await discoveryRow(ownerId, brandKey);
  if (!before) return { ok: false, waitMinutes: null };
  const cutoff = new Date(now.getTime() - mins * 60_000).toISOString();
  let q = svc.from("trend_discovery").update({ manual_at: now.toISOString(), updated_at: now.toISOString() }).eq("owner_id", ownerId).eq("brand_key", brandKey);
  q = before.manual_at ? q.eq("manual_at", before.manual_at).lt("manual_at", cutoff) : q.is("manual_at", null);
  const { data, error } = await q.select("brand_key");
  if (error) return { ok: false, waitMinutes: null };
  if ((data ?? []).length === 1) return { ok: true, previous: before.manual_at ?? null };
  const latest = await discoveryRow(ownerId, brandKey);
  const since = latest?.manual_at ? (now.getTime() - Date.parse(latest.manual_at)) / 60_000 : 0;
  return { ok: false, waitMinutes: Math.max(1, Math.ceil(mins - since)) };
}

/** Put the brand's last manual start back, when the refresh it began couldn't go ahead. */
export async function undoManual(ownerId: string, brandKey: string, previous: string | null): Promise<void> {
  const svc = createServiceClient();
  if (!svc) return;
  await svc.from("trend_discovery").update({ manual_at: previous }).eq("owner_id", ownerId).eq("brand_key", brandKey);
}

/** Note that Discover was opened for this brand (at most once an hour): automatic runs serve recent brands first. */
export async function noteSeen(ownerId: string, brandKey: string, row: DiscoveryRow | null, now: Date): Promise<void> {
  if (row?.seen_at && now.getTime() - Date.parse(row.seen_at) < 3_600_000) return;
  await setDiscovery(ownerId, brandKey, { seen_at: now.toISOString() }).catch(() => false);
}

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

/**
 * Reserve one new watch: the brand's automatic limit (automatic runs), the account's limit for the mode, SOCIA's
 * daily count. Most specific first, so a refusal wastes as little as possible. Anything unreadable refuses.
 */
export async function reserveWatch(ownerId: string, brandKey: string, mode: RunMode, now: Date): Promise<boolean> {
  const d = dayKey(now);
  const checks: [string, number][] = mode === "auto"
    ? [[`tw:auto:b:${ownerId}:${brandKey}:${d}`, TREND_LIMITS.autoPerBrandDay], [`tw:auto:a:${ownerId}:${d}`, TREND_LIMITS.autoPerAccountDay]]
    : [[`tw:man:a:${ownerId}:${d}`, TREND_LIMITS.manualPerAccountDay]];
  checks.push([`tw:global:${d}`, TREND_LIMITS.globalWatchesDay]);
  for (const [key, limit] of checks) {
    if (limit <= 0) return false;
    // One UTC day exactly: a two-day window began yesterday on every other day, and the nightly counter cleanup
    // (socia_ai_cleanup, 04:20 UTC) then wiped the day's counts made before 04:20, so the day caps could be passed twice.
    if ((await rateHit(key, 86_400, limit)) !== "ok") return false;
  }
  return true;
}

/**
 * What watching has cost SOCIA today (UTC), in dollars: the recorded cost of every try on Reels claimed today,
 * and each watch still running counted at its estimate. null when it can't be read (then nothing is watched).
 */
export async function spentToday(svc: Svc, now: Date): Promise<number | null> {
  const { data, error } = await svc.from("reel_watches").select("status, cost_micros").gte("claimed_at", `${dayKey(now)}T00:00:00Z`).limit(5000);
  if (error) return null;
  return spendOf((data ?? []) as { status: string; cost_micros: number | null }[]);
}

/** Recorded costs plus running watches at their estimate, in dollars. Pure. */
export function spendOf(rows: { status: string; cost_micros: number | null }[]): number {
  return rows.reduce((s, r) => s + Number(r.cost_micros ?? 0) / 1_000_000 + (r.status === "pending" ? TREND_LIMITS.watchUsdEstimate : 0), 0);
}

// ---------------------------------------------------------------------------
// The shared store of watches
// ---------------------------------------------------------------------------

type WatchRow = { reel_key: string; status: string; attempts: number; observations: unknown; claimed_at: string; cost_micros: number | null };

/** Saved watches for these Reels, by key: the finished ones, and the row of each (for what not to try again). */
export async function readWatches(keys: string[]): Promise<{ ok: Map<string, Watch>; rows: Map<string, WatchRow> }> {
  const ok = new Map<string, Watch>();
  const rows = new Map<string, WatchRow>();
  const svc = createServiceClient();
  if (!svc || !keys.length) return { ok, rows };
  for (let i = 0; i < keys.length; i += 300) {
    const { data, error } = await svc.from("reel_watches").select("reel_key, status, attempts, observations, claimed_at, cost_micros").in("reel_key", keys.slice(i, i + 300));
    if (error) break;
    for (const r of (data ?? []) as WatchRow[]) {
      rows.set(r.reel_key, r);
      const w = r.status === "ok" ? sanitizeWatch(r.observations) : null;
      if (w) ok.set(r.reel_key, w);
    }
  }
  return { ok, rows };
}

/** Whether a Reel shouldn't be watched now: done, out of tries, failed recently or being watched. Pure. */
export function notNow(row: Pick<WatchRow, "status" | "attempts" | "claimed_at"> | undefined, now: Date): boolean {
  if (!row) return false;
  const age = now.getTime() - Date.parse(row.claimed_at);
  if (row.status === "ok") return true;
  // Out of tries is final, whether the last try failed or never finished.
  if (row.attempts >= TREND_LIMITS.maxAttempts) return true;
  if (row.status === "pending") return age < TREND_LIMITS.staleClaimMinutes * 60_000;
  return age < TREND_LIMITS.retryAfterHours * 3_600_000;
}

/**
 * Claim a Reel before paying to watch it. Returns what earlier tries already cost (kept in the total), or null
 * when another run has it, it's done, or it is out of tries.
 */
async function claim(svc: Svc, key: string, handle: string | null, row: WatchRow | undefined, now: Date): Promise<number | null> {
  const at = now.toISOString();
  if (!row) {
    const { data, error } = await svc.from("reel_watches")
      .upsert({ reel_key: key, handle, status: "pending", attempts: 1, claimed_at: at }, { onConflict: "reel_key", ignoreDuplicates: true })
      .select("reel_key");
    return !error && (data ?? []).length === 1 ? 0 : null;
  }
  if (notNow(row, now)) return null;
  // Take over a failed or abandoned try, only if nobody else did since it was read.
  const { data, error } = await svc.from("reel_watches")
    .update({ status: "pending", attempts: row.attempts + 1, claimed_at: at, error: null })
    .eq("reel_key", key).eq("claimed_at", row.claimed_at).eq("attempts", row.attempts)
    .select("reel_key");
  return !error && (data ?? []).length === 1 ? Number(row.cost_micros ?? 0) : null;
}

let knownCache: { at: number; labels: string[] } | null = null;
/** The format labels SOCIA uses most (last 30 days), so the same format gets the same name. */
async function knownFormats(svc: Svc, now: Date): Promise<string[]> {
  if (knownCache && now.getTime() - knownCache.at < 30 * 60_000) return knownCache.labels;
  const { data } = await svc.from("reel_watches").select("observations").eq("status", "ok").gte("watched_at", new Date(now.getTime() - 30 * DAY_MS).toISOString()).limit(3000);
  const count = new Map<string, { label: string; n: number }>();
  for (const r of (data ?? []) as { observations: unknown }[]) {
    const w = sanitizeWatch(r.observations);
    if (!w) continue;
    const k = formatKey(w.format);
    const c = count.get(k) ?? { label: w.format, n: 0 };
    c.n++;
    count.set(k, c);
  }
  const labels = [...count.values()].sort((a, b) => b.n - a.n).slice(0, 40).map((c) => c.label);
  knownCache = { at: now.getTime(), labels };
  return labels;
}

/**
 * Watch one claimed Reel and save what was seen, or why it couldn't be. The cost saved is every try's: `prior`
 * (earlier tries) plus this one.
 */
async function watchOne(svc: Svc, ownerId: string, r: FeedReel, key: string, prior: number, now: Date): Promise<boolean> {
  const fail = (error: string, cost = 0, model: string | null = null) =>
    svc.from("reel_watches").update({ status: "failed", error: error.slice(0, 300), cost_micros: prior + cost, model, watched_at: new Date().toISOString() }).eq("reel_key", key).then(() => false);
  try {
    const read = await readReelFrames({ platform: r.platform, url: r.url, video: r.video ?? null }, WATCH_TIMES, { fresh: freshFor(r) });
    const frames = read.frames;
    if (!frames.length) return await fail(framesFailedText(read.failure));
    const images = frames.map((f) => ({ type: "image", source: { type: "base64", media_type: f.media_type, data: f.data } }));
    const text = watchInput(frames.map((f) => f.at), await knownFormats(svc, now));
    const model = modelFor("trend_watch");
    const res = await anthropic.messages.create({
      model, max_tokens: TASKS.trend_watch.maxTokens, system: WATCH_SYSTEM,
      output_config: { format: { type: "json_schema", schema: WATCH_SCHEMA }, ...effortFor(model, TASKS.trend_watch.effort) },
      messages: [{ role: "user", content: [...images, { type: "text", text }] }],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    recordAiUsage(ownerId, "trend_watch", res, { task: "trend_watch" });
    const m = res as { model?: string; usage?: Parameters<typeof claudeMicros>[1]; stop_reason?: string; content: { type: string; text?: string }[] };
    const cost = claudeMicros(m.model ?? model, m.usage);
    if (m.stop_reason === "max_tokens") return await fail("The answer was cut off.", cost, m.model ?? model);
    let parsed: unknown = null;
    try { parsed = JSON.parse((m.content.find((b) => b.type === "text")?.text ?? "").trim()); } catch { parsed = null; }
    const w = sanitizeWatch(parsed);
    if (!w) return await fail("The answer couldn't be read.", cost, m.model ?? model);
    const { error } = await svc.from("reel_watches").update({
      status: "ok", observations: w, format: formatKey(w.format), model: m.model ?? model, cost_micros: prior + cost, error: null, watched_at: new Date().toISOString(),
    }).eq("reel_key", key);
    return !error;
  } catch (e) {
    return await fail((e as Error)?.message ?? "Watching failed.");
  }
}

// ---------------------------------------------------------------------------
// The brand's references (editing knowledge, Phase 5)
// ---------------------------------------------------------------------------

/**
 * The brand's niche Reels that have a finished watch, as the brand's reference videos (lib/editingKnowledge/
 * references/save.ts saveWatchReferences; docs/editing-knowledge/README.md, "Competitive library"). Only when the
 * editing knowledge switch is on for the brand's account: with EDITING_KNOWLEDGE not 1 (every server today) it
 * returns before anything is read. Only watches already on record; nothing is watched or paid for here. Bounded by its
 * own deadline, counted, and never thrown: a failure never slows past that deadline or fails the run.
 */
export async function keepAsReferences(svc: Svc, ctx: Ctx, keys: string[], niche: string | null, now: Date): Promise<string> {
  if (!editingKnowledgeMasterOn() || !ctx.workspace) return "off";
  try {
    const refCtx = { client: svc, ownerId: ctx.ownerId, workspace: { id: ctx.workspace.id } };
    const load = async () => {
      const { ok } = await readWatches(keys);
      // In the brand's ranking order.
      return new Map(keys.filter((k) => ok.has(k)).map((k) => [k, ok.get(k)!] as const));
    };
    const r = await saveWatchReferences(refCtx, load, niche, now);
    return r.on ? `created=${r.created} existing=${r.existing} failed=${r.failed} skipped=${r.skipped} removed=${r.removed}` : r.reason ?? "off";
  } catch {
    return "failed";
  }
}

// ---------------------------------------------------------------------------
// A run for one brand
// ---------------------------------------------------------------------------

export type RunResult = { ok: boolean; reason?: string; read: number; judged: number; watched: number; reused: number; updatedAt: string | null };

/** Time a run keeps back: the niche check needs this much left to start, and a batch of watches this much. */
const JUDGE_NEEDS_MS = 90_000;
const BATCH_NEEDS_MS = 75_000;

/**
 * Refresh one brand's Trending: read its niche accounts, check new Reels against the niche, then watch up to
 * `max` of the strongest new ones within every limit, and stop starting new steps before `deadline` (epoch ms).
 * Everything already watched is reused, not paid for again. A manual refresh reads Instagram afresh; an automatic
 * one reuses reads younger than six hours. `updatedAt` is when the newest data was read, never just the run time.
 */
export async function refreshTrending(ctx: Ctx, mode: RunMode, now = new Date(), deadline = Date.now() + 240_000): Promise<RunResult> {
  const out: RunResult = { ok: false, read: 0, judged: 0, watched: 0, reused: 0, updatedAt: null };
  const left = () => deadline - Date.now();
  const svc = createServiceClient();
  if (!svc) return { ...out, reason: "unavailable" };
  const ent = await getEntitlements(ctx.client, ctx.ownerId);
  const brandKey = brandKeyOf(ctx);
  if (!canUseFeature(ent, "niche_intelligence")) {
    // A downgraded brand still counts as served, so it doesn't stay first in line for every automatic run.
    if (mode === "auto") await setDiscovery(ctx.ownerId, brandKey, { auto_at: now.toISOString() });
    return { ...out, reason: "plan" };
  }

  // 1. Read the niche accounts on Instagram (cached reads younger than six hours are reused).
  const memory = await readStyleMemory(ctx).catch(() => null);
  const handles = await discoverHandles(ctx, memory ?? undefined, now).catch(() => ({ tracked: [] as string[], suggested: [] as string[] }));
  const nicheHandles = nicheHandlesFrom(handles.tracked, [...handles.suggested, ...Object.keys(memory?.nicheFound ?? {})], memory, now);
  const toRead = [...nicheHandles];
  // An automatic run counts as served even when there was nothing to read, so other brands get their turn.
  const served = async () => { if (mode === "auto") await setDiscovery(ctx.ownerId, brandKey, { auto_at: now.toISOString() }); };
  if (!toRead.length) { await served(); return { ...out, ok: true, reason: "no_accounts" }; }
  // A manual refresh reads the first niche accounts afresh (tracked competitors come first), the rest from reads
  // younger than six hours, so one person's refreshes can't spend the shared research account's Instagram limit.
  const fresh = mode === "manual" ? toRead.slice(0, TREND_LIMITS.manualFreshReads) : [];
  const rest = toRead.filter((h) => !fresh.includes(h));
  let res: Awaited<ReturnType<typeof igCompetitorRows>> | null;
  try {
    const parts = await Promise.all([
      fresh.length ? igCompetitorRows(ctx.client, ctx.ownerId, fresh, true, { max: fresh.length, by: ctx }) : null,
      rest.length ? igCompetitorRows(ctx.client, ctx.ownerId, rest, false, { max: rest.length, by: ctx }) : null,
    ]);
    const got = parts.filter((p): p is NonNullable<typeof p> => p != null);
    res = { enabled: got.every((p) => p.enabled), reason: got.find((p) => !p.enabled)?.reason, competitors: got.flatMap((p) => p.competitors) };
  } catch {
    res = null;
  }
  if (!res) { await served(); return { ...out, ok: true, reason: "read_failed" }; }
  if (!res.enabled) { await served(); return { ...out, ok: true, reason: "not_connected" }; }
  const found = res.competitors.filter((c) => c.found);
  out.read = found.length;
  const newest = found.map((c) => c.fetchedAt).filter((t): t is string => Boolean(t)).sort().pop() ?? null;
  out.updatedAt = newest;
  const stamp: Partial<DiscoveryRow> = {
    ...(newest ? { refreshed_at: newest } : {}),
    ...(mode === "auto" ? { auto_at: now.toISOString() } : {}),
  };
  if (!found.length) {
    if (Object.keys(stamp).length) await setDiscovery(ctx.ownerId, brandKey, stamp);
    return { ...out, ok: true, reason: "nothing_read" };
  }
  // 2. The niche check on new Reels (a small text call, inside the owner's AI allowance).
  const pool = await recentPool(now, { fresh: true });
  if (left() > JUDGE_NEEDS_MS) out.judged = await judgeTrending(ctx, nicheHandles, now);

  // 3. Rank, then watch the strongest new Reels.
  const [profile, mine] = await Promise.all([
    getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null),
    ownAccounts(ctx.client, ctx.ownerId).catch(() => null),
  ]);
  const n = trendNicheOf((profile?.brand_detail ?? null) as BrandDetail | null, profile?.niche ?? null, profile?.brand_name ?? null, nicheHandles);
  const ranked = rankNiche(trendingFor(pool.reels, { mine }), pool.obs, { ...n, covered: pool.covered }, now);
  const keys = ranked.niche.map((r) => reelKey(r.url) ?? r.url);
  const { ok: watched, rows } = await readWatches(keys);
  out.reused = ranked.reels.filter((r) => watched.has(reelKey(r.url) ?? r.url)).length;
  const skip = new Set(keys.filter((k) => notNow(rows.get(k), now)));
  const knownIdeas = new Set(ranked.niche.filter((r) => watched.has(reelKey(r.url) ?? r.url)).flatMap((r) => [...r.structures.map((s) => `h:${s.toLowerCase()}`), ...r.topics.map((s) => `t:${s.toLowerCase()}`)]));
  const max = mode === "auto" ? TREND_LIMITS.autoPerBrandDay : TREND_LIMITS.manualPerRefresh;
  const picks = pickToWatch(ranked.reels, skip, knownIdeas, max);
  const references = () => keepAsReferences(svc, ctx, keys, profile?.niche ?? null, now);

  if (!picks.length || !process.env.ANTHROPIC_API_KEY) {
    await references();
    await setDiscovery(ctx.ownerId, brandKey, stamp);
    return { ...out, ok: true, reason: picks.length ? "no_ai" : undefined };
  }
  if (await aiBudgetDenied(ctx.ownerId, ent).catch(() => null)) {
    await references();
    await setDiscovery(ctx.ownerId, brandKey, stamp);
    return { ...out, ok: true, reason: "allowance" };
  }
  for (let i = 0; i < picks.length; i += AT_ONCE) {
    if (left() < BATCH_NEEDS_MS) { out.reason = "time"; break; }
    const batch: { r: FeedReel; key: string; prior: number }[] = [];
    for (const r of picks.slice(i, i + AT_ONCE)) {
      // SOCIA's day: recorded costs, running watches at their estimate, and this one.
      const spent = await spentToday(svc, now);
      if (spent == null || spent + TREND_LIMITS.watchUsdEstimate > TREND_LIMITS.globalUsdDay) { out.reason = "global"; break; }
      if (!(await reserveWatch(ctx.ownerId, brandKey, mode, now))) { out.reason = "limit"; break; }
      const key = reelKey(r.url) ?? r.url;
      const prior = await claim(svc, key, r.accountHandle, rows.get(key), now);
      if (prior != null) batch.push({ r, key, prior });
    }
    const done = await Promise.all(batch.map(({ r, key, prior }) => watchOne(svc, ctx.ownerId, r, key, prior, now)));
    out.watched += done.filter(Boolean).length;
    if (out.reason) break;
  }
  const refs = await references();
  await setDiscovery(ctx.ownerId, brandKey, stamp);
  console.log(`[trend-watch] ${mode} ${ctx.ownerId}/${brandKey} read=${out.read} judged=${out.judged} watched=${out.watched} reused=${out.reused} ${out.reason ?? ""} references: ${refs}`);
  return { ...out, ok: true };
}

// ---------------------------------------------------------------------------
// The automatic run
// ---------------------------------------------------------------------------

/** Automatic runs skip a brand served this recently, and one nobody opened in this many days. */
export const AUTO_GAP_HOURS = 5;
export const AUTO_DORMANT_DAYS = 30;
/** Brands opened within this many days come before the rest. */
export const AUTO_ACTIVE_DAYS = 7;

type AutoRow = { owner_id: string; brand_key: string; seen_at: string | null; refreshed_at: string | null; auto_at: string | null };

/**
 * The brands an automatic run serves, in order: only brands opened within a month and not served in the last
 * AUTO_GAP_HOURS; brands opened this week first; within each, the one waiting longest since its last automatic
 * run first, so no brand is starved by others that stay active. Pure.
 */
export function autoOrder(rows: AutoRow[], now: Date): AutoRow[] {
  const t = (s: string | null) => (s ? Date.parse(s) : 0);
  const active = (r: AutoRow) => now.getTime() - t(r.seen_at) <= AUTO_ACTIVE_DAYS * DAY_MS;
  return rows
    .filter((r) => r.seen_at && now.getTime() - t(r.seen_at) <= AUTO_DORMANT_DAYS * DAY_MS)
    .filter((r) => !r.auto_at || now.getTime() - t(r.auto_at) >= AUTO_GAP_HOURS * 3_600_000)
    .sort((a, b) => Number(active(b)) - Number(active(a)) || t(a.auto_at) - t(b.auto_at) || t(b.seen_at) - t(a.seen_at));
}

/** One automatic run across SOCIA, within `budgetMs`. The account and brand limits decide how much each gets. */
export async function runAutoDiscovery(svc: Svc, now: Date, budgetMs: number, gate: Gate = openGate(svc, "trend_watch", now)): Promise<{ brands: number; watched: number; skipped: number; gated?: RunCounts }> {
  const deadline = Date.now() + budgetMs;
  const { data, error } = await svc.from("trend_discovery").select("owner_id, brand_key, seen_at, refreshed_at, auto_at").eq("auto", true).limit(2000);
  if (error) return { brands: 0, watched: 0, skipped: 0 };
  const order = autoOrder((data ?? []) as AutoRow[], now);
  const wsIds = [...new Set(order.map((r) => r.brand_key).filter((k) => k !== "default"))];
  const spaces = await workspacesByIds(svc, wsIds);
  // One batched read of what the rule needs for these brands (their owners' opens, notes, workspaces).
  await gate.prime(order.map((r) => ({ ownerId: r.owner_id, workspaceId: r.brand_key === "default" ? null : r.brand_key })));
  let brands = 0, watched = 0, skipped = 0;
  for (const r of order) {
    // A brand starts only with time for its reads, its niche check and one batch of watches.
    if (deadline - Date.now() < JUDGE_NEEDS_MS + BATCH_NEEDS_MS) { skipped += order.length - brands - skipped; break; }
    const ws = r.brand_key === "default" ? null : spaces.get(r.brand_key) ?? null;
    if (r.brand_key !== "default" && (!ws || ws.suspended || ws.ownerId !== r.owner_id)) { skipped++; continue; }
    // The owner turned automatic discovery on: kept while the brand is in use, paused while nobody opens it.
    const d = await gate.check({ ownerId: r.owner_id, workspaceId: r.brand_key === "default" ? null : r.brand_key }, { promised: true, resultAt: r.refreshed_at });
    if (!d.run) { skipped++; continue; }
    const ctx: Ctx = { viewerId: r.owner_id, ownerId: r.owner_id, workspace: ws, role: "owner", client: svc, isOwner: true };
    const res = await refreshTrending(ctx, "auto", now, deadline).catch(() => null);
    brands++;
    watched += res?.watched ?? 0;
  }
  return { brands, watched, skipped, gated: await gate.finish({ watched }) };
}
