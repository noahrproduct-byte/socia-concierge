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
//     video counts in one kind and in the brand as a whole. A video with no
//     kind counts in the brand as a whole only.
//   - A file stored under several posts is one video with one kind, chosen the
//     same way whatever order the rows come in: a kind the customer set on
//     any of its posts comes before one SOCIA suggested, and among those the
//     post stored first. So the customer's word about a video is never lost
//     because it sits on another post of the same file. Only the brand's own
//     posts are looked at; a reference's kind is not the brand's.
//   - Names that differ only in capitals, spacing or the way an accent is
//     written are one kind. It is shown under one spelling, chosen the same
//     way whatever order the rows come in: the customer's own when they named
//     any video of it, else SOCIA's; among those, the spelling on the post
//     stored first (the post that carries the name, which for a file under
//     several posts need not be the file's first post). Names that only look
//     alike (another letter, a character that cannot be seen) are different
//     kinds.
//   - The brand as a whole includes each kind's own videos. "Differs" says
//     only that a kind's usual range and the whole brand's do not meet.
//   - Each kind is aggregated by the same rule as the whole brand. A kind
//     with too few measured videos has no patterns of its own, and the brand
//     as a whole is what there is for it.
//   - Where a kind and the brand as a whole both have a usual value for a
//     measure and the two ranges do not meet, the kind is said to differ
//     there. That is the only comparison made.
// Nothing is stored, and nothing here reaches a cut.

import { patternsFrom, patternsOf, measuredVideos, type BrandPatterns, type MeasuredVideo } from "./patterns";
import { OWN_ORIGINS, type DnaVideo } from "./types";

type Row = Parameters<typeof measuredVideos>[0][number] & Pick<DnaVideo, "format" | "formatBasis">;

/** A kind's name as it is shown: one way of writing each accent, single spaces, none at the ends. */
export const kindName = (name: string): string => name.normalize("NFC").trim().replace(/\s+/g, " ");
/** What makes two names one kind: the shown name, whatever its capitals. */
export const kindKey = (name: string): string => kindName(name).toLowerCase();

export const KIND_NOTES = {
  suggested: "Every video of this kind was put there by SOCIA's read, not by you. The grouping is a suggestion.",
  mixed: (mine: number, all: number) => `${mine} of the ${all} videos of this kind ${mine === 1 ? "was" : "were"} put there by you; SOCIA's read grouped the ${all - mine === 1 ? "other" : "others"}, as a suggestion.`,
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

type Named = { name: string; customer: boolean; createdAt: string; id: string };
/** Stored first; the id settles a tie. */
const first = <T extends { createdAt: string; id: string }>(a: T, b: T): T => (a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.id < b.id) ? a : b);
/** The customer's word before SOCIA's suggestion, then the one stored first. */
const better = (a: Named, b: Named): Named => (a.customer !== b.customer ? (a.customer ? a : b) : first(a, b));

/** The brand's patterns as a whole and for each kind of video its rows name. Pure; never throws. */
export function patternsByKind(rows: Row[]): PatternsByKind {
  const videos = measuredVideos(rows);
  const all = patternsOf(rows);
  // The kind each of the brand's own posts names, and for each file the one that stands for it.
  const named = (r: Row): Named | null => {
    const name = r.format ? kindName(r.format) : "";
    return name && r.formatBasis !== "unknown" ? { name, customer: r.formatBasis === "customer", createdAt: r.createdAt, id: r.id } : null;
  };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ofFile = new Map<string, Named>();
  for (const r of rows) {
    if (!OWN_ORIGINS.includes(r.origin) || !r.fingerprint) continue;
    const k = named(r);
    if (k) ofFile.set(r.fingerprint, ofFile.has(r.fingerprint) ? better(ofFile.get(r.fingerprint)!, k) : k);
  }
  const groups = new Map<string, { names: Named[]; videos: MeasuredVideo[]; byCustomer: number }>();
  let unkinded = 0;
  for (const v of videos) {
    const row = byId.get(v.id);
    const k = row ? (row.fingerprint ? ofFile.get(row.fingerprint) ?? null : named(row)) : null;
    if (!k) { unkinded += 1; continue; }
    const g = groups.get(kindKey(k.name)) ?? { names: [], videos: [], byCustomer: 0 };
    g.names.push(k);
    g.videos.push(v);
    if (k.customer) g.byCustomer += 1;
    groups.set(kindKey(k.name), g);
  }
  const usualAt = new Map(all.patterns.filter((p) => p.usual).map((p) => [p.path, p.range]));
  const kinds: KindPatterns[] = Array.from(groups.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, g]) => {
    const found = patternsFrom(g.videos);
    const bySocia = g.videos.length - g.byCustomer;
    // A kind with nothing of its own to say carries that one sentence, not a line for each measure.
    const notes = found.patterns.length ? [...found.notes] : [KIND_NOTES.tooFew];
    if (g.byCustomer === 0) notes.unshift(KIND_NOTES.suggested);
    else if (bySocia > 0) notes.unshift(KIND_NOTES.mixed(g.byCustomer, g.videos.length));
    return {
      ...found, notes,
      kind: g.names.reduce(better).name,
      byCustomer: g.byCustomer, bySocia,
      differs: found.patterns.filter((p) => { const whole = usualAt.get(p.path); return p.usual && whole != null && (p.range.max < whole.min || p.range.min > whole.max); }).map((p) => p.path),
    };
  });
  const notes: string[] = [];
  if (!kinds.length && videos.length) notes.push(KIND_NOTES.noKinds);
  else if (unkinded) notes.push(KIND_NOTES.noKind(unkinded));
  return { all, kinds, notes };
}
