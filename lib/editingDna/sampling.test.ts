import { describe, expect, it } from "vitest";
import { DEFAULT_SAMPLING, SKIP, performanceOf, sampleVideos, samplingRecordOf, type SampleCandidate } from "./sampling";
import { samplingRecord } from "./types";

const day = (n: number) => new Date(Date.UTC(2026, 10, 1) - n * 86_400_000).toISOString();
const c = (i: number, over: Partial<SampleCandidate> = {}): SampleCandidate => ({
  ref: `TEST-${String(i).padStart(3, "0")}`, origin: "connected", platform: "instagram", publishedAt: day(i), hasFile: true,
  metric: 1000, format: null, favorite: false, excluded: false, collab: false, ...over,
});
/** 40 videos, newest first by index: most around 1,000 views, five far above, five far below. */
const account = (): SampleCandidate[] => Array.from({ length: 40 }, (_, i) =>
  c(i, { metric: i % 8 === 3 ? 9000 + i : i % 8 === 5 ? 100 + i : 900 + i * 5 }));
const refs = (s: { chosen: { ref: string }[] }) => s.chosen.map((x) => x.ref);
const withReason = (s: ReturnType<typeof sampleVideos>, r: string) => s.chosen.filter((x) => (x.reasons as string[]).includes(r));

describe("a representative sample", () => {
  it("takes about fifteen, never more than twenty, and says how many it considered", () => {
    const s = sampleVideos(account());
    expect(s.chosen).toHaveLength(15);
    expect(s.considered).toBe(40);
    expect(sampleVideos(account(), { target: 500 }).chosen).toHaveLength(20);
    expect(sampleVideos(account(), { target: 500, ceiling: 500 }).chosen).toHaveLength(40);
    expect(s.strategy).toBe("mixed-v1");
  });

  it("is not the most viewed: videos that did well never fill more than a third", () => {
    const s = sampleVideos(account());
    const onlyHigh = s.chosen.filter((x) => x.reasons.length === 1 && x.reasons[0] === "high_performing");
    expect(onlyHigh.length).toBeLessThanOrEqual(Math.floor(15 * DEFAULT_SAMPLING.highShareMax));
    // The five outperformers exist, and typical and recent videos outnumber them in the sample.
    expect(withReason(s, "typical").length).toBeGreaterThanOrEqual(5);
    expect(withReason(s, "recent").length).toBeGreaterThanOrEqual(5);
    expect(s.chosen.filter((x) => x.performance === "outperformer").length).toBeLessThan(s.chosen.filter((x) => x.performance !== "outperformer").length);
  });

  it("an account whose every video did well is still sampled by recency, not left empty", () => {
    const flat = Array.from({ length: 12 }, (_, i) => c(i, { metric: 5000 }));
    const s = sampleVideos(flat);
    expect(s.chosen).toHaveLength(12);
    expect(s.chosen.every((x) => x.performance === "typical")).toBe(true);
  });

  it("gives every choice its reasons and every video left out a reason", () => {
    const all = account();
    const s = sampleVideos(all);
    expect(s.chosen.every((x) => x.reasons.length >= 1)).toBe(true);
    expect(s.chosen.length + s.skipped.length).toBe(all.length);
    expect(s.skipped.every((x) => x.reason === SKIP.notNeeded)).toBe(true);
  });

  it("is the same sample whatever order the videos arrive in", () => {
    const a = sampleVideos(account());
    const b = sampleVideos([...account()].reverse());
    const shuffled = account().sort((x, y) => (x.ref.slice(-1) + x.ref < y.ref.slice(-1) + y.ref ? -1 : 1));
    expect(b).toEqual(a);
    expect(sampleVideos(shuffled)).toEqual(a);
  });

  it("counts a video offered twice once", () => {
    const s = sampleVideos([...account(), ...account().slice(0, 5)]);
    expect(s.considered).toBe(40);
    expect(new Set(refs(s)).size).toBe(s.chosen.length);
  });
});

describe("the customer's say", () => {
  it("a favourite is always in, even an old one that did poorly, and says so first", () => {
    const all = account();
    all[37] = { ...all[37], favorite: true, metric: 3 };
    const s = sampleVideos(all);
    const fav = s.chosen.find((x) => x.ref === all[37].ref);
    expect(fav?.reasons[0]).toBe("customer_favorite");
    expect(fav?.performance).toBe("underperformer");
  });

  it("a video the customer excluded is never studied, favourite or not", () => {
    const all = account();
    all[0] = { ...all[0], excluded: true, favorite: true };
    const s = sampleVideos(all);
    expect(refs(s)).not.toContain(all[0].ref);
    expect(s.skipped.find((x) => x.ref === all[0].ref)?.reason).toBe(SKIP.excluded);
  });

  it("a collaborator's post is left out: it is not this brand's editing", () => {
    const all = account();
    all[1] = { ...all[1], collab: true, metric: 500_000 };
    const s = sampleVideos(all);
    expect(refs(s)).not.toContain(all[1].ref);
    expect(s.skipped.find((x) => x.ref === all[1].ref)?.reason).toBe(SKIP.collab);
    // And its numbers do not move the brand's usual.
    expect(s.baseline!.median).toBeLessThan(2000);
  });
});

describe("kinds of video", () => {
  it("includes at least one of every kind the brand makes when there is room", () => {
    const all = account().map((v, i) => ({ ...v, format: i < 30 ? "TEST talking" : i < 38 ? "TEST making of" : "TEST offer" }));
    const s = sampleVideos(all);
    const kinds = new Set(s.chosen.map((x) => all.find((v) => v.ref === x.ref)!.format));
    expect(kinds).toEqual(new Set(["TEST talking", "TEST making of", "TEST offer"]));
    expect(withReason(s, "format_variety").length).toBeGreaterThanOrEqual(3);
  });

  it("names no kind when none is known: a format is never invented", () => {
    const s = sampleVideos(account());
    expect(withReason(s, "format_variety")).toHaveLength(0);
  });
});

describe("what SOCIA can watch", () => {
  it("studies the videos it can watch and says, for each one it cannot, that only its published details are known", () => {
    const all = account().map((v, i) => (i % 2 ? { ...v, hasFile: false, platform: "youtube" as const } : v));
    const s = sampleVideos(all);
    expect(s.access).toBe("audiovisual");
    expect(s.chosen.every((x) => x.hasFile)).toBe(true);
    expect(s.skipped.filter((x) => x.reason === SKIP.noFile)).toHaveLength(20);
  });

  it("with no file at all the sample is the published details only, and says what cannot be determined", () => {
    const all = account().map((v) => ({ ...v, hasFile: false, platform: "tiktok" as const }));
    const s = sampleVideos(all);
    expect(s.access).toBe("metadata_only");
    expect(s.chosen).toHaveLength(15);
    expect(s.chosen.every((x) => !x.hasFile)).toBe(true);
    expect(s.notes.join(" ")).toMatch(/Editing pace, typography, captions, transitions, camera movement and music cannot be determined/);
  });

  it("with nothing to study it says so and chooses nothing", () => {
    expect(sampleVideos([])).toMatchObject({ access: "none", chosen: [], considered: 0 });
    expect(sampleVideos([]).notes.join(" ")).toMatch(/no videos to study yet/);
    const gone = sampleVideos([c(1, { excluded: true }), c(2, { collab: true })]);
    expect(gone.chosen).toEqual([]);
    expect(gone.notes.join(" ")).toMatch(/No video is left to study/);
  });
});

describe("thin evidence is said to be thin", () => {
  it("fewer than ten videos is called a first read, not an established style", () => {
    const s = sampleVideos(account().slice(0, 6));
    expect(s.chosen).toHaveLength(6);
    expect(s.notes.join(" ")).toMatch(/Only 6 videos could be studied.*first read/);
  });

  it("with fewer than five numbers nothing is called better or worse than usual", () => {
    const s = sampleVideos([c(1), c(2), c(3, { metric: 90_000 }), c(4, { metric: null })]);
    expect(s.baseline).toBeNull();
    expect(s.chosen.every((x) => x.performance === "unknown")).toBe(true);
    expect(withReason(s, "high_performing")).toHaveLength(0);
    expect(s.notes.join(" ")).toMatch(/none is called better or worse than usual/);
  });

  it("a video with no number is unknown, never zero", () => {
    expect(performanceOf(null, { median: 1000 })).toBe("unknown");
    expect(performanceOf(0, { median: 1000 })).toBe("underperformer");
    expect(performanceOf(1500, { median: 1000 })).toBe("outperformer");
    expect(performanceOf(1499, { median: 1000 })).toBe("typical");
    expect(performanceOf(500, { median: 1000 })).toBe("underperformer");
    expect(performanceOf(1200, null)).toBe("unknown");
  });
});

describe("the record kept on the profile", () => {
  it("fits the profile's own shape, with its reasons", () => {
    const s = sampleVideos(account());
    const r = samplingRecordOf(s);
    expect(samplingRecord.safeParse(r).success).toBe(true);
    expect(r.considered).toBe(40);
    expect(r.chosen).toHaveLength(15);
    expect(r.chosen!.every((x) => x.reasons.length >= 1)).toBe(true);
  });

  it("stays inside the record's limits for a very large account", () => {
    const big = Array.from({ length: 600 }, (_, i) => c(i));
    const r = samplingRecordOf(sampleVideos(big));
    expect(samplingRecord.safeParse(r).success).toBe(true);
    expect(r.skipped!.length).toBeLessThanOrEqual(200);
    expect(r.skippedTotal).toBe(600 - 15);
  });
});
