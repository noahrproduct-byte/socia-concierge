import { describe, expect, it } from "vitest";
import { TASK_STAGES, activityLines, dueLabel, footageWhen, isYmd, mayMoveTask, nextDateFor, personLabel, readyRoleFor, responsibleFor, shortName, sortTasks, stageFromStatus, stageGroup, stageLabel, statusForStage, taskForPost, taskLine, taskWork, type Person } from "./teamWork";

// Thursday, 5 November 2026, local time.
const THU = new Date(2026, 10, 5, 15, 0, 0);

describe("nextDateFor", () => {
  it("finds the next date on that weekday, today included", () => {
    expect(nextDateFor("Thursday", THU)).toBe("2026-11-05");
    expect(nextDateFor("Friday", THU)).toBe("2026-11-06");
    expect(nextDateFor("Wednesday", THU)).toBe("2026-11-11");
    expect(nextDateFor("Monday", THU)).toBe("2026-11-09");
    expect(nextDateFor("Sun", THU)).toBe("2026-11-08");
  });
  it("gives nothing for a day it can't read", () => {
    expect(nextDateFor("Someday", THU)).toBeNull();
    expect(nextDateFor(null, THU)).toBeNull();
  });
});

describe("dueLabel", () => {
  it("says today, tomorrow, a date, or that it was due", () => {
    expect(dueLabel("2026-11-05", THU)).toEqual({ text: "Film by today", late: false });
    expect(dueLabel("2026-11-06", THU)).toEqual({ text: "Film by tomorrow", late: false });
    expect(dueLabel("2026-11-10", THU)?.text).toBe("Film by Tue, Nov 10");
    expect(dueLabel("2026-11-03", THU)).toEqual({ text: "Was due Tue, Nov 3", late: true });
    expect(dueLabel(null, THU)).toBeNull();
    expect(dueLabel("next week", THU)).toBeNull();
  });
  it("accepts only real dates", () => {
    expect(isYmd("2026-11-06")).toBe(true);
    expect(isYmd("2026-13-40")).toBe(false);
    expect(isYmd("06/11/2026")).toBe(false);
  });
});

describe("people", () => {
  it("names people by email, You, or their role", () => {
    expect(personLabel({ email: "umar@example.com", role: "member" }, false)).toBe("umar@example.com");
    expect(personLabel({ email: "noah@example.com", role: "owner" }, true)).toBe("You");
    expect(personLabel({ email: null, role: "owner" }, false)).toBe("The owner");
    expect(shortName("umar@example.com")).toBe("umar");
    expect(shortName("The owner")).toBe("The owner");
  });
  it("lets a Member mark drafts ready only when there are no approvals", () => {
    expect(readyRoleFor("member", false)).toBe("mark");
    expect(readyRoleFor("member", true)).toBe("review");
    expect(readyRoleFor("admin", false)).toBe("review");
    expect(readyRoleFor("owner", false)).toBe("review");
  });
});

describe("tasks", () => {
  const t = (over: Partial<{ planId: string; day: string | null; assigneeId: string; status: "open" | "done"; dueOn: string | null; createdAt: string }>) => ({
    planId: "p1", day: "Thursday", assigneeId: "m", status: "open" as const, dueOn: null, createdAt: "2026-11-01T00:00:00Z", ...over,
  });

  it("finishes the viewer's own open task for the same plan and day", () => {
    const mine = t({});
    const tasks = [t({ assigneeId: "someone-else" }), t({ status: "done" }), mine];
    expect(taskForPost(tasks, { planId: "p1", planDay: "thursday" }, "m")).toBe(mine);
  });
  it("finishes nothing for a post that isn't from the plan, or another day", () => {
    expect(taskForPost([t({})], { planId: null, planDay: "Thursday" }, "m")).toBeNull();
    expect(taskForPost([t({})], { planId: "p1", planDay: "Friday" }, "m")).toBeNull();
    expect(taskForPost([t({})], { planId: "p2", planDay: "Thursday" }, "m")).toBeNull();
  });
  it("puts open tasks first, soonest due first", () => {
    const sorted = sortTasks([
      t({ status: "done", dueOn: "2026-11-01" }),
      t({ dueOn: null }),
      t({ dueOn: "2026-11-08" }),
      t({ dueOn: "2026-11-06" }),
    ]);
    expect(sorted.map((x) => `${x.status}:${x.dueOn}`)).toEqual(["open:2026-11-06", "open:2026-11-08", "open:null", "done:2026-11-01"]);
  });
});

describe("activityLines", () => {
  const people = new Map<string, Person>([
    ["o", { userId: "o", role: "owner", label: "You", isYou: true }],
    ["m", { userId: "m", role: "member", label: "umar@example.com", isYou: false }],
  ]);
  it("writes each event as a sentence, newest first", () => {
    const lines = activityLines([
      { kind: "added", at: "2026-11-04T10:00:00Z", actorId: "m", title: "Walk in through the door", href: "/create?post=1" },
      { kind: "assigned", at: "2026-11-03T10:00:00Z", actorId: "o", otherId: "m", title: "Walk in through the door" },
      { kind: "ready", at: "2026-11-05T10:00:00Z", actorId: "m", title: "Walk in through the door" },
      { kind: "assigned", at: "2026-11-02T10:00:00Z", actorId: "o", otherId: "o", title: "Pastry close-up" },
    ], people);
    expect(lines.map((l) => l.text)).toEqual([
      "umar@example.com marked ready for review “Walk in through the door”",
      "umar@example.com added “Walk in through the door”",
      "You gave umar@example.com “Walk in through the door”",
      "You gave yourself “Pastry close-up”",
    ]);
    expect(lines[1].href).toBe("/create?post=1");
  });
  it("names someone who left the workspace honestly", () => {
    expect(activityLines([{ kind: "finished", at: "2026-11-04T10:00:00Z", actorId: "gone", title: "X" }], people)[0].text).toBe("Someone who left finished “X”");
  });
});

describe("task stages", () => {
  const owner = { canAssign: true, isAssignee: false };
  const assignee = { canAssign: false, isAssignee: true };
  const other = { canAssign: false, isAssignee: false };

  it("maps tasks made before stages to what they meant", () => {
    expect(stageFromStatus("open", null)).toBe("assigned");
    expect(stageFromStatus("open", "post-1")).toBe("footage_uploaded");
    expect(stageFromStatus("done", null)).toBe("completed");
    expect(TASK_STAGES.map(statusForStage)).toEqual(["open", "open", "open", "open", "done", "done"]);
  });

  it("lets the person it's for start, send for review and complete it", () => {
    expect(mayMoveTask(assignee, "assigned", "in_progress").ok).toBe(true);
    expect(mayMoveTask(assignee, "in_progress", "footage_uploaded").ok).toBe(true);
    expect(mayMoveTask(assignee, "needs_changes", "footage_uploaded").ok).toBe(true);
    expect(mayMoveTask(assignee, "footage_uploaded", "completed").ok).toBe(true);
    expect(mayMoveTask(assignee, "approved", "completed").ok).toBe(true);
    expect(mayMoveTask(assignee, "assigned", "completed").ok).toBe(true);
  });

  it("never lets the person it's for review their own footage or skip a request for changes", () => {
    expect(mayMoveTask(assignee, "footage_uploaded", "approved")).toEqual({ ok: false, error: "Only the owner or an admin can review footage." });
    expect(mayMoveTask(assignee, "footage_uploaded", "needs_changes").ok).toBe(false);
    expect(mayMoveTask(assignee, "needs_changes", "completed").ok).toBe(false);
    expect(mayMoveTask(assignee, "completed", "assigned").ok).toBe(false);
  });

  it("lets nobody else move it", () => {
    for (const to of TASK_STAGES) expect(mayMoveTask(other, "assigned", to).ok).toBe(false);
  });

  it("lets the owner and admins set any stage, with a note when they ask for changes", () => {
    expect(mayMoveTask(owner, "footage_uploaded", "approved").ok).toBe(true);
    expect(mayMoveTask(owner, "footage_uploaded", "needs_changes", "  ").ok).toBe(false);
    expect(mayMoveTask(owner, "footage_uploaded", "needs_changes", "Film it closer").ok).toBe(true);
    expect(mayMoveTask(owner, "completed", "assigned").ok).toBe(true);
    expect(mayMoveTask(owner, "approved", "approved").ok).toBe(false);
  });

  it("names stages and groups them as the owner reads a plan", () => {
    expect(TASK_STAGES.map(stageLabel)).toEqual(["Needs footage", "In progress", "Waiting for review", "Needs changes", "Approved", "Completed"]);
    expect(TASK_STAGES.map(stageGroup)).toEqual(["unfinished", "unfinished", "review", "unfinished", "done", "done"]);
    for (const s of TASK_STAGES) expect(stageLabel(s)).not.toMatch(/—/);
  });

  it("says what the task is in one line", () => {
    expect(taskLine({ title: "Video A", shot: -1, shotLabel: null, stage: "assigned" })).toBe("Video A, Film the whole video, Needs footage");
    expect(taskLine({ title: "Video A", shot: 1, shotLabel: "Product demonstration", stage: "needs_changes" })).toBe("Video A, Film shot 2, Product demonstration, Needs changes");
    expect(taskWork({ shot: 0, shotLabel: null })).toBe("Film shot 1");
  });

  it("finds who is responsible for a shot: its own person, else the whole video's", () => {
    const tasks = [{ id: "v", itemId: "A", shot: -1 }, { id: "s", itemId: "A", shot: 2 }, { id: "b", itemId: "B", shot: 0 }];
    expect(responsibleFor(tasks, "A", 2)?.id).toBe("s");
    expect(responsibleFor(tasks, "A", 1)?.id).toBe("v");
    expect(responsibleFor(tasks, "A", -1)?.id).toBe("v");
    expect(responsibleFor(tasks, "B", 1)).toBeNull();
    expect(responsibleFor(tasks, "C", -1)).toBeNull();
  });

  it("says when footage came in, and nothing when it hasn't", () => {
    expect(footageWhen(null)).toBeNull();
    expect(footageWhen("not a date")).toBeNull();
    expect(footageWhen("2026-12-17T15:05:00Z", new Date("2026-12-20T00:00:00Z"))).toMatch(/^Footage added Thu, Dec 17, /);
  });
});
