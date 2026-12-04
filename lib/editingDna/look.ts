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
//   saturation  the average strength of colour, 0 (grey) to 1
//   warmth      red against blue: the average of the red-difference channel
//               minus the blue-difference one, -1 (blue) to 1 (red and orange)
// These four definitions are SOCIA's own. They say what the file's picture
// measures as; they are not a grade, a preset or a look anyone named ("Do not
// claim to identify a specific preset without reliable evidence").
//
// A video file keeps its picture in one of two ranges: full (0 to 255) or the
// narrower broadcast range (luma 16 to 235, colour 16 to 240). ./readFile.ts
// has ffmpeg bring every frame into the broadcast range before it is measured
// (a file marked as full range is converted; one that says nothing is taken
// to be broadcast range already, which is what video files are unless they
// say otherwise), so the numbers here are always shares of that one range and
// two files of the same picture measure the same.
//
// The sound. ffmpeg's `ebur128` filter measures loudness the way broadcast
// and the platforms do (EBU R 128): the programme's integrated loudness in
// LUFS and its true peak in dBFS, in a summary at the end of its log. The
// summary's loudness range is not kept: over a video as short as a Reel it
// rests on too few stretches of sound to mean anything (a steady three-second
// tone can read as a range of 20 LU).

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
  // Broadcast range: luma 16 to 235, colour 16 to 240 around 128.
  const [black, lumaSpan, chromaSpan] = [16, 219, 112];
  const mean = (of: (v: Record<Key, number>) => number) => whole.reduce((a, f) => a + of(f.v), 0) / whole.length;
  return {
    frames: whole.length,
    lastSec: Math.max(...whole.map((f) => f.t)),
    brightness: mean((v) => clamp((v.YAVG - black) / lumaSpan, 0, 1)),
    contrast: mean((v) => clamp((v.YHIGH - v.YLOW) / lumaSpan, 0, 1)),
    saturation: mean((v) => clamp(v.SATAVG / chromaSpan, 0, 1)),
    warmth: mean((v) => clamp((v.VAVG - v.UAVG) / (2 * chromaSpan), -1, 1)),
  };
}

export type Loudness = {
  /** Integrated loudness, LUFS. */
  lufs: number;
  /** True peak, dBFS; null when the summary did not state one (a peak of nothing is "-inf"). */
  peakDb: number | null;
};

/** ffmpeg states -70 LUFS when nothing in the sound was loud enough to measure. */
export const LOUDNESS_FLOOR = -70;

/**
 * The loudness from ebur128's summary at the end of ffmpeg's log. Null when there is no summary, or when the
 * integrated loudness is at the tool's floor: nothing was loud enough to measure, so no loudness is stated.
 */
export function loudnessFrom(log: string): Loudness | null {
  const at = log.lastIndexOf("Summary:");
  if (at < 0) return null;
  const summary = log.slice(at);
  const i = summary.match(/^\s*I:\s*(-?[\d.]+)\s+LUFS\s*$/m);
  if (!i) return null;
  const lufs = Number(i[1]);
  if (!Number.isFinite(lufs) || lufs <= LOUDNESS_FLOOR) return null;
  const peak = summary.match(/^\s*Peak:\s*(-?[\d.]+)\s+dBFS\s*$/m);
  return { lufs, peakDb: peak && Number.isFinite(Number(peak[1])) ? Number(peak[1]) : null };
}
