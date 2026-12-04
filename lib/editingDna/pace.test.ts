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
    // Lengths whose thirds are not whole in binary: a cut exactly on each line still belongs to the later part.
    for (const d of [6.03, 6.15, 6.78, 6.9, 7.53, 8.04, 8.07, 20.01, 599.97]) {
      const third = Math.round((d * 100) / 3) / 100;
      const on = paceOf({ durationSec: d, cutTimes: [third, Math.round(third * 200) / 100], cuts: 2 });
      expect(Object.values(on.parts!).map((x) => x.cuts), String(d)).toEqual([0, 1, 1]);
      // A hundredth of a second earlier it is in the earlier part.
      const before = paceOf({ durationSec: d, cutTimes: [Math.round(third * 100 - 1) / 100, Math.round(third * 200 - 1) / 100], cuts: 2 });
      expect(Object.values(before.parts!).map((x) => x.cuts), String(d)).toEqual([1, 1, 0]);
    }
  });

  it("the line between parts is where it is for lengths that do not multiply to a whole number of hundredths", () => {
    // 8.2 × 100 is 819.99… in binary, and so on: the length is still 820 hundredths, and the first line is at 273.33.
    for (const d of [8.2, 8.29, 8.53, 8.62, 8.95, 9.04]) {
      const d100 = Math.round(d * 100);
      const before = Math.floor(d100 / 3) / 100, after = Math.ceil(d100 / 3) / 100;
      expect(Object.values(paceOf({ durationSec: d, cutTimes: [before], cuts: 1 }).parts!).map((x) => x.cuts), `${d} at ${before}`).toEqual([1, 0, 0]);
      expect(Object.values(paceOf({ durationSec: d, cutTimes: [after], cuts: 1 }).parts!).map((x) => x.cuts), `${d} at ${after}`).toEqual([0, 1, 0]);
    }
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
    // Of all the shots, not of a sample of them: shots of 2, 4 and 6 give 0.41 (a sample's would be 0.5).
    expect(paceOf({ durationSec: 12, cutTimes: [2, 6], cuts: 2 }).shotLengthCv).toBe(0.41);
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

  it("a picture a little longer than the stated length: a cut after the stated length still counts, in the last part", () => {
    // What a reading keeps when the picture is 20.4 seconds and the file states 20: within what the two ordinarily differ by.
    const { measurements } = measurementsFrom({ durationSec: 20, cutTimes: [5, 10, 15, 20.2], pictureSec: 20.4, scanSec: 20.4, hasAudio: false });
    expect([measurements.cuts, measurements.cutTimes, measurements.cutScanSec]).toEqual([4, [5, 10, 15, 20.2], undefined]);
    const p = paceOf(measurements);
    expect([p.cutsPerMin, Object.values(p.parts!).map((x) => x.cuts), p.notes]).toEqual([12, [1, 1, 2], []]);
    // Shots of 5, 5, 5 and 5.2 seconds: from cut to cut, with no shot after a cut that is past the stated length.
    expect(p.shotLengthCv).toBe(0.02);
    // A cut exactly at the stated length leaves no shot of no length after it.
    expect(paceOf({ durationSec: 12, cutTimes: [4, 8, 12], cuts: 3 }).shotLengthCv).toBe(0);
    // A time of nothing is not a cut.
    expect(paceOf({ durationSec: 12, cutTimes: [0, 4], cuts: 2 }).cutsPerMin).toBe(5);
  });

  it("a picture that runs well past the stated length: nothing about pace is stated, however it shows", () => {
    // The file states 10 seconds; the picture and its cuts go on to 30.
    const long = measurementsFrom({ durationSec: 10, cutTimes: [2, 4, 6, 8, 12, 16, 20, 24, 28], pictureSec: 30, scanSec: 30, hasAudio: false }).measurements;
    expect([long.cuts, long.avgShotSec, long.cutScanSec]).toEqual([9, 3, undefined]);
    expect(paceOf(long)).toEqual({ notes: [PACE_NOTES.pictureLonger] });
    // No cut after the stated length, but the shot lengths add up to far more than it.
    const tail = measurementsFrom({ durationSec: 10, cutTimes: [2, 4, 6, 8], pictureSec: 30, scanSec: 30, hasAudio: false }).measurements;
    expect(tail.avgShotSec).toBe(6);
    expect(paceOf(tail)).toEqual({ notes: [PACE_NOTES.pictureLonger] });
    // A cut that late with no shot lengths kept, and more cuts than are kept with shot lengths that add up to more.
    expect(paceOf({ durationSec: 10, cutTimes: [2, 11], cuts: 2 })).toEqual({ notes: [PACE_NOTES.pictureLonger] });
    expect(paceOf({ durationSec: 600, cuts: 2399, avgShotSec: 0.5 })).toEqual({ notes: [PACE_NOTES.pictureLonger] });
    // The line: half a second, or 2% of a long video, as the reader draws it.
    expect(paceOf({ durationSec: 10, cutTimes: [5, 10.5], cuts: 2 }).cutsPerMin).toBe(12);
    expect(paceOf({ durationSec: 10, cutTimes: [5, 10.51], cuts: 2 })).toEqual({ notes: [PACE_NOTES.pictureLonger] });
    expect(paceOf({ durationSec: 100, cutTimes: [50, 102.04], cuts: 2 }).cutsPerMin).toBe(1.2);
    expect(paceOf({ durationSec: 100, cutTimes: [50, 102.05], cuts: 2 })).toEqual({ notes: [PACE_NOTES.pictureLonger] });
    // An ordinary whole reading is not caught by the rounding of its shot lengths.
    for (const [d, every] of [[30, 0.37], [59.97, 1.13], [600, 0.31]] as const) {
      const cutTimes = Array.from({ length: Math.ceil(d / every) - 1 }, (_, i) => Math.round((i + 1) * every * 100) / 100).filter((t) => t < d);
      const m = measurementsFrom({ durationSec: d, cutTimes, pictureSec: d, scanSec: d, hasAudio: false }).measurements;
      expect(paceOf(m).notes.includes(PACE_NOTES.pictureLonger), `${d} every ${every}`).toBe(false);
    }
  });

  it("more cuts than a reading keeps one by one: cuts a minute from their number, and nothing by part", () => {
    const p = paceOf({ durationSec: 600, cuts: 2400, avgShotSec: 0.25 });
    expect(p).toEqual({ cutsPerMin: 240, notes: [PACE_NOTES.timesNotKept] });
    expect(paceOf({ durationSec: 600, cuts: 2400, cutScanSec: 300 })).toEqual({ notes: [PACE_NOTES.partScan] });
    expect(paceOf({ cuts: 2400 })).toEqual({ notes: [PACE_NOTES.noLength] });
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
