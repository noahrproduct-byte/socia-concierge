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
