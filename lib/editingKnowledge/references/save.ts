// The one writer of Library 3's reference videos from data SOCIA already holds
// (Phase 5, item 5a). Server only. Every row goes through store.ts
// saveReference, so it is validated twice (zod, then the database's checks),
// belongs to the one brand of the context it is given, and a Reel already in
// the brand's library is returned as it is, never analysed or written twice.
//
// Three sources write here (docs/editing-knowledge/README.md, "Competitive
// library", is the one explanation): the niche scan (source "competitor"),
// the trend watch (source "discover") and "make a video like this" (source
// "user_selected"). For each:
//   - only for an account the editing knowledge switch is on for
//     (flag.ts editingKnowledgeFor, the check a cut makes, read at the moment
//     of the write); off, nothing is written or removed and no table is read;
//   - retention (RETENTION): a scan's references replace the last scan's
//     (after the scan's patterns are saved); a trend watch run's replace the
//     last run's; a started Reel is kept for 30 days and at most the newest
//     10: every write with the switch on removes the brand's started Reels
//     past that, and the niche scan's scheduled job removes those older than
//     30 days for every brand whatever the switch says
//     (sweepOldStartedReferences). One row per Reel per brand: a Reel a second
//     source meets is the row the first one wrote, under that one's rule;
//   - every database call is raced against one deadline, so the whole thing
//     returns by it whatever the database does. A call that answers late is
//     ignored, never awaited.
// Best effort: nothing here throws, and a failure only means fewer references
// (each result counts what was written, failed and skipped).

import { editingKnowledgeFor } from "../flag";
import { removeReference, saveReference, type BrandCtx } from "../store";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import type { Watch } from "@/lib/trendWatch";
import type { ReferenceInput } from "../types";
import { reelLink, referenceFromSource, referenceFromWatch, referenceFromWatched } from "./map";

/**
 * How many saves run at once, and the one budget for all of a scan's reference work (the switch, the owner check,
 * the saves and the removal of the last scan's). The scan's write step is given 70 s (lib/nicheScan/plan.ts
 * STEP_MS.write) for this, a model call and its own writes; 15 s of it is the most this can take.
 */
export const SCAN_REFERENCES = { parallel: 4, budgetMs: 15_000 } as const;

export const LATE = Symbol("late");
export type Deadline = { at: number; clock: () => number };
export const deadlineIn = (ms: number, clock: () => number = Date.now): Deadline => ({ at: clock() + ms, clock });
const left = (d: Deadline) => d.at - d.clock();

/** `p`, or LATE when it has not answered by the deadline. A late answer, or a late failure, is dropped. */
export async function beforeDeadline<T>(p: Promise<T>, d: Deadline): Promise<T | typeof LATE> {
  p.catch(() => undefined);
  const ms = left(d);
  if (ms <= 0) return LATE;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof LATE>((resolve) => { timer = setTimeout(() => resolve(LATE), ms); });
  try {
    return await Promise.race([p, late]);
  } finally {
    clearTimeout(timer);
  }
}

export type SavedReferences = {
  /** The brand's reference id for each content link that was saved or already held. */
  ids: Map<string, string>;
  created: number;
  existing: number;
  failed: number;
  /** Not tried or not answered in time, or the context has no brand. */
  skipped: number;
};
const none = (skipped: number): SavedReferences => ({ ids: new Map(), created: 0, existing: 0, failed: 0, skipped });

/**
 * Saves references for one brand, by the deadline. `ctx` is the brand's context (owner and workspace from the job or
 * the request, never from a request body); a context without a workspace, or whose workspace is not the owner's,
 * saves nothing. (A job writes with the service role, which the database's workspace guard lets through.) Never throws.
 */
export async function saveReferences(ctx: BrandCtx, inputs: ReferenceInput[], reason: string, deadline: Deadline = deadlineIn(SCAN_REFERENCES.budgetMs)): Promise<SavedReferences> {
  if (!ctx.workspace?.id || !ctx.ownerId) return none(inputs.length);
  const ws = ctx.workspace.id;
  try {
    const owned = await beforeDeadline(Promise.resolve(ctx.client.from("workspaces").select("id").eq("id", ws).eq("owner_id", ctx.ownerId).maybeSingle()), deadline);
    if (owned === LATE || (owned as { error?: unknown }).error || !(owned as { data?: unknown }).data) return none(inputs.length);
  } catch {
    return none(inputs.length);
  }
  const out = none(0);
  // One link once: the first input for a link is the one written.
  const queue = Array.from(new Map(inputs.map((r) => [r.contentUrl, r])).values());
  out.skipped += inputs.length - queue.length;
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      if (left(deadline) <= 0) { out.skipped += queue.length - next; next = queue.length; return; }
      const r = queue[next++];
      try {
        const res = await beforeDeadline(saveReference(ctx, r, reason), deadline);
        if (res === LATE) { out.skipped++; continue; }
        if (!res.ok) { out.failed++; continue; }
        out.ids.set(r.contentUrl, res.data.id);
        if (res.data.created) out.created++; else out.existing++;
      } catch {
        out.failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(SCAN_REFERENCES.parallel, queue.length) }, worker)).catch(() => undefined);
  return out;
}

export type ScanReferences = SavedReferences & {
  /** Whether the editing knowledge switch was on for the brand's account (read now). Off: nothing was written. */
  on: boolean;
  /** This scan's reference links: the ones a removal of the last scan's references keeps. */
  keep: string[];
};

type ScanOpts = { deadline?: Deadline; access?: () => Promise<boolean> };

/**
 * The switch for this brand, as a cut reads it: the master setting and the account list, read with `svc` (the
 * service role; the brand's own client when not given, as a job's is). Off when it can't be read.
 */
export const switchedOn = (ctx: BrandCtx, svc: unknown = ctx.client): Promise<boolean> =>
  editingKnowledgeFor(svc, { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null }).then((a) => a.on, () => false);

/**
 * A niche scan's studied Reels as the brand's references, only when the editing knowledge switch is on for its
 * account. Returns the reference id of each Reel's link (the patterns name them). Never throws.
 */
export async function saveScanReferences(ctx: BrandCtx, watched: WatchedReel[], niche: string | null, now: Date, opts: ScanOpts = {}): Promise<ScanReferences> {
  const deadline = opts.deadline ?? deadlineIn(SCAN_REFERENCES.budgetMs);
  try {
    const on = await beforeDeadline((opts.access ?? (() => switchedOn(ctx)))(), deadline);
    if (on !== true) return { ...none(watched.length), on: false, keep: [] };
    const pairs = watched.map((r) => [r.url, referenceFromWatched(r, { niche, now })] as const);
    const inputs = pairs.map(([, ref]) => ref).filter((r): r is ReferenceInput => r !== null);
    const res = await saveReferences(ctx, inputs, "Niche scan: a public Reel the scan studied", deadline);
    // The ids by the scan's own link, so a pattern can name each Reel it was counted from.
    const byWatched = new Map<string, string>();
    for (const [url, ref] of pairs) {
      const id = ref ? res.ids.get(ref.contentUrl) : undefined;
      if (id) byWatched.set(url, id);
    }
    return { ...res, ids: byWatched, on: true, keep: inputs.map((r) => r.contentUrl) };
  } catch {
    return { ...none(watched.length), on: false, keep: [] };
  }
}

export type RemovedReferences = { removed: number; failed: number; left: number };

/**
 * How long each source's references are kept (the one statement of it is the README's "Competitive library").
 *   competitor     until the brand's next scan with the switch on replaces them;
 *   discover       until the brand's next trend watch run with the switch on replaces them;
 *   user_selected  at most `startedDays` days from when it was saved, and only the newest `startedKeep`.
 */
export const RETENTION = { startedDays: 30, startedKeep: 10 } as const;

type Rule =
  /** Every reference of this source not in `keep` goes. */
  | { source: "competitor" | "discover"; keep: string[] }
  /** Started Reels: those older than RETENTION.startedDays, and those past the newest RETENTION.startedKeep, unless in `keep`. */
  | { source: "user_selected"; keep: string[]; now: Date };

/** Which of a brand's rows of one source a rule removes. Pure. */
export function staleOf(rows: { id: string; content_url: string; discovered_at?: string | null }[], rule: Rule): { id: string; content_url: string }[] {
  const kept = new Set(rule.keep);
  if (rule.source !== "user_selected") return rows.filter((r) => !kept.has(r.content_url));
  const cut = rule.now.getTime() - RETENTION.startedDays * 86_400_000;
  const at = (r: { discovered_at?: string | null }) => { const t = Date.parse(r.discovered_at ?? ""); return Number.isFinite(t) ? t : 0; };
  const newest = [...rows].sort((a, b) => at(b) - at(a));
  return newest.filter((r, i) => !kept.has(r.content_url) && (i >= RETENTION.startedKeep || at(r) < cut));
}

/**
 * Removes the brand's references of one source that its rule says are stale, by the deadline, through the store's
 * removal (the history records each). What the deadline leaves is removed by the next write. Only this brand's rows
 * of this source are read (owner and workspace from the context, never from a request). Never throws.
 */
export async function removeStaleReferences(ctx: BrandCtx, rule: Rule, deadline: Deadline = deadlineIn(SCAN_REFERENCES.budgetMs)): Promise<RemovedReferences> {
  const out: RemovedReferences = { removed: 0, failed: 0, left: 0 };
  if (!ctx.workspace?.id || !ctx.ownerId) return out;
  try {
    const rows = await beforeDeadline(Promise.resolve(ctx.client.from("reference_videos").select("id, content_url, discovered_at")
      .eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace.id).eq("source", rule.source)), deadline);
    if (rows === LATE || (rows as { error?: unknown }).error) return out;
    const stale = staleOf(((rows as { data?: unknown }).data ?? []) as { id: string; content_url: string; discovered_at?: string | null }[], rule);
    for (const [i, r] of stale.entries()) {
      if (left(deadline) <= 0) { out.left = stale.length - i; break; }
      const res = await beforeDeadline(removeReference(ctx, r.id), deadline);
      if (res === LATE) { out.left = stale.length - i; break; }
      if (res.ok) out.removed++; else out.failed++;
    }
  } catch {
    // Best effort: what was not removed is removed by the next write.
  }
  return out;
}

/**
 * Removes the brand's earlier scan references (source "competitor") whose link is not in `keep`. The niche scan
 * calls this only when the switch was on for this scan and its new patterns were saved, so no saved pattern names a
 * removed reference. Never throws.
 */
export async function removeStaleScanReferences(ctx: BrandCtx, keep: string[], deadline: Deadline = deadlineIn(SCAN_REFERENCES.budgetMs)): Promise<RemovedReferences> {
  return removeStaleReferences(ctx, { source: "competitor", keep }, deadline);
}

/** The started Reels (source "user_selected") past their time: every write with the switch on calls this. Never throws. */
export function removeOldStartedReferences(ctx: BrandCtx, now: Date, deadline: Deadline = deadlineIn(SCAN_REFERENCES.budgetMs), keep: string[] = []): Promise<RemovedReferences> {
  return removeStaleReferences(ctx, { source: "user_selected", keep, now }, deadline);
}

/**
 * Started Reels (source "user_selected") older than RETENTION.startedDays, across every brand, whatever the switch
 * says now: the niche scan's scheduled job calls this (lib/nicheScan/run.ts closeStale, at most once an hour in a
 * server process), so a started Reel does not outlive its 30 days because nothing was written for its brand since.
 * Each through the store's removal for its own brand (the history records each). At most `max` a call; the rest go
 * the next time. Never throws.
 */
export async function sweepOldStartedReferences(svc: BrandCtx["client"], now: Date, max = 100): Promise<RemovedReferences> {
  const out: RemovedReferences = { removed: 0, failed: 0, left: 0 };
  try {
    const cut = new Date(now.getTime() - RETENTION.startedDays * 86_400_000).toISOString();
    const { data, error } = await svc.from("reference_videos").select("id, user_id, workspace_id")
      .eq("source", "user_selected").lt("discovered_at", cut).limit(max);
    if (error) return out;
    for (const r of (data ?? []) as { id: string; user_id: string; workspace_id: string }[]) {
      const res = await removeReference({ client: svc, ownerId: r.user_id, workspace: { id: r.workspace_id } }, r.id).catch(() => null);
      if (res?.ok) out.removed++; else out.failed++;
    }
  } catch {
    // The next call tries again.
  }
  return out;
}

// ---------------------------------------------------------------------------
// The trend watch and "make a video like this"
// ---------------------------------------------------------------------------

/** The most references one trend watch run writes for a brand, and the one budget for all of its reference work. */
export const WATCH_REFERENCES = { max: 20, budgetMs: 10_000 } as const;
/** The one budget for a started Reel's reference work (after the brief's answer has been sent). */
export const STARTED_REFERENCES = { budgetMs: 10_000 } as const;

export type SourceReferences = SavedReferences & {
  on: boolean;
  removed: number;
  /** Why nothing was written, when nothing was: the switch is off, nothing to write, or the work failed. */
  reason?: "off" | "none" | "failed";
};
const offResult = (skipped: number, reason: SourceReferences["reason"]): SourceReferences => ({ ...none(skipped), on: false, removed: 0, reason });

type SourceOpts = { deadline?: Deadline; access?: () => Promise<boolean>; svc?: unknown };

/**
 * A trend watch run's watched Reels as the brand's references (source "discover"), only when the switch is on for
 * its account; then the brand's earlier trend watch references not in this run are removed, and its started Reels
 * past their time. `load` gives the run's finished watches by Reel code, in the brand's ranking order, and is asked
 * only when the switch is on (off, no table is read). Only readings that already exist: nothing is watched or paid
 * for here. Never throws.
 */
export async function saveWatchReferences(ctx: BrandCtx, load: () => Promise<Map<string, Watch>>, niche: string | null, now: Date, opts: SourceOpts = {}): Promise<SourceReferences> {
  const deadline = opts.deadline ?? deadlineIn(WATCH_REFERENCES.budgetMs);
  try {
    const on = await beforeDeadline(Promise.resolve().then(opts.access ?? (() => switchedOn(ctx, opts.svc))).catch(() => false), deadline);
    if (on !== true) return offResult(0, "off");
    const watches = await beforeDeadline(load(), deadline);
    if (watches === LATE) return { ...offResult(0, "failed"), on: true };
    const inputs = Array.from(watches.entries()).slice(0, WATCH_REFERENCES.max)
      .map(([reelKey, watch]) => referenceFromWatch({ reelKey, handle: null, watch, watchedAt: null }, { niche, now }))
      .filter((r): r is ReferenceInput => r !== null);
    const res = await saveReferences(ctx, inputs, "Trend watch: a public Reel SOCIA watched for this brand's niche", deadline);
    // Replaced only when this run's references were all written or were already there: a run whose saves failed
    // leaves the last run's in place, so a failure never empties the brand's references.
    let removed = 0;
    if (res.failed === 0 && res.skipped === 0) removed = (await removeStaleReferences(ctx, { source: "discover", keep: inputs.map((r) => r.contentUrl) }, deadline)).removed;
    removed += (await removeOldStartedReferences(ctx, now, deadline)).removed;
    return { ...res, on: true, removed, ...(inputs.length ? {} : { reason: "none" as const }) };
  } catch {
    return offResult(0, "failed");
  }
}

/**
 * The public Reel a person started "make a video like this" from (its Instagram short code, from the brief) as the
 * brand's reference (source "user_selected"), only when the switch is on for its account; then the brand's started
 * Reels past their time are removed (this one kept). Only its link is known here. Never throws.
 */
export async function saveStartedReference(ctx: BrandCtx, code: string | null | undefined, now: Date, opts: SourceOpts = {}): Promise<SourceReferences> {
  const deadline = opts.deadline ?? deadlineIn(STARTED_REFERENCES.budgetMs);
  try {
    if (!code || !/^[A-Za-z0-9_-]{5,40}$/.test(code)) return offResult(0, "none");
    const on = await beforeDeadline(Promise.resolve().then(opts.access ?? (() => switchedOn(ctx, opts.svc))).catch(() => false), deadline);
    if (on !== true) return offResult(1, "off");
    const ref = referenceFromSource({ link: reelLink(code), views: null, multiplier: null }, { now });
    if (!ref) return { ...offResult(1, "none"), on: true };
    const res = await saveReferences(ctx, [ref], "Make a video like this: the public Reel the person started from", deadline);
    const removed = (await removeOldStartedReferences(ctx, now, deadline, [ref.contentUrl])).removed;
    return { ...res, on: true, removed };
  } catch {
    return offResult(1, "failed");
  }
}
