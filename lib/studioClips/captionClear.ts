import { SMALL } from "./coverStage";
import type { CaptionPageSpan } from "./timeline";
import type { Edl } from "./types";

/**
 * The spoken captions as they are drawn: one text at a time (Noah, 2026-11-12), so a page that starts while a designed
 * line or the ending card is on screen is left out, and a page that runs into one ends where it comes in. Only a page
 * cut down that way to a sliver (under 0.3 s) is dropped. A page that is short because its word is said quickly stays:
 * timeline.ts clearOfText (kept as it is, its key-word path is pinned) dropped every page under 0.3 s, so one-word
 * captions lost every quick word and whole stretches of speech had none (the founder ad, 2026-12-13: 114 of 194 gone,
 * nothing on screen from 44.7 s to 48 s, and the ask to comment at the end). Pure.
 */
export function clearOfLines(pages: CaptionPageSpan[], edl: Pick<Edl, "text">, fps: number, cardFrom: number = Infinity): CaptionPageSpan[] {
  const busy = edl.text
    .filter((t) => t.text.trim())
    .map((t) => ({ from: Math.round(t.at * fps), to: Math.round(t.end * fps) }))
    .concat(Number.isFinite(cardFrom) ? [{ from: Math.round(cardFrom), to: Infinity }] : []);
  const sliver = Math.round(fps * 0.3);
  return pages.flatMap((p) => {
    if (busy.some((b) => p.from >= b.from && p.from < b.to)) return [];
    const own = p.from + p.durationInFrames;
    const end = Math.min(own, ...busy.filter((b) => b.from > p.from).map((b) => b.from));
    if (end <= p.from || (end < own && end - p.from < sliver)) return [];
    return [end === own ? p : { ...p, durationInFrames: end - p.from }];
  });
}

const wordsOf = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}%$'’ ]/gu, " ").split(/\s+/).filter(Boolean);

/** Every word a graphic puts on screen: its text, label, rows, lines and a designed moment's text layers. */
export function shownWords(scene: { text?: string; label?: string; items?: { text: string }[]; lines?: string[]; motion?: { layers?: { type: string; text?: string }[] } }): string {
  return [scene.text, scene.label, ...(scene.items ?? []).map((x) => x.text), ...(scene.lines ?? []), ...(scene.motion?.layers ?? []).map((l) => (l.type === "text" ? l.text ?? "" : ""))].filter(Boolean).join(" ");
}

/**
 * A caption page whose words a graphic on screen already shows is left out, so the same words are never stacked
 * twice ("AGENCIES," under "Expensive agencies"; founder ad, 2026-12-13). `shown`: the graphics, in frames, with the
 * text each puts on screen (its text, label and rows). Pure.
 */
export function clearOfShown(pages: CaptionPageSpan[], shown: { from: number; to: number; text: string }[]): CaptionPageSpan[] {
  if (!shown.length) return pages;
  const on = shown.map((g) => ({ ...g, words: new Set(wordsOf(g.text)) })).filter((g) => g.words.size);
  return pages.filter((p) => {
    const ws = wordsOf(p.page.text);
    // Only a page that says something of its own: small words ("you", "to the") are said everywhere, never a repeat.
    if (!ws.some((w) => !SMALL.has(w))) return true;
    return !on.some((g) => p.from >= g.from && p.from < g.to && ws.every((w) => g.words.has(w)));
  });
}

/** The least a title line stays on screen once a graphic has taken part of its time; a shorter piece is left out. */
export const LINE_MIN_SEC = 1;

/**
 * Title lines (edl.text) clear of the graphics and of each other: a title line is never drawn at once with a graphic
 * card or effect, nor with another line in the same place (founder ad after PR #612, 2026-12-14: "Simpler, faster,
 * more affordable" drawn over two counters from 50 to 53.5 s, and two lines in one place, neither readable). The
 * graphic stays, as it sits on the word it shows, and so does the line that came on first; the later line keeps the
 * longest stretch of its time that nothing else is on, and is left out when that is under LINE_MIN_SEC.
 * A line's entrance and exit are drawn inside its own time (ClipComposition.tsx TextLayer and KineticLine fade out
 * in its last frames), so its time is all that is compared. `busy`: the graphics, in seconds; `place`: where a line is
 * drawn (lines in different places may share a moment). The lines come back in their own order. Pure.
 */
export function linesClearOfGraphics<T extends { at: number; end: number; text: string }>(lines: T[], busy: { at: number; end: number }[], place: (t: T) => string = () => "one", exact = false): T[] {
  // A touch under 0.05 s is let pass where it is only looked for; nothing is where the lines are cut or drawn (`exact`).
  const slack = exact ? 1e-6 : 0.05;
  const on = busy.filter((b) => b.end > b.at);
  const kept = new Map<T, T>();
  const order = lines.map((t, i) => ({ t, i })).sort((a, b) => a.t.at - b.t.at || a.i - b.i);
  for (const { t } of order) {
    if (!t.text.trim()) { kept.set(t, t); continue; }
    const others = [...kept.values()].filter((o) => o.text.trim() && place(o) === place(t));
    const hits = [...on, ...others].filter((b) => b.at < t.end - slack && b.end > t.at + slack).sort((a, b) => a.at - b.at);
    const c = clearPiece(t, hits);
    if (c) kept.set(t, c);
  }
  return lines.flatMap((t) => (kept.has(t) ? [kept.get(t)!] : []));
}

/** The longest stretch of the line's time that none of `hits` (sorted) is on: the line itself when none is, null when under LINE_MIN_SEC. */
function clearPiece<T extends { at: number; end: number }>(t: T, hits: { at: number; end: number }[]): T | null {
  if (!hits.length) return t;
  let best = { at: t.at, end: t.at };
  let from = t.at;
  for (const b of hits) {
    if (b.at - from > best.end - best.at) best = { at: from, end: b.at };
    from = Math.max(from, b.end);
  }
  if (t.end - from > best.end - best.at) best = { at: from, end: t.end };
  // A line that was already short and only loses a moment stays.
  return best.end - best.at < Math.min(LINE_MIN_SEC, t.end - t.at - 0.1) ? null : { ...t, at: best.at, end: best.end };
}
