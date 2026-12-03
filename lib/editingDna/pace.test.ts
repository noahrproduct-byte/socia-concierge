import { describe, expect, it } from "vitest";
import { PACE, PACE_NOTES, paceOf } from "./pace";
import { measurementsFrom } from "./measure";
import { pacing } from "@/lib/editingKnowledge/style";

describe("the pace of one video, by part", () => {
  it("counts the cuts of each third over that third's length", () => {
    // 30 seconds: four cuts in the first ten, one in the middle, two at the end.
    const p = paceOf({ durationSec: 30, cutTimes: [1, 3, 5, 8, 15, 24, 27], cuts: 7 });
    expect(p.parts).toEqual({ opening: { cuts: 4, cutsPerMin: 24 }, middle: { cuts: 1, cutsPerMin: 6 }, ending: { cuts: 2, cutsPerMin: 12 } });
    expect(p.cutsPerMin).toBe(14);
    expect(p.notes).toEqual([]);
    // The three parts account for every cut.
    expect(Object.values(p.parts!).reduce((a, x) => a + x.cuts, 0)).toBe(7);
  });

  it("a cut on the line between two parts belongs to the later one, and none is counted twice or lost", () => {
    const p = paceOf({ durationSec: 30, cutTimes: [10, 20], cuts: 2 });
    expect(p.parts).toEqual({ opening: { cuts: 0, cutsPerMin: 0 }, middle: { cuts: 1, cutsPerMin: 6 }, ending: { cuts: 1, cutsPerMin: 6 } });
    const near = paceOf({ durationSec: 30, cutTimes: [9.99, 19.99, 29.99], cuts: 3 });
    expect(Object.values(near.parts!).map((x) => x.cuts)).toEqual([1, 1, 1]);
  });

  it("a video with no cut has a pace of none, which is a measurement and not a gap", () => {
    const p = paceOf({ durationSec: 12, cutTimes: [], cuts: 0 });
    expect([p.cutsPerMin, p.parts]).toEqual([0, { opening: { cuts: 0, cutsPerMin: 0 }, middle: { cuts: 0, cutsPerMin: 0 }, ending: { cuts: 0, cutsPerMin: 0 } }]);
    expect(p.shotLengthCv).toBeUndefined();
    expect(p.notes).toEqual([PACE_NOTES.fewShots]);
  });

  it("the spread of shot lengths is their standard deviation over their mean: 0 when every shot is the same length", () => {
    expect(paceOf({ durationSec: 12, cutTimes: [3, 6, 9], cuts: 3 }).shotLengthCv).toBe(0);
    // Shots of 1, 1 and 4 seconds: mean 2, deviation the root of 2.
    expect(paceOf({ durationSec: 6, cutTimes: [1, 2], cuts: 2 }).shotLengthCv).toBe(0.71);
    // Two shots are too few to speak of a spread.
    const two = paceOf({ durationSec: 12, cutTimes: [3], cuts: 1 });
    expect([two.shotLengthCv, two.notes]).toEqual([undefined, [PACE_NOTES.fewShots]]);
    expect(PACE.minShotsForSpread).toBe(3);
  });

  it("says nothing it did not see: no cuts scanned, no length, a scan that stopped part way, a video too short to have parts", () => {
    expect(paceOf({ durationSec: 30 })).toEqual({ notes: [PACE_NOTES.noCuts] });
    expect(paceOf({ cutTimes: [1, 2], cuts: 2 })).toEqual({ notes: [PACE_NOTES.noLength] });
    expect(paceOf({ durationSec: 0, cutTimes: [], cuts: 0 })).toEqual({ notes: [PACE_NOTES.noLength] });
    // Only the first 20 of 60 seconds were scanned: nothing is said about the whole or its parts.
    expect(paceOf({ durationSec: 60, cutTimes: [2, 4, 6], cuts: 3, cutScanSec: 20 })).toEqual({ notes: [PACE_NOTES.partScan] });
    const short = paceOf({ durationSec: 5.99, cutTimes: [1, 2, 3], cuts: 3 });
    expect([short.parts, short.cutsPerMin, short.notes]).toEqual([undefined, 30.05, [PACE_NOTES.tooShort]]);
    expect(paceOf({ durationSec: 6, cutTimes: [1, 2, 3], cuts: 3 }).parts).toBeDefined();
  });

  it("a cut time at or past the ends is not a cut", () => {
    const p = paceOf({ durationSec: 12, cutTimes: [0, 4, 12, 13], cuts: 4 });
    expect([p.cutsPerMin, Object.values(p.parts!).map((x) => x.cuts)]).toEqual([5, [0, 1, 0]]);
  });

  it("works on what a real reading keeps, and what it states fits the schema's places for it", () => {
    const { measurements } = measurementsFrom({ durationSec: 24, cutTimes: [2, 4, 6, 14, 22], pictureSec: 24, scanSec: 24, hasAudio: true });
    const p = paceOf(measurements);
    expect(p.parts).toEqual({ opening: { cuts: 3, cutsPerMin: 22.5 }, middle: { cuts: 1, cutsPerMin: 7.5 }, ending: { cuts: 1, cutsPerMin: 7.5 } });
    const stated = pacing.safeParse({
      opening: { cutsPerMin: { min: p.parts!.opening.cutsPerMin, max: p.parts!.opening.cutsPerMin } },
      ending: { cutsPerMin: { min: p.parts!.ending.cutsPerMin, max: p.parts!.ending.cutsPerMin } },
      shotLengthCv: { min: p.shotLengthCv!, max: p.shotLengthCv! },
    });
    expect(stated.success).toBe(true);
  });
});
