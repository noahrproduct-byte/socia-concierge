// The pace of one video by part, from what its file reading measured (brief
// section 11: "Do not reduce pacing to a single fast, medium or slow setting.
// A business may use a fast opening, a slower explanation and an energetic
// ending."). Pure: arithmetic on the cut times and the length a reading kept
// (./measure.ts), no model and no file.
//
// Definitions, the same as the schema's (lib/editingKnowledge/style.ts):
//   - A part is a third of the video's length: opening, middle, ending.
//   - Cuts a minute in a part is the number of cuts that fall in it, over the
//     part's length. A cut on the line between two parts belongs to the later.
//     Which part a cut falls in is worked out in whole hundredths of a second,
//     the precision a reading keeps, so a cut exactly on a line is on it.
//   - shotLengthCv is the standard deviation (of all the shots, not of a
//     sample of them) of the shot lengths divided by their mean; 0 is every
//     shot the same length.
//   - The cuts are the reading's own (./measure.ts keeps only cuts strictly
//     inside the picture it scanned). A file's picture and its stated length
//     ordinarily differ by a little (./measure.ts `covers`: half a second, or
//     2% of a long video). Within that, a cut after the stated length is still
//     a cut and counts in the last part. For the spread, the shots run from
//     cut to cut and the last one from the last cut to the stated length, so
//     the little of the picture past the stated length is left out, and a last
//     cut at or after the stated length leaves no shot after it.
//   - Past that, the stated length is not the length of the picture the cuts
//     were found in, and a rate worked out over it would be wrong: nothing
//     about pace is stated for such a video. The reading's own average and
//     first shot length, which were measured to the picture's end, still stand.
//
// What is not said, and why:
//   - Nothing by part for a video SOCIA did not scan to its end: the ending
//     was not seen.
//   - Nothing by part for a video shorter than PACE.minPartsSec: a third of
//     it is too short for a count of cuts to mean a pace.
//   - No spread for fewer than PACE.minShotsForSpread shots.
//   - No word (slow, steady, fast): a word needs a line drawn somewhere, and
//     these are numbers.

import { PACE_PARTS, type PacePartName } from "@/lib/editingKnowledge/style";
import { covers } from "./measure";
import type { Measurements } from "./types";

export const PACE = {
  /** A video shorter than this has no pace by part: each third would be under two seconds. */
  minPartsSec: 6,
  /** Fewer shots than this have no spread worth stating. */
  minShotsForSpread: 3,
} as const;

export const PACE_NOTES = {
  noCuts: "The picture was not scanned for cuts, so there is no pace to state.",
  pictureLonger: "The picture runs on well past the video's stated length, so no pace is stated for it.",
  timesNotKept: "The cuts were counted but there are too many for their times to be kept, so no pace by part and no spread of shot lengths is stated.",
  noLength: "The video's length is not known, so there is no pace to state.",
  partScan: "The picture was scanned for only part of the video, so no pace by part is stated.",
  tooShort: `The video is shorter than ${PACE.minPartsSec} seconds, so no pace by part is stated.`,
  fewShots: `The video has fewer than ${PACE.minShotsForSpread} shots, so no spread of shot lengths is stated.`,
} as const;

export type PartPace = { cuts: number; cutsPerMin: number };
export type VideoPace = {
  /** Cuts a minute over the whole video; absent when the scan did not reach its end. */
  cutsPerMin?: number;
  parts?: Record<PacePartName, PartPace>;
  shotLengthCv?: number;
  /** What could not be stated, in words. */
  notes: string[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Whether the picture the cuts were found in runs past the stated length by more than a file's picture and stated
 * length ordinarily differ. Told two ways from what a reading keeps: a cut that late, or shot lengths that add up
 * to that much more (the average shot length times the number of shots is the picture's length, to its rounding).
 */
function pictureRunsPast(m: Measurements, d: number): boolean {
  const lastCut = m.cutTimes?.length ? Math.max(...m.cutTimes) : 0;
  if (!covers(d, lastCut)) return true;
  if (m.avgShotSec == null || m.cuts == null) return false;
  const shots = m.cuts + 1;
  // Each shot length was rounded to a hundredth before the average was taken, and so was the average.
  return !covers(d + 0.01 * shots, m.avgShotSec * shots);
}

/** One shot of a video: where it starts and how long it lasts, in seconds. */
export type Shot = { start: number; sec: number };

/**
 * What a pace is worked out from: the cuts inside the video (after its first frame) and its stated length; or, where
 * nothing about pace by part or the spread can be stated, what paceOf says instead.
 */
function basisOf(m: Measurements): { cuts: number[]; d: number } | { stop: VideoPace } {
  const d = m.durationSec;
  const length = typeof d === "number" && d > 0;
  if (!m.cutTimes) {
    // More cuts than a reading keeps one by one: their number is known, their times are not.
    if (m.cuts == null) return { stop: { notes: [PACE_NOTES.noCuts] } };
    if (!length) return { stop: { notes: [PACE_NOTES.noLength] } };
    if (m.cutScanSec != null) return { stop: { notes: [PACE_NOTES.partScan] } };
    if (pictureRunsPast(m, d)) return { stop: { notes: [PACE_NOTES.pictureLonger] } };
    return { stop: { cutsPerMin: r2((m.cuts / d) * 60), notes: [PACE_NOTES.timesNotKept] } };
  }
  if (!length) return { stop: { notes: [PACE_NOTES.noLength] } };
  // A scan that stopped part way says nothing about the rest of the video.
  if (m.cutScanSec != null) return { stop: { notes: [PACE_NOTES.partScan] } };
  if (pictureRunsPast(m, d)) return { stop: { notes: [PACE_NOTES.pictureLonger] } };
  return { cuts: m.cutTimes.filter((t) => t > 0), d };
}

/** From cut to cut, and from the last cut to the stated length: a last cut at or after it leaves no shot after it. */
function shotsBetween(cuts: number[], d: number): Shot[] {
  const edges = [0, ...cuts, d];
  return edges.slice(1).map((t, i) => ({ start: edges[i], sec: t - edges[i] })).filter((s) => s.sec > 0);
}

/**
 * The shots of one video, in order, by the rule its spread of shot lengths is worked out by (paceOf): the same cuts,
 * the same stated length. Null where that rule has no shots to give: the cut times were not kept, the length is not
 * known, the scan stopped part way, or the picture runs on well past the stated length. A shot before a cut that
 * falls a little after the stated length (within what a file ordinarily differs by) ends at that cut. Pure.
 */
export function shotsOf(m: Measurements): Shot[] | null {
  const b = basisOf(m);
  return "stop" in b ? null : shotsBetween(b.cuts, b.d);
}

/** The pace of one video from its measurements. Pure; never throws. */
export function paceOf(m: Measurements): VideoPace {
  const b = basisOf(m);
  if ("stop" in b) return b.stop;
  const { cuts, d } = b;
  const notes: string[] = [];
  const out: VideoPace = { cutsPerMin: r2((cuts.length / d) * 60), notes };

  if (d >= PACE.minPartsSec) {
    // In whole hundredths of a second: three times the cut's time over the length is 1 exactly on the first line.
    const d100 = Math.round(d * 100);
    const count = [0, 0, 0];
    for (const t of cuts) count[Math.min(2, Math.floor((3 * Math.round(t * 100)) / d100))] += 1;
    const third = d / 3;
    out.parts = Object.fromEntries(PACE_PARTS.map((name, i) => [name, { cuts: count[i], cutsPerMin: r2((count[i] / third) * 60) }])) as Record<PacePartName, PartPace>;
  } else notes.push(PACE_NOTES.tooShort);

  const shots = shotsBetween(cuts, d).map((s) => s.sec);
  if (shots.length >= PACE.minShotsForSpread) {
    const mean = shots.reduce((a, b) => a + b, 0) / shots.length;
    const sd = Math.sqrt(shots.reduce((a, s) => a + (s - mean) ** 2, 0) / shots.length);
    out.shotLengthCv = r2(sd / mean);
  } else notes.push(PACE_NOTES.fewShots);
  return out;
}
