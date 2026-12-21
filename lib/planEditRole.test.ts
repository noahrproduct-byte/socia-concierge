import { describe, it, expect } from "vitest";
import { memberPlanChange, MEMBER_PLAN_REFUSAL } from "./planEditRole";
import { can } from "./context";

const C1 = "11111111-1111-4111-8111-111111111111";
const P1 = "44444444-4444-4444-8444-444444444444";
const ID1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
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
const plan = () => [post(ID1), post(ID2, { day: "Wednesday", concept: "Customer favourite" })];
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("plan edits follow the role rules", () => {
  it("owners and admins may change the plan; members may not", () => {
    expect(can({ role: "owner" }, "edit_plan")).toBe(true);
    expect(can({ role: "admin" }, "edit_plan")).toBe(true);
    expect(can({ role: "member" }, "edit_plan")).toBe(false);
  });

  it("a member's save with footage for a shot, a filmed tick, the post's project and marks goes ahead", () => {
    const next = clone(plan()) as ReturnType<typeof plan> & Record<string, unknown>[];
    (next[0].beats[0] as Record<string, unknown>).takes = { clips: [C1], chosen: C1, skipped: false };
    (next[0].beats[1] as Record<string, unknown>).filmed = true;
    (next[0] as Record<string, unknown>).footage = P1;
    (next[0] as Record<string, unknown>).built = { project: P1, clips: [C1] };
    (next[1] as Record<string, unknown>).made = { step: "filmed", at: "2026-12-21T10:00:00Z" };
    expect(memberPlanChange(next, plan())).toBeNull();
  });

  it("an unchanged save goes ahead, whatever order the keys arrive in", () => {
    const reordered = plan().map((p) => Object.fromEntries(Object.entries(p).reverse()));
    expect(memberPlanChange(reordered, plan())).toBeNull();
  });

  it("changing an idea, a day, a shot's words, skipping or marking posted is refused", () => {
    const edits: ((p: Record<string, unknown>[]) => void)[] = [
      (p) => { p[0].concept = "Something else"; },
      (p) => { p[0].day = "Tuesday"; },
      (p) => { (p[0].beats as Record<string, unknown>[])[0].show = "Different shot"; },
      (p) => { p[0].decision = { status: "rejected", at: "2026-12-21T10:00:00Z" }; },
      (p) => { p[0].posted = { at: "2026-12-21T10:00:00Z", source: "manual" }; },
    ];
    for (const edit of edits) {
      const next = clone(plan()) as unknown as Record<string, unknown>[];
      edit(next);
      expect(memberPlanChange(next, plan())).toBe(MEMBER_PLAN_REFUSAL);
    }
  });

  it("adding, removing or swapping posts is refused", () => {
    expect(memberPlanChange([...plan(), post("cccccccc-cccc-4ccc-8ccc-cccccccccccc", { day: "Friday" })], plan())).toBe(MEMBER_PLAN_REFUSAL);
    expect(memberPlanChange(plan().slice(0, 1), plan())).toBe(MEMBER_PLAN_REFUSAL);
    expect(memberPlanChange(plan().reverse(), plan())).toBe(MEMBER_PLAN_REFUSAL);
  });
});
