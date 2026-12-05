import { describe, expect, it } from "vitest";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { MEASURES, PATTERN_NOTES, PATTERN_RULE, measuredVideos, patternsFrom, patternsOf, type ObservedPattern } from "./patterns";
import { measurementsFrom } from "./measure";
import type { DnaVideo } from "./types";

type Row = Parameters<typeof patternsOf>[0][number];
let n = 0;
const DAY = 86_400_000;
/**
 * A video of the brand's own, read, `secs` long with a cut every `every` seconds. Its measurements are what a file
 * reading keeps of such a video (./measure.ts): two-place cut times, its own shot lengths, sound that was heard.
 * Synthetic ("TEST").
 */
const video = (secs: number, every: number, over: Partial<Row> = {}): Row => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => Math.round((i + 1) * every * 100) / 100);
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const { measurements } = measurementsFrom({ durationSec: secs, cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 });
  return { id, origin: "connected", fingerprint: `TEST${String(n).padStart(60, "0")}`, excludedAt: null, createdAt: new Date(Date.UTC(2026, 10, 1) + n * 1000).toISOString(), analysisStatus: "completed", measurements, publishedAt: new Date(Date.UTC(2026, 9, 1) + n * DAY).toISOString(), ...over };
};
const at = (found: { patterns: ObservedPattern[] }, path: string) => found.patterns.find((p) => p.path === path);
/** The same kind of video with its picture and sound measured too (./look.ts), as shares the way a reading keeps them. */
type Look = { brightness: number; contrast: number; saturation: number; warmth: number; lufs: number };
const MID: Look = { brightness: 0.5, contrast: 0.6, saturation: 0.2, warmth: 0.05, lufs: -14 };
const looked = (look: Partial<Look> = {}, over: Partial<Row> = {}, secs = 20, every = 2): Row => {
  const l = { ...MID, ...look };
  const base = video(secs, every, over);
  const { measurements } = measurementsFrom({ durationSec: secs, cutTimes: base.measurements.cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1,
    look: { frames: secs * 2, brightness: l.brightness, contrast: l.contrast, saturation: l.saturation, warmth: l.warmth }, loudness: { lufs: l.lufs, peakDb: -1 } });
  return { ...base, measurements };
};
const PACE = MEASURES.filter((m) => m.path.startsWith("pacing."));
const LOOK = MEASURES.filter((m) => !m.path.startsWith("pacing."));

describe("which videos are counted", () => {
  it("the brand's own, read, each file once; never a reference, an excluded video or one that was not read", () => {
    const own = video(20, 2);
    const rows: Row[] = [
      own,
      // The same file stored under a second post: one video.
      { ...video(20, 2), fingerprint: own.fingerprint },
      video(20, 2, { origin: "selected_reference" }),
      video(20, 2, { excludedAt: "2026-12-01T00:00:00.000Z" }),
      video(20, 2, { analysisStatus: "pending", measurements: {} }),
      video(20, 2, { analysisStatus: "failed", measurements: {} }),
      video(20, 2, { origin: "own_upload", analysisStatus: "partial", measurements: { durationSec: 20 } }),
    ];
    expect(measuredVideos(rows).map((v) => v.id)).toEqual([own.id, rows[6].id]);
    expect(patternsOf(rows).videos).toBe(2);
  });

  it("excluding one post of a file takes the file out, whichever post it was read under", () => {
    const a = video(20, 2);
    const b = { ...video(20, 2), fingerprint: a.fingerprint, excludedAt: "2026-12-01T00:00:00.000Z" };
    expect(measuredVideos([a, b])).toEqual([]);
  });

  it("a file read under its later post is one video, with that reading's measurements and the counted post's own date", () => {
    const first = video(20, 2, { analysisStatus: "pending", measurements: {} });
    const later = { ...video(30, 3), fingerprint: first.fingerprint };
    const got = measuredVideos([first, later]);
    expect(got.map((v) => [v.id, v.measurements.durationSec, v.publishedAt])).toEqual([[first.id, 30, first.publishedAt]]);
    // With no date of its own, the counted post takes the date of the post that was read.
    const undated = { ...first, publishedAt: null };
    expect(measuredVideos([undated, later])[0].publishedAt).toBe(later.publishedAt);
  });

  it("of several readings of one file the whole one is used, then the one stored first, whatever order the rows come in", () => {
    const a = video(20, 2, { analysisStatus: "partial", measurements: { durationSec: 20 } });
    const b = { ...video(21, 3), fingerprint: a.fingerprint };
    const c = { ...video(22, 4), fingerprint: a.fingerprint };
    for (const rows of [[a, b, c], [c, b, a], [b, c, a]]) {
      // The first row stored is the one counted; its own reading is partial, so the earliest whole reading (b's) is used.
      expect(measuredVideos(rows).map((v) => [v.id, v.measurements.durationSec, v.measurements.cuts])).toEqual([[a.id, 21, 6]]);
    }
    // Two whole readings stored at the same moment: the id settles it, the same way every time.
    const [f, g] = [video(20, 2), video(30, 3)];
    const h = { ...g, fingerprint: f.fingerprint, createdAt: f.createdAt };
    const counted = f.id < h.id ? f : h;
    for (const rows of [[f, h], [h, f]]) expect(measuredVideos(rows).map((v) => [v.id, v.measurements.durationSec])).toEqual([[counted.id, counted.measurements.durationSec]]);
    // A file whose only reading is a partial one, under a later post than the one counted: that reading is used,
    // and the unread earlier post does not stand in for it.
    const unread = video(20, 2, { analysisStatus: "pending", measurements: {} });
    const partial = { ...video(25, 2), fingerprint: unread.fingerprint, analysisStatus: "partial" as const, measurements: { durationSec: 25 } };
    for (const rows of [[unread, partial], [partial, unread]]) expect(measuredVideos(rows).map((v) => [v.id, v.measurements.durationSec])).toEqual([[unread.id, 25]]);
    // Two partial readings: the one stored first.
    const d = video(20, 2, { analysisStatus: "partial", measurements: { durationSec: 20 } });
    const e = { ...video(25, 2), fingerprint: d.fingerprint, analysisStatus: "partial" as const, measurements: { durationSec: 25 } };
    for (const rows of [[d, e], [e, d]]) expect(measuredVideos(rows).map((v) => v.measurements.durationSec)).toEqual([20]);
  });
});

describe("a pattern needs more than one observation", () => {
  it("no video read: nothing is found, and it says so", () => {
    expect(patternsOf([])).toEqual({ videos: 0, patterns: [], notes: [PATTERN_NOTES.noVideos, PATTERN_NOTES.onlyPace] });
    expect(patternsOf([video(20, 2, { analysisStatus: "pending", measurements: {} })])).toEqual({ videos: 0, patterns: [], notes: [PATTERN_NOTES.noVideos, PATTERN_NOTES.onlyPace] });
  });

  it("videos that were read and then taken out are not called unread", () => {
    const out = { excludedAt: "2026-12-01T00:00:00.000Z" };
    expect(patternsOf([video(20, 2, out), video(21, 2, out)])).toEqual({ videos: 0, patterns: [], notes: [PATTERN_NOTES.allTakenOut, PATTERN_NOTES.onlyPace] });
    expect(PATTERN_NOTES.allTakenOut).toBe("Every video of the brand that was read has been taken out of the profile, so there is nothing to find a pattern in.");
    // A reference that was read is not the brand's own video: with only that, none of the brand's own has been read.
    expect(patternsOf([video(20, 2, { origin: "selected_reference" })]).notes[0]).toBe(PATTERN_NOTES.noVideos);
  });

  it("one or two videos make no pattern for any measure, and each measure says why", () => {
    for (const count of [1, 2]) {
      const found = patternsOf(Array.from({ length: count }, () => video(20, 2)));
      expect(found.videos).toBe(count);
      expect(found.patterns).toEqual([]);
      // One note for each measure, the picture's four said once (a video has all of them or none), and what patterns are found in at all.
      expect(found.notes).toHaveLength(MEASURES.length - 3 + 1);
      expect(found.notes.filter((n) => /picture|colour/.test(n))).toEqual([PATTERN_NOTES.tooFew(PATTERN_NOTES.picture, 0), PATTERN_NOTES.onlyPace]);
      expect(found.notes[0]).toBe(count === 1 ? "Only 1 video has a measured value for the length in seconds, so no pattern is stated for it." : "Only 2 videos have a measured value for the length in seconds, so no pattern is stated for it.");
    }
    expect(PATTERN_RULE.minVideos).toBe(3);
    // Three videos with their pace measured and nothing else: a pattern for each measure of pace, and a note for
    // each measure of the picture and the sound, which none of them has.
    const three = patternsOf(Array.from({ length: 3 }, () => video(20, 2)));
    expect(three.patterns.map((p) => p.path)).toEqual(PACE.map((m) => m.path));
    expect(three.notes.slice(0, -1)).toEqual([
      "No video has a measured value for the picture (its brightness, contrast and colour), so no pattern is stated for it.",
      "No video has a measured value for the sound's loudness in LUFS, the standard measure of loudness (nearer 0 is louder), so no pattern is stated for it.",
    ]);
    // Two videos with a measured picture: still said once, with their number.
    expect(patternsOf([looked(), looked(), video(20, 2)]).notes.slice(0, -1)).toEqual([PATTERN_NOTES.tooFew(PATTERN_NOTES.picture, 2), PATTERN_NOTES.tooFew(LOOK[4].what, 2)]);
    // Said once only while the four have the same number. A stored row whose colour balance is no value (which the
    // store's schema refuses, and this code does not rely on that) leaves each measure its own note and its own count.
    const odd = looked();
    const uneven = patternsOf([looked(), { ...odd, measurements: { ...odd.measurements, warmth: 5 } }]).notes;
    expect(uneven.filter((n) => /picture|colour/.test(n))).toEqual([...LOOK.slice(0, 3).map((m) => PATTERN_NOTES.tooFew(m.what, 2)), PATTERN_NOTES.tooFew(LOOK[3].what, 1), PATTERN_NOTES.onlyPace]);
    expect(patternsOf(Array.from({ length: 3 }, () => looked())).patterns).toHaveLength(MEASURES.length);
  });

  it("a measure only some videos have is counted over those that have it", () => {
    // Three whole readings, two with only a length (the picture was not scanned).
    const rows = [video(20, 2), video(21, 2), video(19, 2), video(20, 2, { measurements: { durationSec: 20 } }), video(20, 2, { measurements: { durationSec: 20 } })];
    const found = patternsOf(rows);
    expect([at(found, "pacing.durationSec")!.of, at(found, "pacing.cutsPerMin")!.of]).toEqual([5, 3]);
  });

  it("a video with more cuts than a reading keeps one by one still counts for what was measured over all of it", () => {
    // What a reading keeps of a ten-minute video cut every quarter second (2,399 cuts): their number and the shot
    // lengths, not their times.
    const many = () => ({ ...video(600, 300), measurements: measurementsFrom({ durationSec: 600, cutTimes: Array.from({ length: 2399 }, (_, i) => Math.round((i + 1) * 25) / 100), pictureSec: 600, scanSec: 600, hasAudio: false }).measurements });
    expect(many().measurements).toMatchObject({ cuts: 2399, avgShotSec: 0.25 });
    expect(many().measurements.cutTimes).toBeUndefined();
    const found = patternsOf([many(), many(), many()]);
    expect(found.patterns.map((p) => [p.path, p.of, p.typical])).toEqual([["pacing.durationSec", 3, 600], ["pacing.avgShotSec", 3, 0.25], ["pacing.openingShotSec", 3, 0.25], ["pacing.cutsPerMin", 3, 239.9]]);
    expect(found.notes).toContain("No video has a measured value for cuts a minute in the opening third, so no pattern is stated for it.");
  });

  it("a scan that stopped part way is no evidence of the pace of the whole video", () => {
    // What a reading keeps when only the first 10 seconds of the picture could be scanned.
    const partScan = (secs: number) => ({ ...video(secs, 2), analysisStatus: "partial" as const, measurements: measurementsFrom({ durationSec: secs, cutTimes: [2, 4, 6, 8], pictureSec: secs, scanSec: 10, hasAudio: true }).measurements });
    const found = patternsOf([partScan(40), partScan(40), partScan(40)]);
    expect(found.patterns.map((p) => p.path)).toEqual(["pacing.durationSec"]);
    expect(found.notes).toContain("No video has a measured value for cuts a minute, so no pattern is stated for it.");
  });
});

describe("observed in N of M", () => {
  it("the usual value is the middle one, a video agrees within a quarter of it, and the count says how many do", () => {
    // Twelve videos cut every 2 seconds or so, three cut far slower.
    const rows = [...[2, 2, 2, 2, 2.2, 2.2, 1.8, 1.8, 2.4, 2.4, 1.6, 1.6].map((e) => video(24, e)), video(24, 6), video(24, 8), video(24, 12)];
    const found = patternsOf(rows);
    const p = at(found, "pacing.avgShotSec")!;
    expect([p.of, p.seen, p.differing.length]).toEqual([15, 12, 3]);
    expect(p.typical).toBe(2);
    expect(p.range).toEqual({ min: 1.5, max: 2.5 });
    expect([p.usual, p.confidence, p.status]).toEqual([true, "high", "observed"]);
    expect(p.says).toBe("Shots last 1.5 to 2.5 seconds on average in 12 of 15 videos.");
    expect(p.value).toEqual({ pacing: { avgShotSec: { min: 1.5, max: 2.5 } } });
    expect(p.spread).toEqual({ min: 1.6, max: 12 });
    expect([...p.agreeing, ...p.differing].sort()).toEqual(rows.map((r) => r.id).sort());
    expect(p.differing).toEqual(rows.slice(12).map((r) => r.id));
  });

  it("the edges of the range are in it", () => {
    // Lengths 15, 20, 20, 20, 25: the middle is 20, and 15 and 25 are exactly a quarter away.
    const found = patternsOf([15, 20, 20, 20, 25].map((s) => video(s, 2)));
    expect([at(found, "pacing.durationSec")!.range, at(found, "pacing.durationSec")!.seen]).toEqual([{ min: 15, max: 25 }, 5]);
    const out = patternsOf([14.99, 20, 20, 20, 25.01].map((s) => video(s, 2)));
    expect(at(out, "pacing.durationSec")!.seen).toBe(3);
  });

  it("no video more than a quarter away is counted, however the ends of the range round", () => {
    // Three videos at 0.3 and one each at 0.38 and 0.22, which are 26.7% away: a quarter of 0.3 is 0.225 to 0.375.
    const cv = (values: number[]) => patternsFrom(values.map((x, i) => ({ id: `TEST-${i}`, publishedAt: null, measurements: { durationSec: x } })));
    const p = at(cv([0.3, 0.3, 0.3, 0.38, 0.22]), "pacing.durationSec")!;
    expect([p.range, p.seen, p.of, p.says]).toEqual([{ min: 0.23, max: 0.37 }, 3, 5, "Videos run 0.23 to 0.37 seconds in 3 of 5 videos."]);
    // Every video inside the range as stated is counted, and none outside it.
    const q = at(cv([0.3, 0.3, 0.3, 0.37, 0.23]), "pacing.durationSec")!;
    expect([q.range, q.seen]).toEqual([{ min: 0.23, max: 0.37 }, 5]);
    // Ends that are whole are not pushed inward by arithmetic: a quarter of 0.28 is exactly 0.21 to 0.35, and of 0.36, 0.27 to 0.45.
    const r = at(cv([0.28, 0.28, 0.28, 0.21, 0.35]), "pacing.durationSec")!;
    expect([r.range, r.seen]).toEqual([{ min: 0.21, max: 0.35 }, 5]);
    const hi = at(cv([0.36, 0.36, 0.36, 0.27, 0.45]), "pacing.durationSec")!;
    expect([hi.range, hi.seen]).toEqual([{ min: 0.27, max: 0.45 }, 5]);
    // An even count's middle value can have three places; the range is still never wider than a quarter of it.
    const s = at(cv([0.3, 0.3, 0.31, 0.31, 0.23, 0.38]), "pacing.durationSec")!;
    expect([s.typical, s.range, s.seen]).toEqual([0.31, { min: 0.23, max: 0.38 }, 6]);
    for (const values of [[0.3, 0.3, 0.3, 0.38, 0.22], [0.3, 0.3, 0.31, 0.31, 0.23, 0.38], [1.11, 1.13, 1.17, 0.84, 1.41]]) {
      const sorted = [...values].sort((a, b) => a - b);
      const middle = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
      const found = at(cv(values), "pacing.durationSec")!;
      expect(found.seen, String(values)).toBe(values.filter((x) => Math.abs(x - middle) <= middle * 0.25 + 1e-9).length);
    }
  });

  it("what the sentence says of the videos near the middle is the range the count was made against", () => {
    const of = (values: number[]) => at(patternsFrom(values.map((x, i) => ({ id: `TEST-${i}`, publishedAt: null, measurements: { durationSec: x } }))), "pacing.durationSec")!;
    // The middle of 0.25 and 0.42 is 0.335, shown as 0.34; a quarter of 0.335 is 0.26 to 0.41, and neither 0.25 nor 0.42 is in it.
    const a = of([0.21, 0.25, 0.42, 0.48]);
    expect([a.typical, a.range, a.seen]).toEqual([0.34, { min: 0.26, max: 0.41 }, 0]);
    expect(a.says).toBe("No usual value for the length in seconds: it ranges from 0.21 to 0.48 across 4 videos, and 0 are between 0.26 and 0.41, a quarter either side of the middle.");
    const b = of([1.09, 0.69, 0.42, 0.36]);
    expect(b.says).toMatch(new RegExp(`and ${b.seen} (is|are) between ${b.range.min} and ${b.range.max}, a quarter either side of the middle\\.$`));
    expect([0.36, 0.42, 0.69, 1.09].filter((x) => x >= b.range.min && x <= b.range.max)).toHaveLength(b.seen);
    // A middle value so small that no value to two places is within a quarter of it: no range is put into words.
    const c = of([0, 0, 0.01, 0.01]);
    expect([c.usual, c.seen, c.says]).toEqual([false, 0, "No usual value for the length in seconds: it ranges from 0 to 0.01 across 4 videos, and none is within a quarter of the middle value."]);
    // For every case, the number in the sentence is the number of values inside the range in the sentence.
    for (const values of [[0.21, 0.25, 0.42, 0.48], [8, 12, 20, 34, 55, 90], [0.3, 0.9, 1.5, 2.5, 4], [10, 11, 30, 31, 90, 91, 200]]) {
      const p = of(values);
      const m = p.says.match(/and (\d+) (?:is|are) between ([\d.]+) and ([\d.]+),/);
      if (p.usual || !m) continue;
      expect(values.filter((x) => x >= Number(m[2]) && x <= Number(m[3])).length, String(values)).toBe(Number(m[1]));
    }
  });

  it("one video agreeing is said as one", () => {
    const p = at(patternsOf([8, 12, 20, 21, 55, 90].map((s) => video(s, 2))), "pacing.durationSec")!;
    expect([p.usual, p.seen]).toEqual([false, 2]);
    const one = at(patternsOf([8, 12, 20, 30, 90].map((s) => video(s, 2))), "pacing.durationSec")!;
    expect(one.says).toBe("No usual value for the length in seconds: it ranges from 8 to 90 across 5 videos, and 1 is between 15 and 25, a quarter either side of the middle.");
  });

  it("videos that do not agree are not made to: no usual value, no suggested preference, and the lowest and highest are given", () => {
    const found = patternsOf([8, 12, 20, 34, 55, 90].map((s) => video(s, 2)));
    const p = at(found, "pacing.durationSec")!;
    expect([p.usual, p.value, p.confidence]).toEqual([false, null, "low"]);
    // The middle of 20 and 34 is 27; a quarter either way is 20.25 to 33.75, and no video is in it.
    expect([p.seen, p.of, p.spread, p.range]).toEqual([0, 6, { min: 8, max: 90 }, { min: 20.25, max: 33.75 }]);
    expect(p.says).toBe("No usual value for the length in seconds: it ranges from 8 to 90 across 6 videos, and 0 are between 20.25 and 33.75, a quarter either side of the middle.");
  });

  it("exactly three in five agreeing is a usual value; fewer is not", () => {
    const three = patternsOf([20, 20, 20, 60, 90].map((s) => video(s, 2)));
    expect([at(three, "pacing.durationSec")!.usual, at(three, "pacing.durationSec")!.seen]).toEqual([true, 3]);
    const two = patternsOf([20, 20, 60, 90, 120].map((s) => video(s, 2)));
    expect([at(two, "pacing.durationSec")!.usual, at(two, "pacing.durationSec")!.seen]).toEqual([false, 1]);
    expect(PATTERN_RULE.usualShare).toBe(0.6);
  });

  it("confidence is a word from the counts", () => {
    const conf = (lengths: number[]) => at(patternsOf(lengths.map((s) => video(s, 2))), "pacing.durationSec")!.confidence;
    // Few videos, however alike: low.
    expect(conf([20, 20, 20])).toBe("low");
    expect(conf([20, 20, 20, 20])).toBe("low");
    // Five or more with a usual value: medium.
    expect(conf([20, 20, 20, 20, 20])).toBe("medium");
    expect(conf([20, 20, 20, 20, 20, 20, 20])).toBe("medium");
    // Eight or more with three in four agreeing: high; with fewer agreeing, medium.
    expect(conf([20, 20, 20, 20, 20, 20, 60, 90])).toBe("high");
    expect(conf([20, 20, 20, 20, 20, 60, 90, 120])).toBe("medium");
    // Any number that do not agree: low.
    expect(conf([8, 12, 20, 34, 55, 90, 140, 200, 300])).toBe("low");
    expect([PATTERN_RULE.high, PATTERN_RULE.medium, PATTERN_RULE.tolerance]).toEqual([{ videos: 8, share: 0.75 }, { videos: 5 }, 0.25]);
  });

  it("a usual value of none is a pattern too: videos made in one shot", () => {
    const found = patternsOf([20, 22, 18, 21].map((s) => video(s, 100)));
    const p = at(found, "pacing.cutsPerMin")!;
    expect([p.typical, p.range, p.seen, p.of, p.value]).toEqual([0, { min: 0, max: 0 }, 4, 4, { pacing: { cutsPerMin: { min: 0, max: 0 } } }]);
    expect(p.says).toBe("There are 0 to 0 cuts a minute in 4 of 4 videos.");
    // One shot has no spread of shot lengths.
    expect(at(found, "pacing.shotLengthCv")).toBeUndefined();
  });
});

describe("the pace by part", () => {
  it("a brand that opens fast and slows down is seen as that, not as one pace", () => {
    // 30 seconds: a cut every second for the first ten, then one in the middle, none at the end.
    const v = (): Row => ({ ...video(30, 2), measurements: measurementsFrom({ durationSec: 30, cutTimes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 15], pictureSec: 30, scanSec: 30, hasAudio: true, silenceShare: 0.1 }).measurements });
    const found = patternsOf([v(), v(), v(), v(), v()]);
    expect(at(found, "pacing.opening")!.typical).toBe(54);
    expect(at(found, "pacing.middle")!.typical).toBe(6);
    expect(at(found, "pacing.ending")!.typical).toBe(0);
    expect(at(found, "pacing.opening")!.says).toBe("The opening third has 40.5 to 67.5 cuts a minute in 5 of 5 videos.");
    expect(at(found, "pacing.ending")!.says).toBe("The last third has 0 to 0 cuts a minute in 5 of 5 videos.");
    expect(at(found, "pacing.opening")!.value).toEqual({ pacing: { opening: { cutsPerMin: { min: 40.5, max: 67.5 } } } });
  });
});

describe("recency is shown, not hidden in the count", () => {
  it("how many of the newest third agree is given beside the whole count", () => {
    // Nine videos, oldest first: six of 20 seconds, then the three newest of 60.
    const rows = [20, 20, 20, 20, 20, 20, 60, 60, 60].map((s) => video(s, 2));
    const p = at(patternsOf(rows), "pacing.durationSec")!;
    expect([p.seen, p.of, p.recent]).toEqual([6, 9, { seen: 0, of: 3 }]);
    const steady = at(patternsOf([20, 20, 20, 20, 20, 20].map((s) => video(s, 2))), "pacing.durationSec")!;
    expect(steady.recent).toEqual({ seen: 2, of: 2 });
  });

  it("the newest third is rounded up, and videos published at the same moment are ordered the same way every time", () => {
    // Seven dated videos, oldest first: the newest third is three (not two), and all three are of 60 seconds.
    const rows = [20, 20, 20, 20, 60, 60, 60].map((s) => video(s, 2));
    expect(at(patternsOf(rows), "pacing.durationSec")!.recent).toEqual({ seen: 0, of: 3 });
    // Six videos published at the same moment: which two count as newest does not depend on the order they come in.
    const same = "2026-11-01T00:00:00.000Z";
    const tied = [20, 20, 20, 20, 60, 60].map((s) => video(s, 2, { publishedAt: same }));
    const a = at(patternsOf(tied), "pacing.durationSec")!.recent;
    expect(at(patternsOf([...tied].reverse()), "pacing.durationSec")!.recent).toEqual(a);
    expect(a).toEqual({ seen: 2, of: 2 });
  });

  it("newest is by the moment a video was published, however its date is written", () => {
    // The same three moments, one of them written with another offset: 12:00+02:00 is 10:00Z, the oldest of the three.
    const rows = [video(20, 2, { publishedAt: "2026-11-01T11:00:00.000Z" }), video(60, 2, { publishedAt: "2026-11-01T12:00:00.000+02:00" }), video(20, 2, { publishedAt: "2026-11-01T10:30:00.000Z" })];
    // The newest third is one video: the one at 11:00Z, of 20 seconds, which agrees with the usual 20. Read as text,
    // "12:00+02:00" would come first, and that video is of 60 seconds.
    expect(at(patternsOf(rows), "pacing.durationSec")!.recent).toEqual({ seen: 1, of: 1 });
  });

  it("without dates nothing is said about recency", () => {
    const rows = [20, 20, 20, 20].map((s) => video(s, 2, { publishedAt: null }));
    expect(at(patternsOf(rows), "pacing.durationSec")!.recent).toBeNull();
    const two = [video(20, 2), video(20, 2), video(20, 2, { publishedAt: null }), video(20, 2, { publishedAt: null })];
    expect(at(patternsOf(two), "pacing.durationSec")!.recent).toBeNull();
  });
});

describe("what a pattern suggests fits the profile, and nothing is claimed beyond what was measured", () => {
  it("every suggested preference is a value the style schema accepts, at the path it names", () => {
    const rows = [...[2, 2, 2.2, 1.8, 2.4, 1.6, 2, 2].map((e) => looked({}, {}, 24, e)), video(24, 6)];
    const found = patternsOf(rows);
    expect(found.patterns.map((p) => p.path)).toEqual(MEASURES.map((m) => m.path));
    expect(MEASURES.map((m) => m.path.split(".")[0])).toEqual([...Array(8).fill("pacing"), "color", "color", "color", "color", "audio"]);
    for (const p of found.patterns.filter((x) => x.value)) {
      expect(styleSpec.safeParse(p.value).success, p.path).toBe(true);
      const [section, leaf] = p.path.split(".");
      expect(Object.keys(p.value as object), p.path).toEqual([section]);
      expect(Object.keys((p.value as Record<string, Record<string, unknown>>)[section]), p.path).toEqual([leaf]);
    }
    // Every measure of the picture and the sound suggests one here: eight videos that measure alike.
    for (const m of LOOK) expect(at(found, m.path)!.value, m.path).not.toBeNull();
    expect(found.notes).toEqual([PATTERN_NOTES.onlyPace]);
    // The note names what has patterns and what has none, and promises nothing that is not measured.
    expect(PATTERN_NOTES.onlyPace).toBe("Patterns are found in a video's length and pace, in how its picture measures (brightness, contrast, colour) and in how loud its sound is. Typography, captions, transitions, music, hooks and structure have none yet.");
  });

  it("a range the schema has no room for is still an observation and suggests no preference", () => {
    const p = at(patternsOf([7000, 7000, 7000].map((s) => video(s, 500))), "pacing.durationSec")!;
    expect([p.usual, p.seen, p.value]).toEqual([true, 3, null]);
  });

  it("every sentence is whole, in sentence case, with no dash standing in for a pause", () => {
    const all = [...patternsOf([8, 12, 20, 34, 55, 90].map((s) => video(s, 2))).patterns, ...patternsOf([20, 20, 20].map((s) => video(s, 2))).patterns];
    for (const p of all) {
      expect(p.says, p.path).toMatch(/^[A-Z].*\.$/);
      expect(p.says, p.path).not.toMatch(/—|–|undefined|NaN/);
    }
  });

  it("the same rows always give the same patterns, whatever order they come in", () => {
    const rows = [20, 25, 18, 60, 22, 19].map((s) => video(s, 2));
    const a = patternsOf(rows);
    const b = patternsOf([...rows].reverse());
    const flat = (x: typeof a) => x.patterns.map((p) => ({ ...p, agreeing: [...p.agreeing].sort(), differing: [...p.differing].sort() }));
    expect(flat(b)).toEqual(flat(a));
  });
});

describe("how the picture measures and how loud the sound is, across a brand's videos", () => {
  const some = (looks: Partial<Look>[]) => patternsOf(looks.map((l) => looked(l)));

  it("each is stated on its own scale, as a range a fixed distance either side of the middle, with what the numbers mean in the sentence", () => {
    const found = some([{}, {}, {}, {}, {}]);
    expect(LOOK.map((m) => [m.path, at(found, m.path)!.typical, at(found, m.path)!.range, at(found, m.path)!.says])).toEqual([
      ["color.pictureBrightness", 50, { min: 40, max: 60 }, "The picture's brightness is 40 to 60, where 0 is black and 100 is white, in 5 of 5 videos."],
      ["color.pictureContrast", 60, { min: 50, max: 70 }, "The picture's contrast is 50 to 70, where 0 is flat and 100 is the widest there is, in 5 of 5 videos."],
      ["color.pictureSaturation", 20, { min: 15, max: 25 }, "The strength of colour in the picture is 15 to 25, where 0 is grey and a pure red is about 72, in 5 of 5 videos."],
      ["color.pictureWarmth", 5, { min: 2, max: 8 }, "The picture's colour balance is 2 to 8, where below 0 leans blue and above 0 leans red and orange, in 5 of 5 videos."],
      ["audio.loudnessLufs", -14, { min: -16, max: -12 }, "The sound's loudness is -16 to -12 LUFS, the standard measure of loudness (nearer 0 is louder), in 5 of 5 videos."],
    ]);
    expect(PATTERN_RULE.near).toEqual({ brightness: 10, contrast: 10, saturation: 5, warmth: 3, loudness: 2 });
    // What each would become if the customer made it their style.
    expect(at(found, "color.pictureWarmth")!.value).toEqual({ color: { pictureWarmth: { min: 2, max: 8 } } });
    expect(at(found, "audio.loudnessLufs")!.value).toEqual({ audio: { loudnessLufs: { min: -16, max: -12 } } });
    // Nothing in any of them names a grade, a filter or a preset, or claims a top of the scale that no picture reaches:
    // the strength of colour has no "strongest colour" at 100 (a pure red measures 72, and the purest colours 58 to 84).
    for (const m of LOOK) expect(`${at(found, m.path)!.says} ${m.what}`).not.toMatch(/grade|filter|preset|strongest/i);
  });

  it("a video agrees when it is inside the stated range, ends included, and not a step outside it", () => {
    // Brightness: the middle is 50, so 40 to 60. 40 and 60 agree; 39 and 61 do not.
    const b = at(some([{ brightness: 0.5 }, { brightness: 0.5 }, { brightness: 0.5 }, { brightness: 0.4 }, { brightness: 0.6 }, { brightness: 0.39 }, { brightness: 0.61 }]), "color.pictureBrightness")!;
    expect([b.typical, b.range, b.seen, b.of, b.spread]).toEqual([50, { min: 40, max: 60 }, 5, 7, { min: 39, max: 61 }]);
    expect(b.says).toBe("The picture's brightness is 40 to 60, where 0 is black and 100 is white, in 5 of 7 videos.");
    // Loudness, below zero: the middle is -14, so -16 to -12.
    const l = at(some([{ lufs: -14 }, { lufs: -14 }, { lufs: -14 }, { lufs: -16 }, { lufs: -12 }, { lufs: -16.1 }, { lufs: -11.9 }]), "audio.loudnessLufs")!;
    expect([l.typical, l.range, l.seen, l.of]).toEqual([-14, { min: -16, max: -12 }, 5, 7]);
    // A quarter of the middle value is not the rule here: a strength of colour of 24 is inside 15 to 25 and 26 is outside it, 5 either side of 20.
    const far = at(some([{ saturation: 0.2 }, { saturation: 0.2 }, { saturation: 0.2 }, { saturation: 0.24 }, { saturation: 0.26 }]), "color.pictureSaturation")!;
    expect([far.range, far.seen, far.of]).toEqual([{ min: 15, max: 25 }, 4, 5]);
  });

  it("a colour balance below zero, at zero and either side of it is a value like any other", () => {
    const cool = at(some([{ warmth: -0.1 }, { warmth: -0.1 }, { warmth: -0.12 }, { warmth: -0.08 }]), "color.pictureWarmth")!;
    expect([cool.typical, cool.range, cool.seen, cool.usual, cool.value]).toEqual([-10, { min: -13, max: -7 }, 4, true, { color: { pictureWarmth: { min: -13, max: -7 } } }]);
    expect(cool.says).toBe("The picture's colour balance is -13 to -7, where below 0 leans blue and above 0 leans red and orange, in 4 of 4 videos.");
    const neutral = at(some([{ warmth: 0 }, { warmth: 0.01 }, { warmth: -0.01 }]), "color.pictureWarmth")!;
    expect([neutral.typical, neutral.range, neutral.seen]).toEqual([0, { min: -3, max: 3 }, 3]);
    // Grey videos: a strength of colour of nothing is a measurement, and a pattern.
    const grey = at(some([{ saturation: 0 }, { saturation: 0 }, { saturation: 0.01 }]), "color.pictureSaturation")!;
    expect([grey.typical, grey.range, grey.seen, grey.usual]).toEqual([0, { min: 0, max: 5 }, 3, true]);
  });

  it("a stated range never runs past the ends of its scale", () => {
    expect(at(some([{ brightness: 0.97 }, { brightness: 0.97 }, { brightness: 1 }]), "color.pictureBrightness")!.range).toEqual({ min: 87, max: 100 });
    expect(at(some([{ brightness: 0.02 }, { brightness: 0.02 }, { brightness: 0 }]), "color.pictureBrightness")!.range).toEqual({ min: 0, max: 12 });
    expect(at(some([{ warmth: -1 }, { warmth: -1 }, { warmth: -0.99 }]), "color.pictureWarmth")!.range).toEqual({ min: -100, max: -97 });
    expect(at(some([{ lufs: 4 }, { lufs: 4 }, { lufs: 5 }]), "audio.loudnessLufs")!.range).toEqual({ min: 2, max: 5 });
    const mid = some([{}, {}, {}]);
    for (const m of LOOK) expect(styleSpec.safeParse(at(mid, m.path)!.value).success, m.path).toBe(true);
  });

  it("videos that do not agree are not made to, and the sentence says how near counts as agreeing", () => {
    const p = at(some([{ brightness: 0.1 }, { brightness: 0.3 }, { brightness: 0.5 }, { brightness: 0.7 }, { brightness: 0.9 }]), "color.pictureBrightness")!;
    expect([p.usual, p.value, p.confidence]).toEqual([false, null, "low"]);
    expect(p.says).toBe("No usual value for the picture's brightness (0 is black, 100 is white): it ranges from 10 to 90 across 5 videos, and 1 is between 40 and 60, 10 either side of the middle.");
    const l = at(some([{ lufs: -30 }, { lufs: -20 }, { lufs: -14 }, { lufs: -9 }, { lufs: -5 }]), "audio.loudnessLufs")!;
    expect(l.says).toBe("No usual value for the sound's loudness in LUFS, the standard measure of loudness (nearer 0 is louder): it ranges from -30 to -5 across 5 videos, and 1 is between -16 and -12, 2 either side of the middle.");
    // The length and the pace still speak of a quarter.
    expect(at(patternsOf([8, 12, 20, 34, 55].map((x) => video(x, 2))), "pacing.durationSec")!.says).toMatch(/a quarter either side of the middle\.$/);
  });

  it("a video whose picture or sound was not measured is not counted for it, and counts for everything else", () => {
    const found = patternsOf([looked(), looked(), looked(), video(20, 2), video(20, 2)]);
    expect([at(found, "color.pictureBrightness")!.of, at(found, "audio.loudnessLufs")!.of, at(found, "pacing.durationSec")!.of]).toEqual([3, 3, 5]);
    // A video with a picture and no loudness.
    const quiet = looked();
    const { loudnessLufs: _l, truePeakDb: _p, ...noSound } = quiet.measurements; void _l; void _p;
    const mixed = patternsOf([looked(), looked(), { ...quiet, measurements: noSound }]);
    expect([at(mixed, "color.pictureBrightness")!.of, at(mixed, "audio.loudnessLufs")]).toEqual([3, undefined]);
    expect(mixed.notes).toContain(PATTERN_NOTES.tooFew("the sound's loudness in LUFS, the standard measure of loudness (nearer 0 is louder)", 2));
    // A reference the customer picked, or a video they took out, is no evidence of the brand's look either.
    const own = patternsOf([looked(), looked(), looked(), looked({ brightness: 0.9 }, { origin: "selected_reference" }), looked({ brightness: 0.9 }, { excludedAt: "2026-11-20T00:00:00.000Z" })]);
    expect([at(own, "color.pictureBrightness")!.of, at(own, "color.pictureBrightness")!.spread]).toEqual([3, { min: 50, max: 50 }]);
  });

  it("a share kept to two places is a whole number on the scale of 100, so a video at the end of the range agrees", () => {
    // 0.29 * 100 is 28.999999999999996 in a computer's arithmetic, a hair under the 29 the range starts at.
    expect(0.29 * 100).toBeLessThan(29);
    const b = at(some([{ brightness: 0.39 }, { brightness: 0.39 }, { brightness: 0.39 }, { brightness: 0.29 }, { brightness: 0.49 }]), "color.pictureBrightness")!;
    expect([b.typical, b.range, b.seen, b.of, b.spread]).toEqual([39, { min: 29, max: 49 }, 5, 5, { min: 29, max: 49 }]);
    const w = at(some([{ warmth: -0.26 }, { warmth: -0.26 }, { warmth: -0.26 }, { warmth: -0.29 }, { warmth: -0.23 }]), "color.pictureWarmth")!;
    expect([w.typical, w.range, w.seen, w.of]).toEqual([-26, { min: -29, max: -23 }, 5, 5]);
  });

  it("the scale each range is held inside is the style schema's own, end for end", () => {
    // The ends are written twice (the rule here, the schema in lib/editingKnowledge/style.ts). If they drift apart a
    // usual value near an end is refused by the schema and can no longer be answered, without a word.
    for (const m of LOOK) {
      const s = m.scale!;
      const ok = (r: { min: number; max: number }) => styleSpec.safeParse(m.value(r)).success;
      expect([ok({ min: s.min, max: s.min }), ok({ min: s.max, max: s.max }), ok({ min: s.min, max: s.max })], m.path).toEqual([true, true, true]);
      expect([ok({ min: s.min - 0.1, max: s.min }), ok({ min: s.max, max: s.max + 0.1 })], m.path).toEqual([false, false]);
    }
    // And a brand at the very end of a scale has a value it can be asked about.
    const quiet = at(some([{ lufs: -69 }, { lufs: -69 }, { lufs: -69.5 }]), "audio.loudnessLufs")!;
    expect([quiet.range, quiet.usual, quiet.value]).toEqual([{ min: -70, max: -67 }, true, { audio: { loudnessLufs: { min: -70, max: -67 } } }]);
    const cool = at(some([{ warmth: -1 }, { warmth: -1 }, { warmth: -0.99 }]), "color.pictureWarmth")!;
    expect(cool.value).toEqual({ color: { pictureWarmth: { min: -100, max: -97 } } });
  });

  it("the same rows always give the same look and loudness, whatever order they come in", () => {
    const rows = [looked({ brightness: 0.3, lufs: -20 }), looked({ brightness: 0.5 }), looked({ brightness: 0.55, warmth: -0.02 }), looked({ saturation: 0.4 }), looked()];
    const sorted = (f: ReturnType<typeof patternsOf>) => f.patterns.map((p) => ({ ...p, agreeing: [...p.agreeing].sort(), differing: [...p.differing].sort() }));
    expect(sorted(patternsOf([...rows].reverse()))).toEqual(sorted(patternsOf(rows)));
  });
});

void (null as unknown as DnaVideo);
