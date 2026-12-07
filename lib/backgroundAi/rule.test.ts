import { describe, expect, it } from "vitest";
import {
  ACTIVE_WINDOW_DAYS, activityIndex, competitorsChanged, count, decide, emptyCounts, nextNotes, pauseLine, pauseState, withinWindow,
  type BrandActivity, type RuleInput,
} from "./rule";

const NOW = new Date("2026-12-06T12:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => NOW.getTime() - days * DAY;
// Opens recorded for a month: "never opened" means never opened.
const covered = ago(40);
const act = (over: Partial<BrandActivity> = {}): BrandActivity => ({ lastUsedAt: null, accountLastUsedAt: null, coveredSince: covered, ...over });
const input = (over: Partial<RuleInput> = {}): RuleInput => ({ now: NOW, activity: act(), isDefault: false, paused: false, switchOff: false, ...over });

describe("the active-brand window", () => {
  it(`is ${ACTIVE_WINDOW_DAYS} days, and the last moment of it still counts`, () => {
    expect(ACTIVE_WINDOW_DAYS).toBe(14);
    expect(withinWindow(ago(14), NOW)).toBe(true);
    expect(withinWindow(ago(14) - 1, NOW)).toBe(false);
    expect(withinWindow(null, NOW)).toBe(false);
  });

  it("runs for a brand opened inside the window, pauses one opened just before it", () => {
    expect(decide(input({ activity: act({ lastUsedAt: ago(0.1) }) }))).toEqual({ run: true, why: "in_use" });
    expect(decide(input({ activity: act({ lastUsedAt: ago(14) }) }))).toEqual({ run: true, why: "in_use" });
    expect(decide(input({ activity: act({ lastUsedAt: ago(14) - 1 }) }))).toEqual({ run: false, reason: "inactive" });
    expect(decide(input({ activity: act({ lastUsedAt: null }) }))).toEqual({ run: false, reason: "inactive" });
  });

  it("counts the default brand as in use whenever the account was used, but not another brand", () => {
    const usedElsewhere = act({ lastUsedAt: null, accountLastUsedAt: ago(2) });
    expect(decide(input({ isDefault: true, activity: usedElsewhere }))).toEqual({ run: true, why: "default_brand" });
    expect(decide(input({ isDefault: false, activity: usedElsewhere }))).toEqual({ run: false, reason: "inactive" });
    // An account nobody signed in to lately: even its default brand pauses.
    expect(decide(input({ isDefault: true, activity: act({ accountLastUsedAt: ago(20) }) }))).toEqual({ run: false, reason: "inactive" });
  });

  it("keeps today's behaviour until opens have been recorded for a whole window", () => {
    expect(decide(input({ activity: act({ coveredSince: null }) }))).toEqual({ run: true, why: "history_short" });
    expect(decide(input({ activity: act({ coveredSince: ago(13) }) }))).toEqual({ run: true, why: "history_short" });
    expect(decide(input({ activity: act({ coveredSince: ago(14) }) }))).toEqual({ run: false, reason: "inactive" });
  });
});

describe("what stops automatic AI before the window is looked at", () => {
  it("doesn't spend when the activity can't be read (a job that can't see doesn't spend)", () => {
    expect(decide(input({ activity: null }))).toEqual({ run: false, reason: "unreadable" });
    expect(decide(input({ activity: null, promised: true }))).toEqual({ run: false, reason: "unreadable" });
  });

  it("never runs for a paused or removed brand, even one in use", () => {
    expect(decide(input({ paused: true, activity: act({ lastUsedAt: ago(1) }) }))).toEqual({ run: false, reason: "paused" });
  });

  it("honours the brand's switch, and doesn't spend when the switch can't be read", () => {
    const inUse = act({ lastUsedAt: ago(1) });
    expect(decide(input({ switchOff: true, activity: inUse }))).toEqual({ run: false, reason: "switched_off" });
    expect(decide(input({ switchOff: null, activity: inUse }))).toEqual({ run: false, reason: "unreadable" });
  });

  it("keeps what the customer switched on themselves while the brand is in use, and pauses it when not", () => {
    expect(decide(input({ promised: true, switchOff: true, activity: act({ lastUsedAt: ago(1) }) }))).toEqual({ run: true, why: "in_use" });
    expect(decide(input({ promised: true, switchOff: null, activity: act({ lastUsedAt: ago(1) }) }))).toEqual({ run: true, why: "in_use" });
    expect(decide(input({ promised: true, activity: act({ lastUsedAt: ago(30) }) }))).toEqual({ run: false, reason: "inactive" });
  });
});

describe("nothing new since the last result", () => {
  const inUse = act({ lastUsedAt: ago(1) });
  it("skips a brand in use where nothing new appeared, until the result is four weeks old", () => {
    expect(decide(input({ activity: inUse, changed: false, resultAt: ago(8) }))).toEqual({ run: false, reason: "unchanged" });
    expect(decide(input({ activity: inUse, changed: false, resultAt: ago(28) }))).toEqual({ run: true, why: "in_use" });
  });
  it("runs when something is new, when it can't be told, or when there is no result", () => {
    expect(decide(input({ activity: inUse, changed: true, resultAt: ago(8) })).run).toBe(true);
    expect(decide(input({ activity: inUse, changed: null, resultAt: ago(8) })).run).toBe(true);
    expect(decide(input({ activity: inUse, changed: false, resultAt: null })).run).toBe(true);
  });
  it("reports an unused brand as unused, not as unchanged", () => {
    expect(decide(input({ activity: act({ lastUsedAt: ago(20) }), changed: false, resultAt: ago(8) }))).toEqual({ run: false, reason: "inactive" });
  });
});

describe("reading the opens", () => {
  it("keeps the latest open per brand and per account, and ignores rows without a brand", () => {
    const idx = activityIndex([
      { user_id: "u1", created_at: "2026-12-01T00:00:00Z", props: { brand: "default" } },
      { user_id: "u1", created_at: "2026-12-04T00:00:00Z", props: { brand: "default" } },
      { user_id: "u1", created_at: "2026-12-05T00:00:00Z", props: { brand: "w2" } },
      { user_id: "u2", created_at: "2026-12-05T00:00:00Z", props: {} },
      { user_id: null, created_at: "2026-12-05T00:00:00Z", props: { brand: "default" } },
    ]);
    expect(idx.brands.get("u1:default")).toBe(Date.parse("2026-12-04T00:00:00Z"));
    expect(idx.brands.get("u1:w2")).toBe(Date.parse("2026-12-05T00:00:00Z"));
    expect(idx.accounts.get("u1")).toBe(Date.parse("2026-12-05T00:00:00Z"));
    expect(idx.accounts.has("u2")).toBe(false);
  });
});

describe("competitor posts since the last research", () => {
  const since = "2026-11-28T00:00:00Z";
  const snap = (handle: string, fetched: string | null, ...times: string[]) => ({ handle, fetched_at: fetched, media: times.map((timestamp) => ({ timestamp })) });
  it("is true when any tracked account posted after it", () => {
    expect(competitorsChanged(["a", "b"], [snap("a", "2026-12-05T00:00:00Z", "2026-11-20T00:00:00Z"), snap("b", "2026-12-05T00:00:00Z", "2026-12-01T00:00:00Z")], since)).toBe(true);
  });
  it("is false only when every tracked account was read since and none posted", () => {
    expect(competitorsChanged(["a", "@B"], [snap("a", "2026-12-05T00:00:00Z", "2026-11-20T00:00:00Z"), snap("b", "2026-12-05T00:00:00Z")], since)).toBe(false);
  });
  it("is unknown without tracked accounts, a reading since, or a last research", () => {
    expect(competitorsChanged([], [], since)).toBeNull();
    expect(competitorsChanged(["a", "b"], [snap("a", "2026-12-05T00:00:00Z")], since)).toBeNull();
    expect(competitorsChanged(["a"], [snap("a", "2026-11-01T00:00:00Z")], since)).toBeNull();
    expect(competitorsChanged(["a"], [snap("a", "2026-12-05T00:00:00Z")], null)).toBeNull();
  });
});

describe("counts and pause notes", () => {
  it("counts every decision under one heading", () => {
    const c = emptyCounts();
    for (const d of [{ run: true, why: "in_use" }, { run: false, reason: "inactive" }, { run: false, reason: "unchanged" }, { run: false, reason: "switched_off" }, { run: false, reason: "paused" }, { run: false, reason: "unreadable" }] as const) count(c, d);
    expect(c).toEqual({ considered: 6, ran: 1, skippedInactive: 1, skippedUnchanged: 1, skippedSwitchedOff: 1, skippedPaused: 1, skippedUnreadable: 1 });
  });

  it("notes 'not in use' once, keeps when it began, and clears it on any decision that found the brand in use", () => {
    const first = nextNotes({}, "niche_scan", { run: false, reason: "inactive" }, NOW)!;
    expect(first.niche_scan).toEqual({ since: NOW.toISOString() });
    expect(nextNotes(first, "niche_scan", { run: false, reason: "inactive" }, new Date(NOW.getTime() + DAY))).toBeNull();
    for (const d of [{ run: true, why: "in_use" }, { run: false, reason: "switched_off" }, { run: false, reason: "unchanged" }] as const) {
      expect(nextNotes(first, "niche_scan", d, NOW)).toEqual({});
    }
    // Paused or unreadable say nothing about use: the note stays as it is.
    expect(nextNotes(first, "niche_scan", { run: false, reason: "paused" }, NOW)).toBeNull();
    expect(nextNotes(first, "niche_scan", { run: false, reason: "unreadable" }, NOW)).toBeNull();
    // The switch is never written down: a screen reads it.
    expect(nextNotes({}, "niche_scan", { run: false, reason: "switched_off" }, NOW)).toBeNull();
  });
});

describe("what a screen shows for a gated result", () => {
  const note = { since: NOW.toISOString() };
  it("follows the switch as read now, whatever was noted", () => {
    expect(pauseState(false, null)).toBe("switched_off");
    expect(pauseState(false, note)).toBe("switched_off");
    expect(pauseState(true, null)).toBeNull();
  });
  it("shows a 'not in use' pause only while the note stands, and never calls an unread switch on or off", () => {
    expect(pauseState(true, note)).toBe("inactive");
    expect(pauseState(null, note)).toBe("inactive");
    expect(pauseState(null, null)).toBeNull();
  });
  it("ignores the general switch where the customer's own switch governs the job", () => {
    expect(pauseState(false, null, false)).toBeNull();
    expect(pauseState(false, note, false)).toBe("inactive");
  });

  it("says why and when in one plain line, without em dashes", () => {
    const inactive = pauseLine("inactive", { lastUpdated: "Nov 20" });
    expect(inactive).toBe("Automatic updates were paused because this brand hadn't been used lately. They restart with the next update now that you're back. Last updated Nov 20.");
    expect(pauseLine("switched_off", { lastUpdated: "Dec 6" })).toBe("Automatic updates are off for this brand, so this updates only when you ask. Last updated Dec 6.");
    expect(pauseLine("switched_off")).toBe("Automatic updates are off for this brand, so this updates only when you ask.");
    expect(pauseLine(null, { lastUpdated: "Dec 6" })).toBeNull();
    expect(`${inactive}`).not.toMatch(/\u2014/);
  });
});
