// The review of the exported video (Noah's brief 2026-12-12, section 22, part two): what the viewer actually gets,
// judged from evidence taken from the file itself, not from the plan. The browser takes a bounded set of frames from
// the exported video (the opening, the hook, each shot, the text lines, one motion sequence across a join, the
// ending) and the sound it already measured for the render check (renderCheck.ts); the server turns the sound into
// plain numbers against what the cut plays when (speech, each sound effect, music), and the model judges the areas
// below from those frames, those numbers and the cut's description. What it can't judge from that evidence is said to
// be unclear, never guessed. This file is pure and shared by the browser and the server; the model call is
// renderedReview.ts.

import { timeline } from "./timeline";
import { outputSpans } from "./outputTime";
import { sfxClips } from "./audioOps";
import type { SoundRead } from "./renderCheck";
import type { Edl } from "./types";

export const AREAS = ["request", "hook", "story", "pacing", "composition", "typography", "animation", "captions", "images", "music", "sfx", "balance", "brand", "payoff"] as const;
export type RenderedArea = (typeof AREAS)[number];
export const AREA_LABEL: Record<RenderedArea, string> = {
  request: "What you asked for", hook: "Hook", story: "Story", pacing: "Pacing", composition: "Framing", typography: "Text",
  animation: "Animation", captions: "Captions", images: "Shots chosen", music: "Music", sfx: "Sound effects",
  balance: "Sound balance", brand: "Brand look", payoff: "Payoff",
};
/** Areas judged from the sound: without a measured sound they are never judged. */
const SOUND_AREAS = new Set<RenderedArea>(["music", "sfx", "balance"]);

/** At most this many frames are sent: the review's cost is bounded by it (about 300 input tokens a frame at 360 px). */
export const MAX_FRAMES = 12;
/** Frames are taken this wide, as JPEG. */
export const FRAME_WIDTH = 360;
/** At most this many reviews of exported videos per editor session: the loop is bounded. */
export const MAX_REVIEWS_PER_SESSION = 2;

export type FramePick = { t: number; why: string };

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The frames to look at, by priority, each at least a quarter second from the others (the motion sequence excepted). */
export function framePlan(edl: Edl): FramePick[] {
  // Where each shot really plays: soft joins overlap the shot before.
  const spans = edl.segments.length ? outputSpans(edl) : [];
  const total = spans.length ? timeline(edl).durationSec : 0;
  if (total <= 0) return [];
  const at = (t: number) => r1(Math.min(Math.max(0, t), Math.max(0, total - 0.1)));
  // Before the join, in its middle (a soft join runs over its overlap), and after it.
  const j = spans[1];
  const motion: FramePick[] = j ? [
    { t: at(j.start - 0.2), why: "motion across the join into shot 2 (before the join)" },
    { t: at(j.start + j.overlapIn / 2), why: `motion across the join into shot 2 (${j.overlapIn > 0 ? "in the middle of the transition" : "on the join"})` },
    { t: at(j.start + j.overlapIn + 0.2), why: "motion across the join into shot 2 (after the join)" },
  ] : [];
  const first: FramePick[] = [{ t: at(0.3), why: "the first frame the viewer sees" }];
  const ending: FramePick[] = [{ t: at(total - 0.5), why: "the ending" }];
  const hook: FramePick[] = [{ t: at(1.5), why: "the hook" }];
  const lines: FramePick[] = edl.text.filter((l) => l.text.trim()).slice(0, 3).map((l, i) => ({ t: at((l.at + Math.min(l.end, total)) / 2), why: `text line ${i + 1} on screen` }));
  const step = Math.max(1, Math.ceil(spans.length / 5));
  const shots: FramePick[] = spans.filter((_, i) => i % step === 0).map((s, k) => ({ t: at((s.start + s.end) / 2), why: `the middle of shot ${k * step + 1}` }));
  const out: FramePick[] = [...motion];
  for (const p of [...first, ...ending, ...hook, ...lines, ...shots]) {
    if (out.length >= MAX_FRAMES) break;
    if (out.some((o) => Math.abs(o.t - p.t) < 0.25)) continue;
    out.push(p);
  }
  return out.sort((a, b) => a.t - b.t);
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : -120; };
const dbAvg = (xs: number[]) => (xs.length ? 10 * Math.log10(xs.reduce((a, x) => a + 10 ** (x / 10), 0) / xs.length) : -120);

/**
 * The measured sound in plain numbers, against what the cut plays: loudness per second, speech against the rest, each
 * sound effect against the moment before it, and the music's level where it plays alone. `windowSec` is the
 * measuring window (renderCheck.ts RENDER.windowSec).
 */
export function soundEvidence(sound: SoundRead | null | undefined, edl: Edl, spoken: { start: number; end: number }[], windowSec: number): string[] {
  if (!sound?.length) return [];
  const rms = (a: number, b: number) => sound.slice(Math.max(0, Math.floor(a / windowSec)), Math.max(0, Math.ceil(b / windowSec))).map((w) => w.rmsDb).filter((x) => x > -119);
  const total = sound.length * windowSec;
  const lines: string[] = [];
  const perSec: string[] = [];
  for (let s = 0; s < Math.min(60, Math.ceil(total)); s++) perSec.push(`${s}s ${Math.round(dbAvg(rms(s, s + 1)))}`);
  lines.push(`Loudness per second (dBFS RMS): ${perSec.join(", ")}`);
  lines.push(`Loudest peak: ${Math.round(Math.max(...sound.map((w) => w.peakDb)))} dBFS.`);
  const inSpeech = (t: number) => spoken.some((x) => t >= x.start && t < x.end);
  const speech = sound.flatMap((w, i) => (inSpeech(i * windowSec) && w.rmsDb > -119 ? [w.rmsDb] : []));
  const rest = sound.flatMap((w, i) => (!inSpeech(i * windowSec) && w.rmsDb > -119 ? [w.rmsDb] : []));
  if (speech.length) lines.push(`While someone talks: ${Math.round(dbAvg(speech))} dB on average; the rest: ${rest.length ? `${Math.round(dbAvg(rest))} dB` : "none"}.`);
  else lines.push("No one talks in this cut (no trusted speech).");
  sfxClips(edl.audioMix).slice(0, 12).forEach((c, i) => {
    const hit = Math.max(...sound.slice(Math.floor(c.at / windowSec), Math.ceil((c.at + Math.min(0.6, c.dur)) / windowSec) + 1).map((w) => w.peakDb), -120);
    const before = median(rms(Math.max(0, c.at - 1), c.at));
    lines.push(`Sound ${i + 1} (${c.src.kind === "sfx" ? c.src.id : "sound"}) at ${r1(c.at)}s: peak ${Math.round(hit)} dBFS, ${Math.round(hit - before)} dB over the second before${inSpeech(c.at) ? ", during speech" : ""}.`);
  });
  if (edl.soundtrack) lines.push(`Music: "${edl.soundtrack.name}" at ${Math.round(edl.soundtrack.musicVolume * 100)}%${edl.soundtrack.duck ? ", lowered while someone talks" : ""}.`);
  return lines.slice(0, 40);
}

export type RenderedNote = {
  area: RenderedArea;
  verdict: "good" | "issue" | "unclear";
  /** one plain sentence the person reads */
  note: string;
  /** the output second the note is about, when it is about one */
  at: number | null;
  /** one instruction to Tell SOCIA that would fix it, "" when the editor can't */
  fix: string;
};

export type RenderedReview = {
  /** what was really looked at: frames of the exported file, and whether its measured sound was given */
  looked: { frames: number; sound: boolean };
  notes: RenderedNote[];
};

/** The model's answer as notes, every field bounded; areas judged from sound are dropped when no sound was given. */
export function parseRendered(raw: unknown, soundGiven: boolean, totalSec: number): RenderedNote[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { areas?: unknown }).areas) ? (raw as { areas: unknown[] }).areas : [];
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s*[\u2014\u2013]\s*|\s+-\s+/g, ", ").replace(/\s+/g, " ").trim().slice(0, n) : "");
  const seen = new Set<string>();
  return list.flatMap((it) => {
    const o = it as Record<string, unknown> | null;
    const area = o?.area as RenderedArea;
    if (!o || !(AREAS as readonly string[]).includes(area) || seen.has(area)) return [];
    if (SOUND_AREAS.has(area) && !soundGiven) return [];
    const verdict = o.verdict === "good" || o.verdict === "issue" ? o.verdict : "unclear";
    const note = str(o.note, 220);
    if (!note) return [];
    seen.add(area);
    const at = typeof o.at === "number" && Number.isFinite(o.at) && o.at >= 0 && o.at <= totalSec ? r1(o.at) : null;
    return [{ area, verdict, note, at, fix: verdict === "issue" ? str(o.fix, 200) : "" } satisfies RenderedNote];
  });
}

/** One instruction for Tell SOCIA that does every fix, in order. */
export const fixAll = (notes: RenderedNote[]) => notes.filter((n) => n.verdict === "issue" && n.fix).map((n) => n.fix.replace(/[.;]+$/, "")).join("; ").slice(0, 600);
