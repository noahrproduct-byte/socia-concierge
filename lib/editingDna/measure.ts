// A video's measured numbers (brief section 7), worked out from what the
// existing analysers already read: the cut times and the file's length from
// ffmpeg's scene detection (lib/nicheScan/editing.ts readSceneLog), the frame
// size and rate from the file, and what the sound measures. No model is asked
// for anything a stopwatch could answer. Pure.
//
// Honest about its limits, in the record itself:
//   - Scene detection cannot tell a dissolve or a whip from a cut, and a fast
//     camera move can read as one (lib/nicheScan/editing.ts).
//   - When only the first seconds were scanned, the shot numbers describe those
//     seconds: `cutScanSec` says how many, and no number is stretched to the
//     whole video.
//   - A number that was not measured is absent, never zero and never guessed.

import { measurements, type Measurements } from "./types";

export type RawMeasure = {
  /** The file's length, seconds; null when the file did not say. */
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  /** Where the picture changes, seconds from the start; null when the picture could not be scanned. */
  cutTimes?: number[] | null;
  /** How many seconds from the start the cut scan covered; absent = the whole file. */
  scanSec?: number | null;
  /** Whether the file has a sound track; null when unknown. */
  hasAudio?: boolean | null;
  /** Share of the length with speech, silence; null when not measured. */
  speechShare?: number | null;
  silenceShare?: number | null;
  musicPresent?: boolean | null;
};

export const MEASURE_LIMITS = {
  joins: "Cuts are found where the picture changes sharply. A dissolve or a whip counts as a cut, and a fast camera move can read as one.",
  partial: (sec: number) => `Shot lengths were measured over the first ${sec} seconds only.`,
  noPicture: "The picture could not be scanned, so no cut or shot length was measured.",
} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const share = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;

function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a; }

/** "9:16" from a frame size; the common short-form shapes are named exactly, others reduced. Pure. */
export function aspectOf(width: number, height: number): string {
  const ratio = width / height;
  for (const [w, h] of [[9, 16], [16, 9], [1, 1], [4, 5], [5, 4], [3, 4], [4, 3]] as const) if (Math.abs(ratio - w / h) < 0.01) return `${w}:${h}`;
  const g = gcd(Math.round(width), Math.round(height)) || 1;
  const w = Math.round(width / g), h = Math.round(height / g);
  return w <= 999 && h <= 999 ? `${w}:${h}` : `${Math.round(ratio * 100)}:100`;
}

/**
 * The measurements of one video, and what could not be measured, in words.
 * Shot numbers come from the scanned part only: the last shot ends where the
 * scan ended, which is the end of the video only when the whole file was scanned.
 */
export function measurementsFrom(raw: RawMeasure): { measurements: Measurements; limitations: string[] } {
  const m: Measurements = {};
  const limitations: string[] = [];
  const duration = pos(raw.durationSec) ? r2(raw.durationSec) : null;
  if (duration != null) m.durationSec = duration;
  if (pos(raw.width) && pos(raw.height)) {
    m.width = Math.round(raw.width);
    m.height = Math.round(raw.height);
    m.aspect = aspectOf(m.width, m.height);
  }
  if (pos(raw.fps)) m.fps = r2(raw.fps);

  if (raw.cutTimes) {
    const scanned = pos(raw.scanSec) ? (duration != null ? Math.min(raw.scanSec, duration) : raw.scanSec) : duration;
    if (scanned != null && scanned > 0) {
      const cuts = Array.from(new Set(raw.cutTimes.filter((t) => Number.isFinite(t) && t > 0 && t < scanned).map(r2))).sort((a, b) => a - b);
      const edges = [0, ...cuts, r2(scanned)];
      const shots = edges.slice(1).map((t, i) => r2(t - edges[i])).filter((s) => s > 0);
      const sorted = [...shots].sort((a, b) => a - b);
      m.cutTimes = cuts;
      m.cuts = cuts.length;
      if (shots.length) {
        m.avgShotSec = r2(shots.reduce((a, b) => a + b, 0) / shots.length);
        m.medianShotSec = r2(sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
        m.openingShotSec = shots[0];
      }
      const partial = duration == null || r2(scanned) < duration;
      if (partial) { m.cutScanSec = r2(scanned); limitations.push(MEASURE_LIMITS.partial(r2(scanned))); }
      limitations.push(MEASURE_LIMITS.joins);
    } else limitations.push(MEASURE_LIMITS.noPicture);
  } else limitations.push(MEASURE_LIMITS.noPicture);

  if (typeof raw.hasAudio === "boolean") m.hasAudio = raw.hasAudio;
  // Nothing is heard in a file with no sound; a share is kept only when the sound was there to measure.
  if (raw.hasAudio !== false) {
    if (share(raw.speechShare)) m.speechShare = r2(raw.speechShare);
    if (share(raw.silenceShare)) m.silenceShare = r2(raw.silenceShare);
    if (typeof raw.musicPresent === "boolean") m.musicPresent = raw.musicPresent;
  }
  return { measurements: measurements.parse(m), limitations };
}
