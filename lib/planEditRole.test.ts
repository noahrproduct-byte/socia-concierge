import { describe, it, expect } from "vitest";
import { memberMerge, MEMBER_PLAN_REFUSAL, MEMBER_PLAN_REFUSAL_KEPT } from "./planEditRole";
import { can } from "./context";

const C1 = "11111111-1111-4111-8111-111111111111";
const P1 = "44444444-4444-4444-8444-444444444444";
const ID1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
type Raw = Record<string, unknown>;

const post = (id: string | undefined, extra: Raw = {}): Raw => ({
  ...(id ? { id } : {}),
  day: "Monday",
  concept: "Show how the dough is made",
  hook: "Three things nobody tells you about our dough",
  format: "Reel",
  rationale: "Behind-the-scenes posts do well here",
  evidence: "",
  predictedPerformance: "",
  beats: [
    { label: "Prep", from: 0, to: 5, show: "Flour into the mixer" },
    { label: "Process", from: 5, to: 12, show: "Kneading by hand" },
  ],
  ...extra,
});
const plan = (): Raw[] => [post(ID1), post(ID2, { day: "Wednesday", concept: "Customer favourite" })];
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const beatsOf = (p: Raw) => p.beats as Raw[];

describe("plan edits follow the role rules", () => {
  it("owners and admins may change the plan; members may not", () => {
    expect(can({ role: "owner" }, "edit_plan")).toBe(true);
    expect(can({ role: "admin" }, "edit_plan")).toBe(true);
    expect(can({ role: "member" }, "edit_plan")).toBe(false);
  });

  it("a member's footage, filmed ticks, project, marks and putting a post on the Calendar are saved", () => {
    const next = clone(plan());
    beatsOf(next[0])[0].takes = { clips: [C1], chosen: C1, skipped: false };
    beatsOf(next[0])[1].filmed = true;
    next[0].footage = P1;
    next[0].built = { project: P1, clips: [C1] };
    next[1].made = { step: "filmed", at: "2026-12-21T10:00:00Z" };
    next[1].decision = { status: "approved", at: "2026-12-21T10:00:00Z" };
    const m = memberMerge(next, plan());
    expect(m.refused).toBeNull();
    expect(beatsOf(m.weeklyPlan[0])[0].takes).toEqual({ clips: [C1], chosen: C1, skipped: false });
    expect(beatsOf(m.weeklyPlan[0])[1].filmed).toBe(true);
    expect(m.weeklyPlan[0].built).toEqual({ project: P1, clips: [C1] });
    expect(m.weeklyPlan[1].decision).toEqual({ status: "approved", at: "2026-12-21T10:00:00Z" });
  });

  it("an unchanged save goes ahead, whatever order the keys arrive in", () => {
    expect(memberMerge(plan().map((p) => Object.fromEntries(Object.entries(p).reverse())), plan()).refused).toBeNull();
  });

  it("changing an idea, a day, a shot's words, skipping, undoing a skip or marking posted is refused, and not saved", () => {
    const edits: ((p: Raw[]) => void)[] = [
      (p) => { p[0].concept = "Something else"; },
      (p) => { p[0].day = "Tuesday"; },
      (p) => { beatsOf(p[0])[0].show = "Different shot"; },
      (p) => { p[0].decision = { status: "rejected", at: "2026-12-21T10:00:00Z" }; },
      (p) => { p[0].posted = { at: "2026-12-21T10:00:00Z", source: "manual" }; },
    ];
    for (const edit of edits) {
      const next = clone(plan());
      edit(next);
      const m = memberMerge(next, plan());
      expect(m.refused).toBe(MEMBER_PLAN_REFUSAL);
      expect(m.weeklyPlan).toEqual(plan());
    }
    const skipped = plan();
    skipped[0].decision = { status: "rejected", at: "2026-12-20T10:00:00Z" };
    const undo = clone(skipped);
    delete undo[0].decision;
    expect(memberMerge(undo, skipped).refused).toBe(MEMBER_PLAN_REFUSAL);
  });

  it("a refused change never costs the footage saved with it", () => {
    const next = clone(plan());
    next[0].concept = "Something else";
    beatsOf(next[0])[0].takes = { clips: [C1], chosen: C1, skipped: false };
    const m = memberMerge(next, plan());
    expect(m.refused).toBe(MEMBER_PLAN_REFUSAL_KEPT);
    expect(m.kept).toBe(true);
    expect(m.weeklyPlan[0].concept).toBe("Show how the dough is made");
    expect(beatsOf(m.weeklyPlan[0])[0].takes).toEqual({ clips: [C1], chosen: C1, skipped: false });
  });

  it("adding, removing or swapping posts is refused; the stored posts stay in order", () => {
    expect(memberMerge([...plan(), post("cccccccc-cccc-4ccc-8ccc-cccccccccccc", { day: "Friday" })], plan()).refused).toBe(MEMBER_PLAN_REFUSAL);
    expect(memberMerge(plan().slice(0, 1), plan()).refused).toBe(MEMBER_PLAN_REFUSAL);
    // Swapped posts are still matched by id: nothing changed but the order, which isn't kept.
    const swapped = memberMerge(plan().reverse(), plan());
    expect(swapped.weeklyPlan.map((p) => p.id)).toEqual([ID1, ID2]);
  });

  it("a plan saved before posts had ids is matched by position", () => {
    const old = [post(undefined), post(undefined, { day: "Wednesday" })];
    const next = clone(old);
    next[0].id = ID1;
    beatsOf(next[0])[0].takes = { clips: [C1], chosen: C1, skipped: false };
    const m = memberMerge(next, old);
    expect(m.refused).toBeNull();
    expect(beatsOf(m.weeklyPlan[0])[0].takes).toBeTruthy();
  });

  it("footage is never put on a shot that is not the stored one, and the refusal doesn't claim it was saved", () => {
    const next = clone(plan());
    beatsOf(next[0])[0].show = "Different shot";
    beatsOf(next[0])[0].takes = { clips: [C1], chosen: C1, skipped: false };
    const m = memberMerge(next, plan());
    expect(beatsOf(m.weeklyPlan[0])[0].takes).toBeUndefined();
    expect(m.kept).toBe(false);
    expect(m.refused).toBe(MEMBER_PLAN_REFUSAL);
  });

  it("a refused save with no footage in it says nothing about footage", () => {
    const next = clone(plan());
    next[0].decision = { status: "rejected", at: "2026-12-21T10:00:00Z" };
    const m = memberMerge(next, plan());
    expect(m.kept).toBe(false);
    expect(m.refused).toBe(MEMBER_PLAN_REFUSAL);
    expect(m.refused).not.toMatch(/footage is saved/);
  });

  it("footage on a post the stored plan doesn't have is not counted as kept", () => {
    const extra = post("cccccccc-cccc-4ccc-8ccc-cccccccccccc", { day: "Friday" });
    beatsOf(extra)[0].takes = { clips: [C1], chosen: C1, skipped: false };
    const m = memberMerge([...plan(), extra], plan());
    expect(m.kept).toBe(false);
    expect(m.refused).toBe(MEMBER_PLAN_REFUSAL);
  });
});
