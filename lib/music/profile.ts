// What a playlist song sounds like, measured from the file itself (Noah's brief 2026-12-12, music intelligence): its
// tempo and where the beats fall, how loud it plays second by second, its sections (quiet, building, full, ending),
// its builds and drops, the beats a cut or a change of song can land on, and what kind of video it suits. Measured
// once per file in the browser (lib/audio/features.ts levels and beat, the same reading the editor already makes) and
// stored with the track, so a song is never measured twice and no AI is used. Every field says only what the levels
// show: a song with no steady beat has no tempo, and its mood is "unknown" rather than guessed. Pure.

import type { Mood } from "./mood";

/** Bump when the reading changes: a stored profile of an older version is measured again. */
export const PROFILE_VERSION = 1;
/** The envelope is kept at this many points a second (enough to find sections and drops, small enough to store). */
const ENV_HZ = 2;

export type SectionKind = "quiet" | "build" | "full" | "ending";
export type TrackProfile = {
  v: number;
  durationSec: number;
  /** null: no steady beat was found */
  bpm: number | null;
  /** seconds from the start to the first beat */
  beatOffsetSec: number | null;
  /** how sure the tempo reading is, 0 to 1 */
  beatConfidence: number;
  /** average loudness, 0 (near silent) to 1 (loud and dense) */
  energy: number;
  /** how much the loudness moves: 0 steady, 1 big swings */
  dynamics: number;
  /** loudness every half second, 0 to 1 */
  envelope: number[];
  sections: { start: number; end: number; kind: SectionKind }[];
  /** where the music rises sharply after a build (seconds) */
  drops: number[];
  /** beats on section changes: good places for a cut, a transition or a change of song (seconds) */
  transitionPoints: number[];
  /** read from tempo and energy only; null when they don't say */
  mood: Mood | null;
  /** 0 to 1: how well it sits under each kind of video, from tempo, energy and how much it moves */
  fit: { dialogue: number; cinematic: number; montage: number; process: number };
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const r2 = (n: number) => Math.round(n * 100) / 100;
const db = (x: number) => 20 * Math.log10(Math.max(1e-6, x));

/** The beat times in [from, to), from a profile's tempo and first beat. */
export function beatsBetween(p: Pick<TrackProfile, "bpm" | "beatOffsetSec">, from: number, to: number): number[] {
  if (!p.bpm || p.bpm <= 0 || p.beatOffsetSec == null) return [];
  const step = 60 / p.bpm, out: number[] = [];
  let k = Math.max(0, Math.ceil((from - p.beatOffsetSec) / step));
  for (let t = p.beatOffsetSec + k * step; t < to && out.length < 2000; t = p.beatOffsetSec + ++k * step) out.push(r2(t));
  return out;
}

/**
 * The profile from the song's levels (`rms`, one value every `hopMs`) and its beat (lib/audio/features.ts beatOf).
 */
export function profileFrom(args: { rms: Float32Array | number[]; hopMs?: number; durationSec: number; beat: { bpm: number; offsetSec: number; confidence?: number } | null }): TrackProfile {
  const hop = (args.hopMs ?? 10) / 1000;
  const rms = Array.from(args.rms);
  const per = Math.max(1, Math.round(1 / ENV_HZ / hop));
  // Loudness per half second in dBFS, then onto 0..1 between -50 dB (near silent) and -8 dB (loud and dense).
  const dbs: number[] = [];
  for (let i = 0; i < rms.length; i += per) {
    const w = rms.slice(i, i + per);
    dbs.push(db(Math.sqrt(w.reduce((a, x) => a + x * x, 0) / Math.max(1, w.length))));
  }
  const envelope = dbs.map((d) => r2(clamp01((d + 50) / 42)));
  const audible = envelope.filter((e) => e > 0.05);
  const energy = r2(audible.length ? audible.reduce((a, x) => a + x, 0) / audible.length : 0);
  const sorted = [...audible].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  const dynamics = r2(clamp01((q(0.9) - q(0.1)) / 0.5));

  // Sections: the envelope smoothed over 4 s and cut where it settles into a new level.
  const smooth = envelope.map((_, i) => { const w = envelope.slice(Math.max(0, i - 4), i + 5); return w.reduce((a, x) => a + x, 0) / w.length; });
  const hi = q(0.7), lo = q(0.3);
  const kindAt = (i: number): SectionKind => {
    if (i >= smooth.length - 2 * ENV_HZ && smooth[i] < hi) return "ending";
    if (smooth[i] >= hi) return "full";
    if (smooth[i] <= lo) return "quiet";
    return smooth[Math.min(smooth.length - 1, i + 2 * ENV_HZ)] > smooth[i] + 0.04 ? "build" : smooth[i] > (hi + lo) / 2 ? "full" : "quiet";
  };
  const sections: TrackProfile["sections"] = [];
  smooth.forEach((_, i) => {
    const kind = kindAt(i), t = i / ENV_HZ, last = sections.at(-1);
    if (last && last.kind === kind) last.end = r2(Math.min(args.durationSec, t + 1 / ENV_HZ));
    else sections.push({ start: r2(t), end: r2(Math.min(args.durationSec, t + 1 / ENV_HZ)), kind });
  });
  // Sections under 3 s fold into the one before: a bar of quiet is not a section.
  const merged: TrackProfile["sections"] = [];
  for (const s of sections) {
    const last = merged.at(-1);
    if (last && (s.end - s.start < 3 || last.kind === s.kind)) last.end = s.end;
    else merged.push({ ...s });
  }

  // Drops: a rise of a fifth of the range within a second, after at least 2 s at a lower level.
  const drops: number[] = [];
  for (let i = 2 * ENV_HZ; i < envelope.length; i++) {
    const before = envelope.slice(i - 2 * ENV_HZ, i - 1);
    const rise = envelope[i] - Math.max(...before);
    if (rise >= 0.2 && (!drops.length || i / ENV_HZ - drops.at(-1)! > 4)) drops.push(r2(i / ENV_HZ));
  }

  const beat = args.beat && args.beat.bpm > 0 ? args.beat : null;
  const conf = r2(clamp01(beat?.confidence ?? (beat ? 0.5 : 0)));
  const bpm = beat ? Math.round(beat.bpm) : null;
  const snap = (t: number) => { if (!beat) return r2(t); const step = 60 / beat.bpm; return r2(beat.offsetSec + Math.round((t - beat.offsetSec) / step) * step); };
  const transitionPoints = [...new Set([...merged.slice(1).map((s) => s.start), ...drops].map(snap))].filter((t) => t > 0 && t < args.durationSec).sort((a, b) => a - b).slice(0, 24);

  // Mood only where tempo and energy agree; otherwise none.
  const mood: Mood | null = bpm == null ? (energy < 0.45 && dynamics < 0.4 ? "calm" : null)
    : bpm >= 118 && energy >= 0.55 ? "upbeat"
    : bpm <= 90 && energy < 0.5 ? "calm"
    : dynamics >= 0.6 && drops.length ? "dramatic"
    : null;

  const tempo = bpm ?? 0;
  const fit = {
    // Under someone talking: steady, not dense, not fast.
    dialogue: r2(clamp01(1 - energy * 0.8 - dynamics * 0.5 + (tempo && tempo <= 110 ? 0.2 : 0))),
    // Rises and falls: builds and drops carry a scene.
    cinematic: r2(clamp01(dynamics * 0.7 + (drops.length ? 0.2 : 0) + (merged.some((s) => s.kind === "build") ? 0.15 : 0))),
    // Fast cuts: a strong steady beat and energy.
    montage: r2(clamp01((tempo >= 110 ? 0.4 : tempo >= 95 ? 0.2 : 0) + energy * 0.5 + conf * 0.3)),
    // A satisfying process: a steady beat that doesn't swing.
    process: r2(clamp01((bpm ? 0.35 : 0) + conf * 0.3 + (1 - dynamics) * 0.35)),
  };

  return { v: PROFILE_VERSION, durationSec: r2(args.durationSec), bpm, beatOffsetSec: beat ? r2(beat.offsetSec) : null, beatConfidence: conf, energy, dynamics, envelope: envelope.slice(0, 360), sections: merged.slice(0, 40), drops: drops.slice(0, 20), transitionPoints, mood, fit };
}

export type VideoKind = keyof TrackProfile["fit"];

/** A stored profile read back, every field checked and bounded; null when it isn't one of this version. */
export function readProfile(v: unknown): TrackProfile | null {
  const o = v as Partial<TrackProfile> | null;
  if (!o || typeof o !== "object" || o.v !== PROFILE_VERSION) return null;
  const num = (x: unknown, a: number, b: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(a, Math.min(b, x)) : null);
  const dur = num(o.durationSec, 0, 3600);
  if (dur == null) return null;
  const nums = (x: unknown, n: number, a: number, b: number) => (Array.isArray(x) ? x.slice(0, n).map((y) => num(y, a, b)).filter((y): y is number => y != null) : []);
  const kinds: SectionKind[] = ["quiet", "build", "full", "ending"];
  const fit = (o.fit ?? {}) as Record<string, unknown>;
  const moods = ["upbeat", "calm", "warm", "dramatic", "playful", "romantic", "dark", "epic"];
  return {
    v: PROFILE_VERSION, durationSec: dur,
    bpm: num(o.bpm, 40, 240), beatOffsetSec: num(o.beatOffsetSec, 0, 10), beatConfidence: num(o.beatConfidence, 0, 1) ?? 0,
    energy: num(o.energy, 0, 1) ?? 0, dynamics: num(o.dynamics, 0, 1) ?? 0,
    envelope: nums(o.envelope, 360, 0, 1),
    sections: (Array.isArray(o.sections) ? o.sections : []).slice(0, 40).flatMap((s) => { const x = s as { start?: unknown; end?: unknown; kind?: unknown }; const a = num(x?.start, 0, dur), b = num(x?.end, 0, dur); return a != null && b != null && b > a && kinds.includes(x.kind as SectionKind) ? [{ start: a, end: b, kind: x.kind as SectionKind }] : []; }),
    drops: nums(o.drops, 20, 0, dur), transitionPoints: nums(o.transitionPoints, 24, 0, dur),
    mood: moods.includes(o.mood as string) ? (o.mood as Mood) : null,
    fit: { dialogue: num(fit.dialogue, 0, 1) ?? 0, cinematic: num(fit.cinematic, 0, 1) ?? 0, montage: num(fit.montage, 0, 1) ?? 0, process: num(fit.process, 0, 1) ?? 0 },
  };
}

/**
 * The part of a song that best fits a video `videoSec` long: it starts on a section change or a beat before the
 * loudest stretch, so the video opens on the song's own entrance and its strongest part plays under the middle.
 */
export function bestStart(p: TrackProfile, videoSec: number): number {
  if (p.durationSec <= videoSec + 1) return 0;
  const starts = [0, ...p.transitionPoints, ...p.sections.map((s) => s.start)].filter((t) => t + videoSec <= p.durationSec);
  let best = 0, score = -1;
  for (const s of starts) {
    const w = p.envelope.slice(Math.floor(s * ENV_HZ), Math.ceil((s + videoSec) * ENV_HZ));
    const avg = w.length ? w.reduce((a, x) => a + x, 0) / w.length : 0;
    if (avg > score + 0.01) { best = s; score = avg; }
  }
  return r2(best);
}
