// Title lines against what else is on the frame, answered once for everyone who asks: the renderer (ClipComposition.tsx),
// the finished check and its repair (finishedReview.ts), the editor's pacing card (cutCheck.ts) and the steps that run
// after the repair (QuickEdit's face check, the designed moments). Until 2026-12-15 the check and the renderer each
// worked out a line's place their own way, so one could drop a line the other had kept. Pure.
import { presetOf } from "@/lib/textPresets";
import { briefQuotedLines } from "./briefIntent";
import { storedAskedOf } from "./briefParts";
import { LINE_MIN_SEC, linesClearOfGraphics } from "./captionClear";
import { fxNeedsPerson } from "./sceneFx";
import { sceneSpans, type SceneSpan } from "./scenes";
import { END_CARD_SEC } from "./teach";
import { resolveTheme } from "./themes/apply";
import { timeline } from "./timeline";
import type { Edl, EdlText, TranscriptWord } from "./types";

type Words = Record<string, TranscriptWord[] | null | undefined>;
export type Busy = { at: number; end: number };

/** Where each line is drawn: its own slot, the top for live type under captions, else its preset's. `captionsDrawn`: captions are on and the cut has words to show. */
export function linePlace(edl: Edl, captionsDrawn: boolean): (t: EdlText) => string {
  const top = captionsDrawn && resolveTheme(edl)?.typography.titleAnimation === "letters";
  return (t) => t.slot ?? (top ? "top" : presetOf(t).slot);
}

/** Captions are on and some word of the cut is there to show. */
export function captionsDrawn(edl: Edl, words: Words): boolean {
  return Boolean(edl.captions) && edl.segments.some((s) => s.volume !== 0 && (words[s.clipId] ?? []).some((w) => w.endMs / 1000 > s.in && w.startMs / 1000 < s.out));
}

/** An effect that needs the person cut out is not drawn over a sped or moving shot, as far as the cut itself tells. */
function drawn(edl: Edl, sp: SceneSpan): boolean {
  if (sp.scene.kind !== "effect" || !sp.scene.fx || !fxNeedsPerson(sp.scene.fx)) return true;
  return timeline(edl).segments.every((s) => sp.from >= s.startFrame + s.durationFrames || sp.from + sp.durationInFrames <= s.startFrame || (!s.frame?.path && (!s.motion?.speed || s.motion.speed.rate === 1)));
}

/** When a graphic is on, in output seconds. */
export function graphicTimes(edl: Edl, words: Words): Busy[] {
  return sceneSpans(edl, words, edl.fps).filter((sp) => drawn(edl, sp)).map((sp) => ({ at: sp.from / edl.fps, end: (sp.from + sp.durationInFrames) / edl.fps }));
}

/** The lines, each ending when the ending card comes on. One that would be left too short stays as it is: it is the person's own closing line (newCut.ts keepPersonLines), which is never taken out. */
export function endBeforeCard(lines: EdlText[], cardAt: number): EdlText[] {
  return lines.map((t) => (t.end > cardAt && cardAt - t.at >= LINE_MIN_SEC ? { ...t, end: cardAt } : t));
}

/** When the ending card comes on; Infinity where the cut draws none. */
export function cardTime(edl: Edl): number {
  return edl.endCard && edl.segments.length && resolveTheme(edl)?.layout.outro !== "none" ? timeline(edl).durationSec - END_CARD_SEC : Infinity;
}

/** The lines of `edl` that share a moment with a graphic. */
export function linesUnderGraphics(edl: Edl, words: Words): EdlText[] {
  const on = graphicTimes(edl, words);
  return on.length ? edl.text.filter((t) => linesClearOfGraphics([t], on)[0] !== t) : [];
}

const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The free stretch nearest to when the line was to come on, for as long as it was up or as long as there is; null when none is LINE_MIN_SEC long. */
function freeStretch(t: EdlText, busy: Busy[], end: number): Busy | null {
  let best: Busy | null = null, from = 0;
  for (const b of [...busy].sort((a, z) => a.at - z.at).concat({ at: end, end })) {
    const until = Math.min(b.at, end);
    if (until - from >= LINE_MIN_SEC) {
      const long = Math.min(Math.max(LINE_MIN_SEC, t.end - t.at), until - from);
      const at = Math.min(Math.max(t.at, from), until - long);
      if (!best || Math.abs(at - t.at) < Math.abs(best.at - t.at)) best = { at, end: at + long };
    }
    from = Math.max(from, b.end);
  }
  return best;
}

/**
 * The person's own lines (in quotes in their brief) are always kept (Noah, 2026-11-29; newCut.ts): one that would have
 * to go moves to the nearest moment nothing else is on. Where the video has none, what SOCIA put there gives way to it.
 */
function keepOwn(edl: Edl, words: Words): { edl: Edl; notes: string[] } {
  const quoted = new Set(briefQuotedLines(edl.brief ? storedAskedOf(edl.brief) : null).map(bare).filter(Boolean));
  const own = (t: EdlText) => quoted.has(bare(t.text));
  const notes: string[] = [];
  let cur = edl;
  if (!quoted.size) return { edl, notes };
  for (const { id } of edl.text.filter(own)) {
    const place = linePlace(cur, captionsDrawn(cur, words)), cardAt = cardTime(cur), on = graphicTimes(cur, words);
    const kept = linesClearOfGraphics(endBeforeCard(cur.text, cardAt), on, place, true);
    if (kept.some((k) => k.id === id)) continue;
    const t = cur.text.find((x) => x.id === id)!;
    const free = freeStretch(t, [...on, ...kept.filter((k) => k.text.trim() && place(k) === place(t))], Math.min(cardAt, timeline(cur).durationSec));
    if (free) {
      cur = { ...cur, text: cur.text.map((x) => (x.id === id ? { ...x, at: Math.ceil(free.at * 100 - 1e-6) / 100, end: Math.floor(free.end * 100 + 1e-6) / 100 } : x)) };
      notes.push(`“${t.text}”, which you asked for, moved to when nothing else is on screen`);
      continue;
    }
    const under = new Set(sceneSpans(cur, words, cur.fps).filter((sp) => sp.from / cur.fps < t.end && (sp.from + sp.durationInFrames) / cur.fps > t.at).map((sp) => sp.scene.id));
    cur = { ...cur, ...(cur.scenes ? { scenes: cur.scenes.filter((s) => !under.has(s.id)) } : {}), text: cur.text.filter((x) => x.id === id || own(x) || place(x) !== place(t) || x.end <= t.at || x.at >= t.end) };
    notes.push(`what was on screen with “${t.text}” taken out, because you asked for that line`);
  }
  return { edl: cur, notes };
}

/**
 * The cut with no line on top of a graphic or another line in its place, and a note of what changed
 * (null, and the same object, when nothing did).
 */
export function clearLines(given: Edl, words: Words): { edl: Edl; note: string | null } {
  const { edl, notes } = keepOwn(given, words);
  const kept = new Map(linesClearOfGraphics(endBeforeCard(edl.text, cardTime(edl)), graphicTimes(edl, words), linePlace(edl, captionsDrawn(edl, words)), true).map((t) => [t.id, t]));
  const out = edl.text.filter((t) => !kept.has(t.id)), short = edl.text.filter((t) => kept.has(t.id) && kept.get(t.id) !== t);
  if (!out.length && !short.length) return { edl, note: notes.join("; ") || null };
  const named = (l: EdlText[]) => l.map((t) => `“${t.text.replace(/\n/g, " ")}”`).join(", ");
  const note = [
    ...notes,
    out.length ? `${named(out)} taken out, because something else was on screen in the same place` : "",
    short.length ? `${named(short)} on screen for less time, so nothing sits on top of anything else` : "",
  ].filter(Boolean).join("; ");
  return { edl: { ...edl, text: edl.text.flatMap((t) => { const k = kept.get(t.id); return !k ? [] : k === t ? [t] : [{ ...k, at: Math.ceil(k.at * 100 - 1e-6) / 100, end: Math.floor(k.end * 100 + 1e-6) / 100 }]; }) }, note };
}
