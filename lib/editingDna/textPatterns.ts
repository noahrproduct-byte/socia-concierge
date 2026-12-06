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
// Which videos: the same ones the measured patterns count, chosen by the same
// function (./patterns.ts measuredVideos: the brand's own, each file once,
// read, none the customer took out, each with the same date), of which those
// that were looked at.
//
// What one video says about one kind of text:
//   - The video is counted by ONE treatment of that kind of text: the one seen
//     in the most frames. Every property of that kind of text is taken from
//     that treatment and no other, so a video is never given a combination no
//     treatment in it has.
//   - If the model marked that treatment as low confidence, the video is not
//     counted for any property of that kind of text (it is still counted as a
//     video the kind of text was seen in). A surer treatment seen in fewer
//     frames does not stand in for it. Where two or more treatments are level
//     for the most frames and any one of them is marked low confidence, the
//     video is not counted for that kind of text either.
//   - "Cannot tell" is not a value. A colour is a value only where the thing
//     it colours has one: an outline's colour with an outline, a background's
//     with a background, a highlight's only where key words stand out by a
//     colour or a background.
//   - Two or more treatments level for the most frames: the video has a value
//     for a property only if every one of them tells it. If they tell the
//     same, that is the value; if they differ at all (two colours that are
//     not the same colour, however close), the video has "more than one
//     treatment", which is no single value. Nothing is picked between them.
//
// The count, for one property of one kind of text:
//   - M is the videos that have a value or "more than one treatment". Fewer
//     than PATTERN_RULE.minVideos: no pattern.
//   - N is the videos that share the most common single value. A video with
//     more than one treatment is in M and never in N, and "more than one" is
//     never the usual value, however many videos have it.
//   - For a colour, sharing means being within TEXT_RULE.colorNear of EACH
//     OTHER on each of red, green and blue (a model reads one white as
//     #FFFFFF in one frame and #FAFAFA in another): N is the largest group of
//     videos whose colours are all that close to one another, and the colour
//     named is the most common colour in that group. Colours are never
//     chained: A near B and B near C does not put A with C. The counts are
//     always given colour by colour, as each video's colour was read.
//   - A tie for the most common value is settled by the values' own order
//     (alphabetical). Between colour groups of the same size it is the group
//     with the least red at its lowest, then the least green, then the least
//     blue; that order means nothing about the colours, it only makes the
//     answer the same every time. A tie between different values can never be
//     a usual value, because two values cannot both be had by three in five;
//     colour groups that overlap can tie at three in five, and then the group
//     named is the first in that order.
//   - When at least PATTERN_RULE.usualShare of the M videos are in N, that is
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

import { z } from "zod";
import { matchFont } from "@/lib/studioClips/fontMatch";
import { MAX_TEXT_ELEMENTS, TEXT_ROLES, textElement, type SeenElement, type TextRole, type Typography } from "@/lib/videoObservations/typography";
import { wasRead } from "./evidence";
import { PATTERN_RULE, confidenceOf, measuredVideos, type PatternConfidence } from "./patterns";
import { OWN_ORIGINS, type DnaVideo } from "./types";

export const TEXT_RULE = {
  /** Colours are counted together when each channel (0 to 255) of every one is within this of every other. */
  colorNear: 32,
} as const;

const NO = "cannot_tell";
export const MORE_THAN_ONE = "more_than_one";

type Property = {
  key: string;
  /** In words, as it reads after "Captions:". */
  what: string;
  /** The value on one treatment; null where the property does not apply to it. */
  of: (e: SeenElement) => string | null;
  /** A colour: videos share it by nearness, not by being the same text. */
  color?: boolean;
  /** Only for these kinds of text. */
  roles?: readonly TextRole[];
  /** How a value is said, where the stored word does not read well in a sentence. */
  words?: Readonly<Record<string, string>>;
};

export const TEXT_PROPERTIES: readonly Property[] = [
  { key: "font.category", what: "the kind of typeface", of: (e) => e.font.category, words: { sans: "sans serif", slab: "slab serif", mono: "monospaced", script: "a script", display: "a display face" } },
  { key: "font.width", what: "the width of the typeface", of: (e) => e.font.width },
  // A name is one of the editor's own fonts or nothing (typography.ts): no name is not a value.
  { key: "font.name", what: "the typeface", of: (e) => e.font.name },
  { key: "weight", what: "the weight", of: (e) => e.weight },
  { key: "size", what: "the size", of: (e) => e.size },
  { key: "letterCase", what: "the letter case", of: (e) => e.letterCase, words: { upper: "upper case", lower: "lower case", mixed: "mixed case" } },
  { key: "color", what: "the colour", of: (e) => e.color, color: true },
  { key: "align", what: "the alignment", of: (e) => e.align, words: { center: "centre" } },
  { key: "position", what: "the position", of: (e) => e.position },
  { key: "lineSpacing", what: "the line spacing", of: (e) => e.lineSpacing },
  { key: "shadow", what: "the shadow", of: (e) => e.shadow, words: { none: "absent" } },
  { key: "outline", what: "the outline", of: (e) => e.outline, words: { none: "absent" } },
  { key: "outlineColor", what: "the outline's colour", of: (e) => (e.outline === "thin" || e.outline === "thick" ? e.outlineColor : null), color: true },
  { key: "background", what: "the background", of: (e) => e.background, words: { none: "absent", box: "a box", pill: "a pill", band: "a band", per_line: "a box behind each line" } },
  { key: "backgroundColor", what: "the background's colour", of: (e) => (e.background !== "none" && e.background !== NO ? e.backgroundColor : null), color: true },
  { key: "highlight", what: "what makes key words stand out", of: (e) => e.highlight, words: { none: "nothing", color: "a colour", background: "a background", weight: "a heavier weight", size: "a larger size" } },
  // Key words that stand out by weight or size have no highlight colour to count.
  { key: "highlightColor", what: "the highlight's colour", of: (e) => (e.highlight === "color" || e.highlight === "background" ? e.highlightColor : null), color: true },
  { key: "grouping", what: "the amount of text on screen at once", of: (e) => e.grouping, roles: ["caption"], words: { one_word: "one word", two_or_three_words: "two or three words", one_line: "one line", two_lines: "two lines", more: "more than two lines" } },
];

export const ROLE_WORDS: Record<TextRole, string> = { caption: "Captions", headline: "Headlines", supporting: "Supporting text", label: "Labels", call_to_action: "Calls to action", end_card: "End cards" };
/** "Captions were seen", "Supporting text was seen"; "for them", "for it". */
const were = (role: TextRole) => (role === "supporting" ? "was" : "were");
const them = (role: TextRole) => (role === "supporting" ? "it" : "them");

const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
/** A value as it is said: "lower middle", "two or three words", "#FFFFFF", "more than one treatment". */
export function valueWords(v: string, p?: Pick<Property, "words">): string {
  if (v === MORE_THAN_ONE) return "more than one treatment";
  if (isHex(v)) return v.toUpperCase();
  return p?.words?.[v] ?? v.replace(/_/g, " ");
}

export const TEXT_NOTES = {
  noneLooked: "None of the brand's own videos that count here has been looked at, so nothing is known about the text on screen in them.",
  allTakenOut: "The brand's own videos that were read and looked at have all been taken out of the profile, so there is nothing to count.",
  noText: (n: number) => `No text made in the edit was seen in the frames of the ${n === 1 ? "1 video" : `${n} videos`} looked at.`,
  roleTooFew: (role: TextRole, n: number) => `${ROLE_WORDS[role]} ${were(role)} seen in ${n === 1 ? "only 1 video" : `only ${n} videos`}, so no pattern is stated for ${them(role)}.`,
  roleUnsure: (role: TextRole, seen: number, sure: number) => `${ROLE_WORDS[role]} ${were(role)} seen in ${seen} videos, and the reading of ${them(role)} counts in ${sure === 0 ? "none" : sure === 1 ? "only 1" : `only ${sure}`} (the model marked the rest as unsure), so no pattern is stated for ${them(role)}.`,
  tooFew: (role: TextRole, what: string, n: number, of: number) => `${ROLE_WORDS[role]}: ${what} has a value in ${n === 0 ? "none" : n === 1 ? "only 1" : `only ${n}`} of the ${of} videos counted, so no pattern is stated for it.`,
  unsure: (n: number) => `${n} ${n === 1 ? "time" : "times"} the model marked as unsure what it saw of a kind of text in a video, and that video was not counted for it.`,
  basis: `These counts come from what a model said it saw in still frames of each video. A video is counted by the treatment seen in the most frames. Colours within ${TEXT_RULE.colorNear} of each other on red, green and blue are counted together. A kind of text not seen in a video's frames may still be in the video. Nothing here says how text moves or when it appears, and nothing here suggests a preference or changes a cut.`,
} as const;

export type TextPattern = {
  role: TextRole;
  /** The property's key in the observation ("weight", "font.category"). */
  property: string;
  /** In words: "Captions: the weight". */
  what: string;
  /** Observed, and not confirmed by anyone: it reaches no cut and suggests no preference. */
  status: "observed";
  /** There is a usual value: at least three in five of the videos counted share it. */
  usual: boolean;
  /** The usual value; null when there is none. For a colour, the most common colour of the group that shares it. */
  value: string | null;
  /**
   * N of M. `of`: the videos that have a value, or more than one treatment. `seen`: those that share the most common
   * single value; for a colour, the largest group whose colours are all within TEXT_RULE.colorNear of each other.
   */
  seen: number;
  of: number;
  confidence: PatternConfidence;
  /** Every value as it was read and how many videos have it, most first. Colours are never added together here. */
  counts: { value: string; videos: number }[];
  /** The videos in `seen` and the ones that are not (row ids). */
  agreeing: string[];
  differing: string[];
  /** Among the newest third of those videos with a known date, how many are in `seen`; null when fewer than three have a date. */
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

type Row = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt" | "analysisStatus" | "measurements" | "publishedAt">;

/**
 * The brand's own videos that count as evidence and were looked at: the videos the measured patterns count
 * (./patterns.ts measuredVideos, with the same date for each), of which those whose file was looked at. `seen`:
 * what was seen, by the file's fingerprint (the caller reads it from the store of what was seen, for this
 * customer's files). Pure.
 */
export function lookedVideos<T extends Row>(rows: T[], seen: ReadonlyMap<string, Typography>): LookedVideo[] {
  const fingerprints = new Map(rows.map((r) => [r.id, r.fingerprint]));
  return measuredVideos(rows).flatMap((v) => {
    const fp = fingerprints.get(v.id);
    const t = fp ? seen.get(fp) : undefined;
    return t ? [{ id: v.id, publishedAt: v.publishedAt, typography: t }] : [];
  });
}

/**
 * One thing as a look keeps it (typography.ts typographyFrom). Anything on a row that is not in this shape is
 * passed over: an element that is not in the shape, one whose count of frames is not the number of frames it
 * names, and a whole observation with more elements than a look can keep. A typeface name that is not one of the
 * editor's own fonts as the editor writes it is not a name (a look keeps no other).
 */
const keptElement = textElement.extend({ seen: z.object({ firstSec: z.number(), lastSec: z.number(), frames: z.number().int().min(1) }) });
function elementsOf(v: LookedVideo): SeenElement[] {
  const all: unknown = (v as { typography?: { elements?: unknown } } | null)?.typography?.elements;
  if (!Array.isArray(all) || all.length > MAX_TEXT_ELEMENTS) return [];
  return all.flatMap((e) => {
    const p = keptElement.safeParse(e);
    if (!p.success || p.data.seen.frames !== new Set(p.data.frames).size) return [];
    const el = p.data as SeenElement;
    const name = el.font.name;
    if (name === null) return [el];
    const m = matchFont({ name }, { allowScript: true });
    return [m.face === "exact" && m.label === name ? el : { ...el, font: { ...el.font, name: null } }];
  });
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/**
 * The one value a video has for a property, from the treatment(s) it is counted by: null when it has none (not
 * told, or not a property of that treatment), MORE_THAN_ONE when level treatments differ.
 */
function videoValue(lead: SeenElement[], p: Property): string | null {
  const told: string[] = [];
  for (const e of lead) {
    const v = p.of(e);
    if (v == null || v === NO || (p.color && !isHex(v))) return null;
    told.push(p.color ? v.toLowerCase() : v);
  }
  // Level treatments that tell the same have that value. Any difference, two close colours included, is more than
  // one treatment: nothing is picked between them.
  return new Set(told).size === 1 ? told[0] : MORE_THAN_ONE;
}

type Had = { id: string; publishedAt: string | null; value: string };

/** The videos that share the most common single value, and that value. Ties: the first value in order. */
function mostCommon(had: Had[]): { ids: Set<string>; value: string } | null {
  const by = new Map<string, string[]>();
  for (const x of had) if (x.value !== MORE_THAN_ONE) by.set(x.value, [...(by.get(x.value) ?? []), x.id]);
  let best: { ids: Set<string>; value: string } | null = null;
  for (const value of Array.from(by.keys()).sort()) { const ids = by.get(value)!; if (!best || ids.length > best.ids.size) best = { ids: new Set(ids), value }; }
  return best;
}

/**
 * The largest group of videos whose colours are all within TEXT_RULE.colorNear of each other on every channel, and
 * the most common colour in it. Every box of that size whose lowest corner is made of channel values that were
 * read is tried, in order of its lowest red, then green, then blue, and the first of the largest is kept (that
 * order only makes the answer the same every time). A channel has at most 256 values whatever the number of
 * videos, and each video is passed over once for each lowest red, so the work grows in step with the videos and
 * not with their cube.
 */
function largestColorGroup(had: Had[]): { ids: Set<string>; value: string } | null {
  const colored = had.filter((x) => x.value !== MORE_THAN_ONE).map((x) => ({ id: x.id, value: x.value, c: rgb(x.value) }));
  if (!colored.length) return null;
  const axis = (i: number) => Array.from(new Set(colored.map((x) => x.c[i]))).sort((a, b) => a - b);
  const [rs, gs, bs] = [axis(0), axis(1), axis(2)];
  const n = TEXT_RULE.colorNear;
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

/** The patterns in the text on screen across a set of videos already chosen as evidence (lookedVideos). Pure; never throws. */
export function textPatternsFrom(videos: LookedVideo[]): TextPatterns {
  if (!videos.length) return { looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noneLooked] };
  const notes: string[] = [];
  const patterns: TextPattern[] = [];
  const looked = videos.length;
  const read = videos.map((v) => ({ id: String(v?.id), publishedAt: v?.publishedAt ?? null, elements: elementsOf(v) }));
  const withText = read.filter((v) => v.elements.length > 0).length;
  if (!withText) return { looked, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noText(looked), TEXT_NOTES.basis] };

  const when = (x: { publishedAt: string | null }) => Date.parse(x.publishedAt ?? "");
  const roles: TextPatterns["roles"] = [];
  let unsure = 0;
  for (const role of TEXT_ROLES) {
    const withRole = read.flatMap((v) => {
      const all = v.elements.filter((e) => e.role === role);
      if (!all.length) return [];
      // The treatment the video is counted by: the one seen in the most frames, and every one level with it.
      const most = Math.max(...all.map((e) => e.seen.frames));
      const lead = all.filter((e) => e.seen.frames === most);
      return [{ id: v.id, publishedAt: v.publishedAt, lead, sure: lead.every((e) => e.confidence !== "low") }];
    });
    if (!withRole.length) continue;
    roles.push({ role, seen: withRole.length, of: looked, videos: withRole.map((x) => x.id), says: `${ROLE_WORDS[role]} ${were(role)} seen in ${withRole.length} of ${looked} ${looked === 1 ? "video" : "videos"} looked at.` });
    const counted = withRole.filter((x) => x.sure);
    unsure += withRole.length - counted.length;
    if (withRole.length < PATTERN_RULE.minVideos) { notes.push(TEXT_NOTES.roleTooFew(role, withRole.length)); continue; }
    if (counted.length < PATTERN_RULE.minVideos) { notes.push(TEXT_NOTES.roleUnsure(role, withRole.length, counted.length)); continue; }
    for (const p of TEXT_PROPERTIES) {
      if (p.roles && !p.roles.includes(role)) continue;
      const had: Had[] = counted.flatMap((x) => { const value = videoValue(x.lead, p); return value == null ? [] : [{ id: x.id, publishedAt: x.publishedAt, value }]; });
      if (had.length < PATTERN_RULE.minVideos) { notes.push(TEXT_NOTES.tooFew(role, p.what, had.length, counted.length)); continue; }
      const group = p.color ? largestColorGroup(had) : mostCommon(had);
      const agreeing = group ? had.filter((x) => group.ids.has(x.id)) : [];
      const differing = had.filter((x) => !agreeing.includes(x));
      const share = agreeing.length / had.length;
      const usual = share >= PATTERN_RULE.usualShare;
      // The counts as they were read, value by value: colours are never added together here.
      const tally = new Map<string, number>();
      for (const x of had) tally.set(x.value, (tally.get(x.value) ?? 0) + 1);
      const counts = Array.from(tally, ([value, n]) => ({ value, videos: n })).sort((a, b) => b.videos - a.videos || (a.value < b.value ? -1 : 1));
      const dated = had.filter((x) => Number.isFinite(when(x))).sort((a, b) => when(b) - when(a) || (a.id < b.id ? -1 : 1));
      const newest = dated.slice(0, Math.ceil(dated.length / 3));
      const recent = dated.length >= 3 ? { seen: newest.filter((x) => agreeing.includes(x)).length, of: newest.length } : null;
      const what = `${ROLE_WORDS[role]}: ${p.what}`;
      const list = (cs: { value: string; videos: number }[]) => cs.map((c) => `${c.videos} with ${valueWords(c.value, p)}`).join(", ");
      // For a colour, the colours of the group that shares it, as they were read.
      const inGroup = counts.flatMap((c) => { const n = agreeing.filter((x) => x.value === c.value).length; return n ? [{ value: c.value, videos: n }] : []; });
      const near = `within ${TEXT_RULE.colorNear} of each other on red, green and blue`;
      let says: string;
      if (usual && group && inGroup.length > 1) says = `${what} is close to ${valueWords(group.value, p)} in ${agreeing.length} of ${had.length} videos (${list(inGroup)}, all ${near}).`;
      else if (usual && group) says = `${what} is ${valueWords(group.value, p)} in ${agreeing.length} of ${had.length} videos.`;
      else says = `${what} has no usual value across ${had.length} videos: ${list(counts)}.${p.color && inGroup.length > 1 ? ` At most ${agreeing.length} are ${near}.` : ""}`;
      patterns.push({
        role, property: p.key, what, status: "observed", usual, value: usual && group ? group.value : null,
        seen: agreeing.length, of: had.length, confidence: confidenceOf(had.length, share), counts,
        agreeing: agreeing.map((x) => x.id), differing: differing.map((x) => x.id), recent, says,
      });
    }
  }
  if (unsure) notes.push(TEXT_NOTES.unsure(unsure));
  notes.push(TEXT_NOTES.basis);
  return { looked, withText, roles, patterns, notes };
}

/** The patterns in the text on screen in a brand's own videos, from the rows as they stand and what was seen in each file. Pure; never throws. */
export function textPatternsOf(rows: Row[], seen: ReadonlyMap<string, Typography>): TextPatterns {
  const videos = lookedVideos(rows, seen);
  // With nothing to count, say which it is. "Taken out" only where that is what happened: one of the brand's own
  // rows was read and its file was looked at, and yet nothing is counted, which can only be because the customer
  // took it out (that row, or the same file under another post: ./evidence.ts). A file that was looked at for the
  // same customer under another brand, on a row here that was never read, was not taken out of anything.
  const takenOut = (r: Row) => OWN_ORIGINS.includes(r.origin) && wasRead(r) && r.fingerprint != null && seen.has(r.fingerprint);
  if (!videos.length && rows.some(takenOut)) return { looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.allTakenOut] };
  return textPatternsFrom(videos);
}
