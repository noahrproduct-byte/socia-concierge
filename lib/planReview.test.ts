import { describe, expect, it } from "vitest";
import { kindOf, kindsLine, managerLine, reviewPlan } from "./planReview";
import type { PlanItem } from "./planItems";
import type { ItemState } from "./planOutcomes";

const item = (day: string, over: Partial<PlanItem> = {}): PlanItem => ({ day, concept: `${day} idea`, title: `${day} title`, hook: "", format: "Reel", rationale: "", evidence: "", predictedPerformance: "", ...over } as PlanItem);
const none = () => null;
const yes = () => true;

describe("plan at a glance", () => {
  it("counts pieces by kind", () => {
    expect(kindOf({ format: "Reel" })).toBe("filmed");
    expect(kindOf({ format: "Reel", animated: true })).toBe("animated");
    expect(kindOf({ format: "Carousel" })).toBe("other");
    const r = reviewPlan([item("Monday"), item("Tuesday", { animated: true }), item("Wednesday", { format: "Carousel" }), item("Thursday")], none, yes);
    expect(r.kinds).toEqual({ filmed: 2, animated: 1, other: 1 });
    expect(kindsLine(r)).toBe("2 filmed videos, 1 animated video, 1 other post");
  });

  it("a fresh plan is ready for one approval, and says nothing about checks", () => {
    const r = reviewPlan([item("Monday"), item("Tuesday", { animated: true })], none, yes);
    expect(r.toApprove).toEqual({ filmed: [0], animated: [1] });
    expect(managerLine(r)).toBe("I've prepared 2 pieces for your plan. Approve it and I'll save the 1 piece to film or post as a draft on your Calendar and make the 1 animated video.");
    const turned = reviewPlan([item("Monday", { decision: { status: "rejected", at: "" } }), item("Tuesday"), item("Wednesday")], none, yes);
    expect(managerLine(turned)).toBe("I've prepared 2 pieces for your plan. Approve it and I'll save them as drafts on your Calendar.");
    expect(managerLine(r)).not.toMatch(/passed|check/i);
    // Where animated videos can't be made from here, the line doesn't promise them.
    expect(managerLine(r, false)).toBe("I've prepared 2 pieces for your plan. Approve it and I'll save the 1 piece to film or post as a draft on your Calendar.");
    expect(managerLine(reviewPlan([item("Monday", { animated: true })], none, yes), false)).toBe("I've prepared 1 piece for your plan.");
  });

  it("never offers turned-down, posted, scheduled or approved pieces for approval again", () => {
    const items = [
      item("Monday", { decision: { status: "rejected", at: "" } }),
      item("Tuesday", { decision: { status: "approved", at: "" } }),
      item("Wednesday"),
      item("Thursday"),
      item("Friday"),
    ];
    const state = (i: number): ItemState | null => (i === 2 ? "scheduled" : i === 3 ? "published" : null);
    const r = reviewPlan(items, state, yes);
    expect(r.pieces.map((p) => p.status)).toEqual(["turned_down", "approved", "scheduled", "posted", "waiting"]);
    expect(r.toApprove.filmed).toEqual([4]);
    expect(r.live).toBe(4);
    expect(r.done).toBe(3);
    expect(managerLine(r)).toBe("3 pieces approved. 1 piece waits for your approval.");
  });

  it("names why a piece needs attention, from stored state only", () => {
    const state = (i: number): ItemState | null => (i === 0 ? "failed" : null);
    const r = reviewPlan([item("Monday"), item("Tuesday"), item("Wednesday")], state, (i) => i !== 1);
    expect(r.attention.map((p) => [p.day, p.reason])).toEqual([
      ["Monday", "It didn't post. Open it on the Calendar to see why and try again."],
      ["Tuesday", "Its day has passed. Move it to another day or turn it down."],
    ]);
    // A passed day is not offered for approval (it can't land this week or next).
    expect(r.toApprove.filmed).toEqual([2]);
    expect(managerLine(r)).toBe("1 piece waits for your approval. 2 pieces need your attention.");
  });

  it("an approved plan says so without claiming the videos are made", () => {
    const r = reviewPlan([item("Monday", { decision: { status: "approved", at: "" } }), item("Tuesday", { decision: { status: "approved", at: "" } })], none, yes);
    expect(managerLine(r)).toBe("Every piece of your plan is approved, scheduled or posted.");
  });
});
