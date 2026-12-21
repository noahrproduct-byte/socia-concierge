// Title lines against what else is on the frame, answered once for everyone who asks: the renderer (ClipComposition.tsx),
// the finished check and its repair (finishedReview.ts), the editor's pacing card (cutCheck.ts) and the steps that run
// after the repair (QuickEdit's face check, the designed moments). Until 2026-12-15 the check and the renderer each
// worked out a line's place their own way, so one could drop a line the other had kept. Pure.
import { presetOf } from "@/lib/textPresets";
import { briefQuotedLines } from "./briefIntent";
import { storedAskedOf } from "./briefParts";
import { LINE_MIN_SEC, linesClearOfGraphics } from "./captionClear";
import { fxNeedsPerson } from "./sceneFx";
import { sceneSpans, sceneWords, type SceneSpan } from "./scenes";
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
 * The person's own lines (in quotes in their brief) are always kept (Noah, 2026-11-29; newCut.ts). One that would have to
 * go: where only lines are in its way, it moves to a free place on the frame; else to the nearest moment nothing else is
 * on; and where the video has none, what SOCIA put there gives way to it. Two of them never push each other out.
 */
function keepOwn(edl: Edl, words: Words): { edl: Edl; notes: string[]; own: (t: EdlText) => boolean } {
  const quoted = briefQuotedLines(edl.brief ? storedAskedOf(edl.brief) : null).map(bare).filter(Boolean);
  // A long one may have been shortened at a whole word to fit its look.
  const own = (t: EdlText) => { const m = bare(t.text); return Boolean(m) && quoted.some((q) => q === m || (t.shortened === true && q.startsWith(`${m} `))); };
  const notes: string[] = [];
  let cur = edl;
  for (const { id } of quoted.length ? edl.text.filter(own) : []) {
    const place = linePlace(cur, captionsDrawn(cur, words)), cardAt = cardTime(cur), on = graphicTimes(cur, words);
    const kept = linesClearOfGraphics(endBeforeCard(cur.text, cardAt), on, place, true);
    if (kept.some((k) => k.id === id)) continue;
    const t = cur.text.find((x) => x.id === id)!;
    const name = `“${t.text.replace(/\n/g, " ")}”`;
    const meets = (b: Busy) => b.at < t.end && b.end > t.at;
    const others = cur.text.filter((x) => x.id !== id && x.text.trim() && meets(x));
    const put = (next: Partial<EdlText>) => { cur = { ...cur, text: cur.text.map((x) => (x.id === id ? { ...x, ...next } : x)) }; };
    const freePlace = (lines: EdlText[]) => (["bottom", "middle", "top"] as const).find((s) => !lines.some((x) => place(x) === s));
    const slot = on.some(meets) ? undefined : freePlace(others);
    if (slot) { put({ slot }); notes.push(`${name}, which you asked for, moved to the ${slot} of the frame, clear of the other text`); continue; }
    const free = freeStretch(t, [...on, ...kept.filter((k) => k.text.trim() && place(k) === place(t))], Math.min(cardAt, timeline(cur).durationSec));
    if (free) {
      put({ at: Math.ceil(free.at * 100 - 1e-6) / 100, end: Math.floor(free.end * 100 + 1e-6) / 100 });
      notes.push(`${name}, which you asked for, moved to when nothing else is on screen`);
      continue;
    }
    const under = new Set(sceneSpans(cur, words, cur.fps).filter((sp) => meets({ at: sp.from / cur.fps, end: (sp.from + sp.durationInFrames) / cur.fps })).map((sp) => sp.scene.id));
    const designed = (cur.scenes ?? []).some((s) => under.has(s.id) && s.motion);
    const gone = new Set(others.filter((x) => !own(x) && place(x) === place(t)).map((x) => x.id));
    cur = { ...cur, ...(cur.scenes ? { scenes: cur.scenes.filter((s) => !under.has(s.id)) } : {}), text: cur.text.filter((x) => !gone.has(x.id)) };
    const out = [under.size ? `${under.size} graphic${under.size === 1 ? "" : "s"}${designed ? " SOCIA designed" : ""}` : "", gone.size ? `${gone.size} other text line${gone.size === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
    if (out) notes.push(`${out} taken out to make room for ${name}, which you asked for`);
    // Another line of the person's own in its place: each gets its own.
    const mine = others.filter(own);
    const beside = mine.some((x) => place(x) === place(t)) ? freePlace(others.filter((x) => !gone.has(x.id))) : undefined;
    if (beside) { put({ slot: beside }); notes.push(`${name} moved to the ${beside} of the frame, clear of the other text`); }
  }
  return { edl: cur, notes, own };
}

/**
 * The cut with no line on top of a graphic or another line in its place, and a note of what changed
 * (null, and the same object, when nothing did).
 */
export function clearLines(given: Edl, words: Words): { edl: Edl; note: string | null } {
  const one = oneEndingAsk(given, words);
  const lines = clearLinesOnly(one.edl, words);
  return one.note ? { edl: lines.edl, note: [one.note, lines.note].filter(Boolean).join("; ") } : lines;
}

/** How close to the ending card a graphic must still be on for its words to count as shown at the ending. */
const NEAR_CARD_SEC = 1.5;

/**
 * Whether a graphic the viewer sees at the ending shows words that `shows` accepts: one still on as the ending card
 * comes in, or that ended a moment before (where the card would come in, when the cut has none). Only graphics that
 * are in the cut and drawn count: one earlier in the video, or keyed to a word that was cut, does not. Pure.
 */
export function graphicAtEnding(edl: Edl, words: Words, shows: (text: string) => boolean): boolean {
  if (!edl.segments.length) return false;
  const from = timeline(edl).durationSec - END_CARD_SEC - NEAR_CARD_SEC;
  return sceneSpans(edl, words, edl.fps).some((sp) => drawn(edl, sp) && (sp.from + sp.durationInFrames) / edl.fps > from && shows(sceneWords(sp.scene)));
}

/**
 * The ask is shown once at the ending. When a graphic that is on as the ending card comes in (or ended a moment
 * before) already shows the card's ask, the card's ask is taken out: the same words twice, in two typefaces, read as
 * a mistake (both founder ads of 2026-12-21). The graphic stays, because it is the designed one. A card with a place
 * or a website on it keeps them: only the ask goes. A card that says more than the graphic ("Comment SOCIA for 25%
 * off") is left alone, so nothing said only there is lost. Returns the same object and no note when nothing changed. Pure.
 */
export function oneEndingAsk(edl: Edl, words: Words): { edl: Edl; note: string | null } {
  const ask = bare(edl.endCard?.cta ?? ""), cardAt = cardTime(edl);
  if (ask.length < 6 || cardAt === Infinity) return { edl, note: null };
  if (!graphicAtEnding(edl, words, (text) => ` ${bare(text)} `.includes(` ${ask} `))) return { edl, note: null };
  const { endCard, ...rest } = edl;
  const note = `the ending card's “${endCard!.cta}” taken out, because a graphic already shows it at the end`;
  return { edl: endCard!.location.trim() || endCard!.site.trim() ? { ...rest, endCard: { ...endCard!, cta: "" } } : (rest as Edl), note };
}

function clearLinesOnly(given: Edl, words: Words): { edl: Edl; note: string | null } {
  const { edl, notes, own } = keepOwn(given, words);
  const kept = new Map(linesClearOfGraphics(endBeforeCard(edl.text, cardTime(edl)), graphicTimes(edl, words), linePlace(edl, captionsDrawn(edl, words)), true).map((t) => [t.id, t]));
  // Whatever is left to decide, a line of the person's own stays as it was rather than go.
  edl.text.forEach((t) => { if (!kept.has(t.id) && own(t)) kept.set(t.id, t); });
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
