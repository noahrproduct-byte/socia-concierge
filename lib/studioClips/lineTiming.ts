// The on-screen lines, when the shots under them move. In the founder ad (build 0f98c75c, 2026-12-14) five lines came on
// 5 to 10 s after their words: the pacing shortened shots and left the lines at their old seconds, then "keep everything
// I say" put the words back and moved the lines on by as much again. Pure.
import { nextMoment } from "./keepWords";
import { timeline } from "./timeline";
import type { Edl } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The lines of `before` on the cut as it is in `after`: each stays with the moment it was on, for as long as it was up.
 * One whose moment was itself taken out goes to the next moment that stayed.
 */
export function linesAfterCut(before: Edl, after: Edl): Edl["text"] {
  if (!before.text.length || !before.segments.length || !after.segments.length) return before.text;
  const total = timeline(after).durationSec;
  return before.text.map((t) => {
    const at = nextMoment(before, after, t.at);
    if (at == null || Math.abs(at - t.at) < 0.02) return t;
    return { ...t, at, end: r2(Math.min(total, at + (t.end - t.at))) };
  });
}
