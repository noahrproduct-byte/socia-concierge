// The one writer of Library 3's reference videos from data SOCIA already holds
// (Phase 5, item 5a). Server only. Every row goes through store.ts
// saveReference, so it is validated twice (zod, then the database's checks),
// belongs to the one brand of the context it is given, and a Reel already in
// the brand's library is returned as it is, never analysed or written twice.
// Best effort: nothing here throws, and a failure only means fewer references.

import { saveReference, type BrandCtx } from "../store";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import type { ReferenceInput } from "../types";
import { referenceFromWatched } from "./map";

/** How many saves run at once, and how long the writer may take in all before it stops starting new ones. */
export const SAVE_REFERENCES = { parallel: 4, maxMs: 30_000 } as const;

export type SavedReferences = {
  /** The brand's reference id for each content link that was saved or already held. */
  ids: Map<string, string>;
  created: number;
  existing: number;
  failed: number;
  /** Not tried: the writer ran out of time, or the context has no brand. */
  skipped: number;
};

/**
 * Saves references for one brand. `ctx` is the brand's context (owner and workspace from the job or the request,
 * never from a request body); a context without a workspace saves nothing. Never throws.
 */
export async function saveReferences(ctx: BrandCtx, inputs: ReferenceInput[], reason: string, opts: { maxMs?: number; now?: () => number } = {}): Promise<SavedReferences> {
  const out: SavedReferences = { ids: new Map(), created: 0, existing: 0, failed: 0, skipped: 0 };
  if (!ctx.workspace?.id || !ctx.ownerId) { out.skipped = inputs.length; return out; }
  // A job writes with the service role, which the database's workspace guard lets through, so the brand is checked
  // here: the workspace must be the owner's. One that is not, or that cannot be read, gets nothing.
  try {
    const { data, error } = await ctx.client.from("workspaces").select("id").eq("id", ctx.workspace.id).eq("owner_id", ctx.ownerId).maybeSingle();
    if (error || !data) { out.skipped = inputs.length; return out; }
  } catch {
    out.skipped = inputs.length;
    return out;
  }
  const clock = opts.now ?? Date.now;
  const until = clock() + (opts.maxMs ?? SAVE_REFERENCES.maxMs);
  // One link once: the first input for a link is the one written.
  const queue = Array.from(new Map(inputs.map((r) => [r.contentUrl, r])).values());
  out.skipped += inputs.length - queue.length;
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      if (clock() > until) { out.skipped += queue.length - next; next = queue.length; return; }
      const r = queue[next++];
      try {
        const res = await saveReference(ctx, r, reason);
        if (!res.ok) { out.failed++; continue; }
        out.ids.set(r.contentUrl, res.data.id);
        if (res.data.created) out.created++; else out.existing++;
      } catch {
        out.failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(SAVE_REFERENCES.parallel, queue.length) }, worker)).catch(() => undefined);
  return out;
}

/**
 * A niche scan's studied Reels as the brand's references. Returns the reference id of each Reel's link (the
 * patterns name them). The niche scan calls this where it saves its patterns (lib/nicheScan/run.ts). Never throws.
 */
export async function saveScanReferences(ctx: BrandCtx, watched: WatchedReel[], niche: string | null, now: Date, opts: { maxMs?: number } = {}): Promise<SavedReferences> {
  try {
    const pairs = watched.map((r) => [r.url, referenceFromWatched(r, { niche, now })] as const);
    const inputs = pairs.map(([, ref]) => ref).filter((r): r is ReferenceInput => r !== null);
    const res = await saveReferences(ctx, inputs, "Niche scan: a public Reel the scan studied", opts);
    // The ids by the scan's own link, so a pattern can name each Reel it was counted from.
    const byWatched = new Map<string, string>();
    for (const [url, ref] of pairs) {
      const id = ref ? res.ids.get(ref.contentUrl) : undefined;
      if (id) byWatched.set(url, id);
    }
    return { ...res, ids: byWatched };
  } catch {
    return { ids: new Map(), created: 0, existing: 0, failed: watched.length, skipped: 0 };
  }
}
