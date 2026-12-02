// The kind of each of a brand's videos, for the sample and the evidence, from
// what the brand read already holds (lib/intel/reelRead.ts, components/brand/
// BrandRead.tsx). Nothing is classified here, and no kind is invented (brief
// section 18: "Do not invent format classifications"):
//   - SOCIA's read of the account's Reels groups the ones it watched into
//     kinds, each with the ids of its Reels (brand_detail.growth.understanding
//     .visual.formats).
//   - The person keeps, renames or drops those kinds in Settings; what they
//     kept is brand_detail.formats.
// A video's kind is "customer" when the person kept a kind of that name,
// "observed" when only SOCIA's read names it, and unknown for every video the
// read did not watch. Pure.

import type { VisualFormat } from "@/lib/intel/reelReadCore";

export type KnownFormat = { format: string; basis: "customer" | "observed" };

const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Media id -> its kind. `read` is SOCIA's own grouping; `kept` is what the
 * person confirmed (names only matter). A video listed under two kinds takes
 * the first one the person kept, else the first the read named.
 */
export function formatsByVideo(read: Pick<VisualFormat, "name" | "ids">[] | null | undefined, kept: { name: string }[] | null | undefined): Map<string, KnownFormat> {
  const confirmed = new Map((kept ?? []).filter((k) => k.name?.trim()).map((k) => [key(k.name), k.name.trim()]));
  const out = new Map<string, KnownFormat>();
  for (const f of read ?? []) {
    const name = f.name?.trim();
    if (!name) continue;
    const keptName = confirmed.get(key(name));
    for (const id of f.ids ?? []) {
      const had = out.get(id);
      if (!had) out.set(id, keptName ? { format: keptName, basis: "customer" } : { format: name, basis: "observed" });
      else if (had.basis === "observed" && keptName) out.set(id, { format: keptName, basis: "customer" });
    }
  }
  return out;
}

/** The names alone, for the sample (lib/editingDna/candidates.ts CandidateMarks.formats). Pure. */
export const formatNames = (m: ReadonlyMap<string, KnownFormat>): Map<string, string> => new Map(Array.from(m, ([id, f]) => [id, f.format]));
