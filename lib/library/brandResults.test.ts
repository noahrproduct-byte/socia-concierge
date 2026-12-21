import { describe, expect, it } from "vitest";
import { brandResults, patternResult, rankForBrand, rankScore, type BrandPost } from "./brandResults";

const now = new Date("2026-12-21T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const K = "process|pacing.step_rhythm";
let n = 0;
const post = (over: Partial<BrandPost> = {}): BrandPost => ({ postId: `p${++n}`, patterns: [], multiplier: 1, publishedAt: ago(20), final: true, platform: "instagram", hourBand: "evening", format: "Reel", ...over });
const withK = (m: number, over: Partial<BrandPost> = {}) => post({ patterns: [K], multiplier: m, ...over });
const others = (ms = [0.9, 1, 1.1, 1]) => ms.map((m, i) => post({ multiplier: m, hourBand: i % 2 ? "morning" : "evening" }));

describe("what a brand's own posts say about a pattern (R2.2)", () => {
  it("says too early under three measured tries, however good the numbers", () => {
    const r = patternResult(K, [withK(5), withK(4), ...others()], now);
    expect(r).toMatchObject({ verdict: "too_early", tries: 2, measured: 2 });
    expect(r.wording).toContain("Too early to say");
  });
  it("never counts trials, collabs, boosted or deleted posts, or numbers that aren't final", () => {
    const posts = [withK(5, { apart: "trial" }), withK(5, { apart: "collab" }), withK(5, { apart: "boosted" }), withK(5, { deleted: true }), withK(5, { final: false }), withK(5, { multiplier: null }), ...others()];
    const r = patternResult(K, posts, now);
    expect(r).toMatchObject({ verdict: "too_early", tries: 6, measured: 0, medianMultiplier: null });
    expect(r.wording).toBe("Too early to say: it needs 3 measured posts (6 not counted yet).");
  });
  it("says associated with better results, never that it causes them, and compares with the brand's other posts", () => {
    const r = patternResult(K, [withK(1.8), withK(1.6), withK(1.5), ...others()], now);
    expect(r).toMatchObject({ verdict: "associated_better", measured: 3, medianMultiplier: 1.6, beatsUsualShare: 1, comparison: { others: 4, medianWithout: 1, ratio: 1.6 } });
    expect(r.wording).toBe("3 of yours, median 1.6x your usual. Associated with better results here; not tested.");
    expect(r.wording).not.toMatch(/cause|because|works/i);
  });
  it("judges against the brand's other posts in the same weeks, not the raw number", () => {
    // 1.5x looks good alone, but everything this brand posted in the same weeks did 1.5x too.
    const r = patternResult(K, [withK(1.5), withK(1.5), withK(1.5), ...others([1.5, 1.4, 1.6, 1.5])], now);
    expect(r.verdict).toBe("no_clear_difference");
    expect(patternResult(K, [withK(0.6), withK(0.7), withK(0.5), ...others()], now).verdict).toBe("associated_worse");
  });
  it("leaves out of the comparison posts older than 60 days before the first try", () => {
    const r = patternResult(K, [withK(1.6, { publishedAt: ago(10) }), withK(1.6, { publishedAt: ago(12) }), withK(1.6, { publishedAt: ago(14) }), ...[0.5, 0.5, 0.5].map((m) => post({ multiplier: m, publishedAt: ago(200) }))], now);
    expect(r.comparison).toBeNull();
    expect(r.verdict).toBe("associated_better");
  });
  it("notes when something else the posts share could explain it", () => {
    const morning = [withK(1.8, { hourBand: "night" }), withK(1.7, { hourBand: "night" }), withK(1.9, { hourBand: "night" })];
    const r = patternResult(K, [...morning, ...others()], now);
    expect(r.confounders).toEqual(["every one of these posts was posted in the night, and most of the others weren't"]);
    expect(r.wording).toContain("Note: every one of these posts was posted in the night");
  });
  it("lists every pattern the brand's posts used, most measured first", () => {
    const rs = brandResults([withK(1.8), withK(1.6), withK(1.5), post({ patterns: ["pov|hooks.curiosity"], multiplier: 2 }), ...others()], now);
    expect(rs.map((r) => [r.pattern, r.measured])).toEqual([[K, 3], ["pov|hooks.curiosity", 1]]);
  });
});

describe("ranking with a brand's own results (R2.3, R2.4)", () => {
  const established = { pattern: "list|hooks.curiosity", industryMedian: 1.8, brand: null };
  it("does not let one lucky post outrank established industry evidence, and lets ten", () => {
    const lucky = { pattern: K, industryMedian: null, brand: { measured: 1, medianMultiplier: 4 } };
    expect(rankScore(lucky)).toBe(1.5);
    expect(rankForBrand([lucky, established], now).map((r) => r.pattern)).toEqual(["list|hooks.curiosity", K]);
    const ten = { pattern: K, industryMedian: null, brand: { measured: 10, medianMultiplier: 3 } };
    expect(rankForBrand([ten, established], now).map((r) => r.pattern)).toEqual([K, "list|hooks.curiosity"]);
  });
  it("lowers an industry favourite that keeps doing badly for this brand", () => {
    expect(rankScore({ ...established, brand: { measured: 6, medianMultiplier: 0.6 } })).toBeLessThan(1.2);
  });
  it("leaves out a pattern the brand turned down in the last four weeks, unless it is asked for", () => {
    const down = { ...established, turnedDownAt: ago(10) };
    expect(rankForBrand([down], now)).toEqual([]);
    expect(rankForBrand([down], now, ["list|hooks.curiosity"])).toHaveLength(1);
    expect(rankForBrand([{ ...established, turnedDownAt: ago(40) }], now)).toHaveLength(1);
  });
});
