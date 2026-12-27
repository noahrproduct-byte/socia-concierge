import { describe, expect, it } from "vitest";
import { byDay, doneLine, plannerSections, rowAction } from "./plannerSections";
import type { WeekRow, WhoHas } from "./plannerWeek";

const TODAY = "2026-12-29";
const row = (index: number, status: string, extra: Partial<WeekRow["result"]> = {}): WeekRow => ({ index, title: `Post ${index}`, day: "Tuesday", status: status as WeekRow["status"], label: status, shots: null, result: { status, kind: "film", shots: { ready: 0, total: 4 }, post: null, ...extra } as WeekRow["result"] });
const who = (over: Partial<WhoHas>): WhoHas => ({ text: "umar", mine: false, handed: true, aside: true, due: null, wholeMine: false, myShots: 0, ...over });
const group = (rows: WeekRow[], over: Partial<Parameters<typeof plannerSections>[1]> = {}) =>
  Object.fromEntries(plannerSections(rows, { who: () => null, dateOf: () => "2026-12-31", today: TODAY, known: true, ...over }).map((s) => [s.id, s.rows.map((r) => r.index)]));

describe("the Planner's sections", () => {
  it("puts every post in exactly one section, by what it needs", () => {
    const rows = [row(0, "published"), row(1, "scheduled"), row(2, "in_creation"), row(3, "needs_footage"), row(4, "ready_for_approval"), row(5, "failed"), { ...row(6, "needs_footage"), shots: "2 of 4 shots filmed" }, row(7, "ready_to_create"), row(8, "ready_to_create", { kind: "animated", shots: null }), row(9, "needs_footage")];
    expect(group(rows, { who: (i) => (i === 9 ? who({}) : null) })).toEqual({ today: [5, 4], making: [2, 6, 7], upcoming: [3, 8], waiting: [9], done: [0, 1] });
  });
  it("a handed-out video that failed or wants a yes comes back to the viewer", () => {
    expect(group([row(0, "failed"), row(1, "ready_for_approval"), row(2, "scheduled")], { who: () => who({}) })).toEqual({ today: [0, 1], done: [2] });
  });
  it("today holds what is planned for today, what is late, and the viewer's own deadline", () => {
    const dates = [TODAY, "2026-12-28", "2026-12-31", "2026-12-31"];
    const at = { dateOf: (i: number) => dates[i], who: (i: number) => (i === 2 ? who({ mine: true, aside: false, due: { text: "Film by today", late: false } }) : null) };
    const rows = [0, 1, 2, 3].map((i) => row(i, "needs_footage"));
    expect(group(rows, at)).toEqual({ today: [0, 1, 2], upcoming: [3] });
    const today = plannerSections(rows, { known: true, today: TODAY, ...at })[0];
    expect(today.rows.map((r) => r.note)).toEqual([null, "Its day has passed.", null]);
  });
  it("a finished week has nothing next or upcoming, only what was not finished", () => {
    const s = plannerSections([row(0, "needs_footage"), row(1, "needs_footage")], { who: () => null, dateOf: () => "2026-12-10", today: TODAY, known: true, oldWeek: true, attention: (i) => (i === 0 ? "Its day has passed." : null) });
    expect(s.map((x) => [x.title, x.rows.map((r) => [r.index, r.note])])).toEqual([["Not finished", [[0, "Its day has passed."], [1, null]]]]);
  });
  it("with nothing for today, the next one is named next, not due", () => {
    const s = plannerSections([row(0, "needs_footage"), row(1, "in_creation")], { who: () => null, dateOf: () => "2026-12-31", today: TODAY, known: true });
    expect(s.map((x) => [x.title, x.rows.map((r) => r.index)])).toEqual([["Next up", [1]], ["Upcoming", [0]]]);
  });
  it("an open post stays in the section it was opened in, whatever happens to it", () => {
    const rows = [row(0, "failed"), { ...row(1, "needs_footage"), shots: "1 of 4 shots filmed" }, row(2, "scheduled")];
    expect(group(rows)).toEqual({ today: [0], making: [1], done: [2] });
    expect(group(rows, { keep: { index: 1, id: "upcoming" } })).toEqual({ today: [0], upcoming: [1], done: [2] });
    // Opened as Next up, then scheduled: still there, and still called next.
    const s = plannerSections([row(1, "scheduled"), row(2, "needs_footage")], { who: () => null, dateOf: () => "2026-12-31", today: TODAY, known: true, keep: { index: 1, id: "today" } });
    expect(s.map((x) => [x.title, x.rows.map((r) => r.index)])).toEqual([["Next up", [1]], ["Upcoming", [2]]]);
    // Opened in Upcoming with nothing due: another post is next, not the one being worked on.
    expect(group([row(1, "needs_footage"), row(2, "needs_footage")], { keep: { index: 1, id: "upcoming" } })).toEqual({ today: [2], upcoming: [1] });
  });
  it("a handed-out video says why it needs someone, where it waits", () => {
    expect(plannerSections([row(0, "needs_footage")], { who: () => who({}), dateOf: () => "2026-12-28", today: TODAY, known: true, attention: () => "Its day has passed." })[0]).toMatchObject({ id: "waiting", rows: [{ note: "Its day has passed." }] });
  });
  it("on the day itself, a late hour is not called a passed day", () => {
    const note = (date: string) => plannerSections([row(0, "needs_footage")], { who: () => null, dateOf: () => date, today: TODAY, known: true, attention: () => "Its day has passed. Move it to another day or turn it down." })[0].rows[0].note;
    expect(note(TODAY)).toBe("Its planned time has passed. Move it to another day or turn it down.");
    expect(note("2026-12-28")).toMatch(/^Its day has passed/);
  });
  it("claims nothing by status until the Calendar is read", () => {
    const s = plannerSections([row(0, "failed"), row(1, "needs_footage")], { who: () => who({}), dateOf: () => TODAY, today: TODAY, known: false });
    expect(s.map((x) => [x.id, x.title, x.rows.length])).toEqual([["upcoming", "This week", 2]]);
  });
  it("orders by day and groups posts under it", () => {
    const dates = ["2027-01-02", "2026-12-30", "2026-12-30", "2026-12-31"];
    const s = plannerSections(dates.map((_, i) => row(i, "needs_footage")), { who: () => null, dateOf: (i) => dates[i], today: TODAY, known: true });
    expect(s[0].rows[0].index).toBe(1);
    expect(byDay(s[1].rows).map((g) => [g.date, g.rows.map((r) => r.index)])).toEqual([["2026-12-30", [2]], ["2026-12-31", [3]], ["2027-01-02", [0]]]);
  });
});

describe("a row's words", () => {
  it("names one action, and only a look at someone else's video", () => {
    expect(rowAction(row(0, "needs_footage"), null)).toBe("Add footage");
    expect(rowAction(row(0, "needs_footage"), who({}))).toBe("View");
    expect(rowAction(row(0, "ready_for_approval"), who({}))).toBe("Review");
  });
  it("never names something the viewer or the post can't do", () => {
    for (const s of ["needs_footage", "ready_to_create", "ready_for_approval", "failed"]) expect(rowAction(row(0, s), null, { canAct: false })).toBe("View");
    // Given only some shots: they film, someone else builds.
    expect(["needs_footage", "ready_to_create", "in_creation"].map((s) => rowAction(row(0, s), null, { canBuild: false }))).toEqual(["Add footage", "View", "View"]);
    for (const s of ["needs_footage", "ready_to_create"]) expect(rowAction(row(0, s), null, { photo: true })).toBe("Open");
  });
  it("counts what is done", () => expect(doneLine([row(0, "scheduled"), row(1, "published"), row(2, "scheduled")])).toBe("2 scheduled, 1 published"));
});
