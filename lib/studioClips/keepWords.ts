// What a prompt about one's own talking asks of the cut, carried out whatever the length aim says (Noah's founder clip,
// 2026-12-13: "Keep everything I say" came back 50.8 s from 67.6 s with the product's name and its core line cut).
//
// - Keep everything: every word heard in the clips the cut uses stays in, in the order it was said; only the pauses
//   between phrases are shortened. It beats a length the person or a style asked for, and the cut says so.
// - Covered stretches (oneClip.ts) carry a new visual beat every couple of seconds, made from the words said there,
//   where no graphic or line is already on screen ("modern motion graphics like a tech ad").
// - A clean look the person named (black and white, minimal, a tech ad) stays one look: no rubber stamp, no script
//   font on the ending.
// Pure.

import { coverSpans } from "./oneClip";
import { outputSecAt } from "./outputTime";
import { sceneSpans, type EdlScene } from "./scenes";
import { timeline } from "./timeline";
import type { Edl, EdlSegment, TranscriptWord } from "./types";

type WordsClip = { id: string; words: TranscriptWord[] | null | undefined; durationSec: number };

// ------------------------------------------------------------------ keep everything ----

/** Whether the person asked for every word they say to stay in. */
export function asksKeepAll(prompt: string | null | undefined): boolean {
  const p = (prompt ?? "").toLowerCase();
  return /\b(keep|leave|use|include)\s+(in\s+)?(absolutely\s+)?(everything|all)\s+(of\s+)?(what\s+|that\s+)?(i|we)\s+(say|said|talk about)\b/.test(p)
    || /\b(keep|leave in|use|include)\s+(every|each)\s+(single\s+)?word\b/.test(p)
    || /\b(don'?t|do not|never)\s+cut\s+(any|out any|a single)\s+(of\s+)?(my\s+|the\s+)?words?\b/.test(p)
    || /\b(don'?t|do not|never)\s+cut\s+(anything|out anything)\s+(i|we)\s+(say|said)\b/.test(p);
}

/** Pauses longer than this between words are shortened to KEEP_PAD on each side; shorter ones stay as said. */
const KEEP_GAP = 0.6, KEEP_PAD = 0.15;
const spoken = (words: TranscriptWord[] | null | undefined) => (words ?? []).filter((w) => w.text.trim() && w.endMs > w.startMs).slice().sort((a, b) => a.startMs - b.startMs);

/** The words of `clip` no cut of `edl` plays (each counted once). */
export function wordsCut(edl: Pick<Edl, "segments">, clips: WordsClip[]): { clipId: string; words: TranscriptWord[] }[] {
  const used = new Set(edl.segments.map((s) => s.clipId));
  return clips.filter((c) => used.has(c.id)).map((c) => {
    const segs = edl.segments.filter((s) => s.clipId === c.id && s.volume !== 0);
    // A word is in when most of it plays.
    return { clipId: c.id, words: spoken(c.words).filter((w) => { const a = w.startMs / 1000, b = w.endMs / 1000; return !segs.some((s) => Math.min(b, s.out) - Math.max(a, s.in) >= (b - a) * 0.5); }) };
  }).filter((x) => x.words.length);
}

/** One clip's talking as cuts: every word in, pauses over KEEP_GAP shortened. */
function phrases(c: WordsClip): { in: number; out: number }[] {
  const ws = spoken(c.words);
  const out: { in: number; out: number }[] = [];
  for (const w of ws) {
    const a = w.startMs / 1000, b = w.endMs / 1000;
    const last = out.at(-1);
    if (last && a - (last.out - KEEP_PAD) <= KEEP_GAP) last.out = Math.min(c.durationSec, b + KEEP_PAD);
    else out.push({ in: Math.max(0, a - KEEP_PAD), out: Math.min(c.durationSec || b + KEEP_PAD, b + KEEP_PAD) });
  }
  return out.map((p) => ({ in: r2(p.in), out: r2(p.out) }));
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Where an output second of the old cut is in the new one: through the clip moment it shows; null when that moment is gone. */
function remap(before: Edl, after: Edl, t: number): number | null {
  const tl = timeline(before);
  const i = tl.segments.findIndex((s) => t >= s.startSec && t < s.startSec + s.durationFrames / before.fps);
  if (i < 0) return null;
  const s = tl.segments[i];
  const clipSec = s.in + (t - s.startSec) * (s.motion?.speed?.rate ?? 1);
  const j = after.segments.findIndex((x) => x.clipId === s.clipId && clipSec >= x.in && clipSec < x.out);
  return j < 0 ? null : r2(outputSecAt(after, j, clipSec));
}

/**
 * The cut with every word of its talking clips in: each talking clip's cuts become its phrases, in the order said, where
 * its first cut stood; shots of other clips stay where they were. Lines, graphics placed by time and b-roll move with
 * the moment they sat on (the ending's line stays at the end). Null when no word was missing.
 */
export function keepEveryWord(edl: Edl, clips: WordsClip[], askedSec?: number | null): { edl: Edl; note: string; restored: number } | null {
  const missing = wordsCut(edl, clips);
  if (!missing.length) return null;
  const restored = missing.reduce((a, m) => a + m.words.length, 0);
  const redo = new Map(missing.map((m) => [m.clipId, clips.find((c) => c.id === m.clipId)!]));
  const segments: EdlSegment[] = [];
  const done = new Set<string>();
  for (const s of edl.segments) {
    const c = redo.get(s.clipId);
    if (!c) { segments.push(s); continue; }
    if (done.has(c.id)) continue;
    done.add(c.id);
    // The clip's own settings (its frame, its look) carry over; per-moment ones (speed, punches, joins) don't.
    const { motion: _m, punches: _p, transition: _t, voiceTail: _v, purpose: _u, ...keep } = s;
    for (const p of phrases(c)) segments.push({ ...keep, id: "", in: p.in, out: p.out, role: "body", volume: s.volume === 0 ? undefined : s.volume });
  }
  segments.forEach((s, i) => { s.id = `s${i + 1}`; s.role = i === 0 ? "opener" : i === segments.length - 1 && segments.length >= 3 ? "ending" : "body"; if (s.volume === undefined) delete s.volume; });
  const total = segments.reduce((a, s) => a + (s.out - s.in), 0);
  const next: Edl = { ...edl, segments, targetSec: { min: Math.min(edl.targetSec.min, Math.floor(total)), max: Math.max(edl.targetSec.max, Math.ceil(total) + 1) } };
  const oldEnd = edl.segments.length ? timeline(edl).durationSec : 0;
  const newEnd = timeline(next).durationSec;
  const move = (t: number, ending: boolean) => (ending || t >= oldEnd - 3 ? r2(Math.max(0, newEnd - (oldEnd - t))) : remap(edl, next, t) ?? r2(t * (newEnd / Math.max(0.1, oldEnd))));
  next.text = edl.text.map((x) => { const at = move(x.at, x.role === "cta"); return { ...x, at, end: r2(Math.min(newEnd, at + (x.end - x.at))) }; });
  if (edl.scenes) next.scenes = edl.scenes.map((c) => (c.atSec != null ? { ...c, atSec: move(c.atSec, false) } : c));
  if (edl.broll) next.broll = edl.broll.map((b) => ({ ...b, at: move(b.at, false) }));
  const longer = askedSec && newEnd > askedSec + 1 ? ` It runs ${Math.round(newEnd)} seconds, longer than the ${askedSec} you asked for, because keeping every word comes first.` : "";
  return { edl: next, restored, note: `You asked to keep everything you say, so every word is in and only the pauses are shortened.${longer}` };
}

// ------------------------------------------------------------------ beats over covered stretches ----

/** A covered stretch with nothing new on screen for longer than this gets beats. */
export const BEAT_GAP = 3;
const BEAT_SEC = 2;
const FILLER = /^(um+|uh+|er+|ah+|like|so|and|but|you know|i mean|basically|actually|just|kind of|sort of)$/i;

/** The words heard in the finished video, in output seconds. */
function heard(edl: Edl, clips: WordsClip[]): { text: string; at: number }[] {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const tl = timeline(edl);
  return edl.segments.flatMap((s, i) => (s.volume === 0 ? [] : spoken(byId.get(s.clipId)?.words).filter((w) => w.startMs / 1000 >= s.in && w.startMs / 1000 < s.out).map((w) => ({ text: w.text.trim(), at: outputSecAt(edl, i, w.startMs / 1000, tl) }))));
}

/** Stretches of covered footage (output seconds) where no graphic or line is on screen for longer than BEAT_GAP. */
export function bareCovers(edl: Edl, clips: WordsClip[]): { at: number; end: number }[] {
  const covers = coverSpans(edl);
  if (!covers.length) return [];
  const fps = edl.fps;
  const busy = [
    ...sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), fps).map((s) => ({ at: s.from / fps, end: (s.from + s.durationInFrames) / fps })),
    ...edl.text.filter((t) => t.text.trim()).map((t) => ({ at: t.at, end: t.end })),
  ].sort((a, b) => a.at - b.at);
  const out: { at: number; end: number }[] = [];
  for (const c of covers) {
    let t = c.at;
    for (const b of busy) {
      if (b.end <= t || b.at >= c.end) continue;
      if (b.at - t > BEAT_GAP) out.push({ at: r2(t), end: r2(b.at) });
      t = Math.max(t, b.end);
    }
    if (c.end - t > BEAT_GAP) out.push({ at: r2(t), end: r2(c.end) });
  }
  return out;
}

/** Beats for those stretches: a line every BEAT_SEC, made from the words said under it. Marked `beat`, so they don't
 *  count against the graphics the cut is allowed. */
export function coverBeats(edl: Edl, clips: WordsClip[]): EdlScene[] {
  const words = heard(edl, clips);
  const out: EdlScene[] = [];
  for (const g of bareCovers(edl, clips)) {
    for (let t = g.at; t < g.end - 0.8; t += BEAT_SEC) {
      const end = Math.min(g.end, t + BEAT_SEC);
      const said = words.filter((w) => w.at >= t - 0.2 && w.at < end).map((w) => w.text.replace(/[^\p{L}\p{N}%$'’.,!?-]/gu, "")).filter((w) => w && !FILLER.test(w.replace(/[.,!?]/g, "")));
      if (!said.length) continue;
      const text = said.slice(0, 6).join(" ").replace(/[,]+$/, "");
      out.push({ id: `beat-${out.length + 1}`, kind: "line", key: "", atSec: r2(t), dur: r2(end - t), text, beat: true });
    }
  }
  return out;
}

// ------------------------------------------------------------------ one clean look ----

/** Whether the person named a clean, plain look (black and white, minimal, modern, a tech ad). */
export function asksCleanLook(prompt: string | null | undefined): boolean {
  return /\b(black and white|black & white|b&w|monochrome|minimal(ist)?|clean (look|style|feel|design)|modern (look|style|feel|motion graphics)|tech ad|apple style|sleek)\b/i.test(prompt ?? "");
}

/** Faces outside one bold sans look. */
const SCRIPT_FONTS = new Set(["kaushan"]);
/** Where the cut steps outside that look: a rubber stamp graphic, a script face, a script ending. `lockup`: the
 *  ending the theme resolves to is the script lockup (the caller resolves it). */
export function lookDrift(edl: Edl, lockup = false): string[] {
  const out: string[] = [];
  if ((edl.scenes ?? []).some((c) => c.kind === "effect" && c.fx === "stamp")) out.push("a rubber stamp graphic");
  if (SCRIPT_FONTS.has(edl.style?.font ?? "") || edl.style?.captions.preset === "script") out.push("a script font");
  if (lockup) out.push("a script ending");
  return out;
}

/** The cut held to one bold sans look: stamps become plain lines, a script face becomes Montserrat, script key words
 *  become plain captions, and the ending is the plain bold one (the theme's script lockup set aside by override). */
export function cleanLook(edl: Edl, lockup = false): Edl {
  const scenes = edl.scenes?.map((c) => (c.kind === "effect" && c.fx === "stamp" ? ({ id: c.id, kind: "line", key: c.key, ...(c.atSec != null ? { atSec: c.atSec } : {}), dur: c.dur, text: [c.text, ...(c.lines ?? [])].filter(Boolean).join(" ") } as EdlScene) : c));
  const style = edl.style ? { ...edl.style, ...(SCRIPT_FONTS.has(edl.style.font) ? { font: "montserrat" as typeof edl.style.font } : {}), captions: { ...edl.style.captions, ...(edl.style.captions.preset === "script" ? { preset: "classic" as typeof edl.style.captions.preset } : {}) } } : undefined;
  const overrides = (edl.theme?.overrides ?? {}) as { layout?: Record<string, unknown> };
  return {
    ...edl,
    ...(scenes ? { scenes } : {}),
    ...(style ? { style } : {}),
    ...(edl.endCard ? { endCard: { ...edl.endCard, look: "bold" as const } } : {}),
    ...(lockup && edl.theme ? { theme: { ...edl.theme, overrides: { ...overrides, layout: { ...(overrides.layout ?? {}), outro: "cta" } } } } : {}),
  };
}
