import { describe, expect, it } from "vitest";
import { mostUrgent, postOf, weekCounts, weekRows } from "./plannerWeek";
import type { PlanItem } from "./planItems";
import type { ItemOutcome } from "./planOutcomes";

const beat = (done: boolean) => ({ label: "s", from: 0, to: 3, show: "x", ...(done ? { takes: { clips: ["c"], chosen: "c", skipped: false } } : {}) });
const item = (day: string, over: Partial<PlanItem> = {}): PlanItem => ({ day, concept: `${day} idea`, title: `${day} title`, hook: "", format: "Reel", rationale: "", evidence: "", predictedPerformance: "", ...over } as PlanItem);
const out = (state: ItemOutcome["state"], extra: Partial<ItemOutcome> = {}): ItemOutcome => ({ index: 0, day: "", concept: "", format: "", predicted: "", state, postId: "p", scheduledAt: "2026-12-22T18:00:00Z", publishedAt: null, permalink: null, results: [], result: null, ...extra });

describe("the Planner week as a list", () => {
  it("uses Home's status words and shows footage progress only while footage is the job", () => {
    const items = [
      item("Monday", { beats: [beat(true), beat(false), beat(false)] as PlanItem["beats"] }),
      item("Tuesday", { beats: [beat(true)] as PlanItem["beats"] }),
      item("Wednesday", { animated: true }),
      item("Thursday", { made: { step: "filmed", at: "" }, beats: [beat(false)] as PlanItem["beats"] }),
    ];
    const rows = weekRows(items, [0, 1, 2, 3], () => null);
    expect(rows.map((r) => [r.label, r.shots])).toEqual([
      ["Needs footage", "1 of 3 shots filmed"],
      ["Ready to create", null],
      ["Ready to create", null],
      ["Ready to create", null],
    ]);
  });

  it("reads the Calendar: a draft holding its video waits for approval, a draft without one doesn't", () => {
    const items = [item("Monday"), item("Tuesday"), item("Wednesday"), item("Thursday", { decision: { status: "rejected", at: "" } })];
    const o = (i: number): ItemOutcome | null => (i === 0 ? out("draft", { hasMedia: true }) : i === 1 ? out("draft") : i === 2 ? out("scheduled") : null);
    const rows = weekRows(items, [0, 1, 2, 3], o);
    expect(rows.map((r) => r.status)).toEqual(["ready_for_approval", "needs_footage", "scheduled", "skipped"]);
    expect(weekCounts(rows)).toEqual({ planned: 3, needsFootage: 1, inProgress: 1, done: 1 });
    expect(mostUrgent(rows)?.index).toBe(0);
  });

  it("a post marked posted outside SOCIA is not read as a Calendar post", () => {
    expect(postOf(out("published", { manual: "manual" }))).toBeNull();
    expect(postOf(out("unscheduled"))).toBeNull();
    expect(postOf(out("failed"))?.state).toBe("failed");
  });

  it("keeps the order it is given (the week's order)", () => {
    const rows = weekRows([item("Friday"), item("Monday")], [1, 0], () => null);
    expect(rows.map((r) => r.day)).toEqual(["Monday", "Friday"]);
  });
});
