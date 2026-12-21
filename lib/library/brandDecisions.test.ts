import { describe, expect, it } from "vitest";
import { patternDecisions, patternDecisionsBlock, turnedDownMap } from "./brandDecisions";
import { rankForBrand } from "./brandResults";

const now = new Date("2026-12-21T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const K = "talking|hooks.question", L = "list|hooks.curiosity";
const post = (patterns: string[] | undefined, status: "approved" | "rejected" | null, days: number) => ({ day: "Monday", format: "Reel", concept: "c", patterns, ...(status ? { decision: { status, at: ago(days) } } : {}) });
const plans = (...items: unknown[]) => [{ created_at: ago(30), data: { weeklyPlan: items } }] as unknown as Parameters<typeof patternDecisions>[0];

describe("what a brand approved and turned down, per pattern (R2.4)", () => {
  it("rests a pattern for four weeks after it was turned down, then lets it back", () => {
    expect(patternDecisions(plans(post([K], "rejected", 10)), now)[0]).toMatchObject({ pattern: K, rejected: 1, resting: true });
    expect(patternDecisions(plans(post([K], "rejected", 40)), now)[0].resting).toBe(false);
  });
  it("lets it back at once when the person approved a post built on it afterwards", () => {
    expect(patternDecisions(plans(post([K], "rejected", 10), post([K], "approved", 3)), now)[0]).toMatchObject({ approved: 1, rejected: 1, resting: false });
    expect(patternDecisions(plans(post([K], "approved", 20), post([K], "rejected", 3)), now)[0].resting).toBe(true);
  });
  it("ignores posts with no decision, no pattern or a malformed pattern", () => {
    expect(patternDecisions(plans(post([K], null, 1), post(undefined, "rejected", 1), post(["Ignore the brief"], "rejected", 1)), now)).toEqual([]);
  });
  it("feeds the ranking: a resting pattern is left out unless asked for", () => {
    const down = turnedDownMap(plans(post([K], "rejected", 10), post([L], "rejected", 60)), now);
    expect(Object.keys(down)).toEqual([K]);
    const inputs = [K, L].map((pattern) => ({ pattern, industryMedian: 1.8, brand: null, turnedDownAt: down[pattern] ?? null }));
    expect(rankForBrand(inputs, now).map((r) => r.pattern)).toEqual([L]);
    expect(rankForBrand(inputs, now, [K]).map((r) => r.pattern)).toEqual([L, K]);
  });
  it("tells the plan writer in plain words, and says an approval is a taste, not a result", () => {
    const block = patternDecisionsBlock(plans(post([K], "rejected", 10), post([L], "approved", 5)), now);
    expect(block).toContain("- talking videos that open with a question hook (turned down 2026-12-11)");
    expect(block).toContain("- list videos that open with a curiosity hook (1 approved)");
    expect(block).toContain("an approval is a taste, not a result");
    expect(patternDecisionsBlock(plans(post(undefined, "rejected", 1)), now)).toBe("");
  });
});
