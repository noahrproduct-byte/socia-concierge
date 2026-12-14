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

/**
 * A caption page whose words a graphic on screen already shows is left out, so the same words are never stacked
 * twice ("AGENCIES," under "Expensive agencies"; founder ad, 2026-12-13). `shown`: the graphics, in frames, with the
 * text each puts on screen (its text, label and rows). Pure.
 */
/** Every word a graphic puts on screen: its text, label, rows, lines and a designed moment's text layers. */
export function shownWords(scene: { text?: string; label?: string; items?: { text: string }[]; lines?: string[]; motion?: { layers?: { type: string; text?: string }[] } }): string {
  return [scene.text, scene.label, ...(scene.items ?? []).map((x) => x.text), ...(scene.lines ?? []), ...(scene.motion?.layers ?? []).map((l) => (l.type === "text" ? l.text ?? "" : ""))].filter(Boolean).join(" ");
}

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
