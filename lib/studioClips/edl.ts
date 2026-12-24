// The edit decision list: validated and snapped from the model's proposal,
// then rendered as a plain-language edit guide. The same EDL feeds the Player
// in Phase B, so the guide and the preview can never disagree.
import { cleanRead } from "@/lib/editingCraft/read";
import { sanitizeCovers, sanitizeSpellings } from "./oneClip";
import { sanitizeAudioMix } from "./audioMix";
import { cleanPunches } from "./punch";
import type { AudioFacts, Edl, EdlAudio, EdlEnhance, EdlSegment, EdlText, GuideStep, SegmentFrame, TranscriptWord, ClipStory } from "./types";
import { MAX_TEXT_LAYERS, TEXT_PRESETS, fitLine, isTextPresetId, isTextSlot, presetForLine, designedLine, presetForRole } from "@/lib/textPresets";
import { aspectOf, clipLabel, fmtClock, isSegmentPurpose, isStabilizeStrength, isTransition, type StabilizeStrength } from "./types";
import { isHouseGenre } from "./houseStyle";
import { oneAtATime } from "./oneAtATime";
import { overlapFrames } from "./timeline";
import { apart, cleanChosen, cleanIntent, trueIntents, USUAL_SEC, without } from "./director";
import { sanitizeMotion, segmentFrames } from "./motion";
import { isThemeId } from "./themes";
import { resolveTheme } from "./themes/apply";
import { finishSteps, sanitizeFinish } from "./finish";
import { cleanVolume, isCaptionStyleId, keepOwn, sanitizeStyle, type CaptionPosition } from "./style";
import { cutSpeaks } from "../music/taste";
import { cleanEndCard, heardAs, jumpsInTake, CONTINUOUS_GAP_SEC } from "./teach";
import { speechJump } from "./speech";
import { losesWords } from "./heardWords";
import { isEditStyle } from "./profiles";
import { sanitizeGrid } from "./grid";
import { readEmphasis } from "@/lib/clipper/emphasis";
import { sanitizeCaptionOverrides } from "./captionMotion";
import { sanitizeScenes } from "./scenes";
import { linesOnWords } from "./lineTiming";
import { sanitizeLogo } from "./types";
import { sanitizeStopwatch } from "./stopwatch";
import { isSplitSkin } from "./splitSkins";
import { isSafeZoneId } from "../safeZones";

/** The most highlighted words a cut keeps. */
const MAX_EMPHASIS = 40;

/** The longest a voice may carry over the next shot (an L-cut). */
export const MAX_VOICE_TAIL_SEC = 3;

/** A short spoken line earns captions; a stray "okay, okay" doesn't. */
const MIN_CAPTION_WORDS = 3;
/** The share of the cut someone is heard talking in before it gets captions (a cut that opens on speech gets them anyway): one line of kitchen chatter (1 s of a 23 s cut) is far under it. */
export const CAPTION_SPOKEN_SHARE = 0.1;
/** A pause between two words shorter than this is still talking. */
const SPEECH_GAP_SEC = 0.7;

/** The share of a cut's running time in which words are heard (shots with their sound on). Pure. */
export function spokenShare(segments: Pick<EdlSegment, "clipId" | "in" | "out" | "volume" | "motion">[], clips: Pick<ClipForEdl, "id" | "words">[]): number {
  const words = new Map(clips.map((c) => [c.id, c.words ?? []]));
  let spoken = 0, total = 0;
  for (const s of segments) {
    const rate = s.motion?.speed?.rate ?? 1;
    total += (s.out - s.in) / rate;
    if (s.volume === 0) continue;
    // Talking runs from a word to the next with the short pauses between them, not only the words' own times.
    let runA = -1, runB = -1;
    const close = () => { const a = Math.max(s.in, runA), b = Math.min(s.out, runB); if (runA >= 0 && b > a) spoken += (b - a) / rate; };
    for (const w of [...(words.get(s.clipId) ?? [])].sort((x, y) => x.startMs - y.startMs)) {
      const a = w.startMs / 1000, b = w.endMs / 1000;
      if (runA >= 0 && a - runB < SPEECH_GAP_SEC) runB = Math.max(runB, b);
      else { close(); runA = a; runB = b; }
    }
    close();
  }
  return total > 0 ? spoken / total : 0;
}

/** Words heard this soon into the cut make it open on speech (a spoken hook). */
const OPENER_SPEECH_BY_SEC = 1.5;
/** A spoken hook is a line of at least this long; "How do you want it?" across a counter (1.1 s) is chatter. */
const OPENER_LINE_MIN_SEC = 1.5;

/**
 * The cut opens on someone talking: at least MIN_CAPTION_WORDS heard in the first shot, the first of them within
 * OPENER_SPEECH_BY_SEC of the start, talking for OPENER_LINE_MIN_SEC or more. A short line of chatter is not a hook. Pure.
 */
export function opensOnSpeech(segments: Pick<EdlSegment, "clipId" | "in" | "out" | "volume" | "motion">[], clips: Pick<ClipForEdl, "id" | "words">[]): boolean {
  const first = segments[0];
  if (!first || first.volume === 0) return false;
  const rate = first.motion?.speed?.rate ?? 1;
  const heard = (clips.find((c) => c.id === first.clipId)?.words ?? []).filter((w) => w.endMs / 1000 > first.in && w.startMs / 1000 < first.out);
  if (heard.length < MIN_CAPTION_WORDS || (Math.min(...heard.map((w) => w.startMs / 1000)) - first.in) / rate > OPENER_SPEECH_BY_SEC) return false;
  const total = (first.out - first.in) / rate;
  return spokenShare([first], clips) * total >= OPENER_LINE_MIN_SEC;
}

/** Words heard inside one shot (its sound on). Pure. */
export function wordsHeardIn(s: Pick<EdlSegment, "in" | "out" | "volume">, words: TranscriptWord[] | null | undefined): number {
  if (s.volume === 0) return 0;
  return (words ?? []).filter((w) => w.endMs / 1000 > s.in && w.startMs / 1000 < s.out).length;
}

export type ClipForEdl = {
  id: string;
  position: number;
  durationSec: number;
  words: TranscriptWord[] | null;
  /** what the clip shows, from its card, when known (the two-act auto-edit reads it) */
  story?: ClipStory;
  silences: { start: number; end: number }[] | null;
  medianLuma: number | null;
  warmth: number | null;
  brightness: "dark" | "ok" | "bright" | null;
  contrastLevel: "low" | "ok" | "high" | null;
  rmsDb: number | null;
  audioLevel: AudioFacts["level"] | null;
  hasSpeech: boolean;
  /** Stretches its card saw something worth showing in (lib/editingCraft/silence.ts). Absent in the browser. */
  seen?: { start: number; end: number }[];
  /** Measured brightness of the frames sampled through the clip (the cut check looks for black ones). Absent in the browser. */
  lumaSamples?: { t: number; luma: number }[] | null;
  /** Where the picture changes sharply inside the clip (a new shot in the same file). Absent in the browser. */
  sceneCuts?: number[] | null;
};

/** What pass 3 hands over, before validation. */
export type RawEdl = {
  targetSec?: { min: number; max: number };
  /** One of ASPECTS; anything else falls back to vertical. */
  width?: number;
  height?: number;
  segments: { clipId: string; in: number; out: number; role?: string; note?: string; frame?: { zoom?: number; x?: number; y?: number; path?: unknown } | null; volume?: number; transition?: string; sound?: boolean; purpose?: string; voiceTail?: number; punches?: number[]; motion?: unknown; stabilize?: unknown; /** the cut model's playback rate, 1 to 2 (a speed-up) */ speed?: number; /** the director's camera move and reasons (director.ts) */ move?: string; intent?: unknown; chosen?: unknown; playsOn?: unknown; tease?: unknown }[];
  style?: unknown;
  /** `said`: the spoken words a line belongs to, copied from the transcript; its time is worked out from them (lineTiming.ts). */
  text?: { at: number; end?: number; text: string; said?: string; onWords?: boolean; byPerson?: boolean; designed?: boolean; role?: string; presetId?: string; slot?: string; shortened?: boolean }[];
  enhance?: { clipId: string; kind: string; amount?: string; why?: string }[];
  cta?: string | null;
  music?: string | null;
  caption?: string;
  notes?: string[];
  /** The ending the model proposes; the site and whether a place may be named are decided from the brand (lib/studioClips/teach.ts). */
  endCard?: { location?: unknown; cta?: unknown; site?: unknown } | null;
  /** The words the model marked as the point of a line; checked against what was said (lib/studioClips/emphasis.ts). */
  emphasis?: unknown;
  /** house-style genre the model classified the post as */
  genre?: string;
  /** what kind of video the model took it for (lib/editingCraft/read.ts), asked for only with that switch on */
  read?: unknown;
  /** footage to show while someone keeps talking (lib/studioClips/overSpeech.ts), asked for only with that switch on */
  over?: unknown;
  /**
   * The decision step's reading of the person's own words (lib/creativeDecision/answer.ts), asked for only with
   * CREATIVE_DECISION_ENGINE=1. Read by decide.ts alone, tolerantly; never copied into the cut (validateEdl builds the
   * cut field by field), and ignored when absent.
   */
  decision?: unknown;
};

export const EDL_DEFAULTS = {
  width: 1080,
  height: 1920,
  fps: 30 as const,
  targetSec: { min: 15, max: 30 },
  /** a cut this close to a pause boundary moves onto it */
  snapWindowSec: 0.35,
  minSegmentSec: 0.8,
  /** the least a shot of a saved cut is: what Tell SOCIA will trim one to (instruct.ts trim_cut) */
  minSavedSec: 0.3,
  maxGainDb: 9,
  /** a clip must differ from the batch median by this much (0..1 luma) before a brightness fix is kept */
  lumaGap: 0.06,
  warmthGap: 0.08,
} as const;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r2 = (n: number) => Number(n.toFixed(2));

/** Half a hundredth of a second, the most rounding moves a point, and a little. */
const EDGE_MS = 5.5;

/**
 * Move a cut point off the middle of a word (to its start for an in-point,
 * its end for an out-point) and onto a nearby pause boundary when one is
 * within the snap window. Without a transcript or pauses, the time is kept.
 */
export function snapTime(t: number, clip: ClipForEdl, edge: "in" | "out", saved = false): number {
  let out = clamp(t, 0, clip.durationSec);
  if (clip.words?.length) {
    // Cut points are kept in hundredths and words in thousandths, so a point on a word's edge can read a few thousandths
    // inside the word beside it. In a cut being saved it is on the edge: taken as inside, every save moved it on by another word.
    const give = saved ? EDGE_MS : 0;
    const onEdge = saved && clip.words.some((w) => Math.abs((edge === "in" ? w.startMs : w.endMs) - out * 1000) <= EDGE_MS);
    const inside = onEdge ? undefined : clip.words.find((w) => out * 1000 > w.startMs + give && out * 1000 < w.endMs - give);
    if (inside) out = (edge === "in" ? inside.startMs : inside.endMs) / 1000;
  }
  if (clip.silences?.length) {
    let best: number | null = null;
    for (const s of clip.silences) {
      // an in-point wants the END of a pause, an out-point its START
      const candidate = edge === "in" ? s.end : s.start;
      if (Math.abs(candidate - out) <= EDL_DEFAULTS.snapWindowSec && (best == null || Math.abs(candidate - out) < Math.abs(best - out))) best = candidate;
    }
    if (best != null) out = best;
  }
  return r2(clamp(out, 0, clip.durationSec));
}

/** Parts `i - 1` and `i` are one take played through, as two shots on purpose: for a reason (director.ts `apart`), or made so for one that is gone since (`playsOn`). */
const playsOn = (segs: { clipId: string; in: number; out: number; intent?: unknown; playsOn?: unknown }[], i: number, /** any two parts that meet: a finished cut whose kind was read */ any = false): boolean => {
  const a = segs[i - 1], b = segs[i];
  return Boolean(a && b) && a.clipId === b.clipId && Math.abs(b.in - a.out) <= 0.02 && (any || b.playsOn === true || apart({ intent: cleanIntent(a.intent) }, { intent: cleanIntent(b.intent) }) !== null);
};

type Span = { clipId: string; in: number; out: number; volume?: number; sound?: boolean; voiceTail?: number };
/** Seconds of a clip two shots both play (under 0: none). */
const sharedSec = (p: Span, q: Span) => Math.min(p.out, q.out) - Math.max(p.in, q.in);
/** Two shots in a row of one clip whose skip reads as a glitch as moved, and did not. */
const movedInto = (was: [Span | undefined, Span], now: [Span | undefined, Span], clip: ClipForEdl): boolean => {
  const [a, b] = was, [x, y] = now;
  if (!a || !x || a.clipId !== b.clipId || x.clipId !== y.clipId) return false;
  const glitch = (p: Span, q: Span) => { const gap = q.in - p.out; return jumpsInTake(p, q, clip) || (gap > 0.02 && gap < CONTINUOUS_GAP_SEC && heardAs(p) === heardAs(q) && !speechJump(clip.words, p.out, q.in)); };
  return glitch(x, y) && !glitch(a, b);
};

/**
 * Where two such parts meet: between two words, or as near as the clip's hundredths come to it (transcribers often leave
 * no gap between words). It is written on the shot (`playsOn`), so every save leaves the point where it is (validateEdl)
 * and no word is said twice, whatever becomes of the reason. A shot kept still,
 * or on a move of its own, for a reason has no punch-ins added by joining it to what was next to it.
 */
export function partsMeet<S extends Pick<EdlSegment, "clipId" | "in" | "out" | "intent" | "punches" | "playsOn">>(segments: S[], byId: Map<string, ClipForEdl>): S[] {
  if (!segments.some((s) => s.intent)) return segments;
  const out = segments.map((s) => { if (!s.intent?.move || !s.punches) return s; const { punches: _p, ...rest } = s; void _p; return rest as S; });
  for (let i = 1; i < out.length; i++) {
    if (!playsOn(out, i)) continue;
    const prev = out[i - 1], s = out[i], words = byId.get(s.clipId)?.words ?? [];
    const inside = words.find((w) => prev.out * 1000 > w.startMs + 10 && prev.out * 1000 < w.endMs - 10);
    const fits = (t: number) => t - prev.in >= EDL_DEFAULTS.minSegmentSec && s.out - t >= EDL_DEFAULTS.minSegmentSec;
    const t = inside ? [inside.startMs, inside.endMs].map((ms) => r2(ms / 1000)).filter(fits).sort((x, y) => Math.abs(x - prev.out) - Math.abs(y - prev.out))[0] ?? prev.out : prev.out;
    out[i - 1] = { ...prev, out: t }; out[i] = { ...s, in: t, playsOn: true };
  }
  return out;
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The most a talking clip is pulled down to match the others: the voice is the point of the cut. */
export const SPEECH_CUT_DB = 3;
/** Quiet footage (room tone, handheld noise) is never lifted: raising it raises the noise. */
const LIFT_ONLY_SPEECH = true;

/**
 * Level balance from measured RMS: talking clips toward the median of the
 * talking clips (a voice is never pulled down by more than SPEECH_CUT_DB), and
 * quiet footage left alone unless it is louder than the voices, in which case
 * it comes down under them. Before 2026-11-13 every clip went toward one
 * median, so a quiet B-roll clip was raised 8 dB and the renderer, keeping
 * everything under unity, pulled the voice down 8 dB instead.
 */
export function audioBalance(clips: ClipForEdl[]): EdlAudio[] {
  const measured = clips.filter((c) => c.rmsDb != null && c.audioLevel !== "silent");
  const voices = measured.filter((c) => c.hasSpeech);
  const target = median((voices.length ? voices : measured).map((c) => c.rmsDb as number));
  if (target == null) return [];
  const out: EdlAudio[] = [];
  for (const c of measured) {
    const diff = target - (c.rmsDb as number);
    if (c.hasSpeech) {
      if (Math.abs(diff) < 2) continue;
      const gainDb = clamp(Math.round(diff), -SPEECH_CUT_DB, EDL_DEFAULTS.maxGainDb);
      out.push({ clipId: c.id, gainDb, why: gainDb > 0 ? "quieter than the other voices" : "louder than the other voices" });
      continue;
    }
    // Footage nobody talks in: only brought down when it is louder than the voices.
    if (LIFT_ONLY_SPEECH && voices.length && diff < -2) {
      out.push({ clipId: c.id, gainDb: clamp(Math.round(diff - 3), -EDL_DEFAULTS.maxGainDb, 0), why: "louder than the voices" });
    }
  }
  return out;
}

const ENHANCE_KINDS = new Set(["brighten", "darken", "warm", "cool", "contrast"]);

/**
 * Keep only the corrections the measurements support: brighten a clip that is
 * darker than the batch, warm one that is cooler, and so on. A model's
 * "brighten" on a clip that measures like the rest is dropped.
 */
export function gateEnhancements(raw: NonNullable<RawEdl["enhance"]>, clips: ClipForEdl[]): { kept: EdlEnhance[]; dropped: string[] } {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const lumaMed = median(clips.map((c) => c.medianLuma).filter((x): x is number => x != null));
  const warmMed = median(clips.map((c) => c.warmth).filter((x): x is number => x != null));
  const kept: EdlEnhance[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  for (const e of raw) {
    const clip = byId.get(e.clipId);
    const kind = e.kind as EdlEnhance["kind"];
    if (!clip || !ENHANCE_KINDS.has(kind) || seen.has(`${e.clipId}:${kind}`)) continue;
    seen.add(`${e.clipId}:${kind}`);
    const label = clipLabel(clip.position);
    let ok = false;
    if (kind === "brighten") ok = clip.brightness === "dark" || (clip.medianLuma != null && lumaMed != null && clip.medianLuma < lumaMed - EDL_DEFAULTS.lumaGap);
    if (kind === "darken") ok = clip.brightness === "bright" || (clip.medianLuma != null && lumaMed != null && clip.medianLuma > lumaMed + EDL_DEFAULTS.lumaGap);
    if (kind === "warm") ok = clip.warmth != null && warmMed != null && clip.warmth < warmMed - EDL_DEFAULTS.warmthGap;
    if (kind === "cool") ok = clip.warmth != null && warmMed != null && clip.warmth > warmMed + EDL_DEFAULTS.warmthGap;
    if (kind === "contrast") ok = clip.contrastLevel === "low";
    if (!ok) { dropped.push(`${label}: ${kind} not supported by the measurements`); continue; }
    kept.push({ clipId: e.clipId, kind, amount: e.amount === "moderate" ? "moderate" : "slight", why: e.why?.trim() || "" });
  }
  return { kept, dropped };
}

/** A reframe, bounded; null when it is the default (centred, no zoom). */
export function cleanFrame(f: { zoom?: number; x?: number; y?: number; path?: unknown } | null | undefined): SegmentFrame | null {
  if (!f) return null;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const out: SegmentFrame = { zoom: r2(num(f.zoom, 1, 3, 1)), x: r2(num(f.x, 0, 1, 0.5)), y: r2(num(f.y, 0, 1, 0.5)) };
  // A moving reframe (the AI Clipper's path) travels with the cut: each point bounded, in time order, at most 60 of them.
  if (Array.isArray(f.path)) {
    const path = f.path
      .filter((k): k is { t: unknown; c: unknown; y: unknown; s: unknown } => !!k && typeof k === "object")
      .map((k) => ({ t: r2(num(k.t, 0, 3600, 0)), c: r2(num(k.c, 0, 1, 0.5)), y: r2(num(k.y, 0, 1, 0.5)), s: r2(num(k.s, 1, 3, 1)) }))
      .sort((a, b) => a.t - b.t)
      .slice(0, 60);
    if (path.length) out.path = path;
  }
  return out.zoom === 1 && out.x === 0.5 && out.y === 0.5 && !out.path ? null : out;
}

/** The cut's length: its segments end to end, less the overlap of each transition (lib/studioClips/timeline.ts). */
export const edlDurationSec = (edl: Pick<Edl, "segments"> & Partial<Pick<Edl, "theme">>): number => {
  let frames = 0, prev = 0;
  const joinFrames = resolveTheme({ theme: edl.theme })?.motion.transitionFrames;
  edl.segments.forEach((s, i) => {
    const cur = Math.max(1, segmentFrames(s));
    frames += cur - (i ? overlapFrames(s.transition, prev, cur, joinFrames) : 0);
    prev = cur;
  });
  return r2(frames / EDL_DEFAULTS.fps);
};

/**
 * Shorten body segments from the end (never the opener) until the cut runs no
 * longer than `maxSec`, each new out-point snapped to a word or pause. Mutates
 * the segments; returns the new length.
 */
/**
 * The note a new cut carries about the brand's confirmed length (lib/editingKnowledge/lengthAim.ts lengthNote): it
 * gives the length the cut ran when it was made, so it is dropped when the cut is saved after an edit (revalidateEdl).
 */
export const STYLE_LENGTH_NOTE = /^Your editing style says your videos run /;

export function trimToMax(segments: EdlSegment[], byId: Map<string, ClipForEdl>, maxSec: number): number {
  let total = edlDurationSec({ segments });
  const held = (s: EdlSegment) => Boolean(s.intent?.hold || s.intent?.pause);
  // Shots held for a reason give way last, the opener after the others. One still longer than usual is still held; the
  // reason goes only when it isn't (director.ts trueIntents), so what was trimmed to fit is never cut again to the usual length.
  // Before one of them stops being held, the others are brought nearer their usual length, and an opener that is longer
  // than openers run comes back to it (pacing.ts would stop it there afterwards, with the room it took already given up).
  const anyHeld = segments.some(held), reasoned = segments.some((s) => s.intent);
  for (const pass of ["usual", "long opener", "long held", "held", "opener"] as const) for (let i = segments.length - 1; i >= 0 && total > maxSec; i--) {
    const s = segments[i], opener = s.role === "opener";
    if (pass === "usual" ? opener || held(s) : pass === "long opener" ? !anyHeld || !opener || held(s) : !held(s) || (pass !== "long held" && opener !== (pass === "opener"))) continue;
    const clip = byId.get(s.clipId);
    if (!clip) continue;
    const speaks = clip.words?.some((w) => w.startMs / 1000 >= s.in && w.endMs / 1000 <= s.out);
    const least = pass === "long opener" || pass === "long held" ? (speaks ? USUAL_SEC.speech : USUAL_SEC.silent) + (pass === "long held" ? 0.2 : 0) : EDL_DEFAULTS.minSegmentSec;
    const canCut = s.out - s.in - least;
    const cut = Math.min(canCut, (total - maxSec) * (s.intent ? s.motion?.speed?.rate ?? 1 : 1));
    if (cut > 0) {
      const out = snapTime(s.out - cut, clip, "out");
      // Back to the start of a pause can leave a flash of a shot: in a cut with reasons in it, the shot stays longer instead.
      if (reasoned && out - s.in < 0.5) continue;
      s.out = out; total = edlDurationSec({ segments });
    }
  }
  return total;
}

/**
 * The model's or the person's cut, bounded. `fresh`: the lines are new ones SOCIA just wrote (a build), so a line with
 * no look gets the plain look for a new line (presetForLine). Otherwise (a save) a line with no look keeps the one it
 * renders with today (presetForRole, the renderer's own rule), so a stored line never changes look on save.
 */
const ARROWS = "→⟶➜➔⇒";
/** Whether text holds an arrow. */
export const hasArrow = (text: string | null | undefined): boolean => new RegExp(`[${ARROWS}]`, "u").test(text ?? "");
/** "A → B" reads "A to B"; arrows at either end of a line are dropped. */
export function plainArrows(text: string): string {
  return text
    .replace(new RegExp(`[\\s${ARROWS}]+$`, "u"), "")
    .replace(new RegExp(`^[\\s${ARROWS}]+`, "u"), "")
    .replace(new RegExp(`\\s*[${ARROWS}][\\s${ARROWS}]*`, "gu"), " to ")
    .trim();
}

export function validateEdl(raw: RawEdl, clips: ClipForEdl[], opts: { targetSec?: { min: number; max: number }; fresh?: boolean; /** a finished cut being saved: its short shots stay */ saved?: boolean; /** and where a take plays from one shot into the next, the point between them stays (STUDIO_CRAFT) */ meets?: boolean; /** the person typed an arrow themselves: SOCIA's lines keep theirs */ arrowsAsked?: boolean } = {}): { edl: Edl; warnings: string[] } {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const warnings: string[] = [];
  const target = opts.targetSec ?? (raw.targetSec && raw.targetSec.min > 0 && raw.targetSec.max >= raw.targetSec.min ? { min: Math.round(raw.targetSec.min), max: Math.round(raw.targetSec.max) } : EDL_DEFAULTS.targetSec);

  // Segments: known clips, snapped, long enough.
  const segments: EdlSegment[] = [];
  /** Where each shot given ended up, by its place in the cut given. */
  const placed = new Map<number, Span>();
  const directed = raw.segments.some((s) => s.intent || s.playsOn || s.chosen);
  raw.segments.forEach((s, i) => {
    const clip = byId.get(s.clipId);
    if (!clip) { warnings.push(`segment ${i + 1} refers to an unknown clip`); return; }
    // Where a take plays on into its next part, the point between them stays: moved to either side of a word, it would be said twice.
    const stays = (t: number) => r2(clamp(t, 0, clip.durationSec));
    let inT = playsOn(raw.segments, i, opts.meets) ? stays(s.in) : snapTime(Math.min(s.in, s.out), clip, "in", opts.saved);
    let outT = playsOn(raw.segments, i + 1, opts.meets) ? stays(s.out) : snapTime(Math.max(s.in, s.out), clip, "out", opts.saved);
    // A cut being saved keeps the short shots it has: a phrase between two pauses, one the person asked to be short.
    // Moving its ends onto words or pauses never makes one too short to keep.
    if (opts.saved && outT - inT < EDL_DEFAULTS.minSegmentSec && stays(Math.max(s.in, s.out)) - stays(Math.min(s.in, s.out)) > outT - inT) { inT = stays(Math.min(s.in, s.out)); outT = stays(Math.max(s.in, s.out)); }
    // Nor into the shot beside it, or close enough to it to look like a glitch: then it stays as it was.
    if (opts.meets) {
      const was = { ...s, in: stays(s.in), out: stays(s.out) }, moved = { ...s, in: inT, out: outT }, next = raw.segments[i + 1];
      // Nor onto footage any other shot of the take plays, wherever that shot is in the cut: a word there would be said twice.
      const heard = (p: Span): Span => (p.volume === 0 || !p.voiceTail ? p : { ...p, out: p.out + p.voiceTail });
      const grows = raw.segments.some((o, j) => j !== i && o.clipId === s.clipId && sharedSec(heard(moved), heard(placed.get(j) ?? o)) > Math.max(0, sharedSec(heard(was), heard(o))) + 0.001);
      if (grows || movedInto([raw.segments[i - 1], was], [segments.at(-1), moved], clip) || (next && movedInto([was, next], [moved, next], clip))) { inT = was.in; outT = was.out; }
    }
    // One of two such parts trimmed inside a word, or run on into the other: what is said there stays on one side, not both.
    // So does a word that lies across any other cut in a take of the director's (with it off, a save does as it always did).
    const before = segments.at(-1), rawBefore = raw.segments[i - 1];
    const sameTake = before?.clipId === s.clipId && rawBefore?.clipId === s.clipId, goesOn = s.playsOn === true && sameTake;
    if (sameTake && (goesOn || (directed && s.in >= rawBefore.out - 0.02)) && s.in > rawBefore.in + 0.02 && inT < before.out) {
      if (outT - before.out >= EDL_DEFAULTS.minSegmentSec) inT = before.out;
      else if (inT - before.in >= EDL_DEFAULTS.minSegmentSec) before.out = inT;
    }
    if (opts.saved ? r2(outT - inT) < EDL_DEFAULTS.minSavedSec : outT - inT < EDL_DEFAULTS.minSegmentSec) { warnings.push(`segment ${i + 1} is too short after snapping`); return; }
    placed.set(i, { ...s, in: inT, out: outT });
    const frame = cleanFrame(s.frame);
    // The model's note may say the shot plays without its own sound ("mute the chatter; music only"): then it does.
    const volume = cleanVolume(s.volume) ?? (/\b(mute|muted|music only|no sound|without (its|the) sound)\b/i.test(s.note ?? "") ? 0 : undefined);
    // How it comes in from the cut before: kept when it's one the renderer has; a hard cut otherwise.
    const transition = segments.length && isTransition(s.transition) && s.transition !== "cut" ? s.transition : undefined;
    let intent = cleanIntent(s.intent);
    // The cut model asks for a speed-up with a plain rate (fast steps of a process: Noah, 2026-12-11); motion set elsewhere
    // wins. Never on a shot where someone is heard (a sped-up voice), nor on the hook, the payoff or the close.
    const speedOk = typeof s.speed === "number" && s.speed >= 1.1 && (Boolean(intent?.speed) || (s.purpose !== "hook" && s.purpose !== "payoff" && s.purpose !== "close")) && wordsHeardIn({ in: inT, out: outT, volume }, clip.words) === 0;
    const motion = sanitizeMotion(speedOk ? { speed: { rate: Math.min(2, s.speed as number), rampSec: 0.15 }, ...(s.motion as object | undefined) } : s.motion, inT, outT);
    // A speed that was refused has no reason to keep.
    if (intent?.speed && !motion?.speed) intent = without({ intent }, "speed").intent;
    const chosen = cleanChosen(s.chosen);
    const tail = typeof s.voiceTail === "number" && s.voiceTail > 0 && s.voiceTail <= MAX_VOICE_TAIL_SEC ? s.voiceTail : 0;
    // A voice that runs on ends on the same word when its shot's end moved (STUDIO_CRAFT).
    const voiceTail = r2(tail && opts.meets ? clamp(s.out + tail - outT, 0, MAX_VOICE_TAIL_SEC) : tail);
    const stab = s.stabilize && typeof s.stabilize === "object" && isStabilizeStrength((s.stabilize as { strength?: unknown }).strength) ? { strength: (s.stabilize as { strength: StabilizeStrength }).strength } : null;
    segments.push({ id: `s${segments.length + 1}`, clipId: s.clipId, in: inT, out: outT, role: "body", note: (s.note ?? "").trim(), ...(frame ? { frame } : {}), ...(volume != null ? { volume } : {}), ...(transition ? { transition } : {}), ...(s.sound === true ? { sound: true } : {}), ...(isSegmentPurpose(s.purpose) ? { purpose: s.purpose } : {}), ...(voiceTail ? { voiceTail } : {}), ...(cleanPunches(s.punches, inT, outT).length ? { punches: cleanPunches(s.punches, inT, outT) } : {}), ...(motion ? { motion } : {}), ...(stab ? { stabilize: stab } : {}), ...(goesOn ? { playsOn: true as const } : {}), ...(s.tease === true && raw.segments.slice(i + 1).some((o) => o.clipId === s.clipId && Math.min(o.out, s.out) - Math.max(o.in, s.in) > 0.1) ? { tease: true as const } : {}), ...(chosen && (intent || chosen.speed !== "1.00") ? { chosen } : {}), ...(intent ? { intent } : {}) });
  });
  if (segments.length) {
    segments[0].role = "opener";
    if (segments.length >= 3) segments[segments.length - 1].role = "ending";
  }

  // Length: shorten body segments from the end until the cut fits the target.
  let total = edlDurationSec({ segments });
  if (total > target.max) {
    // A finished cut being saved is over by a hair, from its ends moved onto words: it is not worth a word (STUDIO_CRAFT).
    const whole = opts.meets ? segments.map((s) => ({ ...s })) : null;
    total = trimToMax(segments, byId, target.max);
    if (whole && losesWords(whole, segments, byId)) { segments.splice(0, segments.length, ...whole); total = edlDurationSec({ segments }); }
    else warnings.push(`trimmed to ${total}s to fit the ${target.max}s target`);
  }
  const notes = [...(raw.notes ?? []).map((n) => n.trim()).filter(Boolean)];
  if (total < target.min) notes.push(`This cut runs ${total}s, under the recommended ${target.min}s. Add another moment or let a clip breathe longer.`);

  // Text layers inside the output: at most MAX_TEXT_LAYERS, each on a known
  // preset (an old role-only line gets the preset for its role). Words that
  // don't fit move to the roomier Caption in the same place, and are only ever
  // shortened at a whole word (lib/textPresets.ts fitLine). The slot is kept
  // only when it differs from the preset's.
  const ROLES = new Set(["opening", "mid", "cta"]);
  const laid: EdlText[] = (raw.text ?? [])
    .filter((t) => typeof t.text === "string" && t.text.trim())
    .slice(0, MAX_TEXT_LAYERS)
    .map((t, i) => {
      // A cut being made can still grow, so a line the person gave a time keeps it until the cut is finished (lineTiming.ts linesInside).
      const room = opts.fresh && t.byPerson === true ? Math.max(total, (t.end ?? (t.at ?? 0) + 2.5)) : total;
      const at = r2(clamp(t.at ?? 0, 0, Math.max(0, room - 0.5)));
      const end = r2(clamp(t.end ?? at + 2.5, at + 0.5, room || at + 2.5));
      const role = (ROLES.has(t.role ?? "") ? t.role : at < 1 ? "opening" : "mid") as EdlText["role"];
      // A line SOCIA wrote says "to" where it reached for an arrow ("Dough ball → box"): plain words read on any font.
      // The person's own lines are kept as typed: a save, or a build whose brief has an arrow in it (a line quoted
      // from the brief must stay letter for letter, or keepPersonLines puts the original back as a second line).
      const said = opts.fresh && !opts.arrowsAsked ? plainArrows(t.text) || t.text : t.text;
      // A new line SOCIA wrote is designed text when its words allow it (lib/textPresets.ts designedLine, Noah 2026-12-23).
      // The words are stored as written; the break between lead and key is chosen when the line is drawn.
      const designed = opts.fresh && !isTextPresetId(t.presetId) ? designedLine(said) !== null : t.designed === true && t.presetId === "hook_pair";
      const fit = designed ? { text: said.trim(), preset: TEXT_PRESETS.hook_pair, slot: undefined, shortened: false } : fitLine(said, isTextPresetId(t.presetId) ? TEXT_PRESETS[t.presetId] : opts.fresh ? presetForLine(role, said) : presetForRole(role));
      const preset = fit.preset;
      const asked = isTextSlot(t.slot) ? t.slot : fit.slot;
      const slot = asked && asked !== preset.slot ? asked : undefined;
      const shortened = fit.shortened || t.shortened === true;
      return { id: `t${i + 1}`, at, end, text: fit.text, role, presetId: preset.id, ...(slot ? { slot } : {}), ...(shortened ? { shortened: true as const } : {}), ...(designed ? { designed: true as const } : {}), ...(t.onWords === true ? { onWords: true as const } : {}), ...(t.byPerson === true ? { byPerson: true as const } : {}) };
    });
  // A cut SOCIA makes never has two lines in the same place at the same moment (oneAtATime.ts). A cut being saved
  // is the person's own: its lines stay where they put them.
  const text: EdlText[] = opts.fresh ? oneAtATime(laid) : laid;

  const inCut = clips.filter((c) => segments.some((s) => s.clipId === c.id));
  const enh = gateEnhancements(raw.enhance ?? [], inCut);
  warnings.push(...enh.dropped);
  const speechClips = inCut.filter((c) => c.hasSpeech && c.words?.length);

  const edl: Edl = {
    version: 1,
    fps: EDL_DEFAULTS.fps,
    width: aspectOf(raw.width ?? 0, raw.height ?? 0).width,
    height: aspectOf(raw.width ?? 0, raw.height ?? 0).height,
    targetSec: target,
    segments,
    text,
    // Word-by-word captions only for a cut with real talking; a stray "okay, okay" stays off screen.
    // Noah, 2026-12-11: "How do you want it?" said behind the counter of a pizza video is chatter, not the video's
    // words, so someone has to be talking through a real part of the cut (CAPTION_SPOKEN_SHARE), or open it, before it gets captions.
    captions: speechClips.length && cutSpeaks(segments, Object.fromEntries(speechClips.map((c) => [c.id, c.words])), MIN_CAPTION_WORDS) && (spokenShare(segments, speechClips) >= CAPTION_SPOKEN_SHARE || opensOnSpeech(segments, speechClips)) ? { source: "transcript" } : null,
    enhance: enh.kept,
    audio: audioBalance(inCut),
    cta: raw.cta?.trim() || null,
    music: raw.music?.trim() || null,
    caption: (raw.caption ?? "").trim(),
    notes,
  };
  const style = sanitizeStyle(raw.style);
  if (style) edl.style = style;
  if (isHouseGenre(raw.genre)) edl.genre = raw.genre;
  const read = cleanRead(raw.read);
  if (read) edl.read = read;
  return { edl, warnings };
}

/**
 * A person edited the EDL in the builder (reordered, trimmed, replaced,
 * rewrote text). Run it back through validation so cuts stay on word/pause
 * boundaries and nothing points outside a clip — without silently trimming
 * a cut they deliberately made longer than the original target.
 */
export function revalidateEdl(edited: Edl, clips: ClipForEdl[]): { edl: Edl; warnings: string[] } {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const total = edlDurationSec(edited);
  const raw: RawEdl = {
    targetSec: { min: edited.targetSec.min, max: Math.max(edited.targetSec.max, Math.ceil(total)) },
    width: edited.width,
    height: edited.height,
    segments: edited.segments.map((s) => ({ clipId: s.clipId, in: s.in, out: s.out, role: s.role, note: s.note, frame: s.frame, volume: s.volume, transition: s.transition, sound: s.sound, purpose: s.purpose, voiceTail: s.voiceTail, punches: s.punches, motion: s.motion, stabilize: s.stabilize, intent: s.intent, chosen: s.chosen, playsOn: s.playsOn, tease: s.tease })),
    style: edited.style,
    text: edited.text.map((t) => ({ at: t.at, end: t.end, text: t.text, role: t.role, presetId: t.presetId, slot: t.slot, shortened: t.shortened, onWords: t.onWords, byPerson: t.byPerson, designed: t.designed })),
    enhance: edited.enhance.map((e) => ({ clipId: e.clipId, kind: e.kind, amount: e.amount, why: e.why })),
    cta: edited.cta, music: edited.music, caption: edited.caption,
    // The lines about the cut's length are of the cut as it was made: after an edit they would give an old number.
    notes: edited.notes.filter((n) => !/^This cut runs/.test(n) && !STYLE_LENGTH_NOTE.test(n)),
  };
  const read = cleanRead(edited.read);
  const r = validateEdl(raw, clips, { saved: true, ...(read ? { meets: true } : {}) });
  // Captions are derived from speech; an explicit "off" from the person is kept, and so is an explicit "on"
  // while any clip in the cut (or the voiceover) has words to show: a person who turned captions on for a
  // short line or a voiced cut keeps them on every save.
  if (edited.captions === null) r.edl.captions = null;
  if (edited.captionsOff === true && !edited.captions) r.edl.captionsOff = true;
  else if (edited.captions && !r.edl.captions) {
    const voiced = Boolean(edited.voiceover?.on && edited.voiceover.lines.some((l) => l.words?.length));
    if (voiced || clips.some((c) => c.words?.length && r.edl.segments.some((s) => s.clipId === c.id))) r.edl.captions = { source: "transcript" };
  }
  // The house-style genre travels with the cut: its pacing caps still apply after a person's edit.
  if (isHouseGenre(edited.genre)) r.edl.genre = edited.genre;
  if (read) r.edl.read = read;
  // The theme and the person's overrides on it (bounded when it is resolved), the lower third's words, the B-roll.
  if (edited.theme && isThemeId(edited.theme.id)) r.edl.theme = { id: edited.theme.id, ...(edited.theme.overrides && typeof edited.theme.overrides === "object" ? { overrides: edited.theme.overrides } : {}) };
  if (edited.lowerThird && typeof edited.lowerThird === "object") {
    const name = String(edited.lowerThird.name ?? "").replace(/\u2014/g, ",").trim().slice(0, 40), line = String(edited.lowerThird.line ?? "").replace(/\u2014/g, ",").trim().slice(0, 60);
    if (name || line) r.edl.lowerThird = { name, line };
  }
  if (Array.isArray(edited.broll)) {
    const total = edlDurationSec(r.edl);
    const broll = edited.broll.flatMap((b, i) => {
      const clip = byId.get(b?.clipId);
      if (!clip || typeof b.in !== "number" || typeof b.out !== "number" || typeof b.at !== "number") return [];
      const inT = clamp(Math.min(b.in, b.out), 0, clip.durationSec), outT = clamp(Math.max(b.in, b.out), 0, clip.durationSec);
      if (outT - inT < 0.5) return [];
      const at = clamp(b.at, 0, Math.max(0, total - 0.5));
      return [{ id: typeof b.id === "string" && /^b[0-9a-z]{1,16}$/.test(b.id) ? b.id : `b${i + 1}`, clipId: clip.id, in: r2(inT), out: r2(Math.min(outT, inT + (total - at))), at: r2(at), ...(typeof b.said === "string" && b.said.trim() ? { said: b.said.trim().slice(0, 160) } : {}) }];
    }).slice(0, 12);
    if (broll.length) r.edl.broll = broll;
  }
  // Measured corrections (Phase C) travel with the cut, for the clips still in it.
  const finish = sanitizeFinish(edited.finish, new Set(r.edl.segments.map((s) => s.clipId)));
  if (finish) r.edl.finish = finish;
  if (edited.cleanSound === true) r.edl.cleanSound = true;
  // The person's own words on the ending card stay as they typed them; empty fields mean no card.
  const card = cleanEndCard(edited.endCard);
  if (card) r.edl.endCard = card;
  if (edited.actionSound === true) r.edl.actionSound = true;
  if (isEditStyle(edited.editStyle)) r.edl.editStyle = edited.editStyle;
  const emphasis = readEmphasis(edited.emphasis).slice(0, MAX_EMPHASIS);
  if (emphasis.length) r.edl.emphasis = emphasis;
  // The person's changes to single captions (lib/studioClips/captionMotion.ts), bounded.
  const overrides = sanitizeCaptionOverrides(edited.captionOverrides, isCaptionStyleId);
  if (overrides) r.edl.captionOverrides = overrides;
  // Single captions SOCIA moved off the face (lib/studioClips/placement.ts), bounded, with the track place they were set against.
  const isPos = (v: unknown): v is CaptionPosition => v === "top" || v === "middle" || v === "lower" || v === "bottom";
  const cp = edited.captionPlaces as { from?: unknown; at?: unknown } | undefined;
  if (cp && typeof cp === "object" && isPos(cp.from) && cp.at && typeof cp.at === "object") {
    const places = Object.entries(cp.at as Record<string, unknown>).slice(0, 400).filter((e): e is [string, CaptionPosition] => /^[\w-]{1,64}@\d{1,9}$/.test(e[0]) && isPos(e[1]));
    const { held, own, asked } = cp as { held?: unknown; own?: unknown; asked?: unknown };
    if (places.length || held === true || own === true) r.edl.captionPlaces = { from: cp.from, at: Object.fromEntries(places), ...(own === true ? { own: true as const } : held === true ? { held: true as const, ...(asked === true ? { asked: true as const } : {}) } : {}) };
    if (own === true || asked === true) r.edl = keepOwn(r.edl);
  }
  // Graphic scenes (lib/studioClips/scenes.ts), bounded, for the clips still in the cut.
  const scenes = sanitizeScenes(edited.scenes, new Set(r.edl.segments.map((s) => s.clipId)));
  if (scenes) r.edl.scenes = scenes;
  if (scenes && edited.scenesSplit === true) { r.edl.scenesSplit = true; if (isSplitSkin(edited.scenesSkin) && edited.scenesSkin !== "socia") r.edl.scenesSkin = edited.scenesSkin; if (typeof edited.scenesFocus === "number" && Number.isFinite(edited.scenesFocus)) r.edl.scenesFocus = Math.round(Math.min(0.85, Math.max(0.15, edited.scenesFocus)) * 100) / 100; }
  else if (scenes && edited.scenesBehind === true) r.edl.scenesBehind = true;
  if (scenes && edited.scenesSound === true) r.edl.scenesSound = true;
  // Audio layers (lib/studioClips/audioMix.ts), bounded to the cut's length. A playlist track is checked again by the save (server.ts saveBuildEdl).
  const audioMix = sanitizeAudioMix(edited.audioMix, () => true, edlDurationSec(r.edl));
  if (audioMix) r.edl.audioMix = audioMix;
  // Footage covered while the voice plays on, and the brand's own spellings (lib/studioClips/oneClip.ts), bounded.
  const covers = sanitizeCovers(edited.covers, new Set(r.edl.segments.map((x) => x.clipId)));
  if (covers) r.edl.covers = covers;
  const spellings = sanitizeSpellings(edited.spellings);
  if (spellings) r.edl.spellings = spellings;
  // Creative Review tips the person dismissed (lib/studioClips/finishedReview.ts): ids only, bounded.
  if (Array.isArray(edited.reviewDismissed)) { const ids = edited.reviewDismissed.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(x)).slice(0, 40); if (ids.length) r.edl.reviewDismissed = ids; }
  const logo = sanitizeLogo(edited.logo);
  if (logo) r.edl.logo = logo;
  const stopwatch = sanitizeStopwatch(edited.stopwatch);
  if (stopwatch) r.edl.stopwatch = stopwatch;
  // The grid of clips over the start of the cut (lib/studioClips/grid.ts), for clips still in the project.
  const grid = sanitizeGrid(edited.grid, new Map(clips.map((c) => [c.id, c.durationSec])), edlDurationSec(r.edl));
  if (grid) r.edl.grid = grid;
  if (typeof edited.lookAuto === "string" && !Number.isNaN(Date.parse(edited.lookAuto))) r.edl.lookAuto = new Date(edited.lookAuto).toISOString();
  // The destination's text zone stays with the cut; the editor's zone is never written (absent means it).
  if (isSafeZoneId(edited.safeZone) && edited.safeZone !== "editor") r.edl.safeZone = edited.safeZone;
  if (edited.brandLook && typeof edited.brandLook.id === "string" && typeof edited.brandLook.at === "string" && !Number.isNaN(Date.parse(edited.brandLook.at))) r.edl.brandLook = { id: edited.brandLook.id.slice(0, 80), at: new Date(edited.brandLook.at).toISOString() };
  // A cut built with the clean default keeps saying so (lib/studioClips/types.ts textLook); a stored cut never gains it.
  if (edited.textLook === "clean") r.edl.textLook = "clean";
  // Last, when the theme's joins are back on it. A cut point moved onto a word moves everything after it: the lines on their words go along.
  r.edl.text = linesOnWords({ ...edited, text: r.edl.text }, r.edl);
  // A shot taken out takes its reason out of the note too (director.ts).
  return { ...r, edl: trueIntents(r.edl, Object.fromEntries(clips.map((c) => [c.id, c.words]))) };
}

const ENHANCE_COPY: Record<EdlEnhance["kind"], string> = {
  brighten: "Brighten {clip} {amount} — it's darker than the rest of the footage.",
  darken: "Bring {clip} down {amount} — it's brighter than the rest.",
  warm: "Warm up {clip} {amount} — it reads cooler than the other clips.",
  cool: "Cool {clip} down {amount} — it reads warmer than the other clips.",
  contrast: "Add {amount} contrast to {clip} — it's flat next to the others.",
};

const PURPOSE_COPY: Record<NonNullable<EdlSegment["purpose"]>, string> = {
  hook: "the hook",
  context: "what this is",
  development: "the build-up",
  payoff: "the payoff",
  close: "the close",
};

/** The edit, as numbered steps a person could follow in any editor. */
export function guideFromEdl(edl: Edl, clips: ClipForEdl[]): GuideStep[] {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const label = (id: string) => clipLabel(byId.get(id)?.position ?? 0);
  const steps: GuideStep[] = [];
  const push = (kind: GuideStep["kind"], text: string, extra: Partial<GuideStep> = {}) => steps.push({ n: steps.length + 1, text, kind, ...extra });

  edl.segments.forEach((s, i) => {
    const verb = s.role === "opener" ? "Start with" : s.role === "ending" ? "Finish on" : i === 1 ? "Cut to" : "Then";
    const why = s.purpose ? ` (${PURPOSE_COPY[s.purpose]})` : "";
    push("cut", `${verb} ${label(s.clipId)}, ${fmtClock(s.in)}–${fmtClock(s.out)}${why}${s.note ? `: ${s.note}` : ""}`, { clipId: s.clipId, range: [s.in, s.out] });
  });
  for (const t of edl.text) {
    const when = t.role === "opening" ? "as it opens" : t.role === "cta" ? "at the end" : `from ${fmtClock(t.at)} to ${fmtClock(t.end)}`;
    push("text", `Put “${t.text}” on screen ${when}.`);
  }
  if (edl.captions) {
    const speechClips = clips.filter((c) => c.hasSpeech && edl.segments.some((s) => s.clipId === c.id)).map((c) => clipLabel(c.position));
    push("captions", `Add captions from the transcript (speech is in ${speechClips.join(" and ")}).`);
  } else {
    push("captions", "No speech was detected in these clips — skip captions.");
  }
  // Applied, measured corrections replace the general advice for the same clips.
  const fin = finishSteps(edl.finish, label);
  for (const st of fin.steps) push(st.kind, st.text, { clipId: st.clipId });
  for (const e of edl.enhance) if (!fin.gradedClips.has(e.clipId)) push("enhance", ENHANCE_COPY[e.kind].replace("{clip}", label(e.clipId)).replace("{amount}", e.amount === "moderate" ? "a little more" : "slightly"), { clipId: e.clipId });
  for (const a of edl.audio) if (!fin.leveledClips.has(a.clipId)) push("audio", `${a.gainDb > 0 ? "Raise" : "Lower"} ${label(a.clipId)} by about ${Math.abs(a.gainDb)} dB — ${a.why}.`, { clipId: a.clipId });
  if (edl.music) push("music", `Music: ${edl.music}`);
  if (edl.cta) push("ending", `End with: “${edl.cta}”`);
  push("length", `Recommended length: ${edl.targetSec.min}–${edl.targetSec.max} seconds (this cut runs ${edlDurationSec(edl)}s).`);
  return steps;
}
