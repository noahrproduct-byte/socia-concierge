import { describe, expect, it } from "vitest";
import { DEFAULT_SAMPLING, SKIP, groupOf, performanceOf, sampleVideos, samplingRecordOf, type SampleCandidate } from "./sampling";
import { samplingRecord } from "./types";

const day = (n: number) => new Date(Date.UTC(2026, 10, 1) - n * 86_400_000).toISOString();
const c = (i: number, over: Partial<SampleCandidate> = {}): SampleCandidate => ({
  ref: `TEST-${String(i).padStart(3, "0")}`, origin: "connected", platform: "instagram", publishedAt: day(i), hasFile: true,
  metric: 1000, metricKind: "views", format: null, favorite: false, excluded: false, collab: false, ...over,
});
/** 40 videos, newest first by index: most around 1,000 views, five far above, five far below. */
const account = (): SampleCandidate[] => Array.from({ length: 40 }, (_, i) =>
  c(i, { metric: i % 8 === 3 ? 9000 + i : i % 8 === 5 ? 100 + i : 900 + i * 5 }));
/** 30 videos with no middle: every other one did very well, the rest very poorly. Nothing is "about as usual". */
const twoPeaks = (): SampleCandidate[] => Array.from({ length: 30 }, (_, i) => c(i, { metric: i % 2 ? 10_000 : 10 }));
const refs = (s: { chosen: { ref: string }[] }) => s.chosen.map((x) => x.ref);
const withReason = (s: ReturnType<typeof sampleVideos>, r: string) => s.chosen.filter((x) => (x.reasons as string[]).includes(r));
const onlyFor = (s: ReturnType<typeof sampleVideos>, r: string) => s.chosen.filter((x) => x.reasons.length === 1 && x.reasons[0] === r);
/** A fixed shuffle: the same permutation every run. */
const shuffled = <T,>(xs: T[], seed: number): T[] => {
  const out = [...xs];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

describe("a representative sample", () => {
  it("takes about fifteen, never more than twenty, and says how many it considered", () => {
    const s = sampleVideos(account());
    expect(s.chosen).toHaveLength(15);
    expect(s.considered).toBe(40);
    expect(sampleVideos(account(), { target: 500 }).chosen).toHaveLength(20);
    expect(sampleVideos(account(), { target: 500, ceiling: 500 }).chosen).toHaveLength(40);
    expect(s.strategy).toBe("mixed-v2");
  });

  it("a setting that is not a number falls back to the default and never switches a limit off", () => {
    expect(sampleVideos(account(), { target: Number.NaN }).chosen).toHaveLength(15);
    expect(sampleVideos(account(), { target: 500, ceiling: Number.NaN }).chosen).toHaveLength(20);
    expect(sampleVideos(account(), { target: Number.POSITIVE_INFINITY }).chosen).toHaveLength(15);
    expect(sampleVideos(twoPeaks(), { highShareMax: Number.NaN })).toEqual(sampleVideos(twoPeaks()));
    expect(withReason(sampleVideos(twoPeaks(), { highShareMax: Number.NaN }), "high_performing")).toHaveLength(5);
  });

  it("gives every choice its reasons and every video left out a reason", () => {
    const all = account();
    const s = sampleVideos(all);
    expect(s.chosen.every((x) => x.reasons.length >= 1)).toBe(true);
    expect(s.chosen.length + s.skipped.length).toBe(all.length);
    expect(s.skipped.every((x) => x.reason === SKIP.notNeeded)).toBe(true);
  });
});

const outperformers = (s: ReturnType<typeof sampleVideos>) => s.chosen.filter((x) => x.performance === "outperformer");

describe("videos that did well are at most a third of the sample", () => {
  it("on an account with no middle: five of fifteen did well, whatever they are in the sample for", () => {
    // Half of this account's videos did far better than its usual. Without the limit they would fill the recent third and every place left open.
    const s = sampleVideos(twoPeaks());
    expect(s.chosen).toHaveLength(15);
    expect(withReason(s, "typical")).toHaveLength(0);
    expect(outperformers(s).map((x) => x.ref)).toEqual(["TEST-001", "TEST-003", "TEST-005", "TEST-007", "TEST-009"]);
    expect(outperformers(s)).toHaveLength(Math.floor(15 * DEFAULT_SAMPLING.highShareMax));
    expect(withReason(s, "high_performing").map((x) => x.ref)).toEqual(["TEST-001", "TEST-003", "TEST-005", "TEST-007", "TEST-009"]);
    // The other ten places went to the most recent videos that did not do well, and say "recent".
    expect(onlyFor(s, "recent").map((x) => x.ref)).toEqual(["TEST-000", "TEST-002", "TEST-004", "TEST-006", "TEST-008", "TEST-010", "TEST-012", "TEST-014", "TEST-016", "TEST-018"]);
    expect(s.notes.join(" ")).not.toMatch(/more than the usual limit/);
  });

  it("on a growing account, where every recent video beats the account's usual, recent does not mean all of them", () => {
    // The newer twenty are around 1,000 views, the older twenty around 100: every recent video is an outperformer.
    const growing = Array.from({ length: 40 }, (_, i) => c(i, { metric: i < 20 ? 1000 + i : 100 + i }));
    const s = sampleVideos(growing);
    expect(s.chosen).toHaveLength(15);
    expect(outperformers(s).map((x) => x.ref)).toEqual(["TEST-000", "TEST-001", "TEST-002", "TEST-003", "TEST-004"]);
    // The rest are the most recent of the older, ordinary videos.
    expect(s.chosen.slice(5).map((x) => x.ref)).toEqual(Array.from({ length: 10 }, (_, i) => `TEST-0${20 + i}`));
    expect(s.skipped.filter((x) => Number(x.ref.slice(5)) < 20)).toHaveLength(15);
  });

  it("holds for every size of sample and every share asked for, while there is anything else to study", () => {
    for (const target of [1, 2, 3, 4, 7, 10, 15, 20]) {
      for (const share of [0, 0.2, 1 / 3, 0.5, 1]) {
        const s = sampleVideos(twoPeaks(), { target, highShareMax: share });
        const cap = Math.floor(target * share);
        expect(s.chosen, `${target} at ${share}`).toHaveLength(target);
        // Fifteen of the thirty did not do well, so only a sample larger than fifteen plus the limit has to go past it.
        expect(outperformers(s).length, `${target} at ${share}`).toBeLessThanOrEqual(Math.max(cap, target - 15));
        if (target - 15 > cap) expect(outperformers(s).length, `${target} at ${share}`).toBe(target - 15);
        expect(withReason(s, "high_performing").length, `${target} at ${share}`).toBeLessThanOrEqual(cap);
        expect(/more than the usual limit/.test(s.notes.join(" ")), `${target} at ${share}`).toBe(target - 15 > cap);
      }
    }
    // A share above the whole is the whole, and one below nothing is nothing.
    expect(sampleVideos(twoPeaks(), { highShareMax: 7 })).toEqual(sampleVideos(twoPeaks(), { highShareMax: 1 }));
    expect(sampleVideos(twoPeaks(), { highShareMax: -3 })).toEqual(sampleVideos(twoPeaks(), { highShareMax: 0 }));
    expect(outperformers(sampleVideos(twoPeaks(), { highShareMax: 0 }))).toHaveLength(0);
  });

  it("a small account is studied whole rather than left short, and the sample says it went past the limit", () => {
    const small = twoPeaks().slice(0, 12);
    const s = sampleVideos(small);
    expect(s.chosen).toHaveLength(12);
    expect(outperformers(s)).toHaveLength(6);
    // Only the limit's worth are there for doing well; the others came in last, as recent.
    expect(withReason(s, "high_performing")).toHaveLength(4);
    expect(s.notes.join(" ")).toMatch(/6 of the 12 videos in this sample did better than usual, more than the usual limit of 4, because there was no other video left to study\./);
  });

  it("when both a small account and favourites take the sample past the limit, the note names both", () => {
    const small = twoPeaks().slice(0, 12).map((v, i) => (i === 1 ? { ...v, favorite: true } : v));
    expect(sampleVideos(small).notes.join(" ")).toMatch(/6 of the 12 videos in this sample did better than usual, more than the usual limit of 4, because there was no other video left to study or the customer marked them as favourites\./);
    // With no favourite among those that did well, favourites are not named.
    const plain = twoPeaks().slice(0, 12).map((v, i) => (i === 0 ? { ...v, favorite: true } : v));
    expect(sampleVideos(plain).notes.join(" ")).toMatch(/because there was no other video left to study\./);
  });

  it("the customer's favourites are taken whatever they did, count towards the limit, and the sample says when they pass it", () => {
    const all = twoPeaks().map((v, i) => (i % 2 && i < 16 ? { ...v, favorite: true } : v));
    const s = sampleVideos(all);
    // Eight favourites that did well: all in. No other video that did well comes in after them.
    expect(outperformers(s).map((x) => x.ref)).toEqual(["TEST-001", "TEST-003", "TEST-005", "TEST-007", "TEST-009", "TEST-011", "TEST-013", "TEST-015"]);
    expect(outperformers(s).every((x) => x.reasons[0] === "customer_favorite")).toBe(true);
    // "Doing well" is still named as a reason on no more than the limit: the five furthest above usual.
    expect(withReason(s, "high_performing")).toHaveLength(5);
    expect(s.chosen).toHaveLength(15);
    expect(s.notes.join(" ")).toMatch(/8 of the 15 videos in this sample did better than usual, more than the usual limit of 5, because the customer marked them as favourites\./);
  });

  it("an ordinary account keeps recent and usual videos ahead of its best ones", () => {
    const s = sampleVideos(account());
    expect(outperformers(s)).toHaveLength(5);
    expect(withReason(s, "typical").length).toBeGreaterThanOrEqual(5);
    expect(withReason(s, "recent").length).toBeGreaterThanOrEqual(5);
    expect(s.chosen.filter((x) => x.performance === "outperformer").length).toBeLessThan(s.chosen.filter((x) => x.performance !== "outperformer").length);
  });

  it("an account whose every video did the same is sampled by recency, not left empty", () => {
    const flat = Array.from({ length: 12 }, (_, i) => c(i, { metric: 5000 }));
    const s = sampleVideos(flat);
    expect(s.chosen).toHaveLength(12);
    expect(s.chosen.every((x) => x.performance === "typical")).toBe(true);
  });
});

describe("the same videos give the same sample", () => {
  it("whatever order they arrive in, including videos with the same date, no date and the same numbers", () => {
    const tied = [
      ...account(),
      ...Array.from({ length: 6 }, (_, i) => c(100 + i, { publishedAt: day(3), metric: 1000 })),
      ...Array.from({ length: 6 }, (_, i) => c(200 + i, { publishedAt: null, metric: 9999, format: i % 2 ? "TEST a" : "TEST b" })),
      ...Array.from({ length: 4 }, (_, i) => c(300 + i, { publishedAt: day(1), metric: null, metricKind: null, favorite: i < 2 })),
    ];
    const first = sampleVideos(tied);
    expect(sampleVideos([...tied].reverse())).toEqual(first);
    for (const seed of [1, 7, 42, 2026, 99991]) expect(sampleVideos(shuffled(tied, seed)), `shuffle ${seed}`).toEqual(first);
  });

  it("a video offered twice is one video, and a mark on either copy counts, whichever copy comes first", () => {
    const y = c(2);
    const copies = (over: Partial<SampleCandidate>) => [c(1, over), c(1)];
    for (const [over, check] of [
      [{ excluded: true }, (s: ReturnType<typeof sampleVideos>) => { expect(refs(s)).toEqual([y.ref]); expect(s.skipped).toEqual([{ ref: "TEST-001", reason: SKIP.excluded }]); }],
      [{ collab: true }, (s: ReturnType<typeof sampleVideos>) => { expect(refs(s)).toEqual([y.ref]); expect(s.skipped).toEqual([{ ref: "TEST-001", reason: SKIP.collab }]); }],
      [{ favorite: true }, (s: ReturnType<typeof sampleVideos>) => expect(s.chosen.find((x) => x.ref === "TEST-001")?.reasons[0]).toBe("customer_favorite")],
    ] as const) {
      const [a, b] = copies(over);
      const one = sampleVideos([a, b, y]);
      const other = sampleVideos([y, b, a]);
      expect(one).toEqual(other);
      expect(one.considered).toBe(2);
      check(one);
    }
    // A copy that knows the file, the date, the number or the kind fills in one that does not.
    const merged = sampleVideos([c(1, { hasFile: false, publishedAt: null, metric: null, metricKind: null }), c(1, { format: "TEST a" }), y]);
    expect(merged).toEqual(sampleVideos([y, c(1, { format: "TEST a" }), c(1, { hasFile: false, publishedAt: null, metric: null, metricKind: null })]));
    expect(merged.chosen.find((x) => x.ref === "TEST-001")?.hasFile).toBe(true);
    expect(new Set(refs(sampleVideos([...account(), ...account().slice(0, 5)]))).size).toBe(15);
    // Copies that disagree about the date, the number and the kind still give one answer, whichever comes first.
    const one = c(1, { publishedAt: day(30), metric: 5, format: "TEST a" });
    const two = c(1, { publishedAt: day(0), metric: 90_000, format: "TEST b" });
    const rest = account().slice(2).map((v, i) => ({ ...v, format: i % 2 ? "TEST a" : "TEST c" }));
    const ab = sampleVideos([one, two, ...rest]);
    expect(sampleVideos([two, one, ...rest])).toEqual(ab);
    expect(sampleVideos([...rest, two, one])).toEqual(ab);
    expect(sampleVideos(shuffled([one, two, ...rest], 5))).toEqual(ab);
    expect(ab.considered).toBe(39);
    expect(ab.chosen.length + ab.skipped.length).toBe(39);
  });
});

describe("the customer's say", () => {
  it("a favourite SOCIA can read is taken first, even an old one that did poorly", () => {
    const all = account();
    all[37] = { ...all[37], favorite: true, metric: 3 };
    const s = sampleVideos(all);
    const fav = s.chosen.find((x) => x.ref === all[37].ref);
    expect(fav?.reasons[0]).toBe("customer_favorite");
    expect(fav?.performance).toBe("underperformer");
  });

  it("a favourite SOCIA cannot read is left out with that reason, not as not needed", () => {
    const all = account();
    all[4] = { ...all[4], favorite: true, hasFile: false };
    const s = sampleVideos(all);
    expect(refs(s)).not.toContain(all[4].ref);
    expect(s.skipped.find((x) => x.ref === all[4].ref)?.reason).toBe(SKIP.favoriteNoFile);
  });

  it("more favourites than one study holds: the newest are taken, and each one left out says why", () => {
    const all = account().map((v, i) => (i < 25 ? { ...v, favorite: true } : v));
    const s = sampleVideos(all);
    expect(refs(s)).toEqual(all.slice(0, 15).map((v) => v.ref));
    expect(s.chosen.every((x) => x.reasons[0] === "customer_favorite")).toBe(true);
    const left = s.skipped.filter((x) => x.reason === SKIP.favoriteOverLimit(15));
    expect(left.map((x) => x.ref)).toEqual(all.slice(15, 25).map((v) => v.ref));
    expect(s.skipped.filter((x) => x.reason === SKIP.notNeeded)).toHaveLength(15);
    expect(s.notes.join(" ")).toMatch(/10 favourites were left out because one study holds 15 videos/);
  });

  it("a video the customer excluded is never studied, favourite or not", () => {
    const all = account();
    all[0] = { ...all[0], excluded: true, favorite: true };
    const s = sampleVideos(all);
    expect(refs(s)).not.toContain(all[0].ref);
    expect(s.skipped.find((x) => x.ref === all[0].ref)?.reason).toBe(SKIP.excluded);
  });

  it("a collaborator's post is left out, and its numbers do not move the brand's usual", () => {
    const all = account();
    all[1] = { ...all[1], collab: true, metric: 500_000 };
    const s = sampleVideos(all);
    expect(refs(s)).not.toContain(all[1].ref);
    expect(s.skipped.find((x) => x.ref === all[1].ref)?.reason).toBe(SKIP.collab);
    expect(s.baselines["instagram:views"].sample).toBe(39);
    expect(s.baselines["instagram:views"].median).toBeLessThan(2000);
  });
});

describe("kinds of video", () => {
  it("takes one of each kind while there is room, however rare or old the kind", () => {
    // Six kinds; the sixth has one old video with a low number.
    const all = account().map((v, i) => ({ ...v, format: i === 39 ? "TEST f" : `TEST ${"abcde"[i % 5]}` }));
    all[39] = { ...all[39], metric: 5 };
    const s = sampleVideos(all);
    const kinds = new Set(s.chosen.map((x) => all.find((v) => v.ref === x.ref)!.format));
    expect(kinds).toEqual(new Set(["TEST a", "TEST b", "TEST c", "TEST d", "TEST e", "TEST f"]));
    expect(s.chosen.find((x) => x.ref === all[39].ref)?.reasons).toEqual(["format_variety"]);
    expect(withReason(s, "format_variety")).toHaveLength(6);
    expect(s.notes.join(" ")).not.toMatch(/Not every kind/);
  });

  it("with more kinds than places, says which kinds are not in the sample", () => {
    const all = Array.from({ length: 40 }, (_, i) => c(i, { format: `TEST kind ${String(i % 20).padStart(2, "0")}` }));
    const s = sampleVideos(all);
    expect(s.chosen).toHaveLength(15);
    expect(withReason(s, "format_variety")).toHaveLength(15);
    expect(s.notes.join(" ")).toMatch(/Not every kind of video is in this sample: 5 kinds are left out \(TEST kind 15, TEST kind 16, TEST kind 17, TEST kind 18, TEST kind 19\)/);
    // Equally common kinds are taken in name order, so which ones miss out does not depend on the order the videos arrive in.
    for (const seed of [3, 11, 404]) expect(sampleVideos(shuffled(all, seed)), `shuffle ${seed}`).toEqual(s);
    expect(sampleVideos([...all].reverse())).toEqual(s);
  });

  it("favourites come before kinds: a kind that did not fit after them is named", () => {
    const all = account().map((v, i) => ({ ...v, favorite: i < 15, format: i < 15 ? "TEST a" : "TEST b" }));
    const s = sampleVideos(all);
    expect(s.chosen.every((x) => x.reasons.includes("customer_favorite"))).toBe(true);
    expect(s.notes.join(" ")).toMatch(/1 kind is left out \(TEST b\)/);
  });

  it("a kind is shown by its newest video that did not do well once the sample holds its share of those that did", () => {
    // Three kinds, each with one video that did very well (the newest) and ordinary ones. The limit here is one.
    const all = [0, 1, 2].flatMap((k) => [c(k, { metric: 9000, format: `TEST ${"abc"[k]}` }), ...Array.from({ length: 3 }, (_, j) => c(10 + k * 3 + j, { format: `TEST ${"abc"[k]}` }))]);
    const s = sampleVideos(all, { target: 4 });
    expect(withReason(s, "format_variety").map((x) => x.ref)).toEqual(["TEST-000", "TEST-013", "TEST-016"]);
    expect(outperformers(s).map((x) => x.ref)).toEqual(["TEST-000"]);
    // A kind whose only videos did well is left out, and named, when that share is taken.
    const only = [c(0, { metric: 9000, format: "TEST a" }), c(1, { metric: 9000, format: "TEST b" }), ...Array.from({ length: 10 }, (_, j) => c(10 + j, { format: "TEST c" }))];
    const t = sampleVideos(only, { target: 4 });
    expect(outperformers(t).map((x) => x.ref)).toEqual(["TEST-000"]);
    expect(t.notes.join(" ")).toMatch(/1 kind is left out \(TEST b\)\. The sample was full, or the kind's only videos did better than usual/);
  });

  it("names no kind when none is known, and one kind alone is not variety", () => {
    expect(withReason(sampleVideos(account()), "format_variety")).toHaveLength(0);
    expect(withReason(sampleVideos(account().map((v) => ({ ...v, format: "TEST a" }))), "format_variety")).toHaveLength(0);
  });
});

describe("better than usual compares like with like", () => {
  const yt = (i: number, views: number) => c(i, { platform: "youtube", hasFile: false, metric: views, metricKind: "views" });
  const fb = (i: number, n: number) => c(100 + i, { platform: "facebook", hasFile: false, metric: n, metricKind: "interactions" });

  it("each platform and each number has its own usual: views in the thousands do not make interactions in the tens look poor", () => {
    const all = [...Array.from({ length: 8 }, (_, i) => yt(i, 4000 + i * 10)), ...Array.from({ length: 8 }, (_, i) => fb(i, 40 + i))];
    const s = sampleVideos(all);
    expect(Object.keys(s.baselines).sort()).toEqual(["facebook:interactions", "youtube:views"]);
    expect(s.baselines["facebook:interactions"].median).toBe(43.5);
    expect(s.chosen.every((x) => x.performance === "typical")).toBe(true);
    expect(withReason(s, "high_performing")).toHaveLength(0);
    // One Facebook post at twice its own usual did better than usual, though every YouTube number is far larger.
    const lifted = sampleVideos([...all.slice(0, 15), fb(7, 90)]);
    expect(lifted.chosen.filter((x) => x.performance === "outperformer").map((x) => x.ref)).toEqual(["TEST-107"]);
  });

  it("views and interactions on one platform are not mixed either", () => {
    const all = [...Array.from({ length: 6 }, (_, i) => c(i, { metric: 5000, metricKind: "views" })), ...Array.from({ length: 6 }, (_, i) => c(10 + i, { metric: 50, metricKind: "interactions" }))];
    const s = sampleVideos(all);
    expect(Object.keys(s.baselines).sort()).toEqual(["instagram:interactions", "instagram:views"]);
    expect(s.chosen.every((x) => x.performance === "typical")).toBe(true);
    expect(groupOf(c(1, { metric: null, metricKind: "views" }))).toBeNull();
    expect(groupOf(c(1, { metric: 5, metricKind: null }))).toBeNull();
  });

  it("a platform with too few numbers calls none of its videos better or worse, and says so", () => {
    const all = [...Array.from({ length: 8 }, (_, i) => c(i, { metric: 1000 + i })), yt(50, 5), yt(51, 900_000)];
    const s = sampleVideos(all.map((v) => ({ ...v, hasFile: false })));
    expect(Object.keys(s.baselines)).toEqual(["instagram:views"]);
    expect(s.chosen.filter((x) => x.ref === "TEST-050" || x.ref === "TEST-051").every((x) => x.performance === "unknown")).toBe(true);
    expect(s.notes).toContain("Some of these videos are not called better or worse than usual: fewer than 5 of them share a platform and a kind of number.");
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

  it("with fewer than five numbers nothing is called better or worse than usual, and the note says that", () => {
    const s = sampleVideos([c(1), c(2), c(3, { metric: 90_000 }), c(4, { metric: null, metricKind: null })]);
    expect(s.baselines).toEqual({});
    expect(s.chosen.every((x) => x.performance === "unknown")).toBe(true);
    expect(withReason(s, "high_performing")).toHaveLength(0);
    expect(s.notes).toContain("None of these videos is called better or worse than usual: fewer than 5 of them share a platform and a kind of number, or they came with no number to compare.");
    expect(sampleVideos([c(1), c(2), c(3)]).notes).toContain("None of these videos is called better or worse than usual: fewer than 5 of them share a platform and a kind of number.");
  });

  it("when the usual is zero the note says zero, not too few", () => {
    const s = sampleVideos([...Array.from({ length: 5 }, (_, i) => c(i, { metric: 0 })), ...Array.from({ length: 3 }, (_, i) => c(10 + i, { metric: 3 }))]);
    expect(s.baselines).toEqual({});
    expect(s.chosen.every((x) => x.performance === "unknown")).toBe(true);
    expect(s.notes).toContain("None of these videos is called better or worse than usual: the usual on their platform is zero.");
    expect(s.notes.join(" ")).not.toMatch(/fewer than 5/);
  });

  it("says both reasons when both hold, and neither when no video came with a number", () => {
    const zeroes = Array.from({ length: 6 }, (_, i) => c(i, { platform: "youtube", hasFile: false, metric: 0 }));
    const lone = c(50, { platform: "facebook", hasFile: false, metric: 12, metricKind: "interactions" });
    expect(sampleVideos([...zeroes, lone]).notes).toContain("None of these videos is called better or worse than usual: fewer than 5 of them share a platform and a kind of number, or the usual on their platform is zero.");
    const withUsual = Array.from({ length: 6 }, (_, i) => c(60 + i, { hasFile: false, metric: 500 + i }));
    expect(sampleVideos([...zeroes, lone, ...withUsual]).notes).toContain("Some of these videos are not called better or worse than usual: fewer than 5 of them share a platform and a kind of number, or the usual on their platform is zero.");
    expect(sampleVideos([...zeroes, ...withUsual]).notes).toContain("Some of these videos are not called better or worse than usual: the usual on their platform is zero.");
    const none = Array.from({ length: 6 }, (_, i) => c(i, { metric: null, metricKind: null }));
    expect(sampleVideos(none).notes).toContain("None of these videos is called better or worse than usual: they came with no number to compare.");
    // Videos with no number beside a platform that has a usual are named too.
    expect(sampleVideos([...withUsual, ...none.map((v) => ({ ...v, hasFile: false }))]).notes).toContain("Some of these videos are not called better or worse than usual: they came with no number to compare.");
    expect(sampleVideos(account()).notes.join(" ")).not.toMatch(/better or worse than usual/);
  });

  it("a video with no number is unknown, never zero", () => {
    expect(performanceOf(null, { median: 1000 })).toBe("unknown");
    expect(performanceOf(0, { median: 1000 })).toBe("underperformer");
    expect(performanceOf(1500, { median: 1000 })).toBe("outperformer");
    expect(performanceOf(1499, { median: 1000 })).toBe("typical");
    expect(performanceOf(500, { median: 1000 })).toBe("underperformer");
    expect(performanceOf(1200, null)).toBe("unknown");
    expect(performanceOf(1200, { median: 0 })).toBe("unknown");
  });
});

describe("the record kept on the profile", () => {
  it("fits the profile's own shape, with its reasons and both totals", () => {
    const s = sampleVideos(account());
    const r = samplingRecordOf(s);
    expect(samplingRecord.safeParse(r).success).toBe(true);
    expect(r.considered).toBe(40);
    expect(r.chosen).toHaveLength(15);
    expect(r.chosen!.every((x) => x.reasons.length >= 1)).toBe(true);
    expect([r.chosenTotal, r.skippedTotal]).toEqual([15, 25]);
  });

  it("stays inside the record's limits for a very large account and a very large sample, and says how many there were", () => {
    const big = Array.from({ length: 600 }, (_, i) => c(i));
    const r = samplingRecordOf(sampleVideos(big));
    expect(samplingRecord.safeParse(r).success).toBe(true);
    expect(r.skipped!.length).toBeLessThanOrEqual(200);
    expect(r.skippedTotal).toBe(600 - 15);
    const wide = samplingRecordOf(sampleVideos(big, { target: 100, ceiling: 100 }));
    expect(samplingRecord.safeParse(wide).success).toBe(true);
    expect(wide.chosen).toHaveLength(60);
    expect(wide.chosenTotal).toBe(100);
  });
});
