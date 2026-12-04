import { describe, expect, it } from "vitest";
import { LOOK_FPS, LOUDNESS_FLOOR, lookFrom, loudnessFrom } from "./look";

const frame = (i: number, v: Record<string, number | string>) => `frame:${i}    pts:${i * 512}       pts_time:${i / LOOK_FPS}\n${Object.entries(v).map(([k, x]) => `lavfi.signalstats.${k}=${x}`).join("\n")}\n`;
const MID = { YMIN: 16, YLOW: 60, YAVG: 125.5, YHIGH: 191.4, YMAX: 235, SATAVG: 28, UAVG: 120, VAVG: 142.4, HUEAVG: 150, YBITDEPTH: 8 };

describe("how a picture looks, from what ffmpeg measured of its frames", () => {
  it("is the plain average over the frames, as shares of the broadcast range every frame is brought into", () => {
    const two = frame(0, MID) + frame(1, { ...MID, YAVG: 235, YLOW: 235, YHIGH: 235, SATAVG: 0, UAVG: 128, VAVG: 128 });
    const got = lookFrom(two)!;
    expect([got.frames, got.lastSec]).toEqual([2, 0.5]);
    expect(got.brightness).toBeCloseTo((0.5 + 1) / 2, 6);
    expect(got.contrast).toBeCloseTo(0.6 / 2, 6);
    // The strength of a colour is its distance from grey across both colour channels: up to 112 times root two.
    expect(got.saturation).toBeCloseTo(28 / (112 * Math.SQRT2) / 2, 6);
    expect(got.warmth).toBeCloseTo(0.1 / 2, 6);
  });

  it("stays inside what it can mean: values past the range's ends are held at the ends, frame by frame", () => {
    // Below broadcast black, above broadcast white, colour stronger than the range's edge.
    const under = lookFrom(frame(0, { ...MID, YAVG: 4, YLOW: 0, YHIGH: 255, SATAVG: 160, UAVG: 0, VAVG: 255 }))!;
    expect([under.brightness, under.contrast, under.saturation, under.warmth]).toEqual([0, 1, 1, 1]);
    // The scale's top is the strongest colour the range can hold, so no real colour is held at it: a pure red
    // (as ffmpeg measures one) is about seven tenths, and a colour at the very corner of the range is 1.
    expect(lookFrom(frame(0, { ...MID, SATAVG: 113, UAVG: 102, VAVG: 238 }))!.saturation).toBeCloseTo(0.713, 3);
    expect(lookFrom(frame(0, { ...MID, SATAVG: 112 * Math.SQRT2 }))!.saturation).toBeCloseTo(1, 6);
    expect(lookFrom(frame(0, { ...MID, SATAVG: 112 }))!.saturation).toBeCloseTo(0.7071, 4);
    const cold = lookFrom(frame(0, { ...MID, UAVG: 255, VAVG: 0 }))!;
    expect(cold.warmth).toBe(-1);
    // Held frame by frame, so one frame past the end cannot pull the average past it either.
    const mixed = lookFrom(frame(0, { ...MID, YAVG: 4 }) + frame(1, { ...MID, YAVG: 16 + 219 }))!;
    expect(mixed.brightness).toBe(0.5);
  });

  it("a frame that lacks a value it needs is left out, and nothing measured is null, not a look of nothing", () => {
    const { VAVG: _v, ...noV } = MID; void _v;
    expect(lookFrom(frame(0, noV))).toBeNull();
    const one = lookFrom(frame(0, noV) + frame(1, MID) + frame(2, { ...MID, YAVG: "nan" }))!;
    expect([one.frames, one.lastSec, one.brightness]).toEqual([1, 0.5, 0.5]);
    for (const nothing of ["", "TEST no frames here\n", "lavfi.signalstats.YAVG=125.5\n", "frame:0 pts:0 pts_time:0\n"]) expect(lookFrom(nothing), JSON.stringify(nothing)).toBeNull();
    // Values before any frame line belong to no frame.
    expect(lookFrom(Object.entries(MID).map(([k, x]) => `lavfi.signalstats.${k}=${x}`).join("\n") + "\n")).toBeNull();
    // Other things ffmpeg prints between frames are ignored, and a later value for a key replaces an earlier one.
    const noisy = lookFrom(`TEST warning\n${frame(0, MID)}lavfi.other.KEY=5\nlavfi.signalstats.YAVG=235\n`)!;
    expect([noisy.frames, noisy.brightness]).toEqual([1, 1]);
    // A frame from before the start of the video is not a frame of it.
    const early = lookFrom(`frame:0    pts:-1       pts_time:-0.5\n${Object.entries({ ...MID, YAVG: 235 }).map(([k, x]) => `lavfi.signalstats.${k}=${x}`).join("\n")}\n` + frame(1, MID))!;
    expect([early.frames, early.brightness]).toEqual([1, 0.5]);
    // When the last frame is shown is the latest time, whatever order the frames print in.
    expect(lookFrom(frame(3, MID) + frame(1, MID))!.lastSec).toBe(1.5);
  });
});

describe("how loud sound is, from ffmpeg's loudness summary", () => {
  const summary = (i: string, lra = "4.2 LU", peak = "-1.1 dBFS") => `[Parsed_ebur128_0 @ 0x1] Summary:\n\n  Integrated loudness:\n    I:         ${i}\n    Threshold: -26.3 LUFS\n\n  Loudness range:\n    LRA:         ${lra}\n    Threshold: -36.3 LUFS\n    LRA low:   -19.0 LUFS\n    LRA high:  -14.8 LUFS\n\n  True peak:\n    Peak:       ${peak}\n`;

  it("reads the integrated loudness and the true peak, and nothing from the lines beside them", () => {
    expect(loudnessFrom(summary("-16.3 LUFS"))).toEqual({ lufs: -16.3, peakDb: -1.1 });
    // The thresholds, and the loudness range with its low and high, are not the loudness or the peak; the range is not kept at all.
    expect(loudnessFrom(summary("-23.0 LUFS", "20.0 LU", "0.3 dBFS"))).toEqual({ lufs: -23, peakDb: 0.3 });
    // The last summary in the log is the one that counts.
    expect(loudnessFrom(summary("-30.0 LUFS") + "TEST more log\n" + summary("-12.5 LUFS"))).toMatchObject({ lufs: -12.5 });
  });

  it("the tool's floor means no loudness was measured, which is not the same as a summary that is missing or cannot be read", () => {
    expect(LOUDNESS_FLOOR).toBe(-70);
    // The floor: the sound was too short for the measure or had nothing loud enough. The summary does not say which.
    for (const i of ["-70.0 LUFS", "-70 LUFS", "-99.0 LUFS"]) expect(loudnessFrom(summary(i)), i).toBe("none");
    expect(loudnessFrom(summary("-69.9 LUFS"))).toMatchObject({ lufs: -69.9 });
    // Nothing known: no summary, a summary with no loudness in it, a loudness that is not a number.
    for (const log of ["", "TEST nothing\n", "    I:         -16.3 LUFS\n", "Summary:\n  Integrated loudness:\n    Threshold: -26.3 LUFS\n", summary("nan LUFS"), summary("-inf LUFS")]) expect(loudnessFrom(log), JSON.stringify(log).slice(0, 60)).toBeNull();
    // A peak of nothing is left out by itself.
    expect(loudnessFrom(summary("-16.3 LUFS", "nan LU", "-inf dBFS"))).toEqual({ lufs: -16.3, peakDb: null });
  });
});
