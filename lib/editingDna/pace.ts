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
//   - shotLengthCv is the standard deviation of the shot lengths divided by
//     their mean; 0 is every shot the same length.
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
import type { Measurements } from "./types";

export const PACE = {
  /** A video shorter than this has no pace by part: each third would be under two seconds. */
  minPartsSec: 6,
  /** Fewer shots than this have no spread worth stating. */
  minShotsForSpread: 3,
} as const;

export const PACE_NOTES = {
  noCuts: "The picture was not scanned for cuts, so there is no pace to state.",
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

/** The pace of one video from its measurements. Pure; never throws. */
export function paceOf(m: Measurements): VideoPace {
  const notes: string[] = [];
  if (!m.cutTimes) return { notes: [PACE_NOTES.noCuts] };
  const d = m.durationSec;
  if (!(typeof d === "number" && d > 0)) return { notes: [PACE_NOTES.noLength] };
  // A scan that stopped part way says nothing about the rest of the video.
  if (m.cutScanSec != null) return { notes: [PACE_NOTES.partScan] };
  const cuts = m.cutTimes.filter((t) => t > 0 && t < d);
  const out: VideoPace = { cutsPerMin: r2((cuts.length / d) * 60), notes };

  if (d >= PACE.minPartsSec) {
    const third = d / 3;
    const count = [0, 0, 0];
    for (const t of cuts) count[Math.min(2, Math.floor(t / third))] += 1;
    out.parts = Object.fromEntries(PACE_PARTS.map((name, i) => [name, { cuts: count[i], cutsPerMin: r2((count[i] / third) * 60) }])) as Record<PacePartName, PartPace>;
  } else notes.push(PACE_NOTES.tooShort);

  const edges = [0, ...cuts, d];
  const shots = edges.slice(1).map((t, i) => t - edges[i]).filter((s) => s > 0);
  if (shots.length >= PACE.minShotsForSpread) {
    const mean = shots.reduce((a, b) => a + b, 0) / shots.length;
    const sd = Math.sqrt(shots.reduce((a, s) => a + (s - mean) ** 2, 0) / shots.length);
    out.shotLengthCv = r2(sd / mean);
  } else notes.push(PACE_NOTES.fewShots);
  return out;
}
