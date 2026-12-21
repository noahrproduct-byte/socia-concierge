import { describe, expect, it } from "vitest";
import { mayBuildVideo, mayChangePlan, mayFilmShot, mergeMemberFootage, offersFootage, planForWeek, PLAN_COPY, targetWeek, weekLabel, type FootageAccess } from "./planPermissions";
import type { Deliverable } from "./schema";

type Item = Deliverable["weeklyPlan"][number];
const OWNER = "o", MEMBER = "m";

const item = (id: string, extra: Partial<Item> = {}): Item => ({
  id, day: "Monday", concept: `Concept ${id}`, hook: "Hook", format: "Reel", rationale: "Why",
  beats: [{ label: "Open", from: 0, to: 2, show: "The door" }, { label: "Demo", from: 2, to: 8, show: "The product" }],
  ...extra,
} as Item);

describe("who may change a plan", () => {
  it("lets the owner and admins change any plan", () => {
    expect(mayChangePlan("owner", OWNER, MEMBER)).toBe(true);
    expect(mayChangePlan("admin", "a", OWNER)).toBe(true);
    expect(mayChangePlan("admin", "a", null)).toBe(true);
  });
  it("lets a member change only a plan they made", () => {
    expect(mayChangePlan("member", MEMBER, MEMBER)).toBe(true);
    expect(mayChangePlan("member", MEMBER, OWNER)).toBe(false);
    expect(mayChangePlan("member", MEMBER, "admin-id")).toBe(false);
  });
  it("counts a plan with no maker (made before plans had one) as the owner's", () => {
    expect(mayChangePlan("member", MEMBER, null)).toBe(false);
    expect(mayChangePlan("member", MEMBER, undefined)).toBe(false);
  });
});

describe("the week a new plan is for", () => {
  // Wednesday 2026-12-16 and Thursday 2026-12-17, noon UTC.
  const wed = new Date("2026-12-16T12:00:00Z");
  const thu = new Date("2026-12-17T12:00:00Z");
  it("is this week Monday to Wednesday and next week from Thursday", () => {
    expect(weekLabel(targetWeek(wed, null, "UTC"))).toBe("Dec 14");
    expect(weekLabel(targetWeek(thu, null, "UTC"))).toBe("Dec 21");
  });
  it("is the week asked for by its Monday", () => {
    expect(weekLabel(targetWeek(wed, "2026-12-21", "UTC"))).toBe("Dec 21");
    expect(weekLabel(targetWeek(thu, "2026-12-14", "UTC"))).toBe("Dec 14");
  });
  it("finds the plan already there by the same rule, including a plan made for a named week", () => {
    const plans = [
      { id: "a", created_at: "2026-12-15T09:00:00Z", data: {} },
      { id: "b", created_at: "2026-12-10T09:00:00Z", data: { weekOf: "2026-12-21" } },
    ];
    expect(planForWeek(plans, targetWeek(wed, null, "UTC"), "UTC")?.id).toBe("a");
    expect(planForWeek(plans, targetWeek(thu, null, "UTC"), "UTC")?.id).toBe("b");
    expect(planForWeek(plans, targetWeek(wed, "2026-12-28", "UTC"), "UTC")).toBeNull();
  });
  it("says the week plainly", () => {
    expect(PLAN_COPY.weekTaken("Dec 21")).toContain("week of Dec 21");
    expect(PLAN_COPY.weekTaken("Dec 21")).not.toMatch(/—/);
  });
});

describe("a member's save of a plan made by someone else", () => {
  const stored = [item("A"), item("B")];
  const mineWhole = [{ itemId: "A", shot: -1 }];
  const mineShot = [{ itemId: "B", shot: 1 }];
  const takes = { clips: ["11111111-1111-4111-8111-111111111111"], chosen: "11111111-1111-4111-8111-111111111111", skipped: false };

  it("keeps footage on the video handed to them and reports it", () => {
    const incoming = [item("A", { footage: "p1", beats: [{ ...stored[0].beats![0], takes }, stored[0].beats![1]] }), item("B")];
    const r = mergeMemberFootage(stored, incoming, mineWhole);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.weeklyPlan[0].footage).toBe("p1");
    expect(r.weeklyPlan[0].beats![0].takes).toEqual(takes);
    expect(r.weeklyPlan[1]).toBe(stored[1]);
    expect(r.touched).toEqual([{ itemId: "A", shot: -1 }]);
  });

  it("keeps footage on the one shot handed to them, and names the shot", () => {
    const incoming = [item("A"), item("B", { footage: "p2", beats: [stored[1].beats![0], { ...stored[1].beats![1], takes }] })];
    const r = mergeMemberFootage(stored, incoming, mineShot);
    expect(r.ok && r.touched).toEqual([{ itemId: "B", shot: 1 }]);
  });

  it("keeps footage on a shot or video that isn't theirs as stored", () => {
    const other = [item("A"), item("B", { beats: [{ ...stored[1].beats![0], takes }, stored[1].beats![1]] })];
    const r = mergeMemberFootage(stored, other, mineShot);
    expect(r.ok && r.weeklyPlan).toEqual(stored);
    expect(r.ok && r.touched).toEqual([]);
  });

  it("never undoes a teammate's newer upload to another shot of the same video", () => {
    // Umar has shot 1 of A and uploaded; Sara (shot 2) saves from a page that doesn't have his take yet.
    const umarTake = { clips: ["umar"], chosen: "umar", skipped: false };
    const saraTake = { clips: ["sara"], chosen: "sara", skipped: false };
    const now = [item("A", { beats: [{ ...stored[0].beats![0], takes: umarTake }, stored[0].beats![1]] }), item("B")];
    const sara = [item("A", { beats: [stored[0].beats![0], { ...stored[0].beats![1], takes: saraTake }] }), item("B")];
    const r = mergeMemberFootage(now, sara, [{ itemId: "A", shot: 1 }]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.weeklyPlan[0].beats![0].takes).toEqual(umarTake);
      expect(r.weeklyPlan[0].beats![1].takes).toEqual(saraTake);
      expect(r.touched).toEqual([{ itemId: "A", shot: 1 }]);
    }
  });

  it("refuses any other change, even on their own video", () => {
    for (const incoming of [
      [item("A", { concept: "Rewritten" }), item("B")],
      [item("A"), item("B", { hook: "New hook" })],
      [item("A", { beats: [{ ...stored[0].beats![0], show: "Something else" }, stored[0].beats![1]] }), item("B")],
      [item("A")],
      [item("B"), item("A")],
      // A Calendar draft on their own video is allowed since 2026-12-21 (the "rest of the making" tests below).
    ]) {
      expect(mergeMemberFootage(stored, incoming as Item[], mineWhole)).toEqual({ ok: false, error: PLAN_COPY.footageOnly });
    }
  });

  it("never lets a whole-video task write over a shot handed to someone else", () => {
    const now = [item("A", { beats: [stored[0].beats![0], { ...stored[0].beats![1], takes: { clips: ["sara"], chosen: "sara", skipped: false } }] }), item("B")];
    const stale = [item("A", { beats: [{ ...stored[0].beats![0], takes }, stored[0].beats![1]] }), item("B")];
    const r = mergeMemberFootage(now, stale, [{ itemId: "A", shot: -1 }], now, [{ itemId: "A", shot: 1 }]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.weeklyPlan[0].beats![0].takes).toEqual(takes);
      expect(r.weeklyPlan[0].beats![1].takes).toEqual({ clips: ["sara"], chosen: "sara", skipped: false });
    }
  });

  it("refuses takes saved into a footage project the post no longer uses, so nothing goes missing", () => {
    const has = [item("A", { footage: "p1" }), item("B")];
    const mine = [item("A", { footage: "p2", beats: [{ ...stored[0].beats![0], takes }, stored[0].beats![1]] }), item("B")];
    expect(mergeMemberFootage(has, mine, mineWhole)).toEqual({ ok: false, error: PLAN_COPY.reload });
  });

  it("never swaps a footage project the post already has", () => {
    const has = [item("A", { footage: "p1" }), item("B")];
    const r = mergeMemberFootage(has, [item("A", { footage: "p9" }), item("B")], mineWhole);
    expect(r.ok && r.weeklyPlan[0].footage).toBe("p1");
  });

  it("lets only the whole video's person build it", () => {
    const built = { project: "p3", clips: ["c"] };
    expect(mergeMemberFootage(stored, [item("A", { built }), item("B")], mineWhole).ok).toBe(true);
    const r = mergeMemberFootage(stored, [item("A"), item("B", { built })], mineShot);
    expect(r.ok && r.weeklyPlan[1].built).toBeUndefined();
  });

  it("ignores what SOCIA keeps on a post (drawings, Autopilot, the guide) and keeps the stored copy", () => {
    const base = [item("A", { beats: [{ ...stored[0].beats![0], frame: "f1" }, stored[0].beats![1]] }), item("B")];
    const incoming = [item("A", { footage: "p1" }), item("B")];
    const r = mergeMemberFootage(stored, incoming, mineWhole, base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.weeklyPlan[0].beats![0].frame).toBe("f1");
  });

  it("builds the result on the plan as stored, so a field the clean-up drops is kept", () => {
    const base = [{ ...item("A"), legacy: "kept" } as Item, item("B")];
    const r = mergeMemberFootage(stored, [item("A", { footage: "p1" }), item("B")], mineWhole, base);
    expect(r.ok && (r.weeklyPlan[0] as unknown as { legacy: string }).legacy).toBe("kept");
  });
});

describe("the rest of the making, on a post handed to the member (Noah, 2026-12-21)", () => {
  const stored = [item("A"), item("B")];
  const mine = [{ itemId: "A", shot: -1 }];
  it("puts a handed post on the Calendar and keeps its edited mark, never another post's", () => {
    const at = "2026-12-21T10:00:00Z";
    const r = mergeMemberFootage(stored, [{ ...item("A"), decision: { status: "approved", at }, made: { step: "edited", at } }, item("B")], mine);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.weeklyPlan[0]).toMatchObject({ decision: { status: "approved", at }, made: { step: "edited", at } });
    const other = mergeMemberFootage(stored, [item("A"), { ...item("B"), decision: { status: "approved", at } }], mine);
    expect(other).toEqual({ ok: false, error: PLAN_COPY.footageOnly });
  });
  it("leaves the post's marks to the whole video's person: a shot's person can't change them", () => {
    const at = "2026-12-21T10:00:00Z";
    const marked: Item[] = [{ ...item("A"), made: { step: "edited", at } }, item("B")];
    expect(mergeMemberFootage(marked, [item("A"), item("B")], [{ itemId: "A", shot: 0 }])).toEqual({ ok: false, error: PLAN_COPY.footageOnly });
  });
  it("never lets a member skip a handed post or undo a skip", () => {
    const at = "2026-12-21T10:00:00Z";
    expect(mergeMemberFootage(stored, [{ ...item("A"), decision: { status: "rejected", at } }, item("B")], mine).ok).toBe(false);
    const skipped: Item[] = [{ ...item("A"), decision: { status: "rejected", at } }, item("B")];
    expect(mergeMemberFootage(skipped, [item("A"), item("B")], mine).ok).toBe(false);
  });
});

describe("what a screen offers a member to film", () => {
  const handed: FootageAccess = { open: false, mine: [{ itemId: "A", shot: -1 }, { itemId: "B", shot: 1 }], others: [{ itemId: "A", shot: 2 }] };
  it("offers everything when the plan is open, or to the owner and admins", () => {
    for (const a of [null, { open: true } as FootageAccess]) expect([offersFootage(a, "Z"), mayBuildVideo(a, "Z"), mayFilmShot(a, "Z", 0)]).toEqual([true, true, true]);
  });
  it("offers only what was handed out otherwise", () => {
    expect([offersFootage(handed, "A"), offersFootage(handed, "B"), offersFootage(handed, "C"), offersFootage(handed, undefined)]).toEqual([true, true, false, false]);
    expect([mayBuildVideo(handed, "A"), mayBuildVideo(handed, "B")]).toEqual([true, false]);
    // A whole video covers every shot but one handed to someone else; a shot task covers that shot only.
    expect([mayFilmShot(handed, "A", 0), mayFilmShot(handed, "A", 2), mayFilmShot(handed, "B", 1), mayFilmShot(handed, "B", 0)]).toEqual([true, false, true, false]);
  });
});

