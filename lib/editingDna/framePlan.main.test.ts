// The frame plan against the one it replaced (./framePlan.main.fixture.ts, a frozen copy of origin/main's before the
// pass for text that changes inside a shot), on seeded made-up videos with no change of text: the plan now keeps
// frames in the shot they are for, so it can differ, but it never covers fewer shots, never loses the opening or the
// ending, and never goes over the ceiling. The second review of this change found plans that covered one shot fewer.

import { describe, expect, it } from "vitest";
import { frameLimits, planFrames } from "./framePlan";
import { planFrames as mainPlan } from "./framePlan.main.fixture";

type Video = { durationSec: number; cutTimes: number[] | null; cutScanSec?: number | null; blendTimes?: number[]; blendSec?: number[] };
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Made-up videos as the review made them. `apart`: the closest two cuts may be (0 for any, which also lets dissolves
 * overlap); otherwise dissolves never overlap one another or a cut.
 */
export function videos(seed: number, apart: number) {
  let s = seed >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const video = (): Video => {
    const len = r2(rnd() < 0.2 ? 0.5 + rnd() * 4 : rnd() < 0.7 ? 4 + rnd() * 40 : 40 + rnd() * 140);
    if (rnd() < 0.05) return { durationSec: len, cutTimes: null, cutScanSec: null };
    const cuts: number[] = [];
    const nc = Math.floor(rnd() * (rnd() < 0.3 ? 80 : 15));
    for (let i = 0; i < nc; i++) {
      const k = rnd();
      let t = k < 0.15 ? rnd() * 0.8 : k < 0.3 ? len - rnd() * 0.8 : k < 0.5 && cuts.length ? cuts[Math.floor(rnd() * cuts.length)] + (rnd() - 0.5) * 1.0 : rnd() * len;
      t = r2(t);
      if (t > 0 && t < len) cuts.push(t);
    }
    const sorted = Array.from(new Set(cuts)).sort((a, b) => a - b);
    const ct: number[] = [];
    for (const c of sorted) if (!ct.length || c - ct[ct.length - 1] >= apart) ct.push(c);
    const blendTimes: number[] = [], blendSec: number[] = [];
    if (rnd() < 0.5) {
      if (apart === 0) for (const c of ct) { if (rnd() < 0.3) { blendTimes.push(c); blendSec.push(r2(0.1 + rnd() * 1.4)); } }
      else ct.forEach((c, i) => {
        if (rnd() >= 0.3) return;
        const L = r2(0.1 + rnd() * 1.4);
        const prev = i ? ct[i - 1] : 0, next = i + 1 < ct.length ? ct[i + 1] : len;
        const pb = blendTimes.length ? blendTimes[blendTimes.length - 1] + blendSec[blendSec.length - 1] / 2 : 0;
        if (c - L / 2 > Math.max(prev, pb) && c + L / 2 < next) { blendTimes.push(c); blendSec.push(L); }
      });
    }
    const scan = rnd() < 0.15 ? r2(len * rnd()) : null;
    return { durationSec: len, cutTimes: ct, cutScanSec: scan, blendTimes, blendSec };
  };
  const limits = () => rnd() < 0.5
    ? { maxFrames: 1 + Math.floor(rnd() * 30), minFrames: 1 + Math.floor(rnd() * 8), minGapSec: 0.1 + rnd() * 1.5, settleSec: rnd() * 0.8 }
    // Every limit at random, as the third review set them.
    : { maxFrames: 1 + Math.floor(rnd() * 30), minFrames: 1 + Math.floor(rnd() * 8), minGapSec: 0.1 + rnd() * 2, settleSec: rnd() * 1, edgeSec: rnd() * 0.5, longShotSec: 1 + rnd() * 8, longShotEverySec: 0.5 + rnd() * 5, openingHoldSec: 0.5 + rnd() * 5 };
  return { video, limits, rnd };
}

/** What differs between the two plans for one video, in the ways that must not get worse. */
export function compare(m: Video, limits: Parameters<typeof frameLimits>[0] | undefined) {
  const P = planFrames(m as never, { limits, textChanges: [] });
  const M = mainPlan(m as never, { limits, textChanges: [] });
  const has = (p: { frames: { why: string[] }[] }, w: string) => p.frames.some((f) => f.why.includes(w));
  return {
    fewerShots: (P.shots.covered ?? 0) < (M.shots.covered ?? 0),
    moreShots: (P.shots.covered ?? 0) > (M.shots.covered ?? 0),
    lostOpening: has(M, "opening") && !has(P, "opening"),
    lostEnding: has(M, "ending") && !has(P, "ending"),
    fewerFrames: P.frames.length < M.frames.length,
    over: P.frames.length > frameLimits(limits).maxFrames,
  };
}

describe("the frame plan against the one it replaced, with no change of text", () => {
  for (const [family, apart] of [["any cuts, dissolves that may overlap", 0], ["cuts at least a frame apart (1/30 s), dissolves apart", 0.034], ["cuts at least 0.17 s apart, dissolves apart", 0.17]] as const) {
    it(`${family}: never fewer shots covered, never fewer frames, never without the opening or the ending where it had them, never over the ceiling`, () => {
      const g = videos(12345 + Math.round(apart * 1000), apart);
      for (let i = 0; i < 4000; i++) {
        const m = g.video();
        const limits = i % 3 === 0 ? g.limits() : undefined;
        const c = compare(m, limits);
        const what = JSON.stringify({ m, limits });
        expect([c.fewerShots, c.lostOpening, c.lostEnding, c.over, c.fewerFrames], what).toEqual([false, false, false, false, false]);
      }
    });
  }

  it("the second review's case: no shot fewer than before", () => {
    const m = { durationSec: 99.07, cutTimes: [0.42, 0.46, 1.75, 18.62, 19.01, 31.33, 33.25, 36.01, 36.33, 42.33, 42.42, 59.68, 59.89, 72.12, 76.05, 82.02, 85.07, 87.61, 88, 98.9] };
    expect(mainPlan(m).shots).toEqual({ known: 21, covered: 16 });
    expect(planFrames(m, { textChanges: [] }).shots.covered).toBeGreaterThanOrEqual(16);
    // A video with room for one frame keeps one frame with the opening and the ending, as before.
    const tiny = { durationSec: 0.7, cutTimes: [0.3] };
    expect(planFrames(tiny, { limits: { maxFrames: 1 }, textChanges: [] }).frames.map((f) => f.why)).toEqual(mainPlan(tiny, { limits: { maxFrames: 1 }, textChanges: [] }).frames.map((f) => f.why));
    // The third review's case: the fewest frames asked for are reached as before (8, where the plan had 7).
    const few = { durationSec: 8.51, cutTimes: [2.98, 3.25, 6.34, 6.78] };
    const limits = { maxFrames: 28, minFrames: 8, minGapSec: 0.7398409972898662, settleSec: 0.6013723779469728, edgeSec: 0.49979581555817276, longShotSec: 4.360233930870891, longShotEverySec: 3.7554876408539712, openingHoldSec: 4.349674988538027 };
    expect([mainPlan(few, { limits, textChanges: [] }).frames.length, planFrames(few, { limits, textChanges: [] }).frames.length]).toEqual([8, 8]);
  });
});
