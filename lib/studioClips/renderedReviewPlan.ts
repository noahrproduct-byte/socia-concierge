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
import { sfxOf } from "./sfxLibrary";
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
export const MAX_FRAMES = 16;
/** Frames are taken this wide, as JPEG. */
export const FRAME_WIDTH = 360;
/** At most this many reviews of exported videos per editor session: the loop is bounded. */
export const MAX_REVIEWS_PER_SESSION = 2;

/** What a frame is evidence of. A sequence is frames a fraction of a second apart: the only evidence of motion. */
export type FrameRole = "still" | "sequence";
export type FramePick = { t: number; why: string; role?: FrameRole; /** frames of one sequence share it */ seq?: string };

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The frames to look at, by what each area needs: sequences for motion (the hook's first second and a half, the first
 * join before, during and after, the first text line coming in and going out, the payoff's last seconds), single
 * frames for framing, text and shots. Bounded by MAX_FRAMES; sequences first, then single frames at least a quarter
 * second from the others.
 */
export function framePlan(edl: Edl): FramePick[] {
  // Where each shot really plays: soft joins overlap the shot before.
  const spans = edl.segments.length ? outputSpans(edl) : [];
  const total = spans.length ? timeline(edl).durationSec : 0;
  if (total <= 0) return [];
  const at = (t: number) => r1(Math.min(Math.max(0, t), Math.max(0, total - 0.1)));
  const seq = (name: string, pts: [number, string][]): FramePick[] => pts.map(([t, w]) => ({ t: at(t), why: `${name} (${w})`, role: "sequence" as const, seq: name }));
  const sequences: FramePick[][] = [];
  sequences.push(seq("the hook", [[0.1, "first frame"], [0.7, "0.7s"], [1.5, "1.5s"]]));
  const j = spans[1];
  if (j) sequences.push(seq("the join into shot 2", [[j.start - 0.2, "before"], [j.start + j.overlapIn / 2, j.overlapIn > 0 ? "in the middle of the transition" : "on the cut"], [j.start + j.overlapIn + 0.2, "after"]]));
  const line = edl.text.find((l) => l.text.trim() && l.end - l.at >= 1);
  if (line) sequences.push(seq(`text line ${edl.text.indexOf(line) + 1} coming in and going out`, [[line.at + 0.05, "entering"], [line.at + 0.35, "settled"], [Math.min(line.end, total) - 0.1, "leaving"]]));
  if (total > 4) sequences.push(seq("the payoff", [[total - 1.6, "1.6s before the end"], [total - 0.4, "the last frame"]]));
  const singles: FramePick[] = [
    ...edl.text.filter((l) => l.text.trim() && l !== line).slice(0, 2).map((l) => ({ t: at((l.at + Math.min(l.end, total)) / 2), why: `text line ${edl.text.indexOf(l) + 1} on screen` })),
    ...(() => { const step = Math.max(1, Math.ceil(spans.length / 4)); return spans.filter((_, i) => i % step === 0).map((s, k) => ({ t: at((s.start + s.end) / 2), why: `the middle of shot ${k * step + 1}` })); })(),
  ].map((p) => ({ ...p, role: "still" as const }));
  const out: FramePick[] = [];
  for (const sq of sequences) if (out.length + sq.length <= MAX_FRAMES) out.push(...sq);
  for (const p of singles) {
    if (out.length >= MAX_FRAMES) break;
    if (out.some((o) => Math.abs(o.t - p.t) < 0.25)) continue;
    out.push(p);
  }
  return out.sort((a, b) => a.t - b.t);
}

/** What the evidence can support: motion only from sequences, sound areas only from measured sound, music fit only with the song measured too. */
export type Evidence = { sequences: number; sound: boolean; songMeasured: boolean };
export const evidenceOf = (frames: { role?: FrameRole; seq?: string }[], sound: boolean, songMeasured: boolean): Evidence => ({ sequences: new Set(frames.filter((f) => f.role === "sequence").map((f) => f.seq)).size, sound, songMeasured });
const NEEDS: Partial<Record<RenderedArea, (e: Evidence) => boolean>> = {
  animation: (e) => e.sequences > 0,
  pacing: (e) => e.sequences > 0,
  music: (e) => e.sound && e.songMeasured,
  sfx: (e) => e.sound,
  balance: (e) => e.sound,
};

/**
 * The cut's actual events in output time, for the review: joins and their kind, each text line in and out, captions,
 * each sound effect, the music and its measured sections. What the frames can't show, this says.
 */
export function timelineEvents(edl: Edl, song?: import("@/lib/music/profile").TrackProfile | null): string[] {
  const spans = edl.segments.length ? outputSpans(edl) : [];
  const out: string[] = [];
  spans.forEach((s, i) => { if (i) out.push(`${r1(s.start)}s: ${edl.segments[i].transition && edl.segments[i].transition !== "cut" ? `${edl.segments[i].transition} transition (${r1(s.overlapIn)}s)` : "hard cut"} into shot ${i + 1}`); });
  edl.text.forEach((l, i) => { if (l.text.trim()) out.push(`${r1(l.at)}s to ${r1(l.end)}s: text line ${i + 1} "${l.text.slice(0, 60)}"${l.slot ? ` (${l.slot})` : ""}`); });
  if (edl.captions && !edl.captionsOff) out.push("Captions: on, from the words said");
  // When each effect is heard: a whoosh starts early (its lead) so its loudest part lands on the moment.
  sfxClips(edl.audioMix).slice(0, 12).forEach((c, i) => out.push(`${r1(c.at + (c.src.kind === "sfx" ? sfxOf(c.src.id).lead : 0))}s: sound effect ${i + 1} heard (${c.src.kind === "sfx" ? c.src.id : "sound"})`));
  if (edl.soundtrack) {
    out.push(`Music "${edl.soundtrack.name}" from ${r1(edl.soundtrack.startSec ?? 0)}s into the song`);
    if (song) out.push(`The song, measured: ${song.bpm ? `${song.bpm} BPM` : "no steady beat"}, energy ${song.energy}, ${song.mood ? `reads as ${song.mood}` : "no clear mood"}; sections ${song.sections.slice(0, 8).map((x) => `${x.kind} ${r1(x.start)}-${r1(x.end)}s`).join(", ")}`);
  }
  return out.slice(0, 60);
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
export function parseRendered(raw: unknown, evidence: Evidence | boolean, totalSec: number): RenderedNote[] {
  const ev: Evidence = typeof evidence === "boolean" ? { sequences: 0, sound: evidence, songMeasured: false } : evidence;
  const soundGiven = ev.sound;
  const list = raw && typeof raw === "object" && Array.isArray((raw as { areas?: unknown }).areas) ? (raw as { areas: unknown[] }).areas : [];
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s*[\u2014\u2013]\s*|\s+-\s+/g, ", ").replace(/\s+/g, " ").trim().slice(0, n) : "");
  const seen = new Set<string>();
  return list.flatMap((it) => {
    const o = it as Record<string, unknown> | null;
    const area = o?.area as RenderedArea;
    if (!o || !(AREAS as readonly string[]).includes(area) || seen.has(area)) return [];
    if (SOUND_AREAS.has(area) && !soundGiven) return [];
    // Motion and music fit are judged only from evidence that can show them; anything else is left out, never guessed.
    if (typeof evidence !== "boolean" && NEEDS[area] && !NEEDS[area]!(ev)) return [];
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
