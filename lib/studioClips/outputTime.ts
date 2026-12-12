// Where each cut really plays on the output timeline (timeline.ts places them: soft joins overlap the cut before,
// speed pieces stretch or squeeze it), and the output second at which a moment of a clip plays: the same mapping the
// captions use, so a sound pinned to a word or an action lands on it. Pure. Kept apart from timeline.ts, whose source
// is pinned to main's (keyWordIdentity.test.ts).
import { clipSecAt, segmentFrames } from "./motion";
import { FPS, framesToSec, timeline, type Timeline } from "./timeline";
import type { Edl } from "./types";

/** Each cut's place in output seconds, and how long its soft join into it runs (0 for a hard cut). */
export function outputSpans(edl: Edl): { start: number; end: number; overlapIn: number }[] {
  return timeline(edl).segments.map((s) => ({ start: s.startSec, end: framesToSec(s.startFrame + s.durationFrames), overlapIn: framesToSec(s.overlapIn) }));
}

/** The output second at which `clipSec` of cut `i` plays. */
export function outputSecAt(edl: Edl, i: number, clipSec: number, tl: Timeline = timeline(edl)): number {
  const s = tl.segments[i];
  if (!s) return 0;
  if (!(s.motion?.speed && s.motion.speed.rate !== 1)) return s.startSec + (clipSec - s.in);
  // A sped cut: the first frame that shows `clipSec` or later (the inverse of clipSecAt, by search, as the captions do).
  const frames = segmentFrames(s);
  let lo = 0, hi = frames;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (clipSecAt(s, mid) < clipSec) lo = mid; else hi = mid; }
  return s.startSec + hi / FPS;
}
