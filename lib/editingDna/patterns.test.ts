import { describe, expect, it } from "vitest";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { MEASURES, PATTERN_NOTES, PATTERN_RULE, measuredVideos, patternsOf, type ObservedPattern } from "./patterns";
import type { DnaVideo, Measurements } from "./types";

type Row = Parameters<typeof patternsOf>[0][number];
let n = 0;
const DAY = 86_400_000;
/** A video of the brand's own, read, `secs` long with a cut every `every` seconds. Synthetic ("TEST"). */
const video = (secs: number, every: number, over: Partial<Row> = {}): Row => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => (i + 1) * every);
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const measurements: Measurements = { durationSec: secs, cutTimes, cuts: cutTimes.length, avgShotSec: Math.round((secs / (cutTimes.length + 1)) * 100) / 100, openingShotSec: cutTimes[0] ?? secs };
  return { id, origin: "connected", fingerprint: `TEST${String(n).padStart(60, "0")}`, excludedAt: null, createdAt: new Date(Date.UTC(2026, 10, 1) + n * 1000).toISOString(), analysisStatus: "completed", measurements, publishedAt: new Date(Date.UTC(2026, 9, 1) + n * DAY).toISOString(), ...over };
};
const at = (found: { patterns: ObservedPattern[] }, path: string) => found.patterns.find((p) => p.path === path);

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
      video(20, 2, { origin: "own_upload", analysisStatus: "partial" }),
    ];
    expect(measuredVideos(rows).map((v) => v.id)).toEqual([own.id, rows[6].id]);
    expect(patternsOf(rows).videos).toBe(2);
  });

  it("excluding one post of a file takes the file out, whichever post it was read under", () => {
    const a = video(20, 2);
    const b = { ...video(20, 2), fingerprint: a.fingerprint, excludedAt: "2026-12-01T00:00:00.000Z" };
    expect(measuredVideos([a, b])).toEqual([]);
  });

  it("a file read under its later post is one video, with that reading's measurements", () => {
    const first = video(20, 2, { analysisStatus: "pending", measurements: {} });
    const later = { ...video(30, 3), fingerprint: first.fingerprint };
    const got = measuredVideos([first, later]);
    expect(got.map((v) => [v.id, v.measurements.durationSec])).toEqual([[first.id, 30]]);
  });
});

describe("a pattern needs more than one observation", () => {
  it("no video read: nothing is found, and it says so", () => {
    expect(patternsOf([])).toEqual({ videos: 0, patterns: [], notes: [PATTERN_NOTES.noVideos, PATTERN_NOTES.onlyPace] });
    expect(patternsOf([video(20, 2, { analysisStatus: "pending", measurements: {} })]).patterns).toEqual([]);
  });

  it("one or two videos make no pattern for any measure, and each measure says why", () => {
    for (const count of [1, 2]) {
      const found = patternsOf(Array.from({ length: count }, () => video(20, 2)));
      expect(found.videos).toBe(count);
      expect(found.patterns).toEqual([]);
      expect(found.notes).toHaveLength(MEASURES.length + 1);
      expect(found.notes[0]).toBe(count === 1 ? "Only 1 video has a measured value for the length in seconds, so no pattern is stated for it." : "Only 2 videos have a measured value for the length in seconds, so no pattern is stated for it.");
    }
    expect(PATTERN_RULE.minVideos).toBe(3);
    expect(patternsOf(Array.from({ length: 3 }, () => video(20, 2))).patterns).toHaveLength(MEASURES.length);
  });

  it("a measure only some videos have is counted over those that have it", () => {
    // Three whole readings, two with only a length (the picture was not scanned).
    const rows = [video(20, 2), video(21, 2), video(19, 2), video(20, 2, { measurements: { durationSec: 20 } }), video(20, 2, { measurements: { durationSec: 20 } })];
    const found = patternsOf(rows);
    expect([at(found, "pacing.durationSec")!.of, at(found, "pacing.cutsPerMin")!.of]).toEqual([5, 3]);
  });

  it("a scan that stopped part way is no evidence of the pace of the whole video", () => {
    const partScan = (secs: number) => { const v = video(secs, 2); return { ...v, measurements: { ...v.measurements, cutScanSec: 10 } }; };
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

  it("videos that do not agree are not made to: no usual value, no suggested preference, and the lowest and highest are given", () => {
    const found = patternsOf([8, 12, 20, 34, 55, 90].map((s) => video(s, 2)));
    const p = at(found, "pacing.durationSec")!;
    expect([p.usual, p.value, p.confidence]).toEqual([false, null, "low"]);
    // The middle of 20 and 34 is 27; a quarter either way is 20.25 to 33.75, and no video is in it.
    expect([p.seen, p.of, p.spread, p.range]).toEqual([0, 6, { min: 8, max: 90 }, { min: 20.25, max: 33.75 }]);
    expect(p.says).toBe("No usual value for the length in seconds: it ranges from 8 to 90 across 6 videos, and 0 are within a quarter of the middle value (27).");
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
    const v = (): Row => { const b = video(30, 2); const cutTimes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 15]; return { ...b, measurements: { durationSec: 30, cutTimes, cuts: cutTimes.length, avgShotSec: 2.73, openingShotSec: 1 } }; };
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

  it("without dates nothing is said about recency", () => {
    const rows = [20, 20, 20, 20].map((s) => video(s, 2, { publishedAt: null }));
    expect(at(patternsOf(rows), "pacing.durationSec")!.recent).toBeNull();
    const two = [video(20, 2), video(20, 2), video(20, 2, { publishedAt: null }), video(20, 2, { publishedAt: null })];
    expect(at(patternsOf(two), "pacing.durationSec")!.recent).toBeNull();
  });
});

describe("what a pattern suggests fits the profile, and nothing is claimed beyond pace", () => {
  it("every suggested preference is a value the style schema accepts, at the path it names", () => {
    const rows = [...[2, 2, 2.2, 1.8, 2.4, 1.6, 2, 2].map((e) => video(24, e)), video(24, 6)];
    const found = patternsOf(rows);
    expect(found.patterns.map((p) => p.path)).toEqual(MEASURES.map((m) => m.path));
    for (const p of found.patterns.filter((x) => x.value)) {
      expect(styleSpec.safeParse(p.value).success, p.path).toBe(true);
      const [section, leaf] = p.path.split(".");
      expect(Object.keys((p.value as Record<string, Record<string, unknown>>)[section]), p.path).toEqual([leaf]);
    }
    expect(found.patterns.every((p) => p.path.startsWith("pacing."))).toBe(true);
    expect(found.notes).toEqual([PATTERN_NOTES.onlyPace]);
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

void (null as unknown as DnaVideo);
