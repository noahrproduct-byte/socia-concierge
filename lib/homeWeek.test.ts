import { describe, expect, it } from "vitest";
import { homeWeek, type WeekCalRow, type WeekChip, type WeekTimed } from "./homeWeek";

// The week of Monday 2026-12-21, in New York; "now" is Tuesday 9am there.
const base = { weekStart: "2026-12-21", timeZone: "America/New_York", now: new Date("2026-12-22T14:00:00Z") };
const at = (day: string, hour = 17) => `${day}T${String(hour).padStart(2, "0")}:00:00Z`;
const cal = (id: string, day: string, status: string, extra: Partial<WeekCalRow> = {}): WeekCalRow => ({ id, at: at(day), status, title: `Post ${id}`, mediaId: null, ...extra });
const ig = (id: string, day: string, hour = 17): WeekTimed => ({ id, t: at(day, hour), format: "Reel" });
const chip = (date: string, status: WeekChip["status"], extra: Partial<WeekChip> = {}): WeekChip => ({ date, status, postIds: [], posted: null, platform: "Instagram", ...extra });
const run = (chips: WeekChip[], calendar: WeekCalRow[] = [], timed: WeekTimed[] = []) => homeWeek({ ...base, chips, calendar, timed });
const keys = (r: ReturnType<typeof homeWeek>) => r.extras.map((x) => `${x.key}:${x.status}:${x.date}`);

describe("homeWeek: each real post once", () => {
  it("shows Calendar posts and Instagram posts no plan post stands for", () => {
    const r = run([], [cal("a", "2026-12-24", "scheduled"), cal("b", "2026-12-27", "draft")], [ig("m1", "2026-12-21")]);
    expect(keys(r)).toEqual(["p:m1:posted:2026-12-21", "c:a:scheduled:2026-12-24", "c:b:draft:2026-12-27"]);
  });

  it("keeps a plan post's own entry and the editor's saved post on its chip (link 1)", () => {
    const r = run([chip("2026-12-23", "ready_for_approval", { postIds: ["entry", "saved"] })], [cal("entry", "2026-12-23", "draft"), cal("saved", "2026-12-23", "draft")]);
    expect(r.extras).toEqual([]);
  });

  it("matches a plan post published to Instagram by the platform's id, whatever day it went out (link 2)", () => {
    // Planned for Tuesday, went out Wednesday: one chip, no second "Posted".
    const r = run([chip("2026-12-22", "published", { postIds: ["e"] })], [cal("e", "2026-12-23", "published", { mediaId: "m9" })], [ig("m9", "2026-12-23"), ig("m10", "2026-12-23")]);
    expect(keys(r)).toEqual(["p:m10:posted:2026-12-23"]);
  });

  it("does not hide another day's unplanned Instagram post because a plan post went out elsewhere", () => {
    const r = run([chip("2026-12-23", "published", { postIds: ["yt"] })], [cal("yt", "2026-12-23", "published")], [ig("m1", "2026-12-23")]);
    expect(keys(r)).toEqual(["p:m1:posted:2026-12-23"]);
  });

  it("matches an Already posted mark by the picked post's id (link 3)", () => {
    const r = run([chip("2026-12-22", "published", { posted: { mediaId: "m5", at: at("2026-12-22"), platform: "instagram" } })], [], [ig("m5", "2026-12-22"), ig("m6", "2026-12-24")]);
    expect(keys(r)).toEqual(["p:m6:posted:2026-12-24"]);
  });

  it("lets an Already posted mark with no id stand for one Instagram post on its plan day (link 4)", () => {
    // A hand mark stores when it was marked, never when it went out (lib/todayContent passes only publishedAt): marked
    // on Tuesday, the Monday post is the one it stands for, and Tuesday's unplanned Reel stays.
    const r = run([chip("2026-12-21", "published", { posted: { mediaId: null, at: null, platform: null } })], [], [ig("m1", "2026-12-21", 15), ig("m2", "2026-12-22", 18)]);
    expect(keys(r)).toEqual(["p:m2:posted:2026-12-22"]);
  });

  it("uses the day a mark says the post went out, when it says", () => {
    const r = run([chip("2026-12-21", "published", { posted: { mediaId: null, at: at("2026-12-23"), platform: "instagram" } })], [], [ig("m1", "2026-12-21"), ig("m2", "2026-12-23")]);
    expect(keys(r)).toEqual(["p:m1:posted:2026-12-21"]);
  });

  it("does not take an Instagram post for a mark with no platform on a plan post for another platform", () => {
    const r = run([chip("2026-12-22", "published", { platform: "TikTok", posted: { mediaId: null, at: null, platform: null } })], [], [ig("m1", "2026-12-22")]);
    expect(keys(r)).toEqual(["p:m1:posted:2026-12-22"]);
  });

  it("does not take an Instagram post for an Already posted mark on another platform", () => {
    const r = run([chip("2026-12-22", "published", { posted: { mediaId: null, at: null, platform: "tiktok" } })], [], [ig("m1", "2026-12-22")]);
    expect(keys(r)).toEqual(["p:m1:posted:2026-12-22"]);
  });

  it("shows a skipped plan post's Calendar post that still went out, and hides its draft", () => {
    const skippedOut = run([chip("2026-12-21", "skipped", { postIds: ["e"] })], [cal("e", "2026-12-21", "published", { mediaId: "m1" })], [ig("m1", "2026-12-21")]);
    expect(keys(skippedOut)).toEqual(["p:m1:posted:2026-12-21"]);
    const skippedPending = run([chip("2026-12-24", "skipped", { postIds: ["e"] })], [cal("e", "2026-12-24", "scheduled")]);
    expect(keys(skippedPending)).toEqual(["c:e:scheduled:2026-12-24"]);
    expect(run([chip("2026-12-24", "skipped", { postIds: ["e"] })], [cal("e", "2026-12-24", "draft")]).extras).toEqual([]);
  });

  it("shows a published Calendar post with no Instagram id, even on a day Instagram has a post", () => {
    const r = run([], [cal("yt", "2026-12-22", "published")], [ig("m1", "2026-12-22")]);
    expect(keys(r)).toEqual(["p:m1:posted:2026-12-22", "c:yt:posted:2026-12-22"]);
  });

  it("counts a post that went out on Instagram but failed elsewhere as out on Instagram, once", () => {
    // lib/publishing/status.ts: any failed destination makes the whole post "failed", but it carries the Instagram id.
    const planned = run([chip("2026-12-22", "published", { postIds: ["e"] })], [cal("e", "2026-12-22", "failed", { mediaId: "m1" })], [ig("m1", "2026-12-22")]);
    expect(planned.extras).toEqual([]);
    const unplanned = run([], [cal("c", "2026-12-22", "failed", { mediaId: "m1" })], [ig("m1", "2026-12-22")]);
    expect(keys(unplanned)).toEqual(["p:m1:posted:2026-12-22"]);
    // Before Instagram's list has it (or with Instagram not live): still posted, never "Didn't go out".
    expect(keys(run([], [cal("c", "2026-12-22", "failed", { mediaId: "m1" })], []))).toEqual(["c:c:posted:2026-12-22"]);
    // A skipped plan post's Calendar post that went out on Instagram shows too.
    expect(keys(run([chip("2026-12-22", "skipped", { postIds: ["c"] })], [cal("c", "2026-12-22", "failed", { mediaId: "m1" })], []))).toEqual(["c:c:posted:2026-12-22"]);
    // A failed post with no Instagram id didn't go out anywhere SOCIA can see.
    expect(keys(run([], [cal("f", "2026-12-22", "failed")], []))).toEqual(["c:f:failed:2026-12-22"]);
  });

  it("shows a published Calendar post once when Instagram's list has it", () => {
    const r = run([], [cal("c", "2026-12-22", "published", { mediaId: "m1" })], [ig("m1", "2026-12-22")]);
    expect(keys(r)).toEqual(["p:m1:posted:2026-12-22"]);
  });

  it("shows a second Calendar post made from the same plan day that no chip stands for", () => {
    const r = run([chip("2026-12-23", "scheduled", { postIds: ["e"] })], [cal("e", "2026-12-23", "scheduled"), cal("dup", "2026-12-23", "scheduled")]);
    expect(keys(r)).toEqual(["c:dup:scheduled:2026-12-23"]);
  });

  it("leaves out cancelled posts and posts outside the week, and dates by the brand's time zone", () => {
    // 2026-12-28T03:00Z is still Sunday the 27th in New York.
    const r = run([], [cal("x", "2026-12-24", "cancelled"), cal("y", "2026-12-29", "scheduled"), { id: "z", at: "2026-12-28T03:00:00Z", status: "scheduled", title: "Late", mediaId: null }]);
    expect(keys(r)).toEqual(["c:z:scheduled:2026-12-27"]);
  });

  it("gives no week without a week start", () => {
    expect(homeWeek({ ...base, weekStart: null, chips: [], calendar: [cal("a", "2026-12-23", "scheduled")], timed: [] }).extras).toEqual([]);
  });
});

describe("homeWeek: what goes out next", () => {
  it("finds the next scheduled post in three days from the whole Calendar, past any number of drafts", () => {
    const drafts = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"].map((d, k) => cal(`d${k}`, d, "draft"));
    const r = run([], [...drafts, cal("s", "2026-12-24", "scheduled", { title: "Thursday video" })]);
    expect(r.soon).toEqual({ at: at("2026-12-24"), title: "Thursday video" });
  });

  it("never counts drafts, past posts or posts more than three days out", () => {
    expect(run([], [cal("d", "2026-12-23", "draft"), cal("p", "2026-12-21", "scheduled"), cal("f", "2026-12-26", "scheduled")]).soon).toBeNull();
  });

  it("counts a post going out now, whose time has already come", () => {
    expect(run([], [{ id: "g", at: "2026-12-22T13:58:00Z", status: "publishing", title: "Now", mediaId: null }]).soon?.title).toBe("Now");
  });

  it("does not count a post stuck in publishing for days as going out", () => {
    expect(run([], [{ id: "old", at: "2026-12-18T13:00:00Z", status: "publishing", title: "Old", mediaId: null }]).soon).toBeNull();
  });

  it("marks a post stuck in publishing Not out yet on the week, never Going out now", () => {
    const r = run([], [
      { id: "old", at: "2026-12-21T09:00:00Z", status: "publishing", title: "Old", mediaId: null },
      { id: "now", at: "2026-12-22T13:58:00Z", status: "publishing", title: "Now", mediaId: null },
    ]);
    expect(keys(r)).toEqual(["c:old:stuck:2026-12-21", "c:now:publishing:2026-12-22"]);
  });

  it("does not name a post already on Instagram as the next to go out", () => {
    const r = run([], [
      { id: "ig", at: "2026-12-22T13:58:00Z", status: "publishing", title: "Out on Instagram", mediaId: "m9" },
      { id: "later", at: "2026-12-23T10:00:00Z", status: "scheduled", title: "Later", mediaId: null },
    ]);
    expect(r.soon?.title).toBe("Later");
    expect(keys(r)).toContain("c:ig:posted:2026-12-22");
  });
});
