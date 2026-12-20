// Where graphics, lines and captions go on a finished cut, in the browser: the one step the make screen and the test
// bench both run. Where SOCIA directs (`direct`), from where the head is in the clips (placeShots.ts), with what their
// stills don't speak for measured in the footage first; otherwise the cut's footage is
// looked at here (lookAtCut.ts, placement.ts), as it always was.
import { edgeWhereBright } from "./captionLight";
import { looksFrom, type ClipHead } from "./heads";
import { clearLines } from "./lineClear";
import { lookAtCut } from "./lookAtCut";
import { measureShown } from "./measureHeads";
import { placeClear, placeNote, samplesFor } from "./placement";
import { offFace } from "./placeShots";
import type { BuildSource, Edl } from "./types";

const MEASURE_MS = 20_000;

/** The places, then the captions' edge where they ended up (captionLight.ts). */
export async function placeCut(edl: Edl, sources: Parameters<typeof placed>[1], signal?: AbortSignal, direct = false): ReturnType<typeof placed> {
  const out = await placed(edl, sources, signal, direct);
  const lit = await edgeWhereBright(out.edl, sources.map((s) => (out.heads?.[s.clipId] ? { ...s, heads: out.heads[s.clipId] } : s)), signal).catch(() => null);
  return lit ? { ...out, edl: lit.edl, notes: [...out.notes, lit.note] } : out;
}

async function placed(edl: Edl, sources: Pick<BuildSource, "clipId" | "url" | "width" | "height" | "words" | "heads">[], signal?: AbortSignal, direct = false): Promise<{ edl: Edl; notes: string[]; /** readings to keep with their clips */ heads?: Record<string, ClipHead[]> }> {
  const words = Object.fromEntries(sources.map((s) => [s.clipId, s.words]));
  if (direct) {
    const heads = await measureShown(edl, sources, performance.now() + MEASURE_MS, signal);
    const measured = looksFrom(edl, sources.map((s) => (heads[s.clipId] ? { ...s, heads: heads[s.clipId] } : s)), true);
    if (measured) return { ...offFace(edl, measured, words), ...(Object.keys(heads).length ? { heads } : {}) };
  }
  const looks = await lookAtCut(samplesFor(edl, words), sources, { width: edl.width, height: edl.height }, signal);
  const put = placeClear(edl, looks, words);
  // Moving a line off a face can put it where another line is: the later one gives way, and the notes say so.
  const clear = clearLines(put.edl, words);
  return { edl: clear.edl, notes: [placeNote(put.moved), clear.note].filter((n): n is string => Boolean(n)) };
}
