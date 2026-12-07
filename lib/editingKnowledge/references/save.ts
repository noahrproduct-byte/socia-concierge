// The one writer of Library 3's reference videos from data SOCIA already holds
// (Phase 5, item 5a). Server only. Every row goes through store.ts
// saveReference, so it is validated twice (zod, then the database's checks),
// belongs to the one brand of the context it is given, and a Reel already in
// the brand's library is returned as it is, never analysed or written twice.
//
// For the niche scan (docs/editing-knowledge/README.md, "Competitive library"):
//   - only for an account the editing knowledge switch is on for
//     (flag.ts editingKnowledgeFor, the check a cut makes, read at the moment
//     of use); off, nothing is written or removed;
//   - a scan's references replace the last scan's: after the scan's patterns
//     are saved, the brand's earlier scan references (source "competitor")
//     that are not in this scan are removed;
//   - every database call is raced against one deadline (SCAN_REFERENCES), so
//     the whole thing returns by it whatever the database does. A call that
//     answers late is ignored, never awaited.
// Best effort: nothing here throws, and a failure only means fewer references.

import { editingKnowledgeFor } from "../flag";
import { removeReference, saveReference, type BrandCtx } from "../store";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import type { ReferenceInput } from "../types";
import { referenceFromWatched } from "./map";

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

/** The switch for this brand, as a cut reads it: the master setting and the account list. Off when it can't be read. */
const switchedOn = (ctx: BrandCtx): Promise<boolean> =>
  editingKnowledgeFor(ctx.client, { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null }).then((a) => a.on, () => false);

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
 * Removes the brand's earlier scan references (source "competitor") whose link is not in `keep`, by the deadline,
 * through the store's removal (the history records each). What the deadline leaves is removed by the next scan.
 * The niche scan calls this only when the switch was on for this scan and its new patterns were saved, so no saved
 * pattern names a removed reference. Never throws.
 */
export async function removeStaleScanReferences(ctx: BrandCtx, keep: string[], deadline: Deadline = deadlineIn(SCAN_REFERENCES.budgetMs)): Promise<RemovedReferences> {
  const out: RemovedReferences = { removed: 0, failed: 0, left: 0 };
  if (!ctx.workspace?.id || !ctx.ownerId) return out;
  try {
    const rows = await beforeDeadline(Promise.resolve(ctx.client.from("reference_videos").select("id, content_url")
      .eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace.id).eq("source", "competitor")), deadline);
    if (rows === LATE || (rows as { error?: unknown }).error) return out;
    const kept = new Set(keep);
    const stale = (((rows as { data?: unknown }).data ?? []) as { id: string; content_url: string }[]).filter((r) => !kept.has(r.content_url));
    for (const [i, r] of stale.entries()) {
      if (left(deadline) <= 0) { out.left = stale.length - i; break; }
      const res = await beforeDeadline(removeReference(ctx, r.id), deadline);
      if (res === LATE) { out.left = stale.length - i; break; }
      if (res.ok) out.removed++; else out.failed++;
    }
  } catch {
    // Best effort: what was not removed is removed by the next scan.
  }
  return out;
}
