// What the text on screen in a brand's own videos has in common, with the
// evidence for it (Phase 3, part 14e, first half). Pure: nothing is read or
// stored here, no model is called, and nothing calls this yet.
//
// The evidence is what a model said it saw in still frames of each video
// (lib/videoObservations/typography.ts): for each kind of text (captions,
// headlines, ...) how it is styled. This file counts, across the videos that
// were looked at, how many agree on each property, by the same rule as the
// measured patterns (./patterns.ts PATTERN_RULE): "SOCIA should not turn a
// single observation into a permanent editing preference. Aggregate
// observations across multiple videos." "Preserve uncertainty rather than
// manufacturing consistency."
//
// The rule, for one property of one kind of text (say, the weight of captions):
//   - The videos counted are the brand's own, each file once, none the
//     customer took out, whose file was read (./evidence.ts) and looked at.
//   - A video has a value for the property when that kind of text was seen in
//     it and the model could tell the property, in a reading it did not mark
//     as unsure. "Cannot tell" is not a value. A reading marked low
//     confidence is not counted for any property (the kind of text is still
//     counted as seen).
//   - A video with more than one treatment of that kind of text is counted by
//     the treatment seen in the most frames. Where two are level and differ on
//     the property, the video has "more than one", which agrees with nothing.
//   - A colour is counted only where the thing it colours is there (an
//     outline's colour only with an outline). Two colours agree when each of
//     red, green and blue is within TEXT_RULE.colorNear of the usual one: a
//     model reads a white as #FFFFFF in one frame and #FAFAFA in another.
//   - Fewer than PATTERN_RULE.minVideos videos with a value: no pattern.
//   - "Observed in N of M": M videos had a value, N of them have the most
//     common one. When at least PATTERN_RULE.usualShare of them do, that is
//     the usual value. Below it there is no usual value, and the counts are
//     given as they are.
//   - Confidence is the same word from the same counts as ./patterns.ts.
// What this cannot say: anything about how text moves or when it appears (no
// such thing is kept from a look), and anything about a video that was not
// looked at. A kind of text that was not seen in a video's frames may still
// be in the video: the frames are a sample, and the count says "seen in".
// No pattern here suggests a preference or reaches a cut. The thresholds are
// SOCIA's own and are stated; none was tuned on a real account, and no real
// answer from a model has been seen yet.

import { TEXT_ROLES, type SeenElement, type TextRole, type Typography } from "@/lib/videoObservations/typography";
import { countedRead } from "./evidence";
import { PATTERN_RULE, confidenceOf, type PatternConfidence } from "./patterns";
import { OWN_ORIGINS, type DnaVideo } from "./types";

export const TEXT_RULE = {
  /** Two colours agree when each channel (0 to 255) is within this of the usual colour. */
  colorNear: 32,
} as const;

const NO = "cannot_tell";
export const MORE_THAN_ONE = "more_than_one";

type Property = {
  key: string;
  /** In words, as it reads after "Captions:". */
  what: string;
  of: (e: SeenElement) => string | null;
  /** A colour: agreement is by nearness, not by being the same text. */
  color?: boolean;
  /** Only for these kinds of text. */
  roles?: readonly TextRole[];
};
/** The thing a colour belongs to is there. */
const present = (v: string) => v !== NO && v !== "none";

export const TEXT_PROPERTIES: readonly Property[] = [
  { key: "font.category", what: "the kind of typeface", of: (e) => e.font.category },
  { key: "font.width", what: "the width of the typeface", of: (e) => e.font.width },
  // A name is one of the editor's own fonts or nothing (typography.ts): no name is not a value.
  { key: "font.name", what: "the typeface", of: (e) => e.font.name },
  { key: "weight", what: "the weight", of: (e) => e.weight },
  { key: "size", what: "the size", of: (e) => e.size },
  { key: "letterCase", what: "the letter case", of: (e) => e.letterCase },
  { key: "color", what: "the colour", of: (e) => e.color, color: true },
  { key: "align", what: "the alignment", of: (e) => e.align },
  { key: "position", what: "the position", of: (e) => e.position },
  { key: "lineSpacing", what: "the line spacing", of: (e) => e.lineSpacing },
  { key: "shadow", what: "the shadow", of: (e) => e.shadow },
  { key: "outline", what: "the outline", of: (e) => e.outline },
  { key: "outlineColor", what: "the outline's colour", of: (e) => (present(e.outline) ? e.outlineColor : null), color: true },
  { key: "background", what: "the background", of: (e) => e.background },
  { key: "backgroundColor", what: "the background's colour", of: (e) => (present(e.background) ? e.backgroundColor : null), color: true },
  { key: "highlight", what: "how key words stand out", of: (e) => e.highlight },
  { key: "highlightColor", what: "the highlight's colour", of: (e) => (present(e.highlight) ? e.highlightColor : null), color: true },
  { key: "grouping", what: "how many words are on screen together", of: (e) => e.grouping, roles: ["caption"] },
];

export const ROLE_WORDS: Record<TextRole, string> = { caption: "Captions", headline: "Headlines", supporting: "Supporting text", label: "Labels", call_to_action: "Calls to action", end_card: "End cards" };

/** A value as it is said: "lower middle", "two or three words", "#FFFFFF", "more than one in a video". */
export function valueWords(v: string): string {
  if (v === MORE_THAN_ONE) return "more than one in a video";
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : v.replace(/_/g, " ");
}

export const TEXT_NOTES = {
  noneLooked: "None of the brand's own videos has been looked at, so nothing is known about the text on screen in them.",
  noText: (n: number) => `No text made in the edit was seen in the frames of the ${n === 1 ? "1 video" : `${n} videos`} looked at.`,
  roleTooFew: (role: TextRole, n: number) => `${ROLE_WORDS[role]} were seen in ${n === 1 ? "only 1 video" : `only ${n} videos`}, so no pattern is stated for them.`,
  tooFew: (role: TextRole, what: string, n: number) => `${ROLE_WORDS[role]}: ${what} could be told in ${n === 0 ? "no video" : n === 1 ? "only 1 video" : `only ${n} videos`}, so no pattern is stated for it.`,
  unsure: (n: number) => `${n} ${n === 1 ? "reading" : "readings"} the model marked as unsure ${n === 1 ? "was" : "were"} not counted.`,
  basis: "These counts come from what a model said it saw in still frames of each video. A kind of text not seen in a video's frames may still be in the video. Nothing here says how text moves or when it appears, and nothing here suggests a preference or changes a cut.",
} as const;

export type TextPattern = {
  role: TextRole;
  /** The property's key in the observation ("weight", "font.category"). */
  property: string;
  /** In words: "Captions: the weight". */
  what: string;
  /** Observed, and not confirmed by anyone: it reaches no cut and suggests no preference. */
  status: "observed";
  /** There is a usual value: at least three in five of the videos with a value have it. */
  usual: boolean;
  /** The usual value; null when there is none. For a colour, the one the others are near. */
  value: string | null;
  /** N of M: `of` videos had a value, `seen` of them have the most common one (which is the usual one when there is one). */
  seen: number;
  of: number;
  confidence: PatternConfidence;
  /** Every value and how many videos have it, most first. Colours near the usual one are counted under it. */
  counts: { value: string; videos: number }[];
  /** The videos that have the most common value and the ones that do not (row ids). */
  agreeing: string[];
  differing: string[];
  /** Among the newest third of those videos with a known date, how many agree; null when fewer than three have a date. */
  recent: { seen: number; of: number } | null;
  says: string;
};

export type TextPatterns = {
  /** The brand's own videos that count and were looked at. */
  looked: number;
  /** How many of them had any text made in the edit in the frames looked at. */
  withText: number;
  /** For each kind of text, the videos it was seen in. */
  roles: { role: TextRole; seen: number; of: number; videos: string[]; says: string }[];
  patterns: TextPattern[];
  notes: string[];
};

export type LookedVideo = { id: string; publishedAt: string | null; typography: Typography };

type Row = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt" | "analysisStatus" | "publishedAt">;

/**
 * The brand's own videos that count as evidence and were looked at: each file once, read, not taken out, with what
 * was seen in that file. `seen`: what was seen, by the file's fingerprint (the caller reads it from the store of
 * what was seen, for this customer's files). Pure.
 */
export function lookedVideos<T extends Row>(rows: T[], seen: ReadonlyMap<string, Typography>): LookedVideo[] {
  const own = rows.filter((r) => OWN_ORIGINS.includes(r.origin));
  return countedRead(own).flatMap((r) => {
    const t = r.fingerprint ? seen.get(r.fingerprint) : undefined;
    return t ? [{ id: r.id, publishedAt: r.publishedAt ?? null, typography: t }] : [];
  });
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const nearColor = (a: string, b: string): boolean => { const [x, y] = [rgb(a), rgb(b)]; return x.every((c, i) => Math.abs(c - y[i]) <= TEXT_RULE.colorNear); };
const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

/** The one value a video has for a property of a kind of text, or null when it has none that counts. */
function videoValue(elements: SeenElement[], p: Property): string | null {
  const told = elements.flatMap((e) => { const v = p.of(e); return v != null && v !== NO && (!p.color || isHex(v)) ? [{ v: p.color ? v.toLowerCase() : v, frames: e.seen.frames }] : []; });
  if (!told.length) return null;
  const most = Math.max(...told.map((t) => t.frames));
  const top = Array.from(new Set(told.filter((t) => t.frames === most).map((t) => t.v)));
  if (top.length === 1) return top[0];
  // Level treatments that differ: colours near each other are still one colour.
  return p.color && top.every((c) => nearColor(c, top[0])) ? top.slice().sort()[0] : MORE_THAN_ONE;
}

/** The patterns in the text on screen across a set of videos already chosen as evidence (lookedVideos). Pure; never throws. */
export function textPatternsFrom(videos: LookedVideo[]): TextPatterns {
  if (!videos.length) return { looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noneLooked] };
  const notes: string[] = [];
  const patterns: TextPattern[] = [];
  const looked = videos.length;
  // What is on a row went through typography.ts when it was kept; anything that is not in that shape all the same is passed over.
  const elementsOf = (v: LookedVideo): SeenElement[] => (Array.isArray(v?.typography?.elements) ? v.typography.elements.filter((e) => e && typeof e === "object" && e.font && typeof e.font === "object" && e.seen && typeof e.seen.frames === "number" && TEXT_ROLES.includes(e.role)) : []);
  const withText = videos.filter((v) => elementsOf(v).length > 0).length;
  if (!withText) return { looked, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noText(looked), TEXT_NOTES.basis] };
  let unsure = 0;
  for (const v of videos) unsure += elementsOf(v).filter((e) => e.confidence === "low").length;

  const when = (x: { publishedAt: string | null }) => Date.parse(x.publishedAt ?? "");
  const roles: TextPatterns["roles"] = [];
  for (const role of TEXT_ROLES) {
    const withRole = videos.flatMap((v) => { const all = elementsOf(v).filter((e) => e.role === role); return all.length ? [{ id: v.id, publishedAt: v.publishedAt, sure: all.filter((e) => e.confidence !== "low") }] : []; });
    if (!withRole.length) continue;
    roles.push({ role, seen: withRole.length, of: looked, videos: withRole.map((x) => x.id), says: `${ROLE_WORDS[role]} were seen in ${withRole.length} of ${looked} ${looked === 1 ? "video" : "videos"} looked at.` });
    if (withRole.length < PATTERN_RULE.minVideos) { notes.push(TEXT_NOTES.roleTooFew(role, withRole.length)); continue; }
    for (const p of TEXT_PROPERTIES) {
      if (p.roles && !p.roles.includes(role)) continue;
      const had = withRole.flatMap((x) => { const value = videoValue(x.sure, p); return value == null ? [] : [{ id: x.id, publishedAt: x.publishedAt, value }]; });
      if (had.length < PATTERN_RULE.minVideos) { notes.push(TEXT_NOTES.tooFew(role, p.what, had.length)); continue; }
      // The usual value: the one most videos have. For a colour, the colour with the most videos near it.
      const distinct = Array.from(new Set(had.map((x) => x.value))).sort();
      const agreesWith = (usual: string, v: string) => v === usual || (Boolean(p.color) && v !== MORE_THAN_ONE && usual !== MORE_THAN_ONE && nearColor(usual, v));
      let best = distinct[0], bestN = -1;
      for (const c of distinct) {
        if (c === MORE_THAN_ONE) continue;
        const n = had.filter((x) => agreesWith(c, x.value)).length;
        if (n > bestN) { best = c; bestN = n; }
      }
      const share = bestN > 0 ? bestN / had.length : 0;
      const usual = share >= PATTERN_RULE.usualShare;
      // The counts as they are: under the usual value where there is one (near colours with it), each value on its own otherwise.
      const tally = new Map<string, number>();
      for (const x of had) { const k = usual && agreesWith(best, x.value) ? best : x.value; tally.set(k, (tally.get(k) ?? 0) + 1); }
      const counts = Array.from(tally, ([value, n]) => ({ value, videos: n })).sort((a, b) => b.videos - a.videos || (a.value < b.value ? -1 : 1));
      // Counted against the most common value whether or not it is common enough to be called usual.
      const agreeing = bestN > 0 ? had.filter((x) => agreesWith(best, x.value)) : [];
      const differing = had.filter((x) => !agreeing.includes(x));
      const dated = had.filter((x) => Number.isFinite(when(x))).sort((a, b) => when(b) - when(a) || (a.id < b.id ? -1 : 1));
      const newest = dated.slice(0, Math.ceil(dated.length / 3));
      const recent = dated.length >= 3 ? { seen: newest.filter((x) => agreeing.includes(x)).length, of: newest.length } : null;
      const what = `${ROLE_WORDS[role]}: ${p.what}`;
      patterns.push({
        role, property: p.key, what, status: "observed", usual, value: usual ? best : null,
        seen: agreeing.length, of: had.length, confidence: confidenceOf(had.length, share), counts,
        agreeing: agreeing.map((x) => x.id), differing: differing.map((x) => x.id), recent,
        says: usual
          ? `${what} is ${valueWords(best)} in ${agreeing.length} of ${had.length} videos.`
          : `${what} has no usual value across ${had.length} videos: ${counts.map((c) => `${valueWords(c.value)} in ${c.videos}`).join(", ")}.`,
      });
    }
  }
  if (unsure) notes.push(TEXT_NOTES.unsure(unsure));
  notes.push(TEXT_NOTES.basis);
  return { looked, withText, roles, patterns, notes };
}

/** The patterns in the text on screen in a brand's own videos, from the rows as they stand and what was seen in each file. Pure; never throws. */
export function textPatternsOf(rows: Row[], seen: ReadonlyMap<string, Typography>): TextPatterns {
  return textPatternsFrom(lookedVideos(rows, seen));
}
