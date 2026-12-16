// Where graphics, lines and captions go on a finished cut, in the browser: the one step the make screen and the test
// bench both run. From the clips' own measurements when they carry them (placeShots.ts); otherwise the cut's footage is
// looked at here (lookAtCut.ts, placement.ts), as it always was.
import { looksFrom } from "./heads";
import { clearLines } from "./lineClear";
import { lookAtCut } from "./lookAtCut";
import { placeClear, placeNote, samplesFor } from "./placement";
import { offFace } from "./placeShots";
import type { BuildSource, Edl } from "./types";

export async function placeCut(edl: Edl, sources: Pick<BuildSource, "clipId" | "url" | "width" | "height" | "words" | "heads">[], signal?: AbortSignal): Promise<{ edl: Edl; notes: string[] }> {
  const words = Object.fromEntries(sources.map((s) => [s.clipId, s.words]));
  const measured = looksFrom(edl, sources);
  if (measured) return offFace(edl, measured, words);
  const looks = await lookAtCut(samplesFor(edl, words), sources, { width: edl.width, height: edl.height }, signal);
  const placed = placeClear(edl, looks, words);
  // Moving a line off a face can put it where another line is: the later one gives way, and the notes say so.
  const clear = clearLines(placed.edl, words);
  return { edl: clear.edl, notes: [placeNote(placed.moved), clear.note].filter((n): n is string => Boolean(n)) };
}
