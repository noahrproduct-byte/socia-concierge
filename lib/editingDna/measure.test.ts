import { describe, expect, it } from "vitest";
import { MEASURE_LIMITS, aspectOf, measurementsFrom } from "./measure";

describe("a video's measured numbers", () => {
  it("counts cuts and shot lengths from the cut times of a whole file", () => {
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 20, width: 1080, height: 1920, fps: 29.97, cutTimes: [2, 5, 11], hasAudio: true });
    expect(m).toMatchObject({ durationSec: 20, width: 1080, height: 1920, aspect: "9:16", fps: 29.97, cutTimes: [2, 5, 11], cuts: 3, openingShotSec: 2, avgShotSec: 5, medianShotSec: 4.5, hasAudio: true });
    expect(m.cutScanSec).toBeUndefined();
    expect(limitations).toEqual([MEASURE_LIMITS.joins]);
  });

  it("when only the first seconds were scanned, says so and never stretches the numbers to the whole video", () => {
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 90, cutTimes: [3, 9, 40], scanSec: 30 });
    expect(m.cutTimes).toEqual([3, 9]);
    expect(m.cuts).toBe(2);
    expect(m.cutScanSec).toBe(30);
    expect(m.avgShotSec).toBe(10);
    expect(limitations).toContain(MEASURE_LIMITS.partial(30));
  });

  it("one continuous take has no cuts and one shot as long as what was scanned", () => {
    const { measurements: m } = measurementsFrom({ durationSec: 12.5, cutTimes: [] });
    expect(m).toMatchObject({ cuts: 0, cutTimes: [], openingShotSec: 12.5, avgShotSec: 12.5, medianShotSec: 12.5 });
  });

  it("with no picture scan there is no cut number at all, and it says why", () => {
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 30, cutTimes: null });
    expect("cuts" in m).toBe(false);
    expect("avgShotSec" in m).toBe(false);
    expect(limitations).toEqual([MEASURE_LIMITS.noPicture]);
    // Cut times without any length to place them in are not used either.
    expect("cuts" in measurementsFrom({ cutTimes: [1, 2] }).measurements).toBe(false);
  });

  it("leaves out what was not measured instead of writing zero", () => {
    const { measurements: m } = measurementsFrom({ durationSec: null, width: null, height: 0, fps: NaN, cutTimes: null, hasAudio: null, speechShare: null });
    expect(m).toEqual({});
  });

  it("drops cut times outside the scan, unordered or repeated", () => {
    const { measurements: m } = measurementsFrom({ durationSec: 10, cutTimes: [7, 3, 3, -1, 0, 10, 14, NaN] });
    expect(m.cutTimes).toEqual([3, 7]);
    expect(m.cuts).toBe(2);
  });

  it("hears nothing in a file with no sound", () => {
    const silent = measurementsFrom({ durationSec: 8, cutTimes: [], hasAudio: false, speechShare: 0.4, musicPresent: true }).measurements;
    expect(silent.hasAudio).toBe(false);
    expect("speechShare" in silent).toBe(false);
    expect("musicPresent" in silent).toBe(false);
    const heard = measurementsFrom({ durationSec: 8, cutTimes: [], hasAudio: true, speechShare: 0.416, silenceShare: 0.1, musicPresent: false }).measurements;
    expect(heard).toMatchObject({ speechShare: 0.42, silenceShare: 0.1, musicPresent: false });
    expect("speechShare" in measurementsFrom({ durationSec: 8, cutTimes: [], hasAudio: true, speechShare: 1.4 }).measurements).toBe(false);
  });

  it("names the frame's shape", () => {
    expect(aspectOf(1080, 1920)).toBe("9:16");
    expect(aspectOf(720, 1280)).toBe("9:16");
    expect(aspectOf(1920, 1080)).toBe("16:9");
    expect(aspectOf(1080, 1350)).toBe("4:5");
    expect(aspectOf(1000, 1000)).toBe("1:1");
    expect(aspectOf(1000, 700)).toBe("10:7");
  });
});
