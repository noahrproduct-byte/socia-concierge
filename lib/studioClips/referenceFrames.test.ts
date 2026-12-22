import { describe, expect, it } from "vitest";
import { denseKeyframes } from "./facts";
import { MAX_KEYFRAMES, KEYFRAME_STEP_SEC, MIN_KEYFRAMES } from "./types";
import { pickReferenceFrames, REF_FRAME_CAP } from "./referenceFrames";

/** Keyframes as the browser holds them (ingest.ts): one a second plus one a shot, at most 40. */
const keyframes = (d: number, cuts: number[]) => denseKeyframes(d, cuts, KEYFRAME_STEP_SEC, MIN_KEYFRAMES, MAX_KEYFRAMES).map((t) => ({ t: Math.round(t * 100) / 100 }));
const evenCuts = (d: number, every: number) => Array.from({ length: Math.floor(d / every) - 1 }, (_, i) => (i + 1) * every);

function check(d: number, cuts: number[] | null) {
  const picked = pickReferenceFrames(keyframes(d, cuts ?? []), d, cuts);
  const ts = picked.map((p) => p.frame.t);
  expect(picked.length).toBeLessThanOrEqual(REF_FRAME_CAP);
  expect(ts.length).toBeGreaterThanOrEqual(6);
  expect(ts[ts.length - 1] - ts[0], `span of ${ts.join(", ")}`).toBeGreaterThanOrEqual(0.85 * d - 1);
  expect(ts.some((t) => t >= d - 2), "the last two seconds").toBe(true);
  for (const k of [0, 1, 2]) expect(ts.filter((t) => t >= (k * d) / 3 && t < ((k + 1) * d) / 3 + (k === 2 ? 1 : 0)).length, `third ${k}`).toBeGreaterThanOrEqual(2);
  expect([...ts].sort((a, b) => a - b)).toEqual(ts);
  expect(new Set(ts).size).toBe(ts.length);
  return picked;
}

describe("reference frames cover the whole video (R0.1)", () => {
  it("a 30 s Reel cut every 2 s", () => { check(30, evenCuts(30, 2)); });
  it("a 60 s Reel cut every 3 s", () => { check(60, evenCuts(60, 3)); });
  it("a 60 s Reel whose cuts all sit in its first 10 s", () => { check(60, [1, 2, 3, 4, 5, 6, 7, 8, 9]); });
  it("a 45 s Reel whose cuts weren't measured", () => { check(45, null); });
  it("a 90 s talking video with one shot", () => { check(90, []); });
  it("the old first-10 would not have: a 30 s Reel reaches past 10 s", () => {
    const old = keyframes(30, evenCuts(30, 2)).slice(0, 10).map((f) => f.t);
    expect(old[old.length - 1]).toBeLessThan(12);
    expect(check(30, evenCuts(30, 2)).at(-1)!.frame.t).toBeGreaterThan(28);
  });
  it("says why each frame was chosen", () => {
    const picked = check(30, evenCuts(30, 2));
    expect(picked[0].why).toContain("opening");
    expect(picked.at(-1)!.why.some((w) => w === "ending" || w === "coverage")).toBe(true);
    for (const p of picked) expect(p.why.length).toBeGreaterThan(0);
  });
  it("sends every frame of a short clip that has few", () => {
    const frames = [{ t: 0.2 }, { t: 1.1 }, { t: 2.4 }];
    expect(pickReferenceFrames(frames, 3, [1]).map((p) => p.frame.t)).toEqual([0.2, 1.1, 2.4]);
  });
  it("keeps the objects it was given, and handles nothing", () => {
    const frames = [{ t: 0, jpeg: "a" }, { t: 5, jpeg: "b" }];
    expect(pickReferenceFrames(frames, 6, null)[0].frame).toBe(frames[0]);
    expect(pickReferenceFrames([], 10, null)).toEqual([]);
  });
});
