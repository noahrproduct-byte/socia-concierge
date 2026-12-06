// What a brand's own videos have in common, with the evidence for it (brief
// section 19): "SOCIA should not turn a single observation into a permanent
// editing preference. Aggregate observations across multiple videos."
// "Preference: ... Evidence: Observed in 12 of 15 analyzed ... videos.
// Confidence: High. Status: Observed, not yet confirmed." "Preserve
// uncertainty rather than manufacturing consistency." Pure.
//
// Nothing here is stored. A pattern is worked out from the video rows as they
// stand whenever it is asked for, so taking a video out of the profile changes
// the counts at once and nothing kept can drift from its evidence. A pattern
// becomes a preference only when the customer answers it (./decisions.ts);
// until then it reaches no cut.
//
// What is aggregated: what a file reading measures. The length and the pace;
// how the picture measures (its brightness, contrast, strength of colour and
// colour balance) and how loud the sound is (./look.ts). Nothing about
// typography, captions, transitions, hooks or structure is measured from a
// file, so none of them has a pattern, and none is invented.
//
// The rule, for one measure (say, cuts a minute):
//   - The videos counted are the brand's own, each file once, none the
//     customer took out, and only those whose file SOCIA read
//     (./evidence.ts). References the customer picked are not the brand's
//     work and are not counted.
//   - Fewer than PATTERN_RULE.minVideos measured videos: no pattern.
//   - The usual value is the middle one (the median). A video agrees when its
//     value is near enough to it, either way. For the length and the pace,
//     near enough is within PATTERN_RULE.tolerance of the middle value (a
//     quarter). A quarter of a number means nothing for a measure on a fixed
//     scale that can sit at or below zero, so the picture's four measures and
//     the loudness each have a fixed distance instead (PATTERN_RULE.near).
//     The range that is stated is that range to two places, rounded inward
//     and kept inside the measure's own scale, and agreement is tested
//     against the range as stated: no video outside it is ever counted as
//     agreeing, and every video inside it is.
//   - "Observed in N of M": M videos had the measure, N of them agree.
//   - When fewer than PATTERN_RULE.usualShare of them agree there is no usual
//     value: the pattern says the measure varies, gives the lowest and the
//     highest, and suggests no preference.
//   - Confidence is a word from the counts, by PATTERN_RULE: it says how many
//     videos agree out of how many, not how good the style is.
// The thresholds are SOCIA's own and are stated; they were not tuned on real
// accounts.

import { PACE_PARTS, styleSpec, type PacePartName, type StyleSpec } from "@/lib/editingKnowledge/style";
import { countedRead, wasRead } from "./evidence";
import { paceOf } from "./pace";
import { OWN_ORIGINS, type DnaVideo, type Measurements } from "./types";

export const PATTERN_RULE = {
  /** A video agrees with the usual value when it is within this share of it, either way (the length and the pace). */
  tolerance: 0.25,
  /**
   * For a measure on a fixed scale: a video agrees when it is within this distance of the usual value, either way.
   * The picture's measures are on a scale of 100; loudness is in LUFS.
   */
  near: { brightness: 10, contrast: 10, saturation: 5, warmth: 3, loudness: 2 },
  /** Fewer measured videos than this make no pattern. */
  minVideos: 3,
  /** Below this share of agreeing videos there is no usual value. */
  usualShare: 0.6,
  /** High: at least this many measured videos, and this share of them agreeing. */
  high: { videos: 8, share: 0.75 },
  /** Medium: at least this many measured videos, and a usual value. */
  medium: { videos: 5 },
} as const;

export const PATTERN_CONFIDENCE = {
  high: `Measured in at least ${PATTERN_RULE.high.videos} of the brand's own videos, and at least three in four of them agree.`,
  medium: `Measured in at least ${PATTERN_RULE.medium.videos} of the brand's own videos, and at least three in five of them agree.`,
  low: "Measured in few videos, or the videos do not agree.",
} as const;
export type PatternConfidence = keyof typeof PATTERN_CONFIDENCE;

type Range = { min: number; max: number };
const r2 = (n: number) => Math.round(n * 100) / 100;
/** To two places, never past the number: up for the low end of a range and down for the high end. The small allowance is for 0.1 + 0.2 arithmetic only. */
const up2 = (n: number) => Math.ceil(n * 100 - 1e-6) / 100 + 0;
const down2 = (n: number) => Math.floor(n * 100 + 1e-6) / 100 + 0;

type Measure = {
  /** The style path the pattern would become a preference at. */
  path: string;
  /** Measures that a video has all of or none of (the picture's four), so what is missing is said once for them all. */
  group?: "picture";
  /** The number, from one video's measurements; undefined when the video has none. */
  of: (m: Measurements) => number | undefined;
  /** The preference a usual range would suggest. */
  value: (r: Range) => StyleSpec;
  /** "Videos run 12 to 20 seconds" */
  usual: (r: Range) => string;
  /** "the length", for "... ranges from a to b" */
  what: string;
  /**
   * For a measure on a fixed scale: how far either side of the middle value a video may be and agree, and the ends
   * of the scale (a stated range never runs past them, and a value below zero is a value). Absent: a quarter of
   * the middle value, for a measure that is never below zero.
   */
  scale?: { near: number; min: number; max: number };
};

/** Measured over the whole video only: a scan that stopped part way says nothing about the rest. */
const whole = (m: Measurements): boolean => m.cuts != null && m.cutScanSec == null;
const part = (name: PacePartName, label: string): Measure => ({
  path: `pacing.${name}`,
  of: (m) => paceOf(m).parts?.[name].cutsPerMin,
  value: (r) => ({ pacing: { [name]: { cutsPerMin: r } } }),
  usual: (r) => `The ${label} third has ${r.min} to ${r.max} cuts a minute`,
  what: `cuts a minute in the ${label} third`,
});
const PART_LABEL: Record<PacePartName, string> = { opening: "opening", middle: "middle", ending: "last" };

/**
 * A measurement kept as a share (0 to 1, or -1 to 1) on the scale of 100 it is stated on, as a whole number: the
 * share is stored to two places, and 0.29 * 100 is 28.999999999999996 in a computer's arithmetic.
 */
const on100 = (n: number | undefined): number | undefined => (typeof n === "number" ? Math.round(n * 100) : undefined);

export const MEASURES: readonly Measure[] = [
  { path: "pacing.durationSec", of: (m) => m.durationSec, value: (r) => ({ pacing: { durationSec: r } }), usual: (r) => `Videos run ${r.min} to ${r.max} seconds`, what: "the length in seconds" },
  { path: "pacing.avgShotSec", of: (m) => (whole(m) ? m.avgShotSec : undefined), value: (r) => ({ pacing: { avgShotSec: r } }), usual: (r) => `Shots last ${r.min} to ${r.max} seconds on average`, what: "the average shot length in seconds" },
  { path: "pacing.openingShotSec", of: (m) => (whole(m) ? m.openingShotSec : undefined), value: (r) => ({ pacing: { openingShotSec: r } }), usual: (r) => `The first shot lasts ${r.min} to ${r.max} seconds`, what: "the first shot's length in seconds" },
  { path: "pacing.cutsPerMin", of: (m) => paceOf(m).cutsPerMin, value: (r) => ({ pacing: { cutsPerMin: r } }), usual: (r) => `There are ${r.min} to ${r.max} cuts a minute`, what: "cuts a minute" },
  ...PACE_PARTS.map((name) => part(name, PART_LABEL[name])),
  { path: "pacing.shotLengthCv", of: (m) => paceOf(m).shotLengthCv, value: (r) => ({ pacing: { shotLengthCv: r } }), usual: (r) => `The spread of shot lengths (deviation over mean) is ${r.min} to ${r.max}`, what: "the spread of shot lengths" },
  // How the picture measures (./look.ts), on a scale of 100. What the numbers are is said in every sentence: they
  // are measurements of the picture, not a grade or a filter anyone named. No colour reaches 100 on the strength of
  // colour: the scale's top is the corner of the colour square. With the reader's own filter a pure red measures
  // 72, a pure green or magenta 84, a pure blue or yellow 71, and the oranges between red and yellow just under
  // 60. So the sentence gives the red, not a top.
  {
    path: "color.pictureBrightness", group: "picture", of: (m) => on100(m.brightness), value: (r) => ({ color: { pictureBrightness: r } }), scale: { near: PATTERN_RULE.near.brightness, min: 0, max: 100 },
    usual: (r) => `The picture's brightness is ${r.min} to ${r.max}, where 0 is black and 100 is white,`, what: "the picture's brightness (0 is black, 100 is white)",
  },
  {
    path: "color.pictureContrast", group: "picture", of: (m) => on100(m.contrast), value: (r) => ({ color: { pictureContrast: r } }), scale: { near: PATTERN_RULE.near.contrast, min: 0, max: 100 },
    usual: (r) => `The picture's contrast is ${r.min} to ${r.max}, where 0 is flat and 100 is the widest there is,`, what: "the picture's contrast (0 is flat, 100 is the widest there is)",
  },
  {
    path: "color.pictureSaturation", group: "picture", of: (m) => on100(m.saturation), value: (r) => ({ color: { pictureSaturation: r } }), scale: { near: PATTERN_RULE.near.saturation, min: 0, max: 100 },
    usual: (r) => `The strength of colour in the picture is ${r.min} to ${r.max}, where 0 is grey and a pure red is about 72,`, what: "the strength of colour in the picture (0 is grey, a pure red is about 72)",
  },
  {
    path: "color.pictureWarmth", group: "picture", of: (m) => on100(m.warmth), value: (r) => ({ color: { pictureWarmth: r } }), scale: { near: PATTERN_RULE.near.warmth, min: -100, max: 100 },
    usual: (r) => `The picture's colour balance is ${r.min} to ${r.max}, where below 0 is cooler (towards blue) and above 0 is warmer (towards red and orange),`, what: "the picture's colour balance (below 0 is cooler, above 0 is warmer)",
  },
  {
    path: "audio.loudnessLufs", of: (m) => m.loudnessLufs, value: (r) => ({ audio: { loudnessLufs: r } }), scale: { near: PATTERN_RULE.near.loudness, min: -70, max: 5 },
    usual: (r) => `The sound's loudness is ${r.min} to ${r.max} LUFS, the standard measure of loudness (nearer 0 is louder),`, what: "the sound's loudness in LUFS (nearer 0 is louder)",
  },
];

export const PATTERN_NOTES = {
  onlyPace: "Patterns are found in a video's length and pace, in how its picture measures (brightness, contrast, colour) and in how loud its sound is. Typography, captions, transitions, music, hooks and structure have none yet.",
  tooFew: (what: string, n: number) => `${n === 0 ? "No video has" : n === 1 ? "Only 1 video has" : `Only ${n} videos have`} a measured value for ${what}, so no pattern is stated for it.`,
  /** The picture's four measures are given together or not at all, so what is missing is said once. */
  picture: "the picture (its brightness, contrast and colour)",
  noVideos: "None of the brand's own videos has been read, so there is nothing to find a pattern in.",
  allTakenOut: "Every video of the brand that was read has been taken out of the profile, so there is nothing to find a pattern in.",
} as const;

export type ObservedPattern = {
  path: string;
  /** What is measured, in words: "cuts a minute in the opening third". */
  what: string;
  /** Observed, and not confirmed by anyone: it reaches no cut. */
  status: "observed";
  /** There is a usual value: at least three in five of the measured videos agree. */
  usual: boolean;
  /** The preference the usual range would suggest; null when there is no usual value. */
  value: StyleSpec | null;
  /** The middle value, and the range a video agrees within. */
  typical: number;
  range: Range;
  /** The lowest and the highest value measured. */
  spread: Range;
  /** N of M: `of` videos had the measure, `seen` of them agree. */
  seen: number;
  of: number;
  confidence: PatternConfidence;
  /** The videos that agree and the ones that do not (row ids), so each can be looked at. */
  agreeing: string[];
  differing: string[];
  /** Among the newest third of the measured videos with a known date, how many agree; null when fewer than three have a date. */
  recent: { seen: number; of: number } | null;
  says: string;
};

export type BrandPatterns = {
  /** The brand's own videos that count: each file once, read, not excluded. */
  videos: number;
  patterns: ObservedPattern[];
  /** What has no pattern and why, in words. */
  notes: string[];
};

const median = (sorted: number[]): number => (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);

/** The confidence word for `of` videos with a value of which `share` agree (PATTERN_RULE). Shared with ./textPatterns.ts, so there is one rule. */
export function confidenceOf(of: number, share: number): PatternConfidence {
  if (share < PATTERN_RULE.usualShare) return "low";
  if (of >= PATTERN_RULE.high.videos && share >= PATTERN_RULE.high.share) return "high";
  return of >= PATTERN_RULE.medium.videos ? "medium" : "low";
}

type Row = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt" | "analysisStatus" | "measurements" | "publishedAt">;

const ownRows = <T extends Row>(rows: T[]): T[] => rows.filter((r) => OWN_ORIGINS.includes(r.origin));

/**
 * The brand's own videos that count as evidence, each with the measurements
 * read from its file. A file stored under two posts is one video. Its
 * measurements are those of one reading of it, chosen the same way whatever
 * order the rows come in: a whole reading before a partial one, then the row
 * stored first. Its date is the counted row's own, else that reading's row's.
 */
export type MeasuredVideo = { id: string; publishedAt: string | null; measurements: Measurements };
export function measuredVideos<T extends Row>(rows: T[]): MeasuredVideo[] {
  const own = ownRows(rows);
  const better = (a: T, b: T): T => {
    const whole = (r: T) => (r.analysisStatus === "completed" ? 0 : 1);
    if (whole(a) !== whole(b)) return whole(a) < whole(b) ? a : b;
    return a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.id < b.id) ? a : b;
  };
  const readByFile = new Map<string, T>();
  for (const r of own) if (r.fingerprint && wasRead(r)) readByFile.set(r.fingerprint, readByFile.has(r.fingerprint) ? better(readByFile.get(r.fingerprint)!, r) : r);
  return countedRead(own).map((r) => {
    const source = (r.fingerprint ? readByFile.get(r.fingerprint) : undefined) ?? r;
    return { id: r.id, publishedAt: r.publishedAt ?? source.publishedAt ?? null, measurements: source.measurements };
  });
}

/** The patterns in a brand's own videos, from the rows as they stand. Pure; never throws. */
export function patternsOf(rows: Row[]): BrandPatterns {
  const videos = measuredVideos(rows);
  // With nothing to count, say which it is: nothing was read, or what was read has been taken out.
  if (!videos.length && ownRows(rows).some(wasRead)) return { videos: 0, patterns: [], notes: [PATTERN_NOTES.allTakenOut, PATTERN_NOTES.onlyPace] };
  return patternsFrom(videos);
}

/**
 * The notes with a group's own said once: where every measure of the picture has too few videos, and the same
 * number of them, the four notes become one in the place of the first.
 */
function grouped(notes: string[], short: Map<string, number[]>): string[] {
  const counts = short.get("picture") ?? [];
  const all = MEASURES.filter((m) => m.group === "picture");
  if (counts.length !== all.length || new Set(counts).size !== 1) return notes;
  const theirs = new Set(all.map((m) => PATTERN_NOTES.tooFew(m.what, counts[0])));
  let said = false;
  return notes.flatMap((n) => {
    if (!theirs.has(n)) return [n];
    if (said) return [];
    said = true;
    return [PATTERN_NOTES.tooFew(PATTERN_NOTES.picture, counts[0])];
  });
}

/** The patterns in a set of videos already chosen as evidence (measuredVideos). Pure; never throws. */
export function patternsFrom(videos: MeasuredVideo[]): BrandPatterns {
  if (!videos.length) return { videos: 0, patterns: [], notes: [PATTERN_NOTES.noVideos, PATTERN_NOTES.onlyPace] };
  const patterns: ObservedPattern[] = [];
  const notes: string[] = [];
  /** The measures of a group that have too few videos, with how many each has. */
  const short = new Map<string, number[]>();
  for (const measure of MEASURES) {
    const scale = measure.scale;
    // A measure on a fixed scale can be at or below zero and still be a value; any other is never below zero.
    const valid = (n: number) => Number.isFinite(n) && (scale ? n >= scale.min && n <= scale.max : n >= 0);
    const had = videos.flatMap((v) => { const n = measure.of(v.measurements); return typeof n === "number" && valid(n) ? [{ id: v.id, publishedAt: v.publishedAt, n }] : []; });
    if (had.length < PATTERN_RULE.minVideos) {
      // A group's measures come together or not at all, so one note says it for them all (below). Where they do
      // differ, each keeps its own.
      if (measure.group) short.set(measure.group, [...(short.get(measure.group) ?? []), had.length]);
      notes.push(PATTERN_NOTES.tooFew(measure.what, had.length));
      continue;
    }
    const sorted = had.map((x) => x.n).sort((a, b) => a - b);
    const middle = median(sorted);
    const typical = r2(middle);
    // Rounded inward, kept inside a fixed scale's ends, and agreement is tested against the range as stated (see the header).
    const range = scale
      ? { min: Math.max(scale.min, up2(middle - scale.near)), max: Math.min(scale.max, down2(middle + scale.near)) }
      : { min: up2(middle * (1 - PATTERN_RULE.tolerance)), max: down2(middle * (1 + PATTERN_RULE.tolerance)) };
    const either = scale ? `${scale.near} either side of the middle` : "a quarter either side of the middle";
    const agrees = (n: number) => n >= range.min && n <= range.max;
    const agreeing = had.filter((x) => agrees(x.n));
    const differing = had.filter((x) => !agrees(x.n));
    const share = agreeing.length / had.length;
    const usual = share >= PATTERN_RULE.usualShare;
    const spread = { min: r2(sorted[0]), max: r2(sorted[sorted.length - 1]) };
    // Recency: the newest third of the measured videos that have a date.
    // By the moment each was published (not by how its date happens to be written), then by id.
    const when = (x: { publishedAt: string | null }) => Date.parse(x.publishedAt ?? "");
    const dated = had.filter((x) => Number.isFinite(when(x))).sort((a, b) => when(b) - when(a) || (a.id < b.id ? -1 : 1));
    const newest = dated.slice(0, Math.ceil(dated.length / 3));
    const recent = dated.length >= 3 ? { seen: newest.filter((x) => agrees(x.n)).length, of: newest.length } : null;
    const count = `${agreeing.length} of ${had.length} videos`;
    // What is said of the videos near the middle is said of the range as stated, the one agreement was tested
    // against, so the sentence and the count cannot disagree. A middle value of the length or the pace so small
    // that no two-place value is within a quarter of it has no such range to state (a fixed scale always has one).
    const within = range.min > range.max ? "none is within a quarter of the middle value"
      : `${agreeing.length} ${agreeing.length === 1 ? "is" : "are"} between ${range.min} and ${range.max}, ${either}`;
    // A range the style schema has no room for (a video hours long) is still an observation; it suggests no preference.
    const fits = usual ? styleSpec.safeParse(measure.value(range)) : null;
    patterns.push({
      path: measure.path, what: measure.what, status: "observed", usual,
      value: fits?.success ? fits.data : null,
      typical, range, spread,
      seen: agreeing.length, of: had.length,
      confidence: confidenceOf(had.length, share),
      agreeing: agreeing.map((x) => x.id), differing: differing.map((x) => x.id),
      recent,
      says: usual
        ? `${measure.usual(range)} in ${count}.`
        : `No usual value for ${measure.what}: it ranges from ${spread.min} to ${spread.max} across ${had.length} videos, and ${within}.`,
    });
  }
  return { videos: videos.length, patterns, notes: [...grouped(notes, short), PATTERN_NOTES.onlyPace] };
}
