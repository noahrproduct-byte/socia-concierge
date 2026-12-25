import { describe, expect, it } from "vitest";
import { mostUrgent, postOf, stepsAside, waitingFor, weekRows, whoHas } from "./plannerWeek";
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
    const rows = weekRows(items, [0, 1, 2, 3], () => ({}));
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
    const rows = weekRows(items, [0, 1, 2, 3], (i) => ({ calendar: postOf(o(i)) }));
    expect(rows.map((r) => r.status)).toEqual(["ready_for_approval", "needs_footage", "scheduled", "skipped"]);
    expect(mostUrgent(rows)?.index).toBe(0);
  });

  it("a post stuck in publishing reads Not out yet, and comes second in urgency", () => {
    const items = [item("Monday"), item("Tuesday"), item("Wednesday")];
    const o = (i: number): ItemOutcome | null =>
      i === 0 ? out("draft", { hasMedia: true }) : i === 1 ? out("publishing", { hasMedia: true, scheduledAt: "2026-12-21T09:00:00Z" }) : out("failed", { hasMedia: true });
    const rows = weekRows(items, [0, 1, 2], (i) => ({ calendar: postOf(o(i)) }), new Date("2026-12-22T14:00:00Z"));
    expect(rows.map((r) => [r.status, r.label])).toEqual([["ready_for_approval", "Ready for approval"], ["stuck", "Not out yet"], ["failed", "Didn't go out"]]);
    expect(mostUrgent(rows.slice(0, 2))?.index).toBe(1);
    // Without a clock it reads as before.
    expect(weekRows(items, [1], (i) => ({ calendar: postOf(o(i)) }))[0].status).toBe("scheduled");
  });

  it("a post marked posted outside SOCIA is not read as a Calendar post", () => {
    expect(postOf(out("published", { manual: "manual" }))).toBeNull();
    expect(postOf(out("unscheduled"))).toBeNull();
    expect(postOf(out("failed"))?.state).toBe("failed");
  });

  it("keeps the order it is given (the week's order)", () => {
    const rows = weekRows([item("Friday"), item("Monday")], [1, 0], () => ({}));
    expect(rows.map((r) => r.day)).toEqual(["Monday", "Friday"]);
  });
});

describe("the Planner week, more cases", () => {
  it("counts a shot marked filmed and not a skipped one", () => {
    const beats = [{ label: "a", from: 0, to: 3, show: "x", filmed: true }, { label: "b", from: 3, to: 6, show: "y", takes: { clips: [], chosen: null, skipped: true } }, { label: "c", from: 6, to: 9, show: "z" }];
    const [r] = weekRows([item("Monday", { beats: beats as PlanItem["beats"] })], [0], () => ({}));
    expect(r.shots).toBe("1 of 3 shots filmed");
  });

  it("posted outside SOCIA is published; a failed post isn't in progress; changes asked is in creation", () => {
    const items = [item("Monday", { posted: { at: "", source: "manual" } as PlanItem["posted"] }), item("Tuesday"), item("Wednesday"), item("Thursday", { animated: true })];
    const o = (i: number): ItemOutcome | null => (i === 1 ? out("failed") : i === 2 ? out("draft", { hasMedia: true, review: "rejected" }) : null);
    const rows = weekRows(items, [0, 1, 2, 3], (i) => ({ calendar: postOf(o(i)) }));
    expect(rows.map((r) => r.status)).toEqual(["published", "failed", "in_creation", "ready_to_create"]);
    expect(mostUrgent(rows)?.index).toBe(1);
  });
});

describe("the Planner reads the same facts as Home", () => {
  it("a built video the editor saved without a plan link, and a team approval sent back", () => {
    const items = [item("Monday", { built: { project: "p1" } } as Partial<PlanItem>), item("Tuesday")];
    const facts = (i: number) => i === 0
      ? { calendar: null, buildPost: { state: "scheduled" as const, hasMedia: true, scheduledAt: "2026-12-22T18:00:00Z" } }
      : { calendar: { state: "draft" as const, hasMedia: true, scheduledAt: null, approval: "changes_requested" as const } };
    const rows = weekRows(items, [0, 1], facts);
    expect(rows.map((r) => r.status)).toEqual(["scheduled", "in_creation"]);
    expect(rows[0].result.post?.scheduledAt).toBe("2026-12-22T18:00:00Z");
  });
});

describe("who has a video", () => {
  const people = [
    { userId: "o", role: "owner" as const, label: "noah@x.com", isYou: true },
    { userId: "u", role: "member" as const, label: "umar@x.com", isYou: false },
    { userId: "s", role: "member" as const, label: "sam@x.com", isYou: false },
  ];
  const beats = [{ label: "Hook" }, { label: "Demo" }, { label: "Proof" }, { label: "End" }];
  const item = { id: "a", beats };
  const t = (shot: number, assigneeId: string, extra: { shotLabel?: string | null; status?: "open" | "done"; itemId?: string; dueOn?: string } = {}) => ({ itemId: "a", shot, assigneeId, shotLabel: shot >= 0 ? beats[shot]?.label ?? null : null, status: "open" as const, ...extra });
  it("is null when nothing is handed out, or for another post", () => {
    expect(whoHas([], people, item)).toBeNull();
    expect(whoHas([t(-1, "u", { itemId: "b" })], people, item)).toBeNull();
    expect(whoHas([t(-1, "u")], people, { beats })).toBeNull();
  });
  it("names the whole video's person", () => {
    expect(whoHas([t(-1, "u")], people, item)).toMatchObject({ text: "umar", mine: false, handed: true });
    expect(whoHas([t(-1, "o")], people, item)).toMatchObject({ text: "You", mine: true, handed: false, wholeMine: true, myShots: 0 });
  });
  it("counts shots handed to others, not the whole video's person's own shots", () => {
    expect(whoHas([t(-1, "u"), t(2, "s"), t(3, "u")], people, item)).toMatchObject({ text: "umar, 1 shot to sam", mine: false });
    expect(whoHas([t(0, "o"), t(1, "s")], people, item)).toMatchObject({ text: "2 shots to you and sam", mine: true, handed: false, wholeMine: false, myShots: 1 });
  });
  it("leaves out finished tasks and shots changed after they were handed out, as the open post does", () => {
    expect(whoHas([t(-1, "o", { status: "done" })], people, item)).toBeNull();
    expect(whoHas([t(1, "o", { shotLabel: "The old demo" })], people, item)).toBeNull();
    expect(whoHas([t(9, "o", { shotLabel: "Gone" })], people, item)).toBeNull();
  });
  it("gives the viewer's own deadline, late or not", () => {
    const now = new Date(2026, 11, 23);
    expect(whoHas([t(-1, "u", { dueOn: "2026-12-26" }), t(1, "o", { dueOn: "2026-12-24" })], people, item, now)?.due).toEqual({ text: "Film by tomorrow", late: false });
    expect(whoHas([t(-1, "u", { dueOn: "2026-12-21" })], people, item, now)?.due?.late).toBe(true);
    expect(whoHas([t(-1, "u")], people, item, now)?.due).toBeNull();
    expect(whoHas([t(-1, "u", { dueOn: "2026-12-24" })], people, item, now)?.due?.text).toBe("Due tomorrow");
  });
  it("names who films the whole video and keeps it open when a shot is the viewer's", () => {
    const r = whoHas([t(-1, "u"), t(1, "o")], people, item);
    expect(r).toMatchObject({ holder: null, handed: true, mine: true, aside: false });
    expect(whoHas([t(-1, "u")], people, item)).toMatchObject({ holder: "umar", aside: true });
  });
  it("names someone no longer in the workspace", () => {
    expect(whoHas([t(-1, "x")], people, item)).toMatchObject({ text: "Someone who left", mine: false, handed: false });
  });
});

describe("stepsAside", () => {
  const w = (o: Partial<Parameters<typeof stepsAside>[0] & object> = {}) => ({ text: "umar", mine: false, handed: true, due: null, wholeMine: false, myShots: 0, left: false, ...o });
  const member = { canAssign: false, locked: true, hasAnyTask: false };
  it("steps back for a teammate with nothing on the video", () => expect(stepsAside(w(), member)).toBe(true));
  it("never for owners or admins", () => expect(stepsAside(w(), { ...member, canAssign: true })).toBe(false));
  it("not on a plan the teammate can change", () => expect(stepsAside(w(), { ...member, locked: false })).toBe(false));
  it("not when a task of theirs, even a finished one, is on it", () => expect(stepsAside(w(), { ...member, hasAnyTask: true })).toBe(false));
  it("not when it is theirs", () => expect(stepsAside(w({ mine: true }), member)).toBe(false));
  it("not when the whole video is held by someone who left", () => expect(stepsAside(w({ handed: false, left: true }), member)).toBe(false));
  it("not with nobody on it", () => expect(stepsAside(null, member)).toBe(false));
});

describe("waitingFor", () => {
  it("names the person, or the role when there is no email", () => {
    expect(waitingFor("umar")).toBe("Waiting for umar's footage");
    expect(waitingFor("The owner")).toBe("Waiting for footage from the owner");
    expect(waitingFor("An admin")).toBe("Waiting for footage from an admin");
    expect(waitingFor(null)).toBe("Waiting for footage");
  });
});
