// The welcome setup's reads and starts (rules: lib/welcomeSetup.ts). readSetup only reads what is saved: the brand,
// its connected accounts and their last sync, the job rows and the first plan. startSetup starts what is missing,
// each at most once: the content preferences (no AI), the findings on the brand's own posts (no AI), a full niche
// scan when the last one was the small one and the plan now includes the full one (paid), and the Manager's first
// note (paid, once per brand). Every start is guarded twice: by the saved state (nothing starts whose result or run
// is already there) and by a counter only the server writes (api_rate_counters), so two requests at once can't both
// start one. A counter that can't be read starts nothing. Server only.
import type { Ctx } from "./context";
import { brandWorkspace, can, nicheScopeId } from "./context";
import { createServiceClient } from "./supabase/service";
import { scopeToWorkspace, updateWorkspace } from "./workspaces";
import { isMissingTableError } from "./publishing/db";
import { rateHit } from "./oauth/runtime";
import { scheduleBackground } from "./background";
import { getEntitlements } from "./entitlements";
import { spendState } from "./aiSpend";
import { initialPlanGiven } from "./initialPlan";
import { runInsights } from "./intel/runIntel";
import { startJob } from "./intel/insightStore";
import { freshDetail } from "./intel/understandLoad";
import { NICHE_SCAN_KIND } from "./nicheScan/plan";
import { viewState } from "./nicheScan/state";
import { isFresh } from "./nicheScan/playbook";
import { planSize, readStoredPlaybook, startNicheScan } from "./nicheScan/run";
import { readState } from "./manager/store";
import { NOTE_KIND, writeFirstNote } from "./manager/firstNoteLoad";
import { buildPreferences, measurablePosts, readPreferences, type ContentPreferences } from "./preferences";
import type { IgMediaItem } from "./instagramSync";
import type { BrandDetail } from "./profile";
import {
  setupName, setupView, whatToStart,
  type AccountFact, type JobFact, type ScanFact, type SetupFacts, type SetupView, type Started,
} from "./welcomeSetup";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;
type Row = Record<string, unknown>;

/** How many times one person's requests may ask for starts in an hour; past it, POST only reads. */
export const POSTS_PER_HOUR = 120;
/** The counters that make each start happen once, per brand. */
export const START_CAPS = { insights: { windowSec: 600, limit: 1 }, scan: { windowSec: 86_400, limit: 1 }, note: { windowSec: 86_400, limit: 1 } } as const;
/** How far back a first plan's start is looked for (its limiter counts in whole hours). */
const FIRST_PLAN_LOOKBACK_MS = 2 * 3_600_000;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const wsOf = (ctx: Ctx) => ctx.workspace?.id ?? null;

/** Rows of one connection table for the brand; a table that isn't there yet is no rows, any other error throws. */
async function connRows(ctx: Ctx, table: string, cols: string): Promise<Row[]> {
  const { data, error } = await scopeToWorkspace(ctx.client.from(table).select(cols).eq("user_id", ctx.ownerId), wsOf(ctx)).limit(10);
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`${table} unreadable: ${error.message}`);
  }
  return ((data ?? []) as unknown as Row[]).filter((r) => !r.plan_suspended_at);
}

/** The brand's connected accounts, each with whether SOCIA has read it, and the Instagram posts SOCIA holds. */
export async function readAccounts(ctx: Ctx): Promise<{ accounts: AccountFact[]; media: IgMediaItem[] }> {
  const [ig, yt, fb, tt] = await Promise.all([
    connRows(ctx, "instagram_connections", "username, followers_count, last_synced_at, connected_at, media, is_active, plan_suspended_at"),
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
  return { accounts, media: Array.isArray(igRow?.media) ? (igRow!.media as IgMediaItem[]) : [] };
}

type JobRow = { status: JobFact["status"]; created_at: string; started_at: string | null; finished_at: string | null; result: unknown };

/** The brand's latest job of `kind`. A read that fails throws: an unread job is never shown as none. */
async function latestJob(db: Supa, ctx: Ctx, kind: string): Promise<JobRow | null> {
  const base = db.from("intelligence_jobs").select("status, created_at, started_at, finished_at, result").eq("user_id", ctx.ownerId).eq("kind", kind);
  const ws = wsOf(ctx);
  const { data, error } = await (ws ? base.eq("workspace_id", ws) : base.is("workspace_id", null)).order("created_at", { ascending: false }).limit(1);
  if (error) {
    if (isMissingTableError(error)) return null;
    throw new Error(`jobs unreadable: ${error.message}`);
  }
  return ((data ?? []) as JobRow[])[0] ?? null;
}

const jobFact = (j: JobRow | null): JobFact | null =>
  j ? { status: j.status, createdAt: j.created_at, startedAt: j.started_at, finishedAt: j.finished_at } : null;

/** Whether a first plan was started lately: its hourly limiter (perUserLimit "initial_plan") counted one. */
async function firstPlanStarted(svc: Supa, ownerId: string, now: Date): Promise<boolean> {
  if (!svc) return false;
  try {
    const { data, error } = await svc.from("api_rate_counters").select("window_start").eq("key", `user:${ownerId}:initial_plan`)
      .gte("window_start", new Date(now.getTime() - FIRST_PLAN_LOOKBACK_MS).toISOString()).limit(1);
    return !error && (data ?? []).length > 0;
  } catch {
    return false;
  }
}

/** The brand's time zone for the posting time: the owner's own, from their browser (brand_detail.timezone). */
async function timezone(ctx: Ctx, detail: BrandDetail): Promise<string | null> {
  if (!brandWorkspace(ctx)) return detail.timezone ?? null;
  const { data } = await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
  return ((data as { brand_detail?: BrandDetail | null } | null)?.brand_detail?.timezone) ?? null;
}

export type SetupRead = { facts: SetupFacts; media: IgMediaItem[]; detail: BrandDetail; tz: string | null };

/** Everything the steps are decided from, read now. Throws when the brand or its jobs can't be read. */
export async function readSetup(ctx: Ctx, now = new Date()): Promise<SetupRead> {
  const svc = createServiceClient();
  const db = svc ?? ctx.client;
  const [state, { accounts, media }, insights, scanRow, note, planRes, given, started] = await Promise.all([
    readState(ctx),
    readAccounts(ctx),
    latestJob(db, ctx, "refresh_insights"),
    latestJob(db, ctx, NICHE_SCAN_KIND),
    latestJob(db, ctx, NOTE_KIND),
    scopeToWorkspace(ctx.client.from("plans").select("id, build_status:data->build->>status").eq("user_id", ctx.ownerId), wsOf(ctx)).order("created_at", { ascending: false }).limit(1),
    initialPlanGiven(ctx.ownerId, wsOf(ctx)),
    firstPlanStarted(svc, ctx.ownerId, now),
  ]);
  if (planRes.error) throw new Error(`plans unreadable: ${planRes.error.message}`);
  const planRow = ((planRes.data ?? []) as { build_status?: string | null }[])[0] ?? null;

  const scanState = scanRow ? viewState(scanRow.result) : null;
  const scan: ScanFact | null = scanRow ? { ...jobFact(scanRow)!, size: scanState?.size ?? null, phase: scanState?.phase ?? null, counts: scanState?.counts ?? null } : null;
  const detail = state.detail ?? {};
  const [playbookFresh, fullScanAllowed, aiOver, tz] = await Promise.all([
    scan ? Promise.resolve(false) : readStoredPlaybook(db, nicheScopeId(ctx)).then((p) => isFresh(p.playbook, now)).catch(() => false),
    scan?.status === "done" && scan.size === "lite" && svc ? planSize(svc, ctx.ownerId).then((s) => s === "full").catch(() => null) : Promise.resolve(null),
    note ? Promise.resolve(null) : getEntitlements(db, ctx.ownerId).then((ent) => spendState(ctx.ownerId, ent, now)).then((s) => (s ? s.over : null)).catch(() => null),
    timezone(ctx, detail).catch(() => null),
  ]);
  const found = (insights?.result as { found?: unknown } | null)?.found;
  const facts: SetupFacts = {
    brandName: state.brand_name,
    accounts,
    brandRead: Boolean(detail.growth?.understanding),
    strategy: detail.strategy?.v === 1,
    insights: insights ? { ...jobFact(insights)!, found: typeof found === "number" ? found : null } : null,
    scan,
    playbookFresh,
    niche: state.niche,
    fullScanAllowed,
    preferences: readPreferences(detail.preferences),
    postsNow: measurablePosts(media).length,
    note: jobFact(note),
    aiAvailable: Boolean(process.env.ANTHROPIC_API_KEY),
    aiOver,
    plan: planRow ? { building: planRow.build_status === "building" } : null,
    firstPlanGiven: given,
    firstPlanStarted: started,
  };
  return { facts, media, detail, tz };
}

/** The steps as saved now. */
export async function setupFor(ctx: Ctx, now = new Date()): Promise<SetupView> {
  return setupView((await readSetup(ctx, now)).facts, now);
}

/** Saves the preferences on the brand's own row, merged into its details as saved right now. */
export async function savePreferences(ctx: Ctx, p: ContentPreferences): Promise<boolean> {
  const detail = await freshDetail(ctx);
  const next: BrandDetail = { ...detail, preferences: p };
  const ws = brandWorkspace(ctx);
  if (ws) return updateWorkspace(ctx.client, ctx.ownerId, ws.id, { brand_detail: next });
  const { error } = await ctx.client.from("profiles").upsert({ user_id: ctx.ownerId, brand_detail: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) console.error("[welcome] preferences", error.message);
  return !error;
}

/** One more start of `what` for this brand, within its cap, in the server's counters. False when refused or unreadable. */
async function take(ctx: Ctx, what: keyof typeof START_CAPS): Promise<boolean> {
  const cap = START_CAPS[what];
  return (await rateHit(`welcome:${what}:${ctx.ownerId}:${wsOf(ctx) ?? "-"}`, cap.windowSec, cap.limit).catch(() => "unavailable" as const)) === "ok";
}

/** Work that runs after the response when there is one, inline otherwise (a script, a test). */
async function later(label: string, fn: () => Promise<unknown>): Promise<void> {
  if (!scheduleBackground(label, fn)) await fn().catch((e) => console.error(`[welcome] ${label}:`, (e as Error)?.message ?? e));
}

/**
 * Starts what is missing for the brand, then answers the steps. Only the owner or an admin starts anything; for
 * anyone else, and past POSTS_PER_HOUR, it only reads. Calling it again starts nothing new: each start is guarded
 * by the saved state and by its counter.
 */
export async function startSetup(ctx: Ctx, now = new Date()): Promise<SetupView> {
  const read = await readSetup(ctx, now);
  let facts = read.facts;
  if (!can(ctx, "manage_workspace")) return setupView(facts, now);
  if ((await rateHit(`welcome:post:${ctx.viewerId}`, 3600, POSTS_PER_HOUR).catch(() => "unavailable" as const)) !== "ok") return setupView(facts, now);
  const started: Started = {};

  // 1. The content preferences, from the posts SOCIA holds and the onboarding answers. No AI, so it is done here.
  if (whatToStart(facts, now).preferences) {
    const p = buildPreferences({ media: read.media, growth: read.detail.growth ?? null, tz: read.tz, now });
    if (await savePreferences(ctx, p).catch(() => false)) facts = { ...facts, preferences: p };
  }
  const todo = whatToStart(facts, now);

  // 2. The findings on the brand's own posts. No AI.
  if (todo.content && (await take(ctx, "insights"))) {
    await later("welcome insights", () => runInsights(ctx, "onboarding"));
    started.content = true;
  }
  // 3. A full niche scan for a brand whose last scan was the small one and whose plan now includes the full one.
  //    startNicheScan keeps its own guards (a running scan is reused, SCAN_CAPS' daily starts).
  if (todo.fullScan && (await take(ctx, "scan"))) {
    if (await startNicheScan(ctx, "manual", { force: true }).catch(() => null)) started.trends = true;
  }
  // 4. The Manager's first note: its job row first, so "once" holds and the step can show it running.
  if (todo.manager && (await take(ctx, "note"))) {
    const jobId = await startJob(ctx, NOTE_KIND, "onboarding").catch(() => null);
    if (jobId) {
      const known = { name: setupName(facts), accounts: facts.accounts.map((a) => ({ platform: a.platform, handle: a.handle })) };
      await later("welcome first note", () => writeFirstNote(ctx, jobId, known));
      started.manager = true;
    }
  }
  return setupView(facts, now, started);
}
