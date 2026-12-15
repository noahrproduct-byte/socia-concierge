// Title lines against what else is on the frame, answered once for everyone who asks: the renderer (ClipComposition.tsx),
// the finished check and its repair (finishedReview.ts), the editor's pacing card (cutCheck.ts) and the steps that run
// after the repair (QuickEdit's face check, the designed moments). Until 2026-12-15 the check and the renderer each
// worked out a line's place their own way, so one could drop a line the other had kept. Pure.
import { presetOf } from "@/lib/textPresets";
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

/**
 * The cut with no line on top of a graphic or another line in its place, and a note of what changed
 * (null, and the same object, when nothing did).
 */
export function clearLines(edl: Edl, words: Words): { edl: Edl; note: string | null } {
  const kept = new Map(linesClearOfGraphics(endBeforeCard(edl.text, cardTime(edl)), graphicTimes(edl, words), linePlace(edl, captionsDrawn(edl, words)), true).map((t) => [t.id, t]));
  const out = edl.text.filter((t) => !kept.has(t.id)), short = edl.text.filter((t) => kept.has(t.id) && kept.get(t.id) !== t);
  if (!out.length && !short.length) return { edl, note: null };
  const named = (l: EdlText[]) => l.map((t) => `“${t.text.replace(/\n/g, " ")}”`).join(", ");
  const note = [
    out.length ? `${named(out)} taken out, because something else was on screen in the same place` : "",
    short.length ? `${named(short)} on screen for less time, so nothing sits on top of anything else` : "",
  ].filter(Boolean).join("; ");
  return { edl: { ...edl, text: edl.text.flatMap((t) => { const k = kept.get(t.id); return !k ? [] : k === t ? [t] : [{ ...k, at: Math.ceil(k.at * 100 - 1e-6) / 100, end: Math.floor(k.end * 100 + 1e-6) / 100 }]; }) }, note };
}
