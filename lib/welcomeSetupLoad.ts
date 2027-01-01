// The welcome setup's reads and starts (rules: lib/welcomeSetup.ts). readSetup only reads what is saved: the brand,
// its connected accounts and their last sync, the job rows and the first plan. It reads no posts and no scan state
// in full: only the columns and json paths a step needs, so a POST with nothing to start stays cheap. startSetup
// starts what is missing, each at most once, and only for the brand's owner: the content preferences (no AI; the
// posts are read only when what they rest on has changed), the findings on the brand's own posts (no AI), a full
// niche scan on an upgrade (paid), and the Manager's first note (paid, once per brand). Every start is guarded twice:
// by the saved state (nothing starts whose result or run is already there) and by a once-only claim only the server
// writes: a row in api_rate_counters under a fixed far-future window_start, which its primary key (key,
// window_start) lets exist once, whatever the time, and its daily cleanup (rows older than a day) never removes. So
// two requests at once, on any boundary, can't both start one. A claim that can't be read or made starts nothing.
// Server only.
import type { Ctx } from "./context";
import { brandWorkspace, nicheScopeId } from "./context";
import { createServiceClient } from "./supabase/service";
import { scopeToWorkspace } from "./workspaces";
import { isMissingTableError } from "./publishing/db";
import { rateHit } from "./oauth/runtime";
import { INITIAL_PLAN_KIND } from "./initialPlan";
import { scheduleBackground } from "./background";
import { getEntitlements } from "./entitlements";
import { spendState } from "./aiSpend";
import { runInsights, type IntelTrigger } from "./intel/runIntel";
import { startJob } from "./intel/insightStore";
import { NICHE_SCAN_KIND, PHASE_ORDER, type ScanCounts, type ScanPhase } from "./nicheScan/plan";
import { isFresh } from "./nicheScan/playbook";
import { planSize, readStoredPlaybook, startNicheScan } from "./nicheScan/run";
import { readState } from "./manager/store";
import { NOTE_KIND, writeFirstNote } from "./manager/firstNoteLoad";
import { buildPreferences, preferencesKey, readPreferences, type ContentPreferences } from "./preferences";
import type { IgMediaItem } from "./instagramSync";
import type { BrandDetail } from "./profile";
import {
  setupName, setupView, whatToStart,
  type AccountFact, type JobFact, type PlanFact, type ScanFact, type SetupFacts, type SetupView, type StartId, type Started,
} from "./welcomeSetup";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;
type Row = Record<string, unknown>;

/**
 * How many times one person's requests may ask for starts in an hour; past it, POST only reads. A real welcome POSTs
 * on every poll, about every 3 seconds for up to 3 minutes (about 60 calls); this leaves room for four of those.
 */
export const POSTS_PER_HOUR = 240;
/** The starts, each claimed once per brand. */
export const START_IDS: StartId[] = ["insights", "scan", "note"];
/** The window_start of a once-only claim: far in the future, so no window boundary falls on it and no cleanup takes it. */
export const ONCE_AT = "2999-01-01T00:00:00.000Z";
/** Tries at a compare-and-set save before giving up. */
const SAVE_TRIES = 3;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const wsOf = (ctx: Ctx) => ctx.workspace?.id ?? null;
const claimKey = (ctx: Ctx, what: StartId) => `welcome:once:${what}:${ctx.ownerId}:${wsOf(ctx) ?? "-"}`;

/** Rows of one connection table for the brand; a table that isn't there yet is no rows, any other error throws. */
async function connRows(ctx: Ctx, table: string, cols: string): Promise<Row[]> {
  const { data, error } = await scopeToWorkspace(ctx.client.from(table).select(cols).eq("user_id", ctx.ownerId), wsOf(ctx)).limit(10);
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`${table} unreadable: ${error.message}`);
  }
  return ((data ?? []) as unknown as Row[]).filter((r) => !r.plan_suspended_at);
}

export type IgFact = { igUserId: string | null; mediaCount: number | null };

/** The brand's connected accounts, each with whether SOCIA has read it, and its Instagram account's post count. No posts. */
export async function readAccounts(ctx: Ctx): Promise<{ accounts: AccountFact[]; ig: IgFact | null }> {
  const [ig, yt, fb, tt] = await Promise.all([
    connRows(ctx, "instagram_connections", "ig_user_id, username, followers_count, media_count, last_synced_at, connected_at, is_active, plan_suspended_at"),
    connRows(ctx, "youtube_connections", "handle, title, channel_id, connected_at, plan_suspended_at"),
    connRows(ctx, "facebook_connections", "username, page_name, page_id, connection_status, last_synced_at, created_at, plan_suspended_at"),
    connRows(ctx, "tiktok_connections", "username, display_name, last_synced_at, connected_at, plan_suspended_at"),
  ]);
  const accounts: AccountFact[] = [];
  // Instagram: the brand's active account (lib/instagramSync.ts getActiveConnection), read once it has synced.
  const igRow = ig.find((r) => r.is_active === true) ?? ig[0];
  if (igRow) accounts.push({ platform: "instagram", handle: str(igRow.username), synced: Boolean(igRow.last_synced_at) && igRow.followers_count != null, connectedAt: str(igRow.connected_at) });
  // YouTube keeps no sync time: its channel is read at connect, and SOCIA has it when the channel's id and title are saved.
  const ytRow = yt[0];
  if (ytRow) accounts.push({ platform: "youtube", handle: str(ytRow.handle), synced: Boolean(str(ytRow.channel_id) && str(ytRow.title)), connectedAt: str(ytRow.connected_at) });
  // Facebook: a Page chosen and connected (not the list between sign-in and choosing one).
  const fbRow = fb.find((r) => r.page_id && (r.connection_status ?? "connected") === "connected");
  if (fbRow) accounts.push({ platform: "facebook", handle: str(fbRow.username), synced: Boolean(fbRow.last_synced_at), connectedAt: str(fbRow.created_at) });
  const ttRow = tt[0];
  if (ttRow) accounts.push({ platform: "tiktok", handle: str(ttRow.username), synced: Boolean(ttRow.last_synced_at), connectedAt: str(ttRow.connected_at) });
  const mediaCount = typeof igRow?.media_count === "number" ? igRow.media_count : null;
  return { accounts, ig: igRow ? { igUserId: str(igRow.ig_user_id), mediaCount } : null };
}

/** The Instagram posts SOCIA holds for the brand's account: read only when the preferences are worked out. */
async function readMedia(ctx: Ctx, ig: IgFact | null): Promise<IgMediaItem[]> {
  if (!ig) return [];
  let q = scopeToWorkspace(ctx.client.from("instagram_connections").select("media").eq("user_id", ctx.ownerId), wsOf(ctx));
  if (ig.igUserId) q = q.eq("ig_user_id", ig.igUserId);
  const { data, error } = await q.limit(1);
  if (error) throw new Error(`posts unreadable: ${error.message}`);
  const media = ((data ?? []) as { media?: unknown }[])[0]?.media;
  return Array.isArray(media) ? (media as IgMediaItem[]) : [];
}

/** A job row with only the json paths a step reads: the scan's size, phase and counts, the findings run's count and platforms. */
type JobRow = { id: string; status: JobFact["status"]; created_at: string; started_at: string | null; finished_at: string | null; size?: unknown; phase?: unknown; counts?: unknown; found?: unknown; platforms?: unknown; scan_after?: unknown };
const JOB_COLS = "id, status, created_at, started_at, finished_at, size:result->>size, phase:result->>phase, counts:result->counts, found:result->found, platforms:result->platforms, scan_after:result->scan_after";

/** The brand's latest job of `kind` (started by `trigger`, when given). A read that fails throws: an unread job is never shown as none. */
async function latestJob(db: Supa, ctx: Ctx, kind: string, trigger?: IntelTrigger): Promise<JobRow | null> {
  let base = db.from("intelligence_jobs").select(JOB_COLS).eq("user_id", ctx.ownerId).eq("kind", kind);
  if (trigger) base = base.eq("trigger", trigger);
  const ws = wsOf(ctx);
  const { data, error } = await (ws ? base.eq("workspace_id", ws) : base.is("workspace_id", null)).order("created_at", { ascending: false }).limit(1);
  if (error) {
    if (isMissingTableError(error)) return null;
    throw new Error(`jobs unreadable: ${error.message}`);
  }
  return ((data ?? []) as JobRow[])[0] ?? null;
}

const COUNT_KEYS = ["accounts", "accountsRead", "reelsRead", "proven", "toWatch", "watched", "patterns"] as const;
/** A scan's counts as far as they read as numbers; for the screen only (a step runs only from a signed state). */
function countsOf(v: unknown): ScanCounts | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const k of COUNT_KEYS) out[k] = typeof o[k] === "number" && Number.isFinite(o[k]) ? Math.max(0, o[k] as number) : 0;
  return out as unknown as ScanCounts;
}

const jobFact = (j: JobRow | null): JobFact | null =>
  j ? { status: j.status, createdAt: j.created_at, startedAt: j.started_at, finishedAt: j.finished_at } : null;

/** The brand's time zone for the posting time: the owner's own, from their browser (brand_detail.timezone). */
async function timezone(ctx: Ctx, detail: BrandDetail): Promise<string | null> {
  if (!brandWorkspace(ctx)) return detail.timezone ?? null;
  const { data } = await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
  return ((data as { brand_detail?: BrandDetail | null } | null)?.brand_detail?.timezone) ?? null;
}

/** Which starts are already claimed for this brand (read only). Unreadable is claimed: nothing starts. */
async function spentClaims(svc: Supa, ctx: Ctx): Promise<Record<StartId, boolean>> {
  const all = { insights: true, scan: true, note: true };
  if (!svc) return all;
  try {
    const { data, error } = await svc.from("api_rate_counters").select("key").in("key", START_IDS.map((id) => claimKey(ctx, id))).eq("window_start", ONCE_AT);
    if (error) return all;
    const keys = new Set(((data ?? []) as { key: string }[]).map((r) => r.key));
    return { insights: keys.has(claimKey(ctx, "insights")), scan: keys.has(claimKey(ctx, "scan")), note: keys.has(claimKey(ctx, "note")) };
  } catch {
    return all;
  }
}

/** A plan's days as the workspace step reads them (lib/schema.ts BuildSlot). */
function planFact(row: { build_status?: unknown; slots?: unknown } | null): PlanFact | null {
  if (!row) return null;
  const slots = Array.isArray(row.slots) ? row.slots : [];
  return {
    building: row.build_status === "building",
    slots: slots.map((x) => {
      const o = (x ?? {}) as { state?: unknown; writingAt?: unknown };
      return { state: typeof o.state === "string" ? o.state : "", writingAt: typeof o.writingAt === "string" ? o.writingAt : null };
    }),
  };
}

export type SetupRead = { facts: SetupFacts; ig: IgFact | null; detail: BrandDetail; tz: string | null; scanId: string | null };

/** Everything the steps are decided from, read now. Throws when the brand or its jobs can't be read. */
export async function readSetup(ctx: Ctx, now = new Date()): Promise<SetupRead> {
  const svc = createServiceClient();
  const db = svc ?? ctx.client;
  const canStart = ctx.viewerId === ctx.ownerId;
  const [state, { accounts, ig }, insights, welcomeRun, scanRow, note, firstPlanRow, planRes, spent] = await Promise.all([
    readState(ctx),
    readAccounts(ctx),
    latestJob(db, ctx, "refresh_insights"),
    latestJob(db, ctx, "refresh_insights", "welcome"),
    latestJob(db, ctx, NICHE_SCAN_KIND),
    latestJob(db, ctx, NOTE_KIND),
    latestJob(db, ctx, INITIAL_PLAN_KIND),
    scopeToWorkspace(ctx.client.from("plans").select("id, build_status:data->build->>status, slots:data->build->slots").eq("user_id", ctx.ownerId), wsOf(ctx)).order("created_at", { ascending: false }).limit(1),
    canStart ? spentClaims(svc, ctx) : Promise.resolve({ insights: true, scan: true, note: true }),
  ]);
  if (planRes.error) throw new Error(`plans unreadable: ${planRes.error.message}`);
  const planRow = ((planRes.data ?? []) as { build_status?: unknown; slots?: unknown }[])[0] ?? null;

  const scan: ScanFact | null = scanRow
    ? {
        ...jobFact(scanRow)!,
        size: scanRow.size === "full" || scanRow.size === "lite" ? scanRow.size : null,
        phase: PHASE_ORDER.includes(scanRow.phase as ScanPhase) ? (scanRow.phase as ScanPhase) : null,
        counts: countsOf(scanRow.counts),
      }
    : null;
  const detail = state.detail ?? {};
  const smallScan = scan?.size === "lite" && (scan.status === "done" || scan.status === "queued" || scan.status === "running");
  const [playbookFresh, fullScanAllowed, aiOver, tz] = await Promise.all([
    scan ? Promise.resolve(false) : readStoredPlaybook(db, nicheScopeId(ctx)).then((p) => isFresh(p.playbook, now)).catch(() => false),
    smallScan && canStart && svc ? planSize(svc, ctx.ownerId).then((s) => s === "full").catch(() => null) : Promise.resolve(null),
    note || !canStart ? Promise.resolve(null) : getEntitlements(db, ctx.ownerId).then((ent) => spendState(ctx.ownerId, ent, now)).then((s) => (s ? s.over : null)).catch(() => null),
    timezone(ctx, detail).catch(() => null),
  ]);
  const facts: SetupFacts = {
    brandName: state.brand_name,
    accounts,
    brandRead: Boolean(detail.growth?.understanding),
    strategy: detail.strategy?.v === 1,
    insights: insights
      ? { ...jobFact(insights)!, found: typeof insights.found === "number" ? insights.found : null, platforms: Array.isArray(insights.platforms) ? insights.platforms.filter((x): x is string => typeof x === "string") : null }
      : null,
    welcomeInsights: Boolean(welcomeRun),
    scan,
    playbookFresh,
    niche: state.niche,
    fullScanAllowed,
    preferences: readPreferences(detail.preferences),
    prefsKey: preferencesKey({ mediaCount: ig?.mediaCount ?? null, growth: detail.growth ?? null }),
    note: jobFact(note),
    aiAvailable: Boolean(process.env.ANTHROPIC_API_KEY),
    aiOver,
    plan: planFact(planRow),
    firstPlanJob: firstPlanRow ? { ...jobFact(firstPlanRow)!, scanAfter: firstPlanRow.scan_after === true } : null,
    canStart,
    spent,
  };
  return { facts, ig, detail, tz, scanId: scanRow?.id ?? null };
}

/** The steps as saved now. */
export async function setupFor(ctx: Ctx, now = new Date()): Promise<SetupView> {
  return setupView((await readSetup(ctx, now)).facts, now);
}

/**
 * Saves the preferences on the brand's own row. A compare-and-set on the row's updated_at (the repo's pattern,
 * lib/commentDrafts.ts, lib/growthEngine/since.ts): the details are read, the preferences set, and the write lands only
 * if nobody saved the row in between; otherwise it reads again, at most SAVE_TRIES times. A writer that doesn't move
 * updated_at can't be seen by this check; every brand writer in the repo does.
 */
export async function savePreferences(ctx: Ctx, p: ContentPreferences): Promise<boolean> {
  const ws = brandWorkspace(ctx);
  const table = ws ? "workspaces" : "profiles";
  const mine = (q: Supa) => (ws ? q.eq("owner_id", ctx.ownerId).eq("id", ws.id) : q.eq("user_id", ctx.ownerId));
  for (let i = 0; i < SAVE_TRIES; i++) {
    const { data, error } = await mine(ctx.client.from(table).select("brand_detail, updated_at")).maybeSingle();
    if (error || !data) {
      if (error) console.error("[welcome] preferences read", error.message);
      return false;
    }
    const row = data as { brand_detail?: BrandDetail | null; updated_at?: string | null };
    const next: BrandDetail = { ...(row.brand_detail ?? {}), preferences: p };
    const update = mine(ctx.client.from(table).update({ brand_detail: next, updated_at: new Date().toISOString() }));
    const { data: hit, error: werr } = await (row.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", row.updated_at)).select("updated_at");
    if (werr) {
      console.error("[welcome] preferences save", werr.message);
      return false;
    }
    if (((hit ?? []) as unknown[]).length) return true;
  }
  return false;
}

/**
 * Claims `what` for this brand, once: an insert that the primary key lets succeed only for the first request. False
 * when it was claimed before, or when the claim can't be made.
 */
async function claim(ctx: Ctx, what: StartId): Promise<boolean> {
  const svc = createServiceClient();
  if (!svc) return false;
  const { error } = await svc.from("api_rate_counters").insert({ key: claimKey(ctx, what), window_start: ONCE_AT, count: 1 }).then((r: { error: unknown }) => r, (e: unknown) => ({ error: e }));
  return !error;
}

/** Gives a claim back when the job it was for couldn't even be made, so a later POST can try. Best effort. */
async function release(ctx: Ctx, what: StartId): Promise<void> {
  const svc = createServiceClient();
  if (!svc) return;
  await svc.from("api_rate_counters").delete().eq("key", claimKey(ctx, what)).eq("window_start", ONCE_AT).then(() => undefined, () => undefined);
}

/** Work that runs after the response when there is one, inline otherwise (a script, a test). */
async function later(label: string, fn: () => Promise<unknown>): Promise<void> {
  if (!scheduleBackground(label, fn)) await fn().catch((e) => console.error(`[welcome] ${label}:`, (e as Error)?.message ?? e));
}

/**
 * Starts what is missing for the brand, then answers the steps. Only the brand's owner starts anything (an admin of
 * someone else's brand, or a member, only reads). Past POSTS_PER_HOUR it only reads too, and what it would have
 * started says so. Calling it again starts nothing new: each start is guarded by the saved state and by its counter.
 */
export async function startSetup(ctx: Ctx, now = new Date()): Promise<SetupView> {
  const read = await readSetup(ctx, now);
  let facts = read.facts;
  const started: Started = {};
  if (!facts.canStart) return setupView(facts, now, {}, true);
  if ((await rateHit(`welcome:post:${ctx.viewerId}`, 3600, POSTS_PER_HOUR).catch(() => "unavailable" as const)) !== "ok") {
    // Nothing starts this time: a step that would have started says it couldn't (a step done or running stays so).
    return setupView(facts, now, { preferences: "refused", content: "refused", manager: "refused" }, true);
  }
  const first = whatToStart(facts, now);

  // 1. The content preferences, from the posts SOCIA holds and the onboarding answers. No AI, so it is done here;
  //    the posts are read only now, when what the preferences rest on has changed.
  if (first.preferences) {
    const media = await readMedia(ctx, read.ig).catch(() => null);
    const p = media ? buildPreferences({ media, growth: read.detail.growth ?? null, tz: read.tz, now, key: facts.prefsKey }) : null;
    if (p && (await savePreferences(ctx, p).catch(() => false))) {
      facts = { ...facts, preferences: p };
      started.preferences = "started";
    } else started.preferences = "refused";
  }
  const todo = whatToStart(facts, now);

  // 2. The findings on the brand's own posts. No AI. Claimed once; its job row (trigger "welcome") is made before the
  //    work, so the next poll sees it running and no later poll starts another.
  if (todo.content) {
    const mine = await claim(ctx, "insights");
    const jobId = mine ? await startJob(ctx, "refresh_insights", "welcome").catch(() => null) : null;
    if (jobId) {
      await later("welcome insights", () => runInsights(ctx, "welcome", { jobId }));
      started.content = "started";
    } else {
      started.content = "refused";
      if (mine) await release(ctx, "insights");
    }
  }
  // 3. A full niche scan on an upgrade, claimed once. A small scan still running gives way to it (startNicheScan
  //    upgrade). A start startNicheScan refuses (its own daily caps) keeps the claim: it isn't asked again every poll.
  if (todo.fullScan && (await claim(ctx, "scan"))) {
    const id = await startNicheScan(ctx, "manual", { force: true, upgrade: true }).catch(() => null);
    started.trends = id && id !== read.scanId ? "started" : "refused";
  }
  // 4. The Manager's first note, claimed once per brand; its job row first, so the step can show it running.
  if (todo.manager) {
    const mine = await claim(ctx, "note");
    const jobId = mine ? await startJob(ctx, NOTE_KIND, "onboarding").catch(() => null) : null;
    if (jobId) {
      const known = { name: setupName(facts), accounts: facts.accounts.map((a) => ({ platform: a.platform, handle: a.handle })) };
      await later("welcome first note", () => writeFirstNote(ctx, jobId, known));
      started.manager = "started";
    } else {
      started.manager = "refused";
      if (mine) await release(ctx, "note");
    }
  }
  return setupView(facts, now, started, true);
}
