import { describe, it, expect } from "vitest";
import { datedItems, entryFor } from "./todayContent";

const TZ = "America/Chicago";
type Item = { day: string; concept: string; hook: string; format: string; id?: string };
const plan = (id: string, created_at: string, days: string[], extra: { weekOf?: string } = {}) => ({
  id,
  created_at,
  data: { ...extra, weeklyPlan: days.map((day, k): Item => ({ day, concept: `${id}-${k}`, hook: "", format: "Reel", id: `${id}-item-${k}` })) as never },
});

describe("which plan a day belongs to", () => {
  it("a plan made on Sunday is next week's: Monday's post lands on Monday", () => {
    // Sunday 20 December 2026, afternoon in Chicago.
    const p = plan("A", "2026-12-20T20:00:00Z", ["Monday", "Wednesday", "Friday"]);
    const got = datedItems([p], TZ, "2026-12-21", 7);
    expect(got.map((g) => [g.date, g.item.day])).toEqual([["2026-12-21", "Monday"], ["2026-12-23", "Wednesday"], ["2026-12-25", "Friday"]]);
  });

  it("only the window's days are kept", () => {
    const p = plan("A", "2026-12-20T20:00:00Z", ["Monday", "Wednesday", "Sunday"]);
    expect(datedItems([p], TZ, "2026-12-22", 3).map((g) => g.date)).toEqual(["2026-12-23"]);
  });

  it("the newest plan for a week wins; an older week's plan still fills its own days", () => {
    const old = plan("OLD", "2026-12-15T15:00:00Z", ["Monday", "Saturday", "Sunday"]); // a Tuesday: week of Dec 14
    const remade = plan("NEW", "2026-12-20T22:00:00Z", ["Tuesday"]); // Sunday: week of Dec 21
    const older = plan("OLDER", "2026-12-19T15:00:00Z", ["Monday", "Tuesday"]); // Saturday: also week of Dec 21, older
    const got = datedItems([remade, older, old], TZ, "2026-12-19", 7);
    expect(got.map((g) => [g.date, g.plan.id])).toEqual([["2026-12-19", "OLD"], ["2026-12-20", "OLD"], ["2026-12-22", "NEW"]]);
  });

  it("a plan asked for a named week (weekOf) lands in that week", () => {
    const p = plan("W", "2026-12-21T15:00:00Z", ["Monday"], { weekOf: "2026-12-28" });
    expect(datedItems([p], TZ, "2026-12-21", 14).map((g) => g.date)).toEqual(["2026-12-28"]);
  });

  it("a day that isn't a weekday is left out rather than guessed", () => {
    const p = plan("A", "2026-12-20T20:00:00Z", ["Launch day", "Monday"]);
    expect(datedItems([p], TZ, "2026-12-21", 7).map((g) => g.item.day)).toEqual(["Monday"]);
  });
});

describe("a plan post's Calendar entry", () => {
  const row = (id: string, plan_day: string, created_at: string, plan_item_id: string | null = null) => ({ id, plan_id: "P", plan_day, status: "draft" as const, created_at, scheduled_at: "2026-12-21T18:00:00Z", media_path: null, media_url: null, plan_item_id });

  it("the entry made for its id wins over the day's", () => {
    const rows = [row("day", "Monday", "2026-12-21T10:00:00Z"), row("mine", "Monday", "2026-12-20T10:00:00Z", "item-1")];
    expect(entryFor("P", { id: "item-1", day: "Monday" }, rows)?.id).toBe("mine");
  });

  it("an entry made for another post of the plan never stands in for this one", () => {
    const rows = [row("other", "Monday", "2026-12-21T10:00:00Z", "item-2")];
    expect(entryFor("P", { id: "item-1", day: "Monday" }, rows)).toBeNull();
  });

  it("without ids, the newest entry for the same weekday is the post's", () => {
    const rows = [row("old", "Monday", "2026-12-20T10:00:00Z"), row("new", "monday", "2026-12-21T10:00:00Z")];
    expect(entryFor("P", { day: "Monday" }, rows)?.id).toBe("new");
  });
});
