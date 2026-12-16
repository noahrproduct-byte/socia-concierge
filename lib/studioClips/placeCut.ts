// Where graphics, lines and captions go on a finished cut, in the browser: the one step the make screen and the test
// bench both run. Where SOCIA directs (`direct`), from where the head is in the clips (placeShots.ts), with what their
// stills don't speak for measured in the footage first; otherwise the cut's footage is
// looked at here (lookAtCut.ts, placement.ts), as it always was.
import { looksFrom, type ClipHead } from "./heads";
import { clearLines } from "./lineClear";
import { lookAtCut } from "./lookAtCut";
import { measureShown } from "./measureHeads";
import { placeClear, placeNote, samplesFor } from "./placement";
import { offFace } from "./placeShots";
import type { BuildSource, Edl } from "./types";

const MEASURE_MS = 20_000;

export async function placeCut(edl: Edl, sources: Pick<BuildSource, "clipId" | "url" | "width" | "height" | "words" | "heads">[], signal?: AbortSignal, direct = false): Promise<{ edl: Edl; notes: string[]; /** readings to keep with their clips */ heads?: Record<string, ClipHead[]> }> {
  const words = Object.fromEntries(sources.map((s) => [s.clipId, s.words]));
  if (direct) {
    const heads = await measureShown(edl, sources, performance.now() + MEASURE_MS, signal);
    const measured = looksFrom(edl, sources.map((s) => (heads[s.clipId] ? { ...s, heads: heads[s.clipId] } : s)), true);
    if (measured) return { ...offFace(edl, measured, words), ...(Object.keys(heads).length ? { heads } : {}) };
  }
  const looks = await lookAtCut(samplesFor(edl, words), sources, { width: edl.width, height: edl.height }, signal);
  const placed = placeClear(edl, looks, words);
  // Moving a line off a face can put it where another line is: the later one gives way, and the notes say so.
  const clear = clearLines(placed.edl, words);
  return { edl: clear.edl, notes: [placeNote(placed.moved), clear.note].filter((n): n is string => Boolean(n)) };
}
