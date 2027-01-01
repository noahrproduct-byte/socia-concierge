// The niche scan job (lib/nicheScan/plan.ts): started when a brand connects
// an account or finishes onboarding, run in steps by whichever invocation
// claims it (the status route a person is polling, or the scheduled job,
// supabase/niche-scan-cron.sql), its state saved after every step in
// intelligence_jobs.result. Service role; server only.
//
// The saved state is untrusted (lib/nicheScan/state.ts; docs/security/
// intelligence-jobs-2026-12-07.md): until supabase/intelligence-jobs-server-
// only.sql runs, the brand owner's own session can rewrite the row. So a step
// runs only from a state the server signed for this very job, and nothing in
// it decides how much is read or paid for: the scan's size comes from the
// plan at every step, the brand's discovery scope from the job's brand, the
// accounts read from the brand's saved competitors and discovery results read
// again, the niche from the brand's settings read again, and every external
// read and paid call is counted in counters only the server writes
// (SCAN_CAPS), never in the row's attempts, created_at or status.

import { recordFetchFailures } from "../library/publicReels";
import { frameFailureCounts } from "./plan";
import { historyForPrompt, libraryReadOn, withHistory } from "./playbookHistory";
import { detectLanguage, relevanceCheckOn, stageA } from "../research/relevance";
import { scanPatterns } from "../editPatterns/fromScan";
import { saveScanPatterns } from "../editPatterns/store";
import { SCAN_REFERENCES, deadlineIn, removeOldStartedReferences, removeStaleScanReferences, saveScanReferences, sweepOldStartedReferences, switchedOn } from "../editingKnowledge/references/save";
import { SCAN_LOOKS, cdnStills, metaRead, newLookState, reserveLook, runScanLooks } from "../editingKnowledge/references/scanLook";
import { studyLookOn } from "../editingDna/studyLook";
import { createServiceClient } from "../supabase/service";
import { brandWorkspace, nicheScopeId, type Ctx } from "../context";
import { workspacesByIdsRead, scopeToWorkspace } from "../workspaces";
import { getEntitlements, canUseFeature } from "../entitlements";
import { spendState } from "../aiSpend";
import { onceEvery, scheduleBackground } from "../background";
import { raiseAdminAlarm } from "../providerAlarm";
import { appOrigin } from "../oauth/config";
import { listTracked } from "../trackedCompetitors";
import { isOwnAccount } from "../ownAccounts";
import { igCompetitorRows } from "../igCompetitorData";
import { channelStats, ytConfigured } from "../youtube";
import { igPosts, ytPosts } from "../trendSignalsLoad";
import { isProven, rankTrendingReels, type TrendAccount } from "../trendSignals";
import type { NichePost } from "../nicheTrends";
import { nicheVetted } from "../discovery";
import { storeInsights } from "../intel/insightStore";
import { loadDiscoveryInputs, readStoredDiscovery, runFreshDiscovery } from "../discoveryRun";
import {
  NICHE_SCAN_KIND, SCAN_SIZES, STEP_MS, initialState, mergeReels, nextBatch, pickReels, progressView, stepFits,
  type ScanAccount, type ScanProgress, type ScanReel, type ScanSize, type ScanState, type ScanStatus,
} from "./plan";
import { buildPlaybook, patternCount, standsFor, playbookInsights, playbookKey, playbookPrompt, readPlaybook, type Playbook, type WatchedReel } from "./playbook";
import { studyBatch, writeTemplates } from "./study";
import { readStudies, saveStudies, splitBatch } from "./studyCache";
import { automaticAiOn, openGate, pauseFor, type Gate } from "../backgroundAi/load";
import { rateHit } from "../oauth/runtime";
import { competitorsScopedEnabled, ensureDefaultWorkspace } from "../workspaces";
import { ownAccounts } from "../ownAccounts";
import { youtubeId } from "./frames";
import { IG_HANDLE, YT_HANDLE, accountFits, openState, reelFits, sealState, viewState, type StateBinding, type StateRefusal } from "./state";
import { competitorsChanged, pauseState, RECHECK_MS, type PauseState, type RunCounts } from "../backgroundAi/rule";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** One invocation's working time; the routes that run a step allow 300 s. */
export const SLICE_MS = 240_000;
/** A claimed job is left alone this long; after that, another invocation may pick it up. */
export const LEASE_MS = 280_000;
/** A job that hasn't finished after this many steps-in-a-row gives up. */
export const MAX_SLICES = 16;
/** A discovery run younger than this is reused instead of paying for a new one. */
const DISCOVERY_REUSE_MS = 24 * 3_600_000;
/** A job not finished after this long is marked failed (by its signed start time when it runs). */
const JOB_MAX_AGE_MS = 6 * 3_600_000;

/**
 * What a scan may do, counted in the server's own counters (api_rate_counters through lib/oauth/runtime.ts rateHit),
 * never in the job's row. One UTC day, exactly: the nightly cleanup deletes counters whose window began more than a
 * day ago, so a longer window would be wiped during its own day (lib/editingKnowledge/references/scanLook.ts
 * LOOK_WINDOW_SEC). A per-job count therefore starts again at UTC midnight; a job lives at most JOB_MAX_AGE_MS by
 * its signed start, so it spans at most two windows, and the brand and account day caps hold whatever it does.
 * A counter that refuses or cannot be read refuses.
 */
export const SCAN_CAPS = {
  windowSec: 86_400,
  /** Scans started for one brand, and for one account across its brands, in a UTC day. */
  startsPerBrandDay: 4,
  startsPerOwnerDay: 12,
  /** Per job: paid discovery runs, YouTube reads and paid template calls. */
  discover: 1,
  ytReads: 1,
  templates: 1,
} as const;
/** Per job: Business Discovery batches (ten accounts each) and paid study calls the job's size allows. */
export const igBatchesFor = (size: ScanSize): number => Math.ceil(SCAN_SIZES[size].igAccounts / 10);
export const studyCallsFor = (size: ScanSize): number => Math.ceil((SCAN_SIZES[size].watch + SCAN_SIZES[size].weak) / SCAN_SIZES[size].batch);

/** One more of `key`, within `limit`, in the server's counters. */
const hit = (key: string, limit: number) => rateHit(`niche-scan:${key}`, SCAN_CAPS.windowSec, limit).catch(() => "unavailable" as const);
/** One more of `key`, within `limit`. False when refused or unreadable. */
async function take(key: string, limit: number): Promise<boolean> {
  return (await hit(key, limit)) === "ok";
}

type JobRow = { id: string; user_id: string; workspace_id: string | null; kind: string; status: ScanStatus; attempts: number; started_at: string | null; created_at: string; finished_at: string | null; result: unknown; error: string | null };
const JOB_COLS = "id, user_id, workspace_id, kind, status, attempts, started_at, created_at, finished_at, result, error";
const bindingOf = (j: Pick<JobRow, "id" | "user_id" | "workspace_id" | "kind">): StateBinding => ({ id: j.id, user_id: j.user_id, workspace_id: j.workspace_id, kind: j.kind });

/**
 * The context a background step runs with: the brand's owner, through the service role. The workspace must be one
 * that user owns: a job row or playbook key naming another customer's workspace (written before the rows were
 * server only) would otherwise read and write that brand's data as this user; that is skipped and logged.
 * `unreadable`: the workspace couldn't be read, so nothing can be decided this run (try again next run).
 */
export async function ctxLookup(svc: Supa, userId: string, workspaceId: string | null): Promise<{ ctx: Ctx | null; unreadable: boolean }> {
  if (!workspaceId) return { ctx: { viewerId: userId, ownerId: userId, workspace: null, role: "owner", client: svc, isOwner: true }, unreadable: false };
  const found = await workspacesByIdsRead(svc, [workspaceId]).catch(() => null);
  if (!found) return { ctx: null, unreadable: true };
  const ws = found.get(workspaceId) ?? null;
  if (ws && ws.ownerId !== userId) {
    console.error("[niche-scan] skipped: the workspace is not this user's", JSON.stringify({ userId, workspaceId }));
    return { ctx: null, unreadable: false };
  }
  if (!ws || ws.suspended) return { ctx: null, unreadable: false };
  return { ctx: { viewerId: userId, ownerId: userId, workspace: ws, role: "owner", client: svc, isOwner: true }, unreadable: false };
}

/** ctxLookup's context; null when there is none or it couldn't be read. */
export async function ctxFor(svc: Supa, userId: string, workspaceId: string | null): Promise<Ctx | null> {
  return (await ctxLookup(svc, userId, workspaceId)).ctx;
}

async function latestJob(svc: Supa, ownerId: string, workspaceId: string | null): Promise<JobRow | null> {
  const base = svc.from("intelligence_jobs").select(JOB_COLS).eq("user_id", ownerId).eq("kind", NICHE_SCAN_KIND);
  // Without a workspace (before the workspaces migration) only the brand's own rows: workspace_id is null.
  const { data, error } = await (workspaceId ? base.eq("workspace_id", workspaceId) : base.is("workspace_id", null))
    .order("created_at", { ascending: false }).limit(1);
  if (error) return null;
  return ((data ?? []) as JobRow[])[0] ?? null;
}

export async function readStoredPlaybook(client: Supa, scopeId: string): Promise<{ playbook: Playbook | null; updatedAt: string | null }> {
  try {
    const { data } = await client.from("niche_trends").select("data, updated_at").eq("niche", playbookKey(scopeId)).maybeSingle();
    return { playbook: readPlaybook(data?.data), updatedAt: (data?.updated_at as string | undefined) ?? null };
  } catch {
    return { playbook: null, updatedAt: null };
  }
}

/** Ask the scheduled job's route to run a step now, in its own invocation. Best effort. */
function kick(jobId: string): void {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return;
  scheduleBackground("niche-scan kick", () =>
    fetch(`${appOrigin()}/api/jobs/niche-scan?job=${encodeURIComponent(jobId)}`, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null),
  );
}

/**
 * Start a scan for this brand unless one is already running or its playbook
 * is fresh (a manual start ignores freshness). Never throws: a brand without
 * the jobs table, or without a service key, just doesn't get one.
 */
/** The brand's niche as saved now: the workspace's, or the default brand's from its profile. */
async function nicheNow(ctx: Ctx): Promise<string | null> {
  const ws = brandWorkspace(ctx);
  if (ws) return ws.niche ?? null;
  const { data } = await ctx.client.from("profiles").select("niche").eq("user_id", ctx.ownerId).maybeSingle();
  return ((data as { niche?: string | null } | null)?.niche ?? null) || null;
}

/**
 * `upgrade`: the plan was just upgraded (the welcome, lib/welcomeSetupLoad.ts). A small scan still running then gives
 * way to a full one: the new job is started, and the small one is stopped at its next step by newerScanOpen (one scan
 * per brand), so what it already read at the small size isn't passed off as the full research. Only when the plan
 * now has the full scan; a running full scan is kept as it is.
 */
export async function startNicheScan(ctx: Ctx, trigger: "onboarding" | "manual" | "cron", opts: { force?: boolean; now?: Date; upgrade?: boolean } = {}): Promise<string | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  const now = opts.now ?? new Date();
  const wsId = ctx.workspace?.id ?? null;
  try {
    const job = await latestJob(svc, ctx.ownerId, wsId);
    // Only a scan the server started counts as running: a row the owner's session wrote has no signed state.
    const open = job && (job.status === "queued" || job.status === "running") ? openState(bindingOf(job), job.result, now, JOB_MAX_AGE_MS) : null;
    if (job && open?.ok) {
      const givesWay = opts.upgrade && open.state.size === "lite" && (await planSize(svc, ctx.ownerId)) === "full";
      if (!givesWay) {
        kick(job.id);
        return job.id;
      }
    }
    const niche = await nicheNow(ctx);
    if (!opts.force) {
      const { playbook } = await readStoredPlaybook(svc, nicheScopeId(ctx));
      if (standsFor(playbook, now, niche)) return null;
    }
    // At most so many scans a day for this brand and for this account, in counters the owner's session can't reset.
    if (!(await take(`start:brand:${ctx.ownerId}:${wsId ?? "-"}`, SCAN_CAPS.startsPerBrandDay))) return null;
    if (!(await take(`start:owner:${ctx.ownerId}`, SCAN_CAPS.startsPerOwnerDay))) return null;
    const size = await planSize(svc, ctx.ownerId);
    // The id is chosen here so the first state is signed for this very row.
    const id = crypto.randomUUID();
    const result = sealState({ id, user_id: ctx.ownerId, workspace_id: wsId, kind: NICHE_SCAN_KIND }, initialState(size, niche, now));
    if (!result) return null;
    const { error } = await svc.from("intelligence_jobs")
      .insert({ id, user_id: ctx.ownerId, workspace_id: wsId, kind: NICHE_SCAN_KIND, trigger, status: "queued", attempts: 0, result });
    if (error) return null;
    kick(id);
    return id;
  } catch (e) {
    console.error("[niche-scan] start", (e as Error)?.message ?? e);
    return null;
  }
}

/** The scan's size from the plan, read now: full only with niche intelligence; anything unreadable is the small one. */
export async function planSize(svc: Supa, ownerId: string): Promise<ScanSize> {
  const ent = await getEntitlements(svc, ownerId).catch(() => null);
  return ent && canUseFeature(ent, "niche_intelligence") ? "full" : "lite";
}

/** Claim a job for one invocation: only when nobody holds it. */
async function claim(svc: Supa, id: string, now: Date): Promise<JobRow | null> {
  const { data: rows } = await svc.from("intelligence_jobs").select(JOB_COLS).eq("id", id).limit(1);
  const job = ((rows ?? []) as JobRow[])[0];
  if (!job || (job.status !== "queued" && job.status !== "running")) return null;
  const leaseCut = new Date(now.getTime() - LEASE_MS).toISOString();
  const { data } = await svc.from("intelligence_jobs")
    .update({ status: "running", started_at: now.toISOString(), attempts: (job.attempts ?? 0) + 1 })
    .eq("id", id).in("status", ["queued", "running"]).or(`started_at.is.null,started_at.lt.${leaseCut}`)
    .select(JOB_COLS);
  return ((data ?? []) as JobRow[])[0] ?? null;
}

/**
 * Save the state, signed for this job: "saved"; "unfit" when it could not be signed (it does not fit the schema, or
 * the server has no key: nothing is saved, and it never will be); "failed" when the database refused the write.
 */
async function save(svc: Supa, job: StateBinding, state: ScanState): Promise<"saved" | "unfit" | "failed"> {
  const sealed = sealState(job, state);
  if (!sealed) return "unfit";
  const { error } = await svc.from("intelligence_jobs").update({ result: sealed }).eq("id", job.id);
  return error ? "failed" : "saved";
}

/** Saves that failed in a row a job may have in a day before it ends: each lost save means its step runs again. */
export const SAVE_FAILURES_PER_JOB = 3;

async function finish(svc: Supa, job: StateBinding, state: ScanState, error?: string): Promise<void> {
  const sealed = sealState(job, state);
  await svc.from("intelligence_jobs").update({
    status: error || !sealed ? "failed" : "done", finished_at: new Date().toISOString(), started_at: null,
    ...(sealed ? { result: sealed } : {}),
    ...(error || !sealed ? { error: (error ?? REFUSED.unsaved).slice(0, 500) } : {}),
  }).eq("id", job.id);
}

/**
 * Why a job was stopped without running, in fixed words (nothing from the row is echoed), each with its code first
 * so the reasons can be counted in the table.
 */
export const REFUSED: Record<StateRefusal | "superseded" | "slices" | "unsaved" | "kind", string> = {
  invalid: "state_invalid: The research's saved progress couldn't be read, so it stopped.",
  unsigned: "state_unsigned: The research's saved progress wasn't written by SOCIA, so it stopped.",
  too_old: "too_old: The research took too long and stopped.",
  superseded: "superseded: A newer research for this brand took its place.",
  slices: "slices: The research took too long and stopped.",
  unsaved: "unsaved: The research's progress couldn't be saved, so it stopped.",
  kind: "kind: Not a niche research job.",
};

/** End a job that is not run, leaving its row's state as it is (for anyone checking it), and say so in the log. */
async function refuse(svc: Supa, id: string, why: keyof typeof REFUSED): Promise<void> {
  console.warn("[niche-scan] refused", why, id);
  await svc.from("intelligence_jobs").update({ status: "failed", finished_at: new Date().toISOString(), started_at: null, error: REFUSED[why] }).eq("id", id);
}

/** Whether a newer scan the server started is open for the same brand: then this one gives way (one scan per brand). */
async function newerScanOpen(svc: Supa, job: JobRow, state: ScanState, now: Date): Promise<boolean> {
  const base = svc.from("intelligence_jobs").select(JOB_COLS).eq("user_id", job.user_id).eq("kind", NICHE_SCAN_KIND).in("status", ["queued", "running"]);
  const { data, error } = await (job.workspace_id ? base.eq("workspace_id", job.workspace_id) : base.is("workspace_id", null)).limit(20);
  if (error) return false;
  const mine = Date.parse(state.startedAt);
  return ((data ?? []) as JobRow[]).some((o) => {
    if (o.id === job.id) return false;
    const other = openState(bindingOf(o), o.result, now, JOB_MAX_AGE_MS);
    if (!other.ok) return false;
    const at = Date.parse(other.state.startedAt);
    return at > mine || (at === mine && o.id > job.id);
  });
}

/** Let the next invocation pick the job up straight away. */
async function release(svc: Supa, id: string): Promise<void> {
  await svc.from("intelligence_jobs").update({ started_at: null }).eq("id", id);
}

const handleOf = (h: string) => h.replace(/^@/, "").toLowerCase();

/** One step of the current phase. Mutates and returns the state. */
async function step(ctx: Ctx, state: ScanState, now: Date, jobId: string): Promise<ScanState> {
  const cfg = SCAN_SIZES[state.size];
  switch (state.phase) {
    case "discover": {
      const inputs = await loadDiscoveryInputs(ctx);
      state.niche = inputs.profile.niche ?? state.niche;
      state.scope = inputs.wsId;
      if (!inputs.profile.niche) {
        state.notes.push("SOCIA needs your niche to research it. Add it in Settings, then research again.");
        state.phase = "write";
        return state;
      }
      let doc = await readStoredDiscovery(ctx.client, ctx.ownerId, inputs.wsId, inputs.own);
      const age = doc?.ranAt ? now.getTime() - Date.parse(doc.ranAt) : Infinity;
      // A Free brand gets one discovery run and keeps it (the Discover page's rule); paid plans refresh a day-old one.
      // A paid discovery run at most once a job, whatever the state says.
      if ((!doc || (state.size === "full" && age > DISCOVERY_REUSE_MS)) && (await take(`discover:${jobId}`, SCAN_CAPS.discover))) {
        try {
          doc = await runFreshDiscovery(ctx, inputs);
          if (doc.sources.youtube === "failed") state.notes.push("YouTube search didn't answer this time.");
          if (doc.sources.web !== "ok") state.notes.push("Web search for Instagram accounts didn't answer this time.");
        } catch (e) {
          state.notes.push("Finding new accounts didn't work this time; SOCIA used the accounts it already knew.");
          console.error("[niche-scan] discover", (e as Error)?.message ?? e);
        }
      }
      const tracked = await listTracked<{ platform: string; handle: string }>(ctx.client, ctx.ownerId, "platform, handle", { workspaceId: inputs.wsId }).catch(() => []);
      const pick = (platform: "instagram" | "youtube", max: number): ScanAccount[] => [...new Set([
        ...tracked.filter((t) => t.platform === platform).map((t) => t.handle),
        ...(doc?.accounts ?? []).filter((a) => a.platform === platform && a.handle).map((a) => a.handle!),
      ].map(handleOf))].filter((h) => h && !isOwnAccount(inputs.own, { handle: h }) && accountFits({ platform, handle: h })).slice(0, max).map((handle) => ({ platform, handle }));
      state.accounts = [...pick("instagram", cfg.igAccounts), ...(ytConfigured() ? pick("youtube", cfg.ytAccounts) : [])];
      state.counts.accounts = state.accounts.length;
      state.phase = "read";
      return state;
    }
    case "read": {
      // Only accounts the brand's saved competitors and its own discovery results name, read again now, and no more
      // than the plan's size reads: a list in the state can't add an account or a read.
      const allowed = await accountsAllowed(ctx, await discoveryScope(ctx));
      const ig = state.accounts.filter((a) => a.platform === "instagram" && allowed.has(`instagram:${a.handle}`)).slice(0, cfg.igAccounts);
      if (state.igRead < ig.length) {
        // Business Discovery reads ten accounts per call (lib/igCompetitorData.ts caches each for six hours).
        const batch = ig.slice(state.igRead, state.igRead + 10).map((a) => a.handle);
        state.igRead += batch.length;
        if (!(await take(`ig:${jobId}`, igBatchesFor(state.size)))) { state.igRead = ig.length; return state; }
        const res = await igCompetitorRows(ctx.client, ctx.ownerId, batch, false, { by: ctx }).catch(() => null);
        if (!res?.enabled) {
          if (!state.notes.some((n) => n.startsWith("Instagram"))) state.notes.push("Instagram accounts couldn't be read: SOCIA needs a connected Facebook Page or its research account.");
        } else {
          // With RELEVANCE_CHECK on, accounts that fail the free code checks (inactive, mostly bait, another language, a repost page)
          // aren't studied (lib/research/relevance.ts, R0.5). Off, every found account is read as before.
          const brandLanguage = relevanceCheckOn() ? detectLanguage(state.niche) : null;
          const found = res.competitors.filter((c) => c.found).filter((c) => {
            if (!relevanceCheckOn()) return true;
            const a = stageA(
              { handle: c.handle, name: c.displayName ?? null, bio: c.biography ?? null, posts: (c.media ?? []).map((m) => ({ caption: m.caption, publishedAt: m.timestamp, views: m.views ?? null, format: m.mediaType })) },
              { now, brandLanguage, dismissed: null, isOwn: () => false },
            );
            if (!a.pass) state.counts.notRelevant = (state.counts.notRelevant ?? 0) + 1;
            return a.pass;
          });
          const accounts: TrendAccount[] = found.map((c) => ({ platform: "instagram", name: (c.displayName ?? `@${c.handle}`).trim(), handle: c.handle, avatar: c.profilePicture ?? null, posts: igPosts(c) }));
          state.counts.accountsRead += accounts.length;
          state.reels = mergeReels(state.reels, rankTrendingReels(accounts, [], now).filter(reelFits));
        }
        state.counts.reelsRead = state.reels.length;
        return state;
      }
      if (!state.ytRead) {
        state.ytRead = true;
        if (!(await take(`yt:${jobId}`, SCAN_CAPS.ytReads))) return state;
        const yt = state.accounts.filter((a) => a.platform === "youtube" && allowed.has(`youtube:${a.handle}`)).slice(0, cfg.ytAccounts);
        const scope = await discoveryScope(ctx);
        const stats = await Promise.all(yt.map((a) => channelStats(a.handle).catch(() => null)));
        const accounts: TrendAccount[] = stats.filter((s): s is NonNullable<typeof s> => Boolean(s?.found)).map((s) => ({ platform: "youtube", name: (s.title ?? `@${s.handle}`).trim(), handle: s.handle, avatar: s.avatar ?? null, posts: ytPosts(s) }));
        state.counts.accountsRead += accounts.length;
        // The Shorts discovery found, with the numbers YouTube published (web-research links carry none and can't be ranked).
        const content: NichePost[] = await (async () => {
          try {
            const { data } = await scopeToWorkspace(ctx.client.from("discovered_content")
              .select("content_url, platform, account_name, account_handle, title, thumbnail_url, views, likes, comments, published_at, content_type, multiplier, data_source, relevance_reasons")
              .eq("user_id", ctx.ownerId), scope).in("content_type", ["short", "reel"]).limit(120);
            return ((data ?? []) as Record<string, unknown>[]).filter(nicheVetted).filter((r) => r.views != null || r.multiplier != null).map((r) => ({
              url: String(r.content_url), platform: String(r.platform), accountName: (r.account_name as string) ?? null, accountHandle: (r.account_handle as string) ?? null,
              title: (r.title as string) ?? null, thumb: (r.thumbnail_url as string) ?? null,
              views: (r.views as number) ?? null, likes: (r.likes as number) ?? null, comments: (r.comments as number) ?? null,
              publishedAt: (r.published_at as string) ?? null, multiplier: r.multiplier != null ? Number(r.multiplier) : null,
              relevanceScore: 0, tags: [], format: r.content_type === "short" ? "Short" : "Reel", why: null, dataSource: String(r.data_source ?? "youtube_api"),
            }));
          } catch { return []; }
        })();
        state.reels = mergeReels(state.reels, rankTrendingReels(accounts, content, now).filter(reelFits));
        state.counts.reelsRead = state.reels.length;
        return state;
      }
      state.phase = "pick";
      return state;
    }
    case "pick": {
      state.picked = pickReels(state.reels, state.size);
      state.counts.proven = state.reels.filter(isProven).length;
      state.counts.toWatch = state.picked.length;
      if (!state.reels.length) state.notes.push("SOCIA couldn't find recent public Reels in your niche to read yet.");
      state.phase = state.picked.length ? "watch" : "write";
      return state;
    }
    case "watch": {
      // No more Reels than the plan's size studies, in no more paid calls than that takes.
      const studied = { ...state, picked: state.picked.slice(0, cfg.watch + cfg.weak) };
      const batch = nextBatch(studied);
      if (!batch.length) { state.phase = "write"; return state; }
      // Reels studied in the last 60 days (by any scan) are reused, not paid for again (lib/nicheScan/studyCache.ts).
      const cacheSvc = createServiceClient();
      const prior = cacheSvc ? splitBatch(batch.map(forStudy), await readStudies(cacheSvc, batch.map(forStudy)), new Date()) : { reused: [], toStudy: batch.map(forStudy) };
      for (const w of prior.reused) state.watched[w.id] = w;
      state.counts.reused = (state.counts.reused ?? 0) + prior.reused.length;
      if (!prior.toStudy.length) {
        state.counts.watched = Object.keys(state.watched).length;
        if (!nextBatch(studied).length) state.phase = "write";
        return state;
      }
      if (!(await take(`study:${jobId}`, studyCallsFor(state.size)))) {
        state.notes.push("SOCIA studied fewer Reels this time.");
        state.picked = state.picked.filter((r) => r.id in state.watched);
        state.counts.toWatch = state.picked.length;
        state.phase = "write";
        return state;
      }
      const watched = await studyBatch(ctx.ownerId, await nicheNow(ctx).catch(() => null), prior.toStudy);
      for (const w of watched) state.watched[w.id] = w;
      if (cacheSvc) await saveStudies(cacheSvc, watched, new Date());
      // A link that expired or a video that is gone is a fact about the Reel: kept on the shared record (LIBRARY_WRITE).
      await recordFetchFailures(watched).catch(() => 0);
      state.counts.watched = Object.keys(state.watched).length;
      state.counts.withFrames = Object.values(state.watched).filter((w) => (w as { read?: string }).read === "frames").length;
      state.counts.frameFailures = frameFailureCounts(Object.values(state.watched));
      if (!nextBatch(studied).length) state.phase = "write";
      return state;
    }
    case "write": {
      // The competitor looks begun by the write below (only with the look setting on, which no server has): one step
      // of them at a time until none is left (lib/editingKnowledge/references/scanLook.ts). The job's state is taken
      // as untrusted there: which Reels, which file and how many are decided from what only the server writes.
      if (state.look != null) {
        const svc = createServiceClient();
        const refCtx = { client: svc ?? ctx.client, ownerId: ctx.ownerId, workspace: ctx.workspace ? { id: ctx.workspace.id } : null };
        const stepEnd = Date.now() + STEP_MS.write - SCAN_LOOKS.marginMs;
        if (svc && refCtx.workspace) {
          // Loaded only here: a scan with no look begun (every scan today) never loads the model call.
          const { JOB_LOOK } = await import("../videoObservations/askModel");
          const wsId = refCtx.workspace.id;
          const r = await runScanLooks(refCtx, { look: state.look, watched: state.watched }, {
            access: () => switchedOn(refCtx),
            look: { svc, ...JOB_LOOK, leftMs: () => stepEnd - Date.now(), now: () => new Date() },
            read: metaRead(svc, ctx.ownerId),
            stills: cdnStills,
            reserve: () => reserveLook({ jobId, wsId, ownerId: ctx.ownerId }),
          });
          state.look = r.look;
          if (r.finished) state.phase = "done";
        } else {
          state.look = { done: [], reasons: { no_server: 1 } };
          state.phase = "done";
        }
        return state;
      }
      // Only studies of Reels this scan picked, under the niche the brand has now.
      const pickedUrl = new Map(state.picked.map((r) => [r.id, r.url]));
      const watched = (Object.values(state.watched) as WatchedReel[]).filter((w) => pickedUrl.get(w.id) === w.url);
      state.niche = await nicheNow(ctx).catch(() => null);
      const templates = watched.length && (await take(`templates:${jobId}`, SCAN_CAPS.templates))
        ? await writeTemplates(ctx.ownerId, state.niche, watched).catch(() => ({ texts: [], hooks: [] }))
        : { texts: [], hooks: [] };
      const playbook = buildPlaybook({ niche: state.niche, now, watched, read: state.picked, accountsRead: state.counts.accountsRead, texts: templates.texts, hooks: templates.hooks, notes: state.notes });
      playbook.scanned.reels = state.counts.reelsRead;
      // The new playbook carries a summary of the ones before it (lib/nicheScan/playbookHistory.ts), in the same row.
      const before = await ctx.client.from("niche_trends").select("data").eq("niche", playbookKey(nicheScopeId(ctx))).maybeSingle().then((r: { data: { data?: unknown } | null }) => r.data?.data ?? null, () => null);
      await ctx.client.from("niche_trends").upsert({ niche: playbookKey(nicheScopeId(ctx)), data: withHistory(playbook, before), updated_at: playbook.builtAt }, { onConflict: "niche" });
      await storeInsights(ctx, ["niche_scan"], playbookInsights(playbook), now).catch(() => null);
      // The studied Reels as the brand's reference videos (Library 3; docs/editing-knowledge/README.md, "Competitive
      // library"): only for an account the editing knowledge switch is on for, replacing the last scan's, all within
      // SCAN_REFERENCES.budgetMs. Off, nothing is written or removed. Best effort: it never fails the scan or changes
      // what the scan returns.
      const svc = createServiceClient() ?? ctx.client;
      const refCtx = { client: svc, ownerId: ctx.ownerId, workspace: ctx.workspace ? { id: ctx.workspace.id } : null };
      const refDeadline = deadlineIn(SCAN_REFERENCES.budgetMs);
      const refs = await saveScanReferences(refCtx, watched, state.niche, now, { deadline: refDeadline }).catch(() => null);
      // The editing patterns the measured Reels show (lib/editPatterns), for the editor's research step, each naming its references.
      const patternsSaved = await saveScanPatterns(svc, nicheScopeId(ctx), scanPatterns(watched, state.niche, now, refs?.ids), { sourced: Boolean(refs?.on) });
      // Only once the new patterns are saved: no saved pattern then names a removed reference.
      if (refs?.on && patternsSaved) await removeStaleScanReferences(refCtx, refs.keep, refDeadline).catch(() => null);
      // Started Reels ("make a video like this") past their time go with any write the switch is on for.
      if (refs?.on) await removeOldStartedReferences(refCtx, now, refDeadline).catch(() => null);
      state.counts.patterns = patternCount(playbook);
      // Competitor looks for the brand's references, only with the look setting on and the switch on: the phase stays
      // "write" for the steps that ask them. Off, the scan ends here as before.
      if (refs?.on && studyLookOn()) { state.look = newLookState(); return state; }
      state.phase = "done";
      return state;
    }
    default:
      return state;
  }
}

/**
 * The brand's discovery scope, from the job's own brand (never the state): the workspace discovery rows are kept
 * under, as lib/discoveryRun.ts loadDiscoveryInputs decides it.
 */
async function discoveryScope(ctx: Ctx): Promise<string | null> {
  if (!(await competitorsScopedEnabled(ctx.client).catch(() => false))) return null;
  return ctx.workspace?.id ?? (await ensureDefaultWorkspace(ctx.client, ctx.ownerId).catch(() => null))?.id ?? null;
}

/** The accounts a scan of this brand may read, as "platform:handle": its saved competitors and its discovery results, read now, not its own. */
async function accountsAllowed(ctx: Ctx, scope: string | null): Promise<Set<string>> {
  const own = await ownAccounts(ctx.client, ctx.ownerId);
  const [tracked, doc] = await Promise.all([
    listTracked<{ platform: string; handle: string }>(ctx.client, ctx.ownerId, "platform, handle", { workspaceId: scope }).catch(() => []),
    readStoredDiscovery(ctx.client, ctx.ownerId, scope, own).catch(() => null),
  ]);
  const out = new Set<string>();
  for (const a of [...tracked, ...(doc?.accounts ?? [])] as { platform: string; handle?: string | null }[]) {
    const h = a.handle ? handleOf(a.handle) : "";
    if (!h || isOwnAccount(own, { handle: h })) continue;
    if (a.platform === "instagram" && IG_HANDLE.test(h)) out.add(`instagram:${h}`);
    if (a.platform === "youtube" && YT_HANDLE.test(h)) out.add(`youtube:${h}`);
  }
  return out;
}

/**
 * A picked Reel as the study reads it. A YouTube Short's cover is the one YouTube publishes for its id, never a link
 * from the state, and it has no file to read; an Instagram Reel's links are the ones this scan read from Instagram,
 * and they are read only on Instagram's own servers (lib/nicheScan/frames.ts readableVideo, study.ts coverImage).
 */
function forStudy(r: ScanReel): ScanReel {
  if (r.platform !== "instagram") {
    const id = r.platform === "youtube" ? youtubeId(r.url) : null;
    return { ...r, thumb: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null, video: null };
  }
  return r;
}

/** One step, for its test (lib/nicheScan/lookStep.test.ts): which phase acts on a state's competitor looks. */
export const scanStepForTest = step;

/** Over the plan's monthly AI ceiling: the steps that call a model stop here. */
async function overBudget(ownerId: string): Promise<boolean> {
  const svc = createServiceClient();
  if (!svc) return false;
  const ent = await getEntitlements(svc, ownerId).catch(() => null);
  if (!ent) return false;
  const s = await spendState(ownerId, ent).catch(() => null);
  return Boolean(s?.over);
}

/**
 * Run steps of one job until it is done or this invocation's time is up,
 * saving after every step. Returns the job's phase afterwards, or null when
 * someone else holds it.
 */
export async function runSlice(svc: Supa, jobId: string, budgetMs = SLICE_MS): Promise<ScanState["phase"] | null> {
  const started = Date.now();
  const now = new Date();
  const job = await claim(svc, jobId, now);
  if (!job) return null;
  if (job.kind !== NICHE_SCAN_KIND) { await refuse(svc, jobId, "kind"); return null; }
  // Only a state the server signed for this very job, started no longer than JOB_MAX_AGE_MS ago by its signed time.
  const opened = openState(bindingOf(job), job.result, now, JOB_MAX_AGE_MS);
  if (!opened.ok) { await refuse(svc, jobId, opened.reason); return null; }
  let state = opened.state;
  const binding = bindingOf(job);
  if (await newerScanOpen(svc, job, state, now)) { await refuse(svc, jobId, "superseded"); return null; }
  // Steps a job may have, counted by the server: resetting the row's attempts, created_at or status adds none.
  const slice = await hit(`slice:${jobId}`, MAX_SLICES);
  if (slice === "limited") { await refuse(svc, jobId, "slices"); return null; }
  // A count that can't be read runs nothing; the job waits for the next invocation (and ends at its age).
  if (slice !== "ok") { await release(svc, jobId); return null; }
  const look = await ctxLookup(svc, job.user_id, job.workspace_id);
  // The workspace couldn't be read: nothing is decided now; the job is picked up again.
  if (look.unreadable) { await release(svc, jobId); return null; }
  const ctx = look.ctx;
  if (!ctx) { await finish(svc, binding, state, "This brand is paused or was removed."); return state.phase; }
  // The plan decides how much the scan reads and studies, at every step.
  state.size = await planSize(svc, ctx.ownerId);
  // The last slice a job may have: competitor looks still waiting are left, so the scan ends done.
  if (state.phase === "write" && state.look != null && job.attempts >= MAX_SLICES) {
    state.look = { done: [], reasons: { out_of_slices: 1 } };
    state.phase = "done";
  }
  try {
    let checkedBudget = false;
    while (state.phase !== "done" && stepFits(state.phase, budgetMs - (Date.now() - started))) {
      if ((state.phase === "watch" || state.phase === "write") && !checkedBudget) {
        checkedBudget = true;
        if (await overBudget(ctx.ownerId)) {
          if (state.phase === "watch") {
            state.notes.push("This month's AI allowance ran out, so SOCIA studied fewer Reels.");
            state.picked = state.picked.filter((r) => r.id in state.watched);
            state.counts.toWatch = state.picked.length;
            state.phase = "write";
          }
        }
      }
      const at = state.phase;
      state = await step(ctx, state, new Date(), jobId);
      const saved = await save(svc, binding, state);
      if (saved === "unfit") { await finish(svc, binding, state, REFUSED.unsaved); return state.phase; }
      if (saved === "failed") {
        // This tick ends here: the next one starts again from the last state saved, so this step runs again, its paid
        // calls and reads still counted against the job's caps (SCAN_CAPS), which no lost save resets.
        console.warn("[niche-scan] save failed", at, jobId);
        if (!(await take(`save-failed:${jobId}`, SAVE_FAILURES_PER_JOB))) { await refuse(svc, jobId, "unsaved"); return null; }
        await release(svc, jobId).catch(() => null);
        return at;
      }
    }
    if (state.phase === "done") await finish(svc, binding, state);
    else await release(svc, jobId);
    return state.phase;
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    console.error("[niche-scan] step", state.phase, msg);
    // A failed step is tried again by the next invocation, up to MAX_SLICES in all (the server's count).
    if ((await save(svc, binding, state).catch(() => "failed" as const)) !== "saved") console.warn("[niche-scan] save failed", state.phase, jobId);
    await release(svc, jobId).catch(() => null);
    return state.phase;
  }
}

/**
 * How the scheduled job finds work, fair and not steerable by rows an owner's session wrote (until
 * supabase/intelligence-jobs-server-only.sql runs, an owner can insert rows and set their created_at and status):
 *   - it reads open rows a page at a time, and a row counts only when its state verifies (signed by the server for
 *     that very row, openState); a row that doesn't is closed at once and never takes a slot;
 *   - at most one job per owner per run: each owner picked or refused is left out of the next page's query;
 *   - an owner whose rows were refused more than REFUSED_PER_OWNER_DAY times today (the server's counter) is left
 *     out of the query for the rest of the day, so re-opening forged rows costs nothing past that;
 *   - among verified jobs, the oldest by the signed start time first, never by created_at;
 *   - bounded: at most QUEUE.pages queries of QUEUE.page rows, and QUEUE.ms of time.
 */
export const QUEUE = { page: 20, pages: 6, ms: 5_000 } as const;
/**
 * Refused rows an owner may produce in a UTC day before the queue skips them. A job the server started is signed, so
 * an honest owner never produces one, except the scans open when this check was deployed (unsigned, at most one per
 * brand), which close the first time they are seen.
 */
export const REFUSED_PER_OWNER_DAY = 10;
const refusedKey = (ownerId: string) => `refused:${ownerId}`;

/** Owners whose refused rows passed today's count (api_rate_counters, read with the service role). Empty when unreadable. */
async function blockedOwners(svc: Supa, now: Date): Promise<Set<string>> {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const { data, error } = await svc.from("api_rate_counters").select("key, count").like("key", "niche-scan:refused:%").gte("window_start", day).limit(1000);
  if (error) return new Set();
  return new Set(((data ?? []) as { key: string; count: number }[]).filter((r) => r.count > REFUSED_PER_OWNER_DAY).map((r) => r.key.slice("niche-scan:refused:".length)));
}

/** Jobs waiting for an invocation, at most `limit`, one per owner, verified, oldest signed start first. */
export async function waitingJobs(svc: Supa, now: Date, limit = 3): Promise<string[]> {
  const started = Date.now();
  const leaseCut = new Date(now.getTime() - LEASE_MS).toISOString();
  const since = new Date(now.getTime() - JOB_MAX_AGE_MS).toISOString();
  const skip = await blockedOwners(svc, now);
  const found: { id: string; at: number }[] = [];
  for (let page = 0; page < QUEUE.pages && Date.now() - started < QUEUE.ms; page++) {
    let q = svc.from("intelligence_jobs").select(JOB_COLS)
      .eq("kind", NICHE_SCAN_KIND).in("status", ["queued", "running"]).gte("created_at", since)
      .or(`started_at.is.null,started_at.lt.${leaseCut}`);
    const ids = [...skip].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    if (ids.length) q = q.not("user_id", "in", `(${ids.join(",")})`);
    const { data, error } = await q.order("created_at", { ascending: true }).limit(QUEUE.page);
    if (error) break;
    const rows = (data ?? []) as JobRow[];
    for (const job of rows) {
      if (skip.has(job.user_id)) continue;
      const opened = openState(bindingOf(job), job.result, now, JOB_MAX_AGE_MS);
      if (opened.ok) {
        found.push({ id: job.id, at: Date.parse(opened.state.startedAt) });
        skip.add(job.user_id);
        continue;
      }
      // Closed now, so it takes no slot; only a row the server never signed counts against its owner.
      await refuse(svc, job.id, opened.reason).catch(() => null);
      if (opened.reason !== "too_old" && (await hit(refusedKey(job.user_id), REFUSED_PER_OWNER_DAY)) !== "ok") skip.add(job.user_id);
    }
    if (rows.length < QUEUE.page || found.length >= limit * 3) break;
  }
  return found.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, limit).map((f) => f.id);
}

/**
 * Close jobs that ran out of time without finishing. Also, at most once an hour in a server process, remove every
 * brand's "make a video like this" references older than 30 days, whatever the editing knowledge switch says
 * (lib/editingKnowledge/references/save.ts sweepOldStartedReferences; docs/editing-knowledge/README.md, "Competitive
 * library"). With nothing written (every account today) it finds nothing.
 */
export async function closeStale(svc: Supa, now: Date): Promise<void> {
  if (onceEvery("ek-started-references", 3_600_000, now.getTime())) await sweepOldStartedReferences(svc, now).catch(() => null);
  const since = new Date(now.getTime() - JOB_MAX_AGE_MS).toISOString();
  await svc.from("intelligence_jobs").update({ status: "failed", finished_at: now.toISOString(), error: "The research took too long and stopped." })
    .eq("kind", NICHE_SCAN_KIND).in("status", ["queued", "running"]).lt("created_at", since);
}

/** A due playbook as the weekly refresh sees it. */
export type DuePlaybook = { key: string; userId: string; workspaceId: string | null; updatedAt: string | null };

/**
 * Brands whose playbook is older than a week, oldest first, up to `limit`, leaving out the ones the refresh
 * already looked at in the last RECHECK_MS (their playbook carries `checkedAt`), so brands it skipped can never
 * keep brands in use from being reached.
 */
export async function duePlaybooks(svc: Supa, now: Date, limit = 3): Promise<DuePlaybook[]> {
  const cut = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const recheck = new Date(now.getTime() - RECHECK_MS).toISOString();
  const { data, error } = await svc.from("niche_trends").select("niche, updated_at").like("niche", "%:playbook:v1").lt("updated_at", cut)
    .or(`data->>checkedAt.is.null,data->>checkedAt.lt.${recheck}`)
    .order("updated_at", { ascending: true }).limit(limit);
  if (error) {
    // Never quiet: a list that can't be read would stop every brand's weekly research with nothing to show for it.
    const msg = (error as { message?: string }).message ?? String(error);
    console.error("[niche-scan] due playbooks unreadable:", msg);
    await raiseAdminAlarm({
      fingerprint: `niche-scan-due:${now.toISOString().slice(0, 10)}`,
      platform: "jobs",
      title: "Weekly niche research can't list its brands",
      body: "SOCIA couldn't read which brands' niche research is due, so no weekly refresh started. Research a person starts still runs. The reason is in the server log under [niche-scan].",
      detail: msg,
      now,
    }).catch(() => null);
    return [];
  }
  return ((data ?? []) as { niche: string; updated_at?: string | null }[]).map((r) => {
    const parts = r.niche.replace(/:playbook:v1$/, "").split(":");
    return { key: r.niche, userId: parts[0], workspaceId: parts[1] ?? null, updatedAt: r.updated_at ?? null };
  }).filter((b) => /^[0-9a-f-]{36}$/i.test(b.userId));
}

/**
 * Note on a due playbook that the refresh looked at it now, so it isn't looked at again for RECHECK_MS. Only
 * `data.checkedAt` changes: updated_at (the "Read" date screens show) stays, and a playbook rewritten since it
 * was listed is left alone. A new playbook carries no checkedAt. Best effort.
 */
export async function markChecked(svc: Supa, b: DuePlaybook, now: Date): Promise<void> {
  try {
    const { data, error } = await svc.from("niche_trends").select("data").eq("niche", b.key).maybeSingle();
    const current = (data as { data?: Record<string, unknown> } | null)?.data;
    if (error || !current || !b.updatedAt) return;
    await svc.from("niche_trends").update({ data: { ...current, checkedAt: now.toISOString() } }).eq("niche", b.key).eq("updated_at", b.updatedAt);
  } catch { /* looked at again on the next run */ }
}

/**
 * Whether the brand's tracked Instagram competitors posted since its playbook was written
 * (lib/backgroundAi/rule.ts competitorsChanged): null when that can't be told.
 */
export async function competitorsPostedSince(svc: Supa, b: { userId: string; workspaceId: string | null }, since: string | null): Promise<boolean | null> {
  if (!since) return null;
  const tracked = await listTracked<{ platform: string; handle: string }>(svc, b.userId, "platform, handle", { workspaceId: b.workspaceId }).catch(() => null);
  const handles = [...new Set((tracked ?? []).filter((t) => t.platform === "instagram").map((t) => handleOf(t.handle)))];
  if (!handles.length) return null;
  const { data, error } = await svc.from("ig_competitor_snapshots").select("handle, fetched_at, media").eq("user_id", b.userId).in("handle", handles);
  if (error) return null;
  return competitorsChanged(handles, (data ?? []) as { handle: string; fetched_at: string | null; media: unknown }[], since);
}

/** Playbooks read per page while looking for brands in use; pages per run. */
const DUE_PAGE = 100;
const DUE_PAGES = 10;

/**
 * The weekly refresh: start up to `limit` scans for brands whose playbook is over a week old, skipping brands
 * nobody has used lately, brands with "Automatic niche research" off, and brands where nothing new was posted
 * (lib/backgroundAi). Every playbook looked at is stamped, so the next pages (and the next runs, for
 * RECHECK_MS) reach the ones behind it. Scans a person starts never come here.
 */
export async function refreshDue(
  svc: Supa, now: Date, limit = 2, gate: Gate = openGate(svc, "niche_scan", now),
  opts: { pageSize?: number; pages?: number } = {},
): Promise<{ started: number; counts: RunCounts }> {
  const pageSize = opts.pageSize ?? DUE_PAGE;
  let started = 0;
  let skippedPlan = 0;
  for (let page = 0; page < (opts.pages ?? DUE_PAGES) && started < limit; page++) {
    // Always the first page: what this run looked at is stamped and drops out of the list.
    const due = await duePlaybooks(svc, now, pageSize);
    if (!due.length) break;
    await gate.prime(due.map((b) => ({ ownerId: b.userId, workspaceId: b.workspaceId })));
    for (const b of due) {
      if (started >= limit) break;
      const d = await gate.check({ ownerId: b.userId, workspaceId: b.workspaceId }, { resultAt: b.updatedAt, changed: () => competitorsPostedSince(svc, b, b.updatedAt) });
      // Nothing can run while SOCIA can't see which brands are in use; nothing is stamped, so they're looked at again next run.
      if (!d.run && d.reason === "unreadable") return { started, counts: await gate.finish({ started, skippedPlan, stopped: "unreadable" }) };
      // A workspace that can't be read is left exactly as it is (not stamped), so it is looked at again next run. One
      // that is paused, gone or not this user's is stamped checked like any other skip: its playbook's date is untouched.
      const look = await ctxLookup(svc, b.userId, b.workspaceId);
      if (look.unreadable) continue;
      await markChecked(svc, b, now);
      if (!d.run || !look.ctx) continue;
      // Free brands (no niche intelligence) are refreshed automatically once a month, not weekly (Noah, 2026-12-10:
      // no unnecessary automatic paid research on free accounts). Their first scan and a refresh they ask for are unchanged.
      if (!freeRefreshDue(await planSize(svc, b.userId), b.updatedAt, now)) { skippedPlan++; continue; }
      if (await startNicheScan(look.ctx, "cron", { force: true })) started++;
    }
    if (due.length < pageSize) break;
  }
  return { started, counts: await gate.finish({ started, skippedPlan }) };
}

/** A free (lite) brand's automatic refresh waits this long after its last research; paid brands stay weekly. */
export const FREE_REFRESH_MS = 28 * 86_400_000;

/** Whether the automatic refresh may run for a brand of this scan size. Unknown dates run, as before. Pure. */
export function freeRefreshDue(size: ScanSize, updatedAt: string | null, now: Date): boolean {
  if (size === "full") return true;
  const t = updatedAt ? Date.parse(updatedAt) : NaN;
  return !Number.isFinite(t) || now.getTime() - t >= FREE_REFRESH_MS;
}

/** Start the weekly refresh for a brand from the scheduled job. */
export async function refreshBrand(svc: Supa, b: { userId: string; workspaceId: string | null }): Promise<string | null> {
  const ctx = await ctxFor(svc, b.userId, b.workspaceId);
  return ctx ? startNicheScan(ctx, "cron", { force: true }) : null;
}

export type ScanView = {
  jobId: string | null; progress: ScanProgress | null; playbook: Playbook | null; playbookAt: string | null; niche: string | null;
  /**
   * Why the weekly refresh isn't running for this brand (lib/backgroundAi): its "Automatic niche research" switch,
   * read now, is off; or the last run found it not in use (cleared when someone opens it). null otherwise.
   */
  paused?: PauseState;
};

/**
 * What the card shows for the active brand: the latest scan's progress and
 * the stored playbook. A scan waiting for an invocation gets one here, so a
 * person watching the card keeps it moving.
 */
export async function readScan(ctx: Ctx, opts: { continueRun?: boolean } = {}): Promise<ScanView> {
  const svc = createServiceClient() ?? ctx.client;
  const [job, stored, note, switchOn] = await Promise.all([
    latestJob(svc, ctx.ownerId, ctx.workspace?.id ?? null), readStoredPlaybook(svc, nicheScopeId(ctx)),
    pauseFor(ctx, "niche_scan"), automaticAiOn(ctx).catch(() => null),
  ]);
  // For the card only (the owner's own view of their own row); a step runs only from a signed state (runSlice).
  const state = viewState(job?.result);
  if (job && opts.continueRun !== false && (job.status === "queued" || job.status === "running")) {
    const held = job.started_at && Date.now() - Date.parse(job.started_at) < LEASE_MS;
    if (!held && createServiceClient()) scheduleBackground("niche-scan step", () => runSlice(svc, job.id));
  }
  return {
    jobId: job?.id ?? null,
    progress: job ? progressView(state, job.status, state?.startedAt ?? job.created_at) : null,
    playbook: stored.playbook,
    playbookAt: stored.updatedAt,
    niche: state?.niche ?? stored.playbook?.niche ?? (await nicheNow(ctx).catch(() => null)),
    paused: pauseState(switchOn, note),
  };
}

/** The playbook as prompt text for the editor, ideas and plans; "" when there is none. */
export async function playbookText(client: Supa, scopeId: string): Promise<string> {
  const { playbook } = await readStoredPlaybook(client, scopeId);
  // With LIBRARY_READ on, each format says how long it has held up (lib/nicheScan/playbookHistory.ts). Off: as before.
  // With it on, the text also says how many studies saw frames inside the video and how many only the cover.
  return playbookPrompt(playbook, libraryReadOn() ? { ...historyForPrompt(playbook), evidence: true } : {});
}

/**
 * The playbook text for a brand known only by owner and workspace id: the
 * workspace's own playbook, else the default brand's (its key is the owner's
 * id alone). Read with the service role when there is one.
 */
export async function playbookTextFor(client: Supa, ownerId: string, workspaceId: string | null | undefined): Promise<string> {
  const db = createServiceClient() ?? client;
  if (workspaceId) {
    const scoped = await playbookText(db, `${ownerId}:${workspaceId}`).catch(() => "");
    if (scoped) return scoped;
  }
  return playbookText(db, ownerId).catch(() => "");
}
