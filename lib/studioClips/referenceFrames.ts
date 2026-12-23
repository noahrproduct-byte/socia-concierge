// Which of a reference video's keyframes the breakdown looks at (research plan R0.1). Pure and browser-safe.
//
// The browser already holds up to 40 keyframes of a reference (lib/studioClips/ingest.ts: one a second plus one a
// shot). The breakdown used to be sent the first 10, which on a 30 s Reel is about its first 9 seconds, while its
// instructions ask for beats "covering the whole video". This picks at most REF_FRAME_CAP of them instead:
//   1. the moments lib/editingDna/framePlan.ts planFrames chooses from the length and the measured cuts (the opening,
//      a frame a shot, long shots, the ending), each matched to the nearest keyframe the browser has;
//   2. a coverage rule on top: every third of the video has at least two frames and the last two seconds have one,
//      so a video whose cuts were not measured, or whose shots crowd its start, is still seen to its end;
//   3. at the cap, frames go in a fixed order (the least informative reason first), never one coverage needs.
// Each frame keeps why it was chosen, and the breakdown is told.

import { planFrames, type FrameWhy } from "@/lib/editingDna/framePlan";

export const REF_FRAME_CAP = 12;
/** `coverage`: added so a third of the video, or its last two seconds, is seen. */
export type RefFrameWhy = FrameWhy | "coverage";
export const REF_FRAME_WHY: readonly RefFrameWhy[] = ["opening", "opening_hold", "shot", "text_change", "long_shot", "ending", "ending_start", "coverage"];

/** Kept longest first; the reason a frame is kept by is its best one. */
const KEEP: Record<RefFrameWhy, number> = { opening: 0, ending: 1, text_change: 2, shot: 3, coverage: 4, opening_hold: 5, ending_start: 6, long_shot: 7 };

export type PickedFrame<T> = { frame: T; why: RefFrameWhy[] };

const END_SEC = 2;
const MIN_PER_THIRD = 2;

function nearest<T extends { t: number }>(frames: T[], t: number): number {
  let best = 0;
  for (let i = 1; i < frames.length; i++) if (Math.abs(frames[i].t - t) < Math.abs(frames[best].t - t)) best = i;
  return best;
}

const thirdOf = (t: number, d: number) => Math.min(2, Math.max(0, Math.floor((t / d) * 3)));

/** Whether a set of keyframe indexes meets the coverage rule, as far as the keyframes allow. */
function coverageGaps<T extends { t: number }>(frames: T[], chosen: Set<number>, d: number): { third: number[]; end: boolean } {
  const have = [0, 0, 0];
  const avail = [0, 0, 0];
  frames.forEach((f, i) => { avail[thirdOf(f.t, d)]++; if (chosen.has(i)) have[thirdOf(f.t, d)]++; });
  const third = [0, 1, 2].filter((k) => have[k] < Math.min(MIN_PER_THIRD, avail[k]));
  const endAvail = frames.some((f) => f.t >= d - END_SEC);
  const end = endAvail && ![...chosen].some((i) => frames[i].t >= d - END_SEC);
  return { third, end };
}

/** The keyframe in `pool` farthest from every chosen one. */
function farthest<T extends { t: number }>(frames: T[], pool: number[], chosen: Set<number>): number | null {
  let best: number | null = null, bestGap = -1;
  for (const i of pool) {
    if (chosen.has(i)) continue;
    const gap = chosen.size ? Math.min(...[...chosen].map((j) => Math.abs(frames[j].t - frames[i].t))) : Infinity;
    if (gap > bestGap) { bestGap = gap; best = i; }
  }
  return best;
}

/**
 * The keyframes to send for a reference, in time order, at most `cap`. `cuts`: the measured cut times, or null when
 * the browser could not scan them (frames are then spread through the video). Pure.
 */
export function pickReferenceFrames<T extends { t: number }>(all: T[], durationSec: number, cuts: number[] | null, cap = REF_FRAME_CAP): PickedFrame<T>[] {
  const frames = [...all].filter((f) => Number.isFinite(f.t)).sort((a, b) => a.t - b.t);
  if (!frames.length || cap < 1) return [];
  const d = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : frames[frames.length - 1].t + 0.1;
  const why = new Map<number, Set<RefFrameWhy>>();
  const add = (i: number, w: RefFrameWhy) => { const s = why.get(i) ?? new Set<RefFrameWhy>(); s.add(w); why.set(i, s); };

  const plan = planFrames({ durationSec: d, cutTimes: cuts ?? undefined, cutScanSec: cuts ? d : undefined }, { limits: { maxFrames: cap }, textChanges: null });
  for (const p of plan.frames) for (const w of p.why) add(nearest(frames, p.atSec), w);
  if (!why.size) add(0, "opening");

  // Coverage: each third at least two frames, the last two seconds one, as far as the keyframes allow.
  for (let guard = 0; guard < 12; guard++) {
    const chosen = new Set(why.keys());
    const gaps = coverageGaps(frames, chosen, d);
    if (!gaps.third.length && !gaps.end) break;
    if (gaps.end) {
      add(frames.length - 1 - [...frames].reverse().findIndex((f) => f.t >= d - END_SEC), "coverage");
      continue;
    }
    const k = gaps.third[0];
    const pick = farthest(frames, frames.map((_, i) => i).filter((i) => thirdOf(frames[i].t, d) === k), chosen);
    if (pick == null) break;
    add(pick, "coverage");
  }

  // The cap: drop the least informative first, never a frame the coverage rule needs.
  const rank = (i: number) => Math.min(...[...(why.get(i) ?? [])].map((w) => KEEP[w]));
  while (why.size > cap) {
    const order = [...why.keys()].sort((a, b) => rank(b) - rank(a) || frames[b].t - frames[a].t);
    const drop = order.find((i) => {
      const rest = new Set([...why.keys()].filter((j) => j !== i));
      const g = coverageGaps(frames, rest, d);
      return !g.third.length && !g.end;
    }) ?? order[0];
    why.delete(drop);
  }

  return [...why.entries()]
    .sort((a, b) => frames[a[0]].t - frames[b[0]].t)
    .map(([i, s]) => ({ frame: frames[i], why: REF_FRAME_WHY.filter((w) => s.has(w)) }));
}
