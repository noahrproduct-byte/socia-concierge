// The kind of each of a brand's videos, as far as SOCIA's read of its Reels
// supports one. Nothing is classified here, and no kind is invented (brief
// section 18: "Do not invent format classifications"; Noah, 2026-12-01: "Do not
// permanently classify videos using unsupported assumptions").
//
// Two different things are kept apart:
//   - Which kinds of video a brand makes. SOCIA's read proposes them
//     (brand_detail.growth.understanding.visual.formats); the person keeps,
//     renames or drops them in Settings (brand_detail.formats). What they kept
//     is theirs.
//   - Which kind ONE video is. Only SOCIA's read says that, by listing the ids
//     of the Reels it put in each kind. The person confirming that a kind
//     exists has not confirmed that a given video belongs to it.
// So every kind this file gives a video is "observed": SOCIA's grouping, a
// suggestion that a later read may change or withdraw. A video's kind is the
// customer's only when the customer set it on that video (lib/editingDna/
// store.ts), which this file never does.
//
// Confirmed kinds come first: once the person has kept a list of kinds, a kind
// they did not keep (dropped, or renamed so the name no longer matches) is not
// put on any video. Those videos have no known kind until the person or a new
// read gives them one. An empty kept list reads as "not looked at yet": the
// screen saves only the kinds that were kept (components/brand/BrandRead.tsx),
// so "kept none" and "never looked" are stored the same way, and the screen
// itself shows the read's kinds again in both cases. Pure.

import type { VisualFormat } from "@/lib/intel/reelReadCore";

export type ObservedFormat = { format: string; basis: "observed" };

const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Media id -> the kind SOCIA's read put it in. `read` is SOCIA's grouping;
 * `kept` is the kinds the person confirmed (names only). With kinds kept, only
 * those are used, under the name the person gave them. A video the read listed
 * under two kinds takes the first one that may be used.
 */
export function formatsByVideo(read: Pick<VisualFormat, "name" | "ids">[] | null | undefined, kept: { name: string }[] | null | undefined): Map<string, ObservedFormat> {
  const confirmed = new Map((kept ?? []).filter((k) => k.name?.trim()).map((k) => [key(k.name), k.name.trim()]));
  const reviewed = confirmed.size > 0;
  const out = new Map<string, ObservedFormat>();
  for (const f of read ?? []) {
    const name = f.name?.trim();
    if (!name) continue;
    const keptName = confirmed.get(key(name));
    if (reviewed && !keptName) continue;
    for (const id of f.ids ?? []) if (!out.has(id)) out.set(id, { format: keptName ?? name, basis: "observed" });
  }
  return out;
}

/** The names alone, for the sample (lib/editingDna/candidates.ts CandidateMarks.formats). Pure. */
export const formatNames = (m: ReadonlyMap<string, { format: string }>): Map<string, string> => new Map(Array.from(m, ([id, f]) => [id, f.format]));
