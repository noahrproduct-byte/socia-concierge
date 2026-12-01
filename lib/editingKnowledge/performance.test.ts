// Relative performance (brief section 10) on the lib/postResults.ts baseline rule.

import { describe, expect, it } from "vitest";
import { MIN_SAMPLE } from "@/lib/postResults";
import { NO_CAUSATION, baselineFrom, performanceLine, readPerformance, relativeClass } from "./performance";

const now = new Date("2026-11-29T00:00:00.000Z");

describe("relative performance", () => {
  it("the brief's example: 20,000 on a usual 500 outperforms; 100,000 on a usual 500,000 does not", () => {
    expect(relativeClass(20_000, { medianViews: 500, sample: 12, basis: "TEST" })).toEqual({ class: "outperformer", multiplier: 40 });
    expect(relativeClass(100_000, { medianViews: 500_000, sample: 12, basis: "TEST" })).toEqual({ class: "underperformer", multiplier: 0.2 });
    expect(relativeClass(520, { medianViews: 500, sample: 12, basis: "TEST" }).class).toBe("typical");
  });

  it("a baseline needs MIN_SAMPLE of the account's own posts, as in lib/postResults.ts", () => {
    expect(baselineFrom([100, 200, 300, 400], "TEST")).toBeNull();
    expect(baselineFrom([100, 200, 300, 400, 900], "TEST")).toEqual({ medianViews: 300, sample: MIN_SAMPLE, basis: "TEST" });
    expect(baselineFrom([0, 0, 0, 0, 0], "TEST")).toBeNull();
  });

  it("without a baseline the class is unknown and the limitation is stated", () => {
    const p = readPerformance({ metrics: { views: 20_000 }, metricsAt: "2026-11-28T00:00:00.000Z", baseline: null, publishedAt: null }, now);
    expect(p.relative).toMatchObject({ class: "unknown", multiplier: null });
    expect(p.relative.limitation).toContain(`at least ${MIN_SAMPLE}`);
    expect(performanceLine(p)).toContain("No baseline");
  });

  it("keeps absolute, relative, engagement and recency apart, and only what was reported", () => {
    const p = readPerformance({ metrics: { views: 1000, likes: 80, comments: 20 }, metricsAt: "2026-10-01T00:00:00.000Z", baseline: { medianViews: 500, sample: 8, basis: "TEST" }, publishedAt: "2026-09-29T00:00:00.000Z" }, now);
    expect(p.absolute).toEqual({ views: 1000, likes: 80, comments: 20, shares: null, saves: null, at: "2026-10-01T00:00:00.000Z" });
    expect(p.relative).toMatchObject({ class: "outperformer", multiplier: 2 });
    expect(p.engagement).toMatchObject({ rate: 0.1, limitation: null });
    // Shares and saves were not reported: the basis does not claim them, and they are not counted as zero.
    expect(p.engagement.basis).toBe("the reported likes and comments divided by views (shares and saves not reported, so not counted)");
    expect(p.recency).toMatchObject({ ageDays: 61, metricsAgeDays: 59 });
    expect(p.recency.limitation).toContain("59 days old");
  });

  it("never claims a cause", () => {
    const p = readPerformance({ metrics: { views: 20_000 }, metricsAt: "2026-11-28T00:00:00.000Z", baseline: { medianViews: 500, sample: 9, basis: "TEST" }, publishedAt: null }, now);
    expect(p.causation).toBe(NO_CAUSATION);
    expect(performanceLine(p)).toContain(NO_CAUSATION);
    expect(performanceLine(p)).not.toMatch(/\b(because|caused by|thanks to)\b/i);
  });

  it("the engagement basis names every interaction it counted, and only those", () => {
    const all = readPerformance({ metrics: { views: 1000, likes: 50, comments: 10, shares: 5, saves: 15 }, metricsAt: null, baseline: null, publishedAt: null }, now);
    expect(all.engagement).toMatchObject({ rate: 0.08, basis: "the reported likes, comments, shares and saves divided by views" });
    const likesOnly = readPerformance({ metrics: { views: 1000, likes: 50 }, metricsAt: null, baseline: null, publishedAt: null }, now);
    expect(likesOnly.engagement).toMatchObject({ rate: 0.05, basis: "the reported likes divided by views (shares and saves not reported, so not counted)" });
  });

  it("no numbers: says so, in one sentence each", () => {
    expect(performanceLine(readPerformance({ metrics: {}, metricsAt: null, baseline: null, publishedAt: null }, now))).not.toContain("..");
    expect(performanceLine(readPerformance({ metrics: {}, metricsAt: null, baseline: null, publishedAt: null }, now))).toContain("did not report views");
  });
});
