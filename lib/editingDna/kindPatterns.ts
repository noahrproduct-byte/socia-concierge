// A brand's patterns by kind of video (brief section 18): "A single business
// should not be limited to one editing style." "If the system cannot reliably
// determine a content format, use the business-wide profile ... Do not invent
// format classifications." Pure.
//
// Nothing is classified here. A video's kind is whatever its row already
// holds (./formats.ts, ./store.ts), and the row says who put it there:
//   customer  the customer said this video is of this kind
//   observed  SOCIA's read grouped it there: a suggestion, which a later read
//             may change or withdraw (Noah, 2026-12-01: "Do not permanently
//             classify videos using unsupported assumptions")
// Each kind's result says how many of its videos are there on whose word, so
// a kind that rests only on SOCIA's grouping is never shown as the customer's.
//
// The rule:
//   - The videos are the same evidence as the brand's own patterns
//     (./patterns.ts measuredVideos): each file once, read, none excluded. A
//     video counts in the kind its counted row names, and in the brand as a
//     whole. A video with no kind counts in the brand as a whole only.
//   - Names that differ only in capitals or spacing are one kind, shown under
//     the name the customer used when the customer named any video of it.
//   - Each kind is aggregated by the same rule as the whole brand. A kind
//     with too few measured videos has no patterns of its own, and the brand
//     as a whole is what there is for it.
//   - Where a kind and the brand as a whole both have a usual value for a
//     measure and the two ranges do not meet, the kind is said to differ
//     there. That is the only comparison made.
// Nothing is stored, and nothing here reaches a cut.

import { patternsFrom, measuredVideos, type BrandPatterns, type MeasuredVideo } from "./patterns";
import type { DnaVideo } from "./types";

type Row = Parameters<typeof measuredVideos>[0][number] & Pick<DnaVideo, "format" | "formatBasis">;

export const kindKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, " ");

export const KIND_NOTES = {
  suggested: "Every video of this kind was put there by SOCIA's read, not by you. The grouping is a suggestion.",
  mixed: (mine: number, all: number) => `${mine} of the ${all} videos of this kind were put there by you; SOCIA's read grouped the others, as a suggestion.`,
  tooFew: "Too few videos of this kind were measured to say what they have in common. The brand as a whole is what there is for it.",
  noKind: (n: number) => `${n} ${n === 1 ? "video has" : "videos have"} no kind and ${n === 1 ? "is" : "are"} counted only in the brand as a whole.`,
  noKinds: "No video has a kind, so there is nothing to tell apart by kind.",
} as const;

export type KindPatterns = BrandPatterns & {
  kind: string;
  /** How many of the kind's counted videos the customer put there, and how many SOCIA's read grouped there. */
  byCustomer: number;
  bySocia: number;
  /** The measures (style paths) where this kind's usual range does not meet the brand's. */
  differs: string[];
};

export type PatternsByKind = { all: BrandPatterns; kinds: KindPatterns[]; notes: string[] };

/** The brand's patterns as a whole and for each kind of video its rows name. Pure; never throws. */
export function patternsByKind(rows: Row[]): PatternsByKind {
  const videos = measuredVideos(rows);
  const all = patternsFrom(videos);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const groups = new Map<string, { names: { name: string; customer: boolean }[]; videos: MeasuredVideo[]; byCustomer: number }>();
  let unkinded = 0;
  for (const v of videos) {
    const row = byId.get(v.id);
    const name = row?.format?.trim();
    if (!row || !name || row.formatBasis === "unknown") { unkinded += 1; continue; }
    const g = groups.get(kindKey(name)) ?? { names: [], videos: [], byCustomer: 0 };
    const customer = row.formatBasis === "customer";
    g.names.push({ name, customer });
    g.videos.push(v);
    if (customer) g.byCustomer += 1;
    groups.set(kindKey(name), g);
  }
  const usualAt = new Map(all.patterns.filter((p) => p.usual).map((p) => [p.path, p.range]));
  const kinds: KindPatterns[] = Array.from(groups.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, g]) => {
    const found = patternsFrom(g.videos);
    const bySocia = g.videos.length - g.byCustomer;
    const notes = [...found.notes];
    if (!found.patterns.length) notes.unshift(KIND_NOTES.tooFew);
    if (g.byCustomer === 0) notes.unshift(KIND_NOTES.suggested);
    else if (bySocia > 0) notes.unshift(KIND_NOTES.mixed(g.byCustomer, g.videos.length));
    return {
      ...found, notes,
      // The customer's own spelling when they named any video of this kind; else the first name met.
      kind: (g.names.find((n) => n.customer) ?? g.names[0]).name,
      byCustomer: g.byCustomer, bySocia,
      differs: found.patterns.filter((p) => { const whole = usualAt.get(p.path); return p.usual && whole != null && (p.range.max < whole.min || p.range.min > whole.max); }).map((p) => p.path),
    };
  });
  const notes: string[] = [];
  if (!kinds.length && videos.length) notes.push(KIND_NOTES.noKinds);
  else if (unkinded) notes.push(KIND_NOTES.noKind(unkinded));
  return { all, kinds, notes };
}
