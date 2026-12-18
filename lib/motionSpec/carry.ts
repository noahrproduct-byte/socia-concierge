// Designed moments that were paid for stay with the footage they were drawn for: when SOCIA corrects its own cut, or
// the same video is made again, a shot trimmed earlier moves everything after it, and the save's own rule (the same
// cut up to that second, scenes.ts keepMotion) would drop every later design. Here a design goes where its moment went,
// and only while the footage under it still plays as it did. Pure.
import { nextMoment } from "@/lib/studioClips/keepWords";
import { clipSecAt } from "@/lib/studioClips/motion";
import { coverSpans } from "@/lib/studioClips/oneClip";
import type { EdlScene } from "@/lib/studioClips/scenes";
import { timeline } from "@/lib/studioClips/timeline";
import { runOf } from "./run";
import type { Edl } from "@/lib/studioClips/types";

const STEP_SEC = 0.1;
/** Two frames: cuts are kept in hundredths and drawn in frames. */
const SAME_SEC = 0.07;

/** What is on screen at a second of the video: the clip, the second of it, and whether the footage is covered. */
function shownAt(edl: Edl) {
  const tl = timeline(edl), covers = coverSpans(edl);
  return (sec: number) => {
    const i = tl.segments.findLastIndex((s) => s.startSec <= sec + 0.001);
    const s = tl.segments[i];
    const frame = s ? Math.round((sec - s.startSec) * edl.fps) : 0;
    if (!s || frame > s.durationFrames) return null;
    return { clipId: s.clipId, clipSec: clipSecAt(s, frame), covered: covers.some((c) => sec >= c.at - 0.05 && sec < c.end - 0.05) };
  };
}

/** The same footage plays for `dur` seconds from `a` in one cut and from `b` in the other. */
export function sameFootage(was: Edl, a: number, now: Edl, b: number, dur: number): boolean {
  const before = shownAt(was), after = shownAt(now);
  for (let t = 0; t < dur; t += STEP_SEC) {
    const x = before(a + t), y = after(b + t);
    if (!x || !y || x.clipId !== y.clipId || x.covered !== y.covered || Math.abs(x.clipSec - y.clipSec) > SAME_SEC) return false;
  }
  return true;
}

/** The designed moments of `was` at their place in `now`; one whose footage is gone or changed is left out, and so is
 *  every one when the frame has another shape: they were drawn, and checked against the face, for the old one. */
export function carriedDesigns(was: Edl, now: Edl): EdlScene[] {
  if (Math.abs(was.width / was.height - now.width / now.height) > 0.01) return [];
  return (was.scenes ?? []).flatMap((s) => {
    if (!s.motion || s.kind !== "line" || s.atSec == null) return [];
    const at = nextMoment(was, now, s.atSec);
    return at != null && sameFootage(was, s.atSec, now, at, s.dur) ? [{ ...s, atSec: at }] : [];
  });
}

export const designsIn = (e: Edl | null | undefined): EdlScene[] => (e?.scenes ?? []).filter((s) => s.motion);

/**
 * The version whose designs a remake takes: the stored cut as the person last had it. What the review took off, or the
 * person deleted, is not on it and does not come back. Versions made with no graphics are passed over: they say nothing
 * about the designs, which were only put aside.
 */
export const lastDesigned = (stored: Edl, history: Edl[] | null | undefined): Edl | undefined => [stored, ...[...(history ?? [])].reverse()].find((e) => runOf(e)?.state !== "skipped");

/**
 * The scenes of SOCIA's own corrected cut with its designs still on them. Only a design the cut sent still has is kept
 * (one the correction took off stays off), and the design itself is always the stored one, never what was sent.
 */
export function keepDesigns(sent: EdlScene[] | undefined, kept: EdlScene[] | undefined, carried: EdlScene[]): EdlScene[] | undefined {
  if (!sent || !kept) return kept;
  const left = [...carried], asSent = sent.filter((s) => s.motion && s.atSec != null);
  return kept.map((s) => {
    if (s.motion || s.atSec == null || !asSent.some((x) => x.text === s.text && Math.abs(x.atSec! - s.atSec!) < 0.01)) return s;
    const k = left.findIndex((c) => c.text === s.text && Math.abs(c.atSec! - s.atSec!) < 0.15);
    if (k < 0) return s;
    const [c] = left.splice(k, 1);
    return { ...s, atSec: c.atSec, dur: c.dur, motion: c.motion, ...(c.beat ? { beat: true as const } : {}) };
  });
}
