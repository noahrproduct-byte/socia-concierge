import { describe, expect, it } from "vitest";
import { planStage, planStatus, stageWord } from "./planStage";
import { shotMove } from "./shotMove";
import { sanitizePlanItems } from "./planItems";

describe("planStage", () => {
  it("counts the steps done", () => {
    expect(planStage({})).toBe(1);
    expect(planStage({ made: { step: "filmed", at: "2026-11-21T00:00:00Z" } })).toBe(2);
    expect(planStage({ made: { step: "edited", at: "2026-11-21T00:00:00Z" } }, "draft")).toBe(3);
    expect(planStage({}, "scheduled")).toBe(4);
    expect(stageWord(4, "published")).toBe("Posted");
    expect(stageWord(4, "scheduled")).toBe("Scheduled");
  });
  it("survives a save, in its exact shape only", () => {
    const base = { day: "Tuesday", concept: "c", hook: "h", format: "Reel", rationale: "", evidence: "", predictedPerformance: "" };
    expect(sanitizePlanItems([{ ...base, made: { step: "filmed", at: "2026-11-21T00:00:00Z" } }])[0].made).toEqual({ step: "filmed", at: "2026-11-21T00:00:00Z" });
    expect(sanitizePlanItems([{ ...base, made: { step: "posted" } }])[0].made).toBeUndefined();
  });
});

describe("shotMove", () => {
  it("reads the move from the shot's words", () => {
    expect(shotMove("You walk into frame toward the phone at chest height")).toBe("walk");
    expect(shotMove("Screen recording scrolling the pizza spot's Reels")).toBe("screen");
    expect(shotMove("Quick cuts of the footage you already shot")).toBe("cuts");
    expect(shotMove("The camera tilts down to the plate")).toBe("tilt");
    expect(shotMove("Back to you in the same medium shot, static")).toBe("still");
  });
});

describe("planStatus", () => {
  const take = (on: boolean) => ({ takes: { clips: on ? ["c"] : [], chosen: on ? "c" : null, skipped: false } });
  it("names every stage from what is stored, and a person's mark outweighs the shot count", () => {
    expect(planStatus({})).toBe("Planned");
    expect(planStatus({ beats: [take(true), take(false)] })).toBe("Filming");
    expect(planStatus({ beats: [take(true), take(true)] })).toBe("Filmed");
    expect(planStatus({ made: { step: "filmed", at: "x" }, beats: [take(false), take(false)] })).toBe("Filmed");
    expect(planStatus({ made: { step: "filmed", at: "x" }, footage: "p1" })).toBe("Editing");
    expect(planStatus({ made: { step: "edited", at: "x" } })).toBe("Ready to post");
    expect(planStatus({}, "draft")).toBe("Planned");
    expect(planStatus({ decision: { status: "approved" } }, "draft")).toBe("Planned");
    expect(planStatus({}, "scheduled")).toBe("Scheduled");
    expect(planStatus({}, "published")).toBe("Posted");
    expect(planStatus({ posted: { source: "manual", at: "x" } })).toBe("Posted");
    expect(planStatus({ decision: { status: "rejected" }, posted: { source: "manual", at: "x" } })).toBe("Skipped");
  });
});

