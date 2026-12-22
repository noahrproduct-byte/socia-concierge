import { describe, expect, it } from "vitest";
import { brandPostsFromOutcomes, brandResultsBlock, patternLabel } from "./brandResultsFromPlans";
import type { PlanOutcome } from "../planOutcomes";

const now = new Date("2026-12-21T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const K = "talking|hooks.question";
type Line = { platform: string; multiplier: number | null; measured?: boolean; early?: boolean; apart?: "trial" | "collab"; deletedAt?: string | null };
let n = 0;
const item = (lines: Line[], over: Record<string, unknown> = {}) => ({
  index: n, day: "Monday", concept: "c", format: "Reel", predicted: "", state: "published", postId: `post${++n}`, scheduledAt: null, publishedAt: ago(20), permalink: null,
  results: lines.map((l) => ({ text: "", short: "", measured: true, early: false, ...l })), result: null, ...over,
});
const plan = (items: unknown[], planId = "plan1") => ({ planId, createdAt: ago(30), items, summary: {} }) as unknown as PlanOutcome;
const ig = (m: number | null, over: Partial<Line> = {}): Line[] => [{ platform: "instagram", multiplier: m, ...over }];

describe("a brand's results per pattern, from its own plan outcomes (R2.2)", () => {
  it("counts a video sent to several platforms once, at the median of its settled results, not its best", () => {
    const [p] = brandPostsFromOutcomes([plan([item([{ platform: "instagram", multiplier: 3 }, { platform: "tiktok", multiplier: 1 }, { platform: "youtube", multiplier: 1.2 }], { patterns: [K] })])]);
    expect(p).toMatchObject({ multiplier: 1.2, final: true, platform: "several platforms", patterns: [K] });
  });
  it("carries early, trial, collab and deleted results as such, and skips unpublished and duplicate items", () => {
    const posts = brandPostsFromOutcomes([plan([
      item(ig(4, { early: true })), item(ig(4, { apart: "trial" })), item(ig(4, { deletedAt: ago(1) })), item([], {}),
      item(ig(2), { publishedAt: null }), item(ig(2), { duplicate: true }),
    ])]);
    expect(posts.map((p) => [p.final, p.apart ?? null, Boolean(p.deleted), p.multiplier])).toEqual([[false, null, false, 4], [true, "trial", false, 4], [true, null, true, 4], [false, null, false, null]]);
  });
  it("names a pattern in plain words", () => {
    expect(patternLabel(K)).toBe("talking videos that open with a question hook");
    expect(patternLabel("hooks.how_to")).toBe("videos that open with a how to hook");
    expect(patternLabel("process|pacing.step_rhythm")).toBe("process videos that use step rhythm (pacing)");
  });
  it("tells the plan writer what the account's own posts show, as a link and never a cause", () => {
    const mine = [1.8, 1.6, 1.5].map((m) => item(ig(m), { patterns: [K] }));
    const rest = [0.9, 1, 1.1, 1].map((m) => item(ig(m)));
    const block = brandResultsBlock([plan([...mine, ...rest])], now);
    expect(block).toContain("- talking videos that open with a question hook: 3 of yours, median 1.6x your usual. Associated with better results here; not tested.");
    expect(block).toContain("not proof of cause");
    expect(brandResultsBlock([plan([item(ig(5), { patterns: [K] }), ...rest])], now)).toContain("Too early to say");
  });
  it("says nothing when no planned post carried a pattern, and never reads another plan's posts twice", () => {
    expect(brandResultsBlock([plan([item(ig(2)), item(ig(3))])], now)).toBe("");
    const same = item(ig(2), { patterns: [K] });
    expect(brandPostsFromOutcomes([plan([same]), plan([same], "plan2")])).toHaveLength(1);
  });
});
