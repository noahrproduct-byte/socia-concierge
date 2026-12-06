// The one rule by which what a model saw in a brand's videos is counted across
// them (Phase 3): shared by the text on screen (./textPatterns.ts) and by the
// composition, editing techniques and colour (./visualPatterns.ts), so the two
// cannot drift apart. Pure. The rule in words is in ./textPatterns.ts, under
// "The count, for one property of one kind of text".
//
// Each video comes here with ONE value for a property, or "more than one" where
// it has two or more level ones; how a video comes to that value is each
// caller's own. From those:
//   - N is the videos that share the most common single value. "More than one"
//     is never in N and never the usual value.
//   - For a colour, sharing means being within COLOR_NEAR of EACH OTHER on each
//     of red, green and blue (never near a centre, never chained).
//   - Ties: the values' own order (alphabetical); between colour groups of the
//     same size, the least red at the group's lowest, then green, then blue.
//     That order says nothing about the values.
//   - The usual value: at least PATTERN_RULE.usualShare of the videos in N.

import { PATTERN_RULE } from "./patterns";

/** Two or more values level for a video: no single value, and never picked between. */
export const MORE_THAN_ONE = "more_than_one";
/** Colours are counted together when each channel (0 to 255) of every one is within this of every other. */
export const COLOR_NEAR = 32;

export const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** One video's value for one property. */
export type Had = { id: string; publishedAt: string | null; value: string };

/** The videos that share the most common single value, and that value. Ties: the first value in order. */
export function mostCommon(had: Had[]): { ids: Set<string>; value: string } | null {
  const by = new Map<string, string[]>();
  for (const x of had) if (x.value !== MORE_THAN_ONE) { const l = by.get(x.value); if (l) l.push(x.id); else by.set(x.value, [x.id]); }
  let best: { ids: Set<string>; value: string } | null = null;
  for (const value of Array.from(by.keys()).sort()) { const ids = by.get(value)!; if (!best || ids.length > best.ids.size) best = { ids: new Set(ids), value }; }
  return best;
}

/**
 * The largest group of videos whose colours are all within COLOR_NEAR of each other on every channel, and the most
 * common colour in it. Every box of that size whose lowest corner is made of channel values that were read is
 * tried, in order of its lowest red, then green, then blue, and the first of the largest is kept (that order only
 * makes the answer the same every time). A channel has at most 256 values whatever the number of videos, and each
 * video is passed over once for each lowest red, so the work grows in step with the videos and not with their cube.
 * Values must be colours written as "#rrggbb" in lower case.
 */
export function largestColorGroup(had: Had[]): { ids: Set<string>; value: string } | null {
  const colored = had.filter((x) => x.value !== MORE_THAN_ONE).map((x) => ({ id: x.id, value: x.value, c: rgb(x.value) }));
  if (!colored.length) return null;
  const axis = (i: number) => Array.from(new Set(colored.map((x) => x.c[i]))).sort((a, b) => a - b);
  const [rs, gs, bs] = [axis(0), axis(1), axis(2)];
  const n = COLOR_NEAR;
  let best = { count: 0, r: 0, g: 0, b: 0 };
  const blues = new Int32Array(257);
  for (const r of rs) {
    // The videos whose red is in reach of this lowest red, by their green.
    const slab = colored.filter((x) => x.c[0] >= r && x.c[0] <= r + n).sort((p, q) => p.c[1] - q.c[1]);
    if (slab.length <= best.count) continue;
    blues.fill(0);
    let [from, to] = [0, 0];
    for (const g of gs) {
      // Slide the reach in green: take in what has come into it, let go of what has left it.
      while (to < slab.length && slab[to].c[1] <= g + n) blues[slab[to++].c[2] + 1]++;
      while (from < to && slab[from].c[1] < g) blues[slab[from++].c[2] + 1]--;
      if (to - from <= best.count) continue;
      // How many of those have a blue at or below each value, then the count in each reach of blue.
      const upTo = new Int32Array(257);
      for (let v = 0; v < 256; v++) upTo[v + 1] = upTo[v] + blues[v + 1];
      for (const b of bs) {
        const count = upTo[Math.min(255, b + n) + 1] - upTo[b];
        if (count > best.count) best = { count, r, g, b };
      }
    }
  }
  const inside = colored.filter((x) => x.c[0] >= best.r && x.c[0] <= best.r + n && x.c[1] >= best.g && x.c[1] <= best.g + n && x.c[2] >= best.b && x.c[2] <= best.b + n);
  const named = mostCommon(inside.map((x) => ({ id: x.id, publishedAt: null, value: x.value })))!;
  return { ids: new Set(inside.map((x) => x.id)), value: named.value };
}

export type Count = {
  /** The shared value (for a colour, the most common colour of the group); null when no video has a single value. */
  group: { ids: Set<string>; value: string } | null;
  agreeing: Had[];
  differing: Had[];
  share: number;
  usual: boolean;
  /** Every value as it was read and how many videos have it, most first. Colours are never added together here. */
  counts: { value: string; videos: number }[];
  /** For a colour, the colours of the group, as read; for anything else, the one shared value. */
  inGroup: { value: string; videos: number }[];
  /** Among the newest third of the videos with a known date, how many agree; null when fewer than three have a date. */
  recent: { seen: number; of: number } | null;
};

/** The count for one property across the videos that have a value for it (`had`, at least one). */
export function countOf(had: Had[], color: boolean): Count {
  const group = color ? largestColorGroup(had) : mostCommon(had);
  const agreeing = group ? had.filter((x) => group.ids.has(x.id)) : [];
  const inN = new Set(agreeing);
  const differing = had.filter((x) => !inN.has(x));
  const share = had.length ? agreeing.length / had.length : 0;
  const usual = share >= PATTERN_RULE.usualShare;
  // The counts as they were read, value by value: colours are never added together here.
  const tally = new Map<string, number>();
  for (const x of had) tally.set(x.value, (tally.get(x.value) ?? 0) + 1);
  const counts = Array.from(tally, ([value, v]) => ({ value, videos: v })).sort((a, b) => b.videos - a.videos || (a.value < b.value ? -1 : 1));
  const inGroup = counts.flatMap((c) => { const v = agreeing.filter((x) => x.value === c.value).length; return v ? [{ value: c.value, videos: v }] : []; });
  // By the moment each was published (not by how its date happens to be written), then by id.
  const when = (x: { publishedAt: string | null }) => Date.parse(x.publishedAt ?? "");
  const dated = had.filter((x) => Number.isFinite(when(x))).sort((a, b) => when(b) - when(a) || (a.id < b.id ? -1 : 1));
  const newest = dated.slice(0, Math.ceil(dated.length / 3));
  const recent = dated.length >= 3 ? { seen: newest.filter((x) => inN.has(x)).length, of: newest.length } : null;
  return { group, agreeing, differing, share, usual, counts, inGroup, recent };
}
