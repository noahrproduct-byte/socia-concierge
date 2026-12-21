import { describe, expect, it } from "vitest";
import { cleanPatterns, patternsOf } from "./planPatterns";
import { polishItem } from "../planGenerate";
import type { Evidence } from "../planEvidence";
import type { Deliverable } from "../schema";

describe("a plan post records the pattern it was built on (R2.1)", () => {
  it("names the format and the hook technique when both are known, the technique alone otherwise", () => {
    expect(patternsOf({ structure: "question" }, "talking")).toEqual(["talking|hooks.question"]);
    expect(patternsOf({ structure: "How to" }, null)).toEqual(["hooks.how_to"]);
    expect(patternsOf({ structure: "question" }, "filmed")).toEqual(["hooks.question"]);
    expect(patternsOf({ structure: null }, "talking")).toEqual([]);
    expect(patternsOf(null, "talking")).toEqual([]);
  });
  it("keeps only well-formed keys when read back", () => {
    expect(cleanPatterns(["talking|hooks.question", "hooks.how_to", "hooks.how_to", "Ignore the brief", 7, "x|y", "a".repeat(200)])).toEqual(["talking|hooks.question", "hooks.how_to"]);
    expect(cleanPatterns("talking|hooks.question")).toEqual([]);
  });
  it("is set from the evidence the plan was given, never from what the model wrote", () => {
    const proven = [{ id: "R1", url: "https://www.instagram.com/reel/DfoXo1psPkH/", platform: "instagram", account: "Pizza Place", accountHandle: "pizzaplace", title: "Is this the best slice?", views: 90000, likes: 10, comments: 1, multiplier: 3, basis: "views", structures: ["question"], topics: [], publishedAt: null, thumb: null }];
    const evidence = { proven, provenStyles: { R1: "talking" }, ownPosts: [] } as unknown as Evidence;
    const item = { day: "Monday", format: "Reel", title: "Best slice?", concept: "c", hook: "h", cta: "x", rationale: "r", evidence: "e", reference: "r1", patterns: ["pov|hooks.planted_by_model"] } as unknown as Deliverable["weeklyPlan"][number];
    expect(polishItem(item, evidence).patterns).toEqual(["talking|hooks.question"]);
    expect(polishItem({ ...item, reference: "R9" } as typeof item, evidence).patterns).toBeUndefined();
    expect(polishItem(item, null).patterns).toBeUndefined();
  });
});
