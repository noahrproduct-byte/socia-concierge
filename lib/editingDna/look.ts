// How a video's picture looks and how loud its sound is, read from what
// ffmpeg prints (brief sections 14 and 15: "Use deterministic analysis where
// appropriate instead of relying on expensive AI calls for every measurable
// property"). Pure: text in, numbers out. No model is asked anything.
//
// The picture. ffmpeg's `signalstats` filter measures each frame it is given;
// ./readFile.ts gives it LOOK_FPS frames a second of the whole video, made
// small and 8 bits deep first, and `metadata=mode=print` prints what it
// measured. Four numbers are kept, each the plain average over those frames:
//   brightness  the average luma, 0 (black) to 1 (white)
//   contrast    how far apart a frame's dark and light parts are: its 90th
//               percentile of luma minus its 10th, 0 to 1
//   saturation  the average strength of colour, 0 (grey) to 1 (the strongest
//               colour the range can hold; a pure red measures about 0.7)
//   warmth      red against blue: the average of the red-difference channel
//               minus the blue-difference one, -1 (blue) to 1 (red and orange)
// These four definitions are SOCIA's own. They say what the file's picture
// measures as; they are not a grade, a preset or a look anyone named ("Do not
// claim to identify a specific preset without reliable evidence").
//
// A video file keeps its picture in one of two ranges (full, 0 to 255, or the
// narrower broadcast range: luma 16 to 235, colour 16 to 240) and turns
// colours into its numbers by one of several matrices (BT.601, BT.709). The
// same picture stored two ways holds different numbers. ./readFile.ts has
// ffmpeg bring every frame into the broadcast range and the BT.709 matrix
// before it is measured, so the numbers here are always shares of that one
// range, and two files of the same picture that each say how they are stored
// measure the same. A file that does not say is taken the way ffmpeg takes
// it (broadcast range, BT.601). Whether that is right for a given file cannot
// be checked from the file; where it is wrong (an untagged file stored with
// BT.709, which is common for HD video) its colours measure a little off: in
// one test a strength of colour of 0.65 where the tagged file gave 0.68.
//
// The sound. ffmpeg's `ebur128` filter measures loudness by the broadcast
// standard EBU R 128: the programme's integrated loudness in LUFS and its
// true peak in dBFS, in a summary at the end of its log. The measure works on
// stretches of 0.4 seconds, so sound shorter than that has no loudness, and
// the tool then states its floor (-70 LUFS), as it does for sound with
// nothing loud enough in it. The summary's loudness range is not kept: over a
// video as short as a Reel it rests on too few stretches of sound to mean
// anything (a steady three-second tone can read as a range of 20 LU).

/** How many frames a second of the video the look is measured on. */
export const LOOK_FPS = 2;

export type LookStats = {
  /** How many frames were measured. */
  frames: number;
  /** When the last measured frame is shown, seconds from the start. */
  lastSec: number;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
};

const KEYS = ["YAVG", "YLOW", "YHIGH", "SATAVG", "UAVG", "VAVG"] as const;
type Key = (typeof KEYS)[number];
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * The look of a picture from signalstats' printed measurements of 8-bit frames in the broadcast range. A frame that
 * lacks any of the six values it needs is left out. Null when no frame is whole: nothing was measured, which is not
 * the same as a picture that measures as nothing.
 */
export function lookFrom(printed: string): LookStats | null {
  const frames: { t: number; v: Partial<Record<Key, number>> }[] = [];
  for (const line of printed.split("\n")) {
    const head = line.match(/^frame:\s*\d+\s+pts:\s*\S+\s+pts_time:\s*(-?[\d.]+)/);
    if (head) { frames.push({ t: Number(head[1]), v: {} }); continue; }
    const kv = line.match(/^lavfi\.signalstats\.([A-Z]+)=(-?[\d.]+(?:e[+-]?\d+)?)\s*$/);
    if (!kv || !frames.length) continue;
    const key = kv[1] as Key;
    if ((KEYS as readonly string[]).includes(key)) frames[frames.length - 1].v[key] = Number(kv[2]);
  }
  const whole = frames.filter((f) => Number.isFinite(f.t) && f.t >= 0 && KEYS.every((k) => Number.isFinite(f.v[k]))) as { t: number; v: Record<Key, number> }[];
  if (!whole.length) return null;
  // Broadcast range: luma 16 to 235; each colour channel 16 to 240, so up to 112 either side of 128. The strength
  // of a colour is its distance from grey across both channels, which can reach 112 times the square root of two.
  const [black, lumaSpan, chromaSpan] = [16, 219, 112];
  const strongest = chromaSpan * Math.SQRT2;
  const mean = (of: (v: Record<Key, number>) => number) => whole.reduce((a, f) => a + of(f.v), 0) / whole.length;
  return {
    frames: whole.length,
    lastSec: Math.max(...whole.map((f) => f.t)),
    brightness: mean((v) => clamp((v.YAVG - black) / lumaSpan, 0, 1)),
    contrast: mean((v) => clamp((v.YHIGH - v.YLOW) / lumaSpan, 0, 1)),
    saturation: mean((v) => clamp(v.SATAVG / strongest, 0, 1)),
    warmth: mean((v) => clamp((v.VAVG - v.UAVG) / (2 * chromaSpan), -1, 1)),
  };
}

export type Loudness = {
  /** Integrated loudness, LUFS. */
  lufs: number;
  /** True peak, dBFS; null when the summary did not state one (a peak of nothing is "-inf"). */
  peakDb: number | null;
};

/** ffmpeg states -70 LUFS when it measured no loudness: the sound is shorter than the 0.4 seconds the measure works on, or nothing in it is loud enough. */
export const LOUDNESS_FLOOR = -70;

/**
 * The loudness from ebur128's summary at the end of ffmpeg's log. "none": the summary is there and states the
 * tool's floor, so no loudness was measured (too short or too quiet; the summary does not say which). Null: there
 * is no summary, or no loudness in it that can be read, so nothing is known.
 */
export function loudnessFrom(log: string): Loudness | "none" | null {
  const at = log.lastIndexOf("Summary:");
  if (at < 0) return null;
  const summary = log.slice(at);
  const i = summary.match(/^\s*I:\s*(-?[\d.]+)\s+LUFS\s*$/m);
  if (!i) return null;
  const lufs = Number(i[1]);
  if (!Number.isFinite(lufs)) return null;
  if (lufs <= LOUDNESS_FLOOR) return "none";
  const peak = summary.match(/^\s*Peak:\s*(-?[\d.]+)\s+dBFS\s*$/m);
  return { lufs, peakDb: peak && Number.isFinite(Number(peak[1])) ? Number(peak[1]) : null };
}
