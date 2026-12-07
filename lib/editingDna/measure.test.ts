import { describe, expect, it } from "vitest";
import { MEASURE_LIMITS, aspectOf, covers, measurementsFrom, wholeReading } from "./measure";
import { measurements } from "./types";
import { MUSIC_LIKELY_AT } from "@/lib/audio/features";
import { SPEECH_SHARE } from "@/lib/voiceRead";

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
  });

  it("a picture that was scanned but whose length is unknown keeps its cuts and says why there is no shot length", () => {
    const { measurements: m, limitations } = measurementsFrom({ cutTimes: [2, 1, 1] });
    expect(m).toEqual({ cutTimes: [1, 2], cuts: 2 });
    expect(limitations).toEqual([MEASURE_LIMITS.noLength, MEASURE_LIMITS.joins]);
    expect(limitations).not.toContain(MEASURE_LIMITS.noPicture);
  });

  it("an odd file loses the odd number, with the reason, and keeps the rest: it never throws", () => {
    // A container's nominal rate, a rate below one frame a second, a frame larger than any real one.
    const fast = measurementsFrom({ durationSec: 10, width: 1080, height: 1920, fps: 1000, cutTimes: [4] });
    expect("fps" in fast.measurements).toBe(false);
    expect(fast.measurements).toMatchObject({ durationSec: 10, width: 1080, aspect: "9:16", cuts: 1 });
    expect(fast.limitations).toContain(MEASURE_LIMITS.odd("frame rate"));
    expect(measurementsFrom({ durationSec: 10, fps: 0.5 }).limitations).toContain(MEASURE_LIMITS.odd("frame rate"));
    const wide = measurementsFrom({ durationSec: 10, width: 20_000, height: 1080, fps: 30 });
    expect("width" in wide.measurements || "height" in wide.measurements || "aspect" in wide.measurements).toBe(false);
    expect(wide.measurements.fps).toBe(30);
    expect(wide.limitations).toContain(MEASURE_LIMITS.odd("frame size"));
    const long = measurementsFrom({ durationSec: 90_000, cutTimes: [5] });
    expect("durationSec" in long.measurements).toBe(false);
    expect(long.limitations).toContain(MEASURE_LIMITS.odd("length"));
    // A strip so thin its shape has no short name keeps its size and has no shape.
    const strip = measurementsFrom({ width: 16_000, height: 3 });
    expect(strip.measurements).toMatchObject({ width: 16_000, height: 3 });
    expect("aspect" in strip.measurements).toBe(false);
  });

  it("more cuts than are kept one by one keeps their number and the shot lengths, and says the times are not kept", () => {
    const times = Array.from({ length: 2500 }, (_, i) => (i + 1) * 0.5);
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 1300, cutTimes: times });
    expect(m.cuts).toBe(2500);
    expect("cutTimes" in m).toBe(false);
    expect(m.openingShotSec).toBe(0.5);
    expect(limitations).toContain(MEASURE_LIMITS.manyCuts(2500));
  });

  it("a scan that covered no time measured nothing, and a cut that rounds onto the start or the end is not a cut", () => {
    for (const scanSec of [0, -3]) {
      const none = measurementsFrom({ durationSec: 30, cutTimes: [], scanSec });
      expect("cuts" in none.measurements || "avgShotSec" in none.measurements || "cutTimes" in none.measurements).toBe(false);
      expect(none.limitations).toEqual([MEASURE_LIMITS.noPicture]);
    }
    const edges = measurementsFrom({ durationSec: 10, cutTimes: [0.001, 5, 9.999] }).measurements;
    expect(edges).toMatchObject({ cutTimes: [5], cuts: 1, openingShotSec: 5, avgShotSec: 5 });
  });

  it("a length outside what is recorded is said once, and not also called unknown", () => {
    const { limitations } = measurementsFrom({ durationSec: 90_000, cutTimes: [5] });
    expect(limitations).toEqual([MEASURE_LIMITS.odd("length"), MEASURE_LIMITS.noLength, MEASURE_LIMITS.joins]);
    expect(MEASURE_LIMITS.noLength).not.toMatch(/not known/);
  });

  it("whatever it is handed, the result fits what the store accepts", () => {
    const odd = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0, 0.001, 0.4, 1, 59.94, 240, 241, 1000, 16_384, 16_385, 36_000, 36_001, 1e12];
    for (const a of odd) for (const b of odd) {
      for (const raw of [
        { durationSec: a, width: b, height: a, fps: b, cutTimes: [a, b, 3], scanSec: b },
        { durationSec: b, width: a, height: b, fps: a, cutTimes: [b], scanSec: a, silenceShare: b, hasAudio: true, speech: { likely: a > 0.5, glideShare: a }, music: { likely: b >= 0.5, score: b } },
        { cutTimes: [a, b], scanSec: a },
      ]) {
        const out = measurementsFrom(raw);
        expect(measurements.safeParse(out.measurements).success, JSON.stringify(raw)).toBe(true);
        expect(out.limitations).not.toContain(MEASURE_LIMITS.unrecorded);
        expect(out.limitations.every((l) => l.length <= 300)).toBe(true);
      }
    }
  });

  it("leaves out what was not measured instead of writing zero", () => {
    const { measurements: m } = measurementsFrom({ durationSec: null, width: null, height: 0, fps: NaN, cutTimes: null, hasAudio: null, speech: null, music: null });
    expect(m).toEqual({});
  });

  it("drops cut times outside the scan, unordered or repeated", () => {
    const { measurements: m } = measurementsFrom({ durationSec: 10, cutTimes: [7, 3, 3, -1, 0, 10, 14, NaN] });
    expect(m.cutTimes).toEqual([3, 7]);
    expect(m.cuts).toBe(2);
  });

  it("hears nothing in a file with no sound", () => {
    // (This test pinned `speechShare` and `musicPresent`, which were removed: nothing measured them. It now holds the
    // detectors' judgements that replaced them to the same rules.)
    const judged = { speech: { likely: true, glideShare: 0.4 }, music: { likely: true, score: 0.7 } };
    const silent = measurementsFrom({ durationSec: 8, cutTimes: [], hasAudio: false, silenceShare: 0.1, ...judged }).measurements;
    expect(silent.hasAudio).toBe(false);
    expect(["speechLikely", "speechGlideShare", "musicLikely", "musicScore"].filter((k) => k in silent)).toEqual([]);
    const heard = measurementsFrom({ durationSec: 8, cutTimes: [], hasAudio: true, silenceShare: 0.1, speech: { likely: true, glideShare: 0.416 }, music: { likely: false, score: 0.333 } });
    expect(heard.measurements).toMatchObject({ speechLikely: true, speechGlideShare: 0.42, silenceShare: 0.1, musicLikely: false, musicScore: 0.33 });
    expect(heard.limitations).toEqual(expect.arrayContaining([MEASURE_LIMITS.speech, MEASURE_LIMITS.music]));
    const outside = measurementsFrom({ durationSec: 8, cutTimes: [], hasAudio: true, silenceShare: 0.1, speech: { likely: true, glideShare: 1.4 }, music: { likely: true, score: -1 } });
    expect(["speechLikely" in outside.measurements, "musicLikely" in outside.measurements]).toEqual([false, false]);
    expect(outside.limitations).toEqual(expect.arrayContaining([MEASURE_LIMITS.oddHeard("speech"), MEASURE_LIMITS.oddHeard("music")]));
    expect(outside.limitations).not.toContain(MEASURE_LIMITS.speech);
  });

  it("keeps the detectors' judgements only beside sound read over the whole video, each with what it was decided from, and only by the detector's own rule", () => {
    const base = { durationSec: 8, cutTimes: [] as number[], hasAudio: true as boolean | null };
    // No share of silence (the sound did not cover the video) or the sound track unknown: neither judgement is kept.
    for (const raw of [{ ...base }, { ...base, hasAudio: null, silenceShare: 0.1 }]) {
      const r = measurementsFrom({ ...raw, speech: { likely: false, glideShare: 0 }, music: { likely: false, score: 0 } });
      expect(["speechLikely" in r.measurements, "musicLikely" in r.measurements, r.limitations.includes(MEASURE_LIMITS.speech)]).toEqual([false, false, false]);
    }
    // Speech said likely under the detector's own share, or music said likely under its own score: left out, and said.
    const odd = measurementsFrom({ ...base, silenceShare: 0.1, speech: { likely: true, glideShare: SPEECH_SHARE - 0.02 }, music: { likely: true, score: MUSIC_LIKELY_AT - 0.01 } });
    expect(["speechLikely" in odd.measurements, "musicLikely" in odd.measurements]).toEqual([false, false]);
    // Left out by itself, with its own note: everything else that was measured is kept.
    expect([odd.measurements.silenceShare, odd.measurements.durationSec]).toEqual([0.1, 8]);
    expect(odd.limitations).toEqual(expect.arrayContaining([MEASURE_LIMITS.oddHeard("speech"), MEASURE_LIMITS.oddHeard("music")]));
    expect(odd.limitations).not.toContain(MEASURE_LIMITS.unrecorded);
    // Not likely at a share that rounds up to the line is what the detector can say, and is kept.
    expect(measurementsFrom({ ...base, silenceShare: 0.1, speech: { likely: false, glideShare: SPEECH_SHARE - 0.004 } }).measurements).toMatchObject({ speechLikely: false, speechGlideShare: SPEECH_SHARE });
    // One without the other: music judged and speech not (the speech detector ran out of time).
    const musicOnly = measurementsFrom({ ...base, silenceShare: 0.1, music: { likely: true, score: 0.55 } });
    expect([musicOnly.measurements.musicLikely, "speechLikely" in musicOnly.measurements, musicOnly.limitations.includes(MEASURE_LIMITS.speech)]).toEqual([true, false, false]);
    // The notes a row keeps are each short enough to keep.
    for (const n of [MEASURE_LIMITS.speech, MEASURE_LIMITS.music, MEASURE_LIMITS.oddHeard("speech"), MEASURE_LIMITS.oddHeard("music")]) expect(n.length).toBeLessThanOrEqual(300);
  });

  it("the store's schema refuses a judgement that is not kept by those rules", () => {
    const ok = { hasAudio: true, silenceShare: 0.2, speechLikely: true, speechGlideShare: 0.3, musicLikely: false, musicScore: 0.2 };
    expect(measurements.safeParse(ok).success).toBe(true);
    for (const [what, m] of [
      ["no share of silence", { ...ok, silenceShare: undefined }],
      ["no sound track", { ...ok, hasAudio: false }],
      ["speech without its share", { ...ok, speechGlideShare: undefined }],
      ["music without its score", { ...ok, musicScore: undefined }],
      ["speech likely under the detector's share", { ...ok, speechGlideShare: SPEECH_SHARE - 0.01 }],
      ["music likely not by its score", { ...ok, musicLikely: true }],
      ["the old names", { ...ok, speechShare: 0.3 }],
    ] as const) expect(measurements.safeParse(m).success, what).toBe(false);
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

describe("the picture's look and the sound's loudness", () => {
  const base = { durationSec: 10, cutTimes: [3], hasAudio: true, silenceShare: 0.2 };
  const look = { frames: 20, brightness: 0.4567, contrast: 0.611, saturation: 0.2549, warmth: -0.1051 };

  it("a look is kept to two places with the frames it is the average of, and the reading says what the numbers are", () => {
    const { measurements: m, limitations } = measurementsFrom({ ...base, look });
    expect(m).toMatchObject({ brightness: 0.46, contrast: 0.61, saturation: 0.25, warmth: -0.11, lookFrames: 20 });
    expect(limitations).toContain(MEASURE_LIMITS.look);
    expect(measurements.safeParse(m).success).toBe(true);
    // Not measured: absent, with no word about it, never zero.
    for (const none of [{ ...base }, { ...base, look: null }]) {
      const out = measurementsFrom(none);
      expect(["brightness", "contrast", "saturation", "warmth", "lookFrames"].some((k) => k in out.measurements)).toBe(false);
      expect(out.limitations).not.toContain(MEASURE_LIMITS.look);
    }
    // A black, grey, flat picture measures as zero, and zero is kept: it is a measurement, not "nothing measured".
    expect(measurementsFrom({ ...base, look: { frames: 4, brightness: 0, contrast: 0, saturation: 0, warmth: 0 } }).measurements).toMatchObject({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, lookFrames: 4 });
    // The look does not need sound, and is kept for a file with none.
    expect(measurementsFrom({ durationSec: 10, cutTimes: [], hasAudio: false, look }).measurements.brightness).toBe(0.46);
  });

  it("a look with any number outside what it can mean is left out whole, with the reason, and the rest is kept", () => {
    for (const bad of [{ brightness: 1.2 }, { brightness: Number.NaN }, { contrast: -0.1 }, { saturation: 2 }, { warmth: 1.5 }, { warmth: -1.5 }, { warmth: Number.NEGATIVE_INFINITY }, { frames: 0 }, { frames: 2.5 }, { frames: 100_001 }]) {
      const { measurements: m, limitations } = measurementsFrom({ ...base, look: { ...look, ...bad } });
      expect(["brightness", "contrast", "saturation", "warmth", "lookFrames"].some((k) => k in m), JSON.stringify(bad)).toBe(false);
      expect(limitations, JSON.stringify(bad)).toContain(MEASURE_LIMITS.oddMeasured("look of the picture"));
      expect(limitations).not.toContain(MEASURE_LIMITS.look);
      expect(m).toMatchObject({ cuts: 1, silenceShare: 0.2 });
      expect(limitations).not.toContain(MEASURE_LIMITS.unrecorded);
    }
  });

  it("loudness is kept to a tenth, with its peak when there is one; a file with no sound has none", () => {
    expect(measurementsFrom({ ...base, loudness: { lufs: -16.34, peakDb: -1.06 } }).measurements).toMatchObject({ loudnessLufs: -16.3, truePeakDb: -1.1 });
    const noPeak = measurementsFrom({ ...base, loudness: { lufs: -16.34, peakDb: null } }).measurements;
    expect([noPeak.loudnessLufs, "truePeakDb" in noPeak]).toEqual([-16.3, false]);
    // A peak above full scale is real (it is a true peak) and kept; one outside what is recorded is left out alone.
    expect(measurementsFrom({ ...base, loudness: { lufs: -6, peakDb: 0.4 } }).measurements).toMatchObject({ loudnessLufs: -6, truePeakDb: 0.4 });
    const oddPeak = measurementsFrom({ ...base, loudness: { lufs: -6, peakDb: 40 } });
    expect([oddPeak.measurements.loudnessLufs, "truePeakDb" in oddPeak.measurements, oddPeak.limitations.includes(MEASURE_LIMITS.oddMeasured("true peak"))]).toEqual([-6, false, true]);
    // A peak of nothing is simply absent: nothing was left out, so nothing is said.
    expect(measurementsFrom({ ...base, loudness: { lufs: -6, peakDb: null } }).limitations).not.toContain(MEASURE_LIMITS.oddMeasured("true peak"));
    // These were measured, not stated by the file, and the sentence says so.
    expect(MEASURE_LIMITS.oddMeasured("loudness")).toBe("The loudness that was measured is outside what SOCIA records, so it was left out.");
    // A loudness outside what is recorded takes its peak with it and says so.
    for (const lufs of [-70.5, 6, Number.POSITIVE_INFINITY]) {
      const out = measurementsFrom({ ...base, loudness: { lufs, peakDb: -1 } });
      expect(["loudnessLufs" in out.measurements, "truePeakDb" in out.measurements], String(lufs)).toEqual([false, false]);
      if (Number.isFinite(lufs)) expect(out.limitations).toContain(MEASURE_LIMITS.oddMeasured("loudness"));
      expect(measurements.safeParse(out.measurements).success).toBe(true);
    }
    for (const silent of [{ ...base, hasAudio: false, silenceShare: undefined, loudness: { lufs: -16, peakDb: -1 } }]) {
      const m = measurementsFrom(silent).measurements;
      expect("loudnessLufs" in m || "truePeakDb" in m).toBe(false);
    }
    // Not measured: absent.
    expect("loudnessLufs" in measurementsFrom({ ...base, loudness: null }).measurements).toBe(false);
  });

  it("neither is part of what makes a reading whole", () => {
    const m = measurementsFrom({ ...base }).measurements;
    expect([wholeReading(m), "brightness" in m, "loudnessLufs" in m]).toEqual([true, false, false]);
    expect(wholeReading(measurementsFrom({ ...base, look, loudness: { lufs: -16, peakDb: -1 } }).measurements)).toBe(true);
    // And having them does not make a partial reading whole.
    expect(wholeReading(measurementsFrom({ durationSec: 10, cutTimes: [3], scanSec: 4, hasAudio: true, silenceShare: 0.2, look, loudness: { lufs: -16, peakDb: -1 } }).measurements)).toBe(false);
  });

  it("whatever it is handed for them, the result fits what the store accepts", () => {
    const odd = [Number.NaN, Number.POSITIVE_INFINITY, -71, -70, -1.5, -1, 0, 0.5, 1, 1.01, 5, 6, 10, 11, 1e9];
    for (const a of odd) for (const b of odd) {
      const out = measurementsFrom({ ...base, look: { frames: Math.round(Number.isFinite(b) ? b : 3), brightness: a, contrast: b, saturation: a, warmth: b }, loudness: { lufs: a, peakDb: b } });
      expect(measurements.safeParse(out.measurements).success, JSON.stringify([a, b])).toBe(true);
      expect(out.limitations).not.toContain(MEASURE_LIMITS.unrecorded);
    }
  });
});

describe("a whole reading", () => {
  const whole = { durationSec: 10, cutTimes: [3], cuts: 1, avgShotSec: 5, medianShotSec: 5, openingShotSec: 3, hasAudio: true, silenceShare: 0.2 };
  it("holds the cuts and shot lengths to the end of the file and, unless there is no sound, the share of silence", () => {
    expect(wholeReading(whole)).toBe(true);
    expect(wholeReading({ ...whole, hasAudio: false, silenceShare: undefined })).toBe(true);
    // The frame's size and rate are not part of it.
    expect(wholeReading({ ...whole, width: undefined, fps: undefined })).toBe(true);
  });
  it("is not whole when any of them is missing or the scan was partial", () => {
    expect(wholeReading({})).toBe(false);
    expect(wholeReading({ ...whole, cuts: undefined })).toBe(false);
    expect(wholeReading({ ...whole, avgShotSec: undefined })).toBe(false);
    expect(wholeReading({ ...whole, cutScanSec: 4 })).toBe(false);
    expect(wholeReading({ ...whole, silenceShare: undefined })).toBe(false);
    expect(wholeReading({ ...whole, hasAudio: undefined, silenceShare: undefined })).toBe(false);
    expect(wholeReading(measurementsFrom({ cutTimes: [1, 2] }).measurements)).toBe(false);
    expect(wholeReading(measurementsFrom({ durationSec: 10, cutTimes: [3], hasAudio: false }).measurements)).toBe(true);
  });
});

describe("where the picture ends", () => {
  it("shot lengths are measured to the picture's own end, not to the file's stated length", () => {
    // The file says 30.5 s; its picture ends at 30. The last shot is 7.5 s, not 8.
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 30.5, pictureSec: 30, cutTimes: [22.5] });
    expect(m).toMatchObject({ cuts: 1, openingShotSec: 22.5, avgShotSec: 15, medianShotSec: 15 });
    // Half a second is what an ordinary file's picture and length differ by: the reading is still of the whole video.
    expect("cutScanSec" in m).toBe(false);
    expect(limitations).toEqual([MEASURE_LIMITS.joins]);
    expect(wholeReading({ ...m, hasAudio: false })).toBe(true);
  });

  it("a picture that stops well short of the stated length is measured as far as it goes and says so", () => {
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 30, pictureSec: 12, cutTimes: [4, 20] });
    expect(m).toMatchObject({ cutTimes: [4], cuts: 1, cutScanSec: 12, avgShotSec: 6 });
    expect(limitations).toContain(MEASURE_LIMITS.partial(12));
    expect(wholeReading({ ...m, hasAudio: false })).toBe(false);
  });

  it("a slow frame rate changes nothing: the picture's end is the picture's end", () => {
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 20, pictureSec: 20, fps: 5, cutTimes: [] });
    expect(m).toMatchObject({ cuts: 0, avgShotSec: 20, openingShotSec: 20 });
    expect("cutScanSec" in m).toBe(false);
    expect(limitations).toEqual([MEASURE_LIMITS.joins]);
  });

  it("with no stated length the cuts and shot lengths are of the picture, and the reading is partial", () => {
    const { measurements: m } = measurementsFrom({ pictureSec: 9.96, cutTimes: [2.5, 6] });
    expect(m).toMatchObject({ cuts: 2, cutScanSec: 9.96, openingShotSec: 2.5 });
    expect("durationSec" in m).toBe(false);
  });

  it("a scan that stopped before the picture did counts only what it scanned", () => {
    const { measurements: m } = measurementsFrom({ durationSec: 60, pictureSec: 60, scanSec: 30, cutTimes: [10, 40] });
    expect(m).toMatchObject({ cutTimes: [10], cutScanSec: 30, avgShotSec: 15 });
  });

  it("covering a video allows half a second, or 2% of a long one, and no more", () => {
    expect(covers(9.5, 10)).toBe(true);
    expect(covers(9.49, 10)).toBe(false);
    expect(covers(98, 100)).toBe(true);
    expect(covers(97.9, 100)).toBe(false);
    expect(covers(10, 10)).toBe(true);
    expect(covers(11, 10)).toBe(true);
    expect(covers(0.6, 1)).toBe(true);
    expect(covers(0.4, 1)).toBe(false);
  });
});

describe("dissolves among the changes of shot", () => {
  it("each is a change of shot at its middle: counted with the cuts, in order, and named as a blend with its length", () => {
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 20, cutTimes: [5], blends: [{ atSec: 12.004, lengthSec: 0.4333 }, { atSec: 2, lengthSec: 0.5 }] });
    expect(m).toMatchObject({ cutTimes: [2, 5, 12], cuts: 3, blendTimes: [2, 12], blendSec: [0.5, 0.43], openingShotSec: 2, avgShotSec: 5 });
    expect(limitations).toEqual([MEASURE_LIMITS.joinsAndBlends]);
    expect(measurements.safeParse(m).success).toBe(true);
  });

  it("an edit with no cut and three dissolves has four shots, not one (the case that started this: 0 cuts measured on a real edit)", () => {
    const before = measurementsFrom({ durationSec: 13.2, cutTimes: [] }).measurements;
    const after = measurementsFrom({ durationSec: 13.2, cutTimes: [], blends: [{ atSec: 9.7, lengthSec: 0.43 }, { atSec: 10.82, lengthSec: 0.33 }, { atSec: 11.67, lengthSec: 0.3 }] }).measurements;
    expect([before.cuts, before.avgShotSec, "blendTimes" in before]).toEqual([0, 13.2, false]);
    expect([after.cuts, after.avgShotSec, after.openingShotSec, after.blendTimes]).toEqual([3, 3.3, 9.7, [9.7, 10.82, 11.67]]);
  });

  it("looked for and none found is said as an empty list; not looked for is said by leaving it out, with the sentence that fits", () => {
    const none = measurementsFrom({ durationSec: 10, cutTimes: [4], blends: [] });
    expect([none.measurements.blendTimes, none.measurements.blendSec, none.limitations]).toEqual([[], [], [MEASURE_LIMITS.joinsAndBlends]]);
    for (const blends of [null, undefined]) {
      const not = measurementsFrom({ durationSec: 10, cutTimes: [4], ...(blends === null ? { blends } : {}) });
      expect(["blendTimes" in not.measurements, "blendSec" in not.measurements, not.limitations]).toEqual([false, false, [MEASURE_LIMITS.joins]]);
    }
    // With no cuts measured, blends alone say nothing about the shots.
    const noScan = measurementsFrom({ durationSec: 10, cutTimes: null, blends: [{ atSec: 3, lengthSec: 0.5 }] });
    expect(["cuts" in noScan.measurements, "blendTimes" in noScan.measurements, noScan.limitations]).toEqual([false, false, [MEASURE_LIMITS.noPicture]]);
  });

  it("a blend at the moment of a cut is the cut; one outside the scan, given twice, or not a number is left out", () => {
    const { measurements: m } = measurementsFrom({ durationSec: 20, scanSec: 15, cutTimes: [5], blends: [
      { atSec: 5.001, lengthSec: 0.4 }, { atSec: 8, lengthSec: 0.4 }, { atSec: 8.001, lengthSec: 0.9 }, { atSec: 17, lengthSec: 0.4 }, { atSec: 0, lengthSec: 0.4 }, { atSec: -1, lengthSec: 0.4 },
      { atSec: Number.NaN, lengthSec: 0.4 }, { atSec: 9, lengthSec: Number.NaN }, { atSec: 10, lengthSec: 0 }, { atSec: 11, lengthSec: 400 }, null as unknown as { atSec: number; lengthSec: number },
    ] });
    expect([m.cutTimes, m.blendTimes, m.blendSec]).toEqual([[5, 8, 11], [8, 11], [0.4, 10]]);
    expect(measurements.safeParse(m).success).toBe(true);
  });

  it("more changes of shot than are kept one by one: their number and the shot lengths are kept, and no times of either kind", () => {
    const blends = Array.from({ length: 1500 }, (_, i) => ({ atSec: i + 0.5, lengthSec: 0.3 }));
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 3000, cutTimes: Array.from({ length: 1500 }, (_, i) => i + 1), blends });
    expect([m.cuts, "cutTimes" in m, "blendTimes" in m, "blendSec" in m, m.avgShotSec]).toEqual([3000, false, false, false, 1]);
    expect(limitations).toContain(MEASURE_LIMITS.manyCuts(3000));
    expect(measurements.safeParse(m).success).toBe(true);
  });

  it("what the store accepts: a blend has a time and a length, in order, and is one of the changes of shot", () => {
    const ok = { durationSec: 10, cutTimes: [2, 5], cuts: 2, blendTimes: [5], blendSec: [0.4] };
    expect(measurements.safeParse(ok).success).toBe(true);
    for (const bad of [{ blendSec: undefined }, { blendSec: [0.4, 0.5] }, { blendTimes: [7] }, { blendTimes: [5, 2], blendSec: [0.4, 0.4] }, { blendTimes: [5, 5], blendSec: [0.4, 0.4] }, { blendSec: [-1] }, { blendSec: [11] }, { cutTimes: undefined, cuts: undefined }, { blendTimes: [], blendSec: [], cutTimes: undefined, cuts: undefined }]) {
      expect(measurements.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
    // Every sentence a reading can carry fits what a row keeps.
    for (const s of [MEASURE_LIMITS.joins, MEASURE_LIMITS.joinsAndBlends]) expect(s.length).toBeLessThanOrEqual(300);
  });
});

describe("where the text over the picture likely changes", () => {
  it("is kept as a likelihood under a name that says so, in order, each once, with the sentence that says what it is", () => {
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 13.2, cutTimes: [], blends: [{ atSec: 9.7, lengthSec: 0.43 }], textChanges: [9.333, 0.5, 4, 4, 4.5] });
    expect(m.likelyTextChanges).toEqual([0.5, 4, 4.5, 9.33]);
    expect(limitations).toEqual([MEASURE_LIMITS.text, MEASURE_LIMITS.joinsAndBlends]);
    expect(measurements.safeParse(m).success).toBe(true);
    // Its note gives no figure of how often it is right: none was measured.
    expect(MEASURE_LIMITS.text).not.toMatch(/\d/);
    expect(MEASURE_LIMITS.text).toMatch(/likelihood, not a measurement/);
  });

  it("looked for and none found is an empty list; not looked for is left out, with no sentence about it", () => {
    const none = measurementsFrom({ durationSec: 10, cutTimes: [4], blends: [], textChanges: [] });
    expect([none.measurements.likelyTextChanges, none.limitations]).toEqual([[], [MEASURE_LIMITS.text, MEASURE_LIMITS.joinsAndBlends]]);
    for (const textChanges of [null, undefined]) {
      const not = measurementsFrom({ durationSec: 10, cutTimes: [4], blends: [], ...(textChanges === null ? { textChanges } : {}) });
      expect(["likelyTextChanges" in not.measurements, not.limitations.includes(MEASURE_LIMITS.text)]).toEqual([false, false]);
    }
    // With no picture scanned, nothing about text is kept.
    const noScan = measurementsFrom({ durationSec: 10, cutTimes: null, textChanges: [3] });
    expect("likelyTextChanges" in noScan.measurements).toBe(false);
  });

  it("never at a change of shot, never outside the scanned part, never what is not a number", () => {
    const { measurements: m } = measurementsFrom({ durationSec: 20, scanSec: 15, cutTimes: [5], blends: [{ atSec: 8, lengthSec: 0.4 }], textChanges: [5.001, 8, 0, -1, 15, 17, Number.NaN, Infinity, 6.5] });
    expect(m.likelyTextChanges).toEqual([6.5]);
    expect(measurements.safeParse(m).success).toBe(true);
  });

  it("more than are kept: none is kept, and the reading says how many there were", () => {
    const textChanges = Array.from({ length: 401 }, (_, i) => 1 + i * 0.5);
    const { measurements: m, limitations } = measurementsFrom({ durationSec: 300, cutTimes: [], blends: [], textChanges });
    expect("likelyTextChanges" in m).toBe(false);
    expect(limitations).toContain(MEASURE_LIMITS.manyText(401));
    expect(limitations).not.toContain(MEASURE_LIMITS.text);
  });

  it("what the store accepts: in order, each once, only beside a scanned picture, never at a change of shot", () => {
    const ok = { durationSec: 10, cutTimes: [2, 5], cuts: 2, likelyTextChanges: [3.5, 7] };
    expect(measurements.safeParse(ok).success).toBe(true);
    expect(measurements.safeParse({ ...ok, likelyTextChanges: [] }).success).toBe(true);
    for (const bad of [{ likelyTextChanges: [7, 3.5] }, { likelyTextChanges: [3.5, 3.5] }, { likelyTextChanges: [5] }, { likelyTextChanges: [-1] }, { cutTimes: undefined, cuts: undefined }, { likelyTextChanges: Array.from({ length: 401 }, (_, i) => i) }]) {
      expect(measurements.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad).slice(0, 80)).toBe(false);
    }
    // Cuts counted but too many to keep one by one: nothing could check a change of text against them, so none is kept.
    expect(measurements.safeParse({ durationSec: 10, cuts: 3000, likelyTextChanges: [3] }).success).toBe(false);
    const many = measurementsFrom({ durationSec: 3000, cutTimes: Array.from({ length: 2500 }, (_, i) => i + 1), blends: [], textChanges: [1.5] });
    expect(["likelyTextChanges" in many.measurements, many.limitations.includes(MEASURE_LIMITS.textNoCuts), many.limitations.includes(MEASURE_LIMITS.text)]).toEqual([false, true, false]);
    expect(measurements.safeParse(many.measurements).success).toBe(true);
    for (const s of [MEASURE_LIMITS.text, MEASURE_LIMITS.manyText(400), MEASURE_LIMITS.textNoCuts]) expect(s.length).toBeLessThanOrEqual(300);
  });
});
