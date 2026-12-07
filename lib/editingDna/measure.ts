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

import { MUSIC_LIKELY_AT } from "@/lib/audio/features";
import { SPEECH_SHARE } from "@/lib/voiceRead";
import { measurements, type Measurements } from "./types";

export type RawMeasure = {
  /** The file's length, seconds; null when the file did not say. */
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  /** Where the picture changes, seconds from the start; null when the picture could not be scanned. */
  cutTimes?: number[] | null;
  /**
   * Where one picture is mixed into the next (./blends.ts), each at its middle with about how long it takes; null or
   * absent when they were not looked for. Counted among the changes of shot only when the cuts are known.
   */
  blends?: { atSec: number; lengthSec: number }[] | null;
  /**
   * Where the text over the picture likely changes inside a shot (./textChanges.ts): a detector's likelihood, not a
   * measurement. Null or absent when it was not looked for. Kept only beside cut times that were kept one by one
   * (without them nothing could say a change of text is not at a change of shot).
   */
  textChanges?: number[] | null;
  /** How many seconds from the start the cut scan covered; absent = the whole picture. */
  scanSec?: number | null;
  /** Where the picture in the file ends, seconds, when that was read from the file itself; absent = taken to be the file's length. Shot lengths are measured to here. */
  pictureSec?: number | null;
  /** Whether the file has a sound track; null when unknown. */
  hasAudio?: boolean | null;
  /** Share of the video that is silence; null unless measured over sound that covers the video's length (see `covers`). */
  silenceShare?: number | null;
  /**
   * What the speech detector (lib/voiceRead.ts) and the music detector (lib/audio/features.ts) made of that same
   * sound: likelihoods, not measurements. Kept only beside a share of silence, so only for sound that covers the video.
   */
  speech?: { likely: boolean; glideShare: number } | null;
  music?: { likely: boolean; score: number } | null;
  /** How the picture measures (./look.ts), only when the frames measured cover the video; null or absent when not measured. */
  look?: { frames: number; brightness: number; contrast: number; saturation: number; warmth: number } | null;
  /** How loud the sound is (./look.ts), only when the sound covers the video; null or absent when not measured. */
  loudness?: { lufs: number; peakDb: number | null } | null;
};

export const MEASURE_LIMITS = {
  joins: "Cuts are found where the picture changes all at once. A dissolve, a wipe or any other gradual change between shots was not looked for here, so there can be more shots than are counted. A fast camera move can read as a cut.",
  joinsAndBlends: "Changes of shot are found where the picture changes all at once (a cut) or is mixed into the next (a dissolve, a dip through black). A wipe, a slide, a whip or a dissolve between two moving shots is not found, so there can be more shots than are counted. A fast camera move can read as a cut.",
  partial: (sec: number) => `Shot lengths were measured over the first ${sec} seconds only.`,
  noPicture: "The picture could not be scanned, so no cut or shot length was measured.",
  noLength: "The picture was scanned, but there is no usable length for the video, so the cuts are kept and no shot length was measured.",
  manyCuts: (n: number) => `${n} cuts were found, more than SOCIA keeps one by one. Their number and the shot lengths are kept; their times are not.`,
  odd: (what: string) => `The file reports a ${what} outside what SOCIA records, so it was left out.`,
  oddMeasured: (what: string) => `The ${what} that was measured is outside what SOCIA records, so it was left out.`,
  oddHeard: (what: "speech" | "music") => `What the ${what} detector gave is outside what SOCIA records, so it was left out.`,
  unrecorded: "These measurements did not fit what SOCIA records, so none was kept.",
  // As for speech: no figure of how often it is right, because none was measured (nothing was marked by a person to
  // measure it against). What it misses and what it takes for text follows from its rule (./textChanges.ts).
  text: "Where the text over the picture changes inside a shot is a detector's likelihood, not a measurement, and how often it is right is not known. Text that moves, is on screen for under half a second or changes near a change of shot can be missed, and text in the scene can be taken for it.",
  textNoCuts: "The changes of shot were too many to keep one by one, so where the text likely changes was not kept either.",
  manyText: (n: number) => `${n} likely changes of text were found, more than SOCIA keeps, so none was kept.`,
  look: "Brightness, contrast, saturation and warmth are averages over frames taken twice a second through the video. They say how the picture measures, not which grade or filter was used.",
  // No figure of how often it is right is given, and nothing is said of which way it errs: the detector's own
  // record (lib/voiceRead.ts: 57 clips, one quiet voice missed) is of other sound than a whole video, and the only
  // other use of the detector hears the first 45 seconds of a Reel. A reading's notes are shown to the customer, so
  // the note says only what holds here. That a voice in a small part can be missed follows from the detector's rule
  // itself: it needs a share of the whole sound.
  speech: "Whether someone speaks is a detector's likelihood, not a measurement, and how often it is right over a whole video is not known. A voice in a small part of a long video can be missed.",
  music: "Whether music plays is a detector's likelihood, not a measurement, from how steady a beat is, how little the sound stops and how tonal it is. No accuracy is known for it. A steady tonal sound, such as a held tone, scores as music.",
} as const;

/** The limits of lib/editingDna/types.ts `measurements`. A value outside them is left out and said so; it never stops the others. */
const MAX = { seconds: 36_000, side: 16_384, fpsMin: 1, fpsMax: 240, cutTimes: 2000, blendSec: 10, textChanges: 400 } as const;

/**
 * Whether a track that runs for `have` seconds covers a video of `length`
 * seconds: it may stop short by half a second, or by 2% of a long video, which
 * is what an ordinary file's sound and picture differ by. Used to call a
 * reading whole; never to make a number: lengths are always measured to where
 * the track really ends. Pure.
 */
export const covers = (have: number, length: number): boolean => have >= length - Math.max(0.5, length * 0.02);

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const fin = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);
/** The limits of `measurements` for the look and the loudness. */
const LOOK = { framesMax: 100_000 } as const;
const LOUD = { lufsMin: -70, lufsMax: 5, peakMax: 10 } as const;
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
 * picture ends (`pictureSec` when it was read from the file, else the stated
 * length), or where the scan stopped if that was sooner.
 * Never throws: a file that reports something outside what SOCIA records (a
 * container's nominal 1000 frames a second, a frame larger than any real one)
 * loses that one number, with the reason, and keeps the rest.
 */
export function measurementsFrom(raw: RawMeasure): { measurements: Measurements; limitations: string[] } {
  const m: Measurements = {};
  const limitations: string[] = [];
  let duration: number | null = null;
  // A length that rounds to nothing is no length.
  if (pos(raw.durationSec) && r2(raw.durationSec) > 0) {
    if (raw.durationSec <= MAX.seconds) duration = m.durationSec = r2(raw.durationSec);
    else limitations.push(MEASURE_LIMITS.odd("length"));
  }
  if (pos(raw.width) && pos(raw.height)) {
    const w = Math.round(raw.width), h = Math.round(raw.height);
    if (w >= 1 && h >= 1 && w <= MAX.side && h <= MAX.side) {
      m.width = w;
      m.height = h;
      const aspect = aspectOf(w, h);
      if (/^\d{1,3}:\d{1,3}$/.test(aspect)) m.aspect = aspect;
    } else limitations.push(MEASURE_LIMITS.odd("frame size"));
  }
  if (pos(raw.fps)) {
    if (raw.fps >= MAX.fpsMin && raw.fps <= MAX.fpsMax) m.fps = r2(raw.fps);
    else limitations.push(MEASURE_LIMITS.odd("frame rate"));
  }

  // A scan that covered no time scanned nothing, whatever cut list came with it.
  const scannedNothing = typeof raw.scanSec === "number" && !(raw.scanSec > 0);
  if (raw.cutTimes && !scannedNothing) {
    const scan = pos(raw.scanSec) && raw.scanSec <= MAX.seconds ? raw.scanSec : null;
    // Where the picture ends: read from the file when it was, else the file's stated length.
    const picture = pos(raw.pictureSec) && raw.pictureSec <= MAX.seconds ? raw.pictureSec : null;
    const pictureEnd = picture ?? duration;
    const scanned = scan != null ? (pictureEnd != null ? Math.min(scan, pictureEnd) : scan) : pictureEnd;
    // Rounded first, then kept only strictly inside the scanned part: a cut that rounds onto the start or the end is not a cut.
    const end = scanned != null ? r2(scanned) : null;
    const within = (t: number) => t > 0 && t <= MAX.seconds && (end == null || t < end);
    const sharp = Array.from(new Set(raw.cutTimes.filter((t) => Number.isFinite(t)).map(r2).filter(within))).sort((a, b) => a - b);
    // Blends, where they were looked for: each a change of shot at its middle, unless a cut is already at that moment.
    const looked = Array.isArray(raw.blends);
    const blends = new Map<number, number>();
    if (looked) for (const b of raw.blends!) {
      const t = Number.isFinite(b?.atSec) ? r2(b.atSec) : Number.NaN;
      if (within(t) && !sharp.includes(t) && !blends.has(t) && Number.isFinite(b.lengthSec) && b.lengthSec > 0) blends.set(t, Math.min(MAX.blendSec, r2(b.lengthSec)));
    }
    const cuts = [...sharp, ...blends.keys()].sort((a, b) => a - b);
    m.cuts = cuts.length;
    if (cuts.length <= MAX.cutTimes) {
      m.cutTimes = cuts;
      if (looked) { m.blendTimes = cuts.filter((t) => blends.has(t)); m.blendSec = m.blendTimes.map((t) => blends.get(t)!); }
    } else limitations.push(MEASURE_LIMITS.manyCuts(cuts.length));
    // Where the text likely changes, where that was looked for: inside the scanned part, never at a change of shot.
    if (Array.isArray(raw.textChanges) && !m.cutTimes) limitations.push(MEASURE_LIMITS.textNoCuts);
    else if (Array.isArray(raw.textChanges)) {
      const text = Array.from(new Set(raw.textChanges.filter((t) => Number.isFinite(t)).map(r2).filter((t) => within(t) && !cuts.includes(t)))).sort((a, b) => a - b);
      if (text.length <= MAX.textChanges) { m.likelyTextChanges = text; limitations.push(MEASURE_LIMITS.text); }
      else limitations.push(MEASURE_LIMITS.manyText(text.length));
    }
    if (scanned != null && scanned > 0) {
      const edges = [0, ...cuts, r2(scanned)];
      const shots = edges.slice(1).map((t, i) => r2(t - edges[i])).filter((s) => s > 0);
      const sorted = [...shots].sort((a, b) => a - b);
      if (shots.length) {
        m.avgShotSec = r2(shots.reduce((a, b) => a + b, 0) / shots.length);
        m.medianShotSec = r2(sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
        m.openingShotSec = shots[0];
      }
      // Not the whole video: its length is not stated, the scan stopped before the picture did, or the picture
      // itself stops short of the stated length by more than an ordinary file's does.
      const partial = duration == null || r2(scanned) < r2(pictureEnd ?? scanned) || (picture != null && !covers(picture, duration));
      if (partial) { m.cutScanSec = r2(scanned); limitations.push(MEASURE_LIMITS.partial(r2(scanned))); }
    } else limitations.push(MEASURE_LIMITS.noLength);
    limitations.push(looked ? MEASURE_LIMITS.joinsAndBlends : MEASURE_LIMITS.joins);
  } else limitations.push(MEASURE_LIMITS.noPicture);

  if (typeof raw.hasAudio === "boolean") m.hasAudio = raw.hasAudio;
  // Nothing is heard in a file with no sound; a share is kept only when the sound was there to measure.
  if (raw.hasAudio !== false) {
    if (share(raw.silenceShare)) m.silenceShare = r2(raw.silenceShare);
    // The detectors' judgements: only where the sound was read over the whole video (a share of silence was kept),
    // each with the number it decided from, and only when the two agree by the detector's own rule.
    if (m.hasAudio === true && m.silenceShare != null) {
      const s = raw.speech;
      if (s && typeof s.likely === "boolean" && share(s.glideShare)) {
        if (!s.likely || r2(s.glideShare) >= SPEECH_SHARE) { m.speechLikely = s.likely; m.speechGlideShare = r2(s.glideShare); }
        else limitations.push(MEASURE_LIMITS.oddHeard("speech"));
      } else if (s) limitations.push(MEASURE_LIMITS.oddHeard("speech"));
      if (m.speechLikely != null) limitations.push(MEASURE_LIMITS.speech);
      const mu = raw.music;
      if (mu && typeof mu.likely === "boolean" && share(mu.score)) {
        const score = r2(mu.score);
        if (mu.likely === score >= MUSIC_LIKELY_AT) { m.musicLikely = mu.likely; m.musicScore = score; limitations.push(MEASURE_LIMITS.music); }
        else limitations.push(MEASURE_LIMITS.oddHeard("music"));
      } else if (mu) limitations.push(MEASURE_LIMITS.oddHeard("music"));
    }
    // Loudness is kept as the tool states it, to a tenth. A peak outside what SOCIA records is left out by itself; a
    // loudness outside it takes the peak with it.
    const l = raw.loudness;
    if (l && fin(l.lufs)) {
      if (l.lufs >= LOUD.lufsMin && l.lufs <= LOUD.lufsMax) {
        m.loudnessLufs = r1(l.lufs);
        // No peak (a peak of nothing) is simply absent; one outside what is recorded is left out and said.
        if (fin(l.peakDb)) {
          if (l.peakDb >= LOUD.lufsMin && l.peakDb <= LOUD.peakMax) m.truePeakDb = r1(l.peakDb);
          else limitations.push(MEASURE_LIMITS.oddMeasured("true peak"));
        }
      } else limitations.push(MEASURE_LIMITS.oddMeasured("loudness"));
    }
  }
  // The look is four numbers from the same frames: all of them, or none.
  const k = raw.look;
  if (k) {
    const ok = Number.isInteger(k.frames) && k.frames >= 1 && k.frames <= LOOK.framesMax
      && [k.brightness, k.contrast, k.saturation].every((v) => fin(v) && v >= 0 && v <= 1) && fin(k.warmth) && k.warmth >= -1 && k.warmth <= 1;
    if (ok) {
      Object.assign(m, { brightness: r2(k.brightness), contrast: r2(k.contrast), saturation: r2(k.saturation), warmth: r2(k.warmth), lookFrames: k.frames });
      limitations.push(MEASURE_LIMITS.look);
    } else limitations.push(MEASURE_LIMITS.oddMeasured("look of the picture"));
  }
  // The store's schema has the last word. Whatever it would refuse is not kept, and the caller is told, not thrown at.
  const checked = measurements.safeParse(m);
  return checked.success ? { measurements: checked.data, limitations } : { measurements: {}, limitations: [...limitations, MEASURE_LIMITS.unrecorded] };
}

/**
 * Whether a reading holds the cuts and the silence over the whole video: the
 * cuts and the shot lengths to the end of the file (so the length was known
 * and the scan was not partial), and, unless the file has no sound track, the
 * share of silence. Anything less is a partial reading. Not part of it: the
 * frame's size and rate (a file may not state them), and the picture's look
 * and the sound's loudness, which were added later and each say in the
 * reading's own notes when they could not be measured. Pure.
 */
export function wholeReading(m: Measurements): boolean {
  const picture = m.cuts != null && m.avgShotSec != null && m.cutScanSec == null;
  const sound = m.hasAudio === false || (m.hasAudio === true && m.silenceShare != null);
  return picture && sound;
}
