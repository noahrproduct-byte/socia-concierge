import { describe, expect, it } from "vitest";
import { ALL_FAILED_MIN, allFailed } from "./jobHealth";
import { autoRepliesFailed, autopilotFailed, dailyInsightsFailed, dailySnapshotFailed, platformSyncFailed, repostFailed, weeklyPlansFailed } from "./jobVerdicts";
import { notDueCount } from "./igSyncJob";

describe("allFailed", () => {
  it("is a good run when there was nothing to do, or when one unit failed", () => {
    expect(ALL_FAILED_MIN).toBe(2);
    expect(allFailed([])).toBeNull();
    expect(allFailed([{ what: "accounts", passed: 0, failed: 0 }, null, undefined])).toBeNull();
    // One account, one failure: that customer's connection, not the job.
    expect(allFailed([{ what: "accounts", passed: 0, failed: 1 }])).toBeNull();
  });

  it("is a good run when any unit, in any part, got through", () => {
    expect(allFailed([{ what: "accounts", passed: 1, failed: 40 }])).toBeNull();
    expect(allFailed([{ what: "Instagram accounts", passed: 0, failed: 3 }, { what: "Facebook Pages", passed: 1, failed: 0 }])).toBeNull();
  });

  it("fails a run when two or more failed and nothing got through", () => {
    expect(allFailed([{ what: "accounts", passed: 0, failed: 2 }])).toBe("Nothing got through: 2 accounts failed.");
    expect(allFailed([{ what: "Instagram accounts", passed: 0, failed: 1 }, { what: "Facebook Pages", passed: 0, failed: 0 }, { what: "TikTok accounts", passed: 0, failed: 5 }]))
      .toBe("Nothing got through: 1 Instagram accounts, 5 TikTok accounts failed.");
  });

  it("does not judge a run that ran out of time before reaching everything", () => {
    expect(allFailed([{ what: "accounts", passed: 0, failed: 6 }], 1)).toBeNull();
    expect(allFailed([{ what: "accounts", passed: 0, failed: 6 }], 0)).toBe("Nothing got through: 6 accounts failed.");
  });

  it("ignores numbers that are not counts", () => {
    expect(allFailed([{ what: "accounts", passed: Number.NaN, failed: 2.9 }])).toBe("Nothing got through: 2 accounts failed.");
    expect(allFailed([{ what: "accounts", passed: -3, failed: -4 }])).toBeNull();
  });
});

describe("each job's own result", () => {
  const sync = (synced: number, failed: number, notDue = 0) => ({ due: synced + failed, synced, failed, leftForNextRun: 0, notDue });
  // `skipped` also holds broken connections held back for the hour, so only `notDue` (working, read lately) counts.
  const tiktok = (synced: number, errors: number, notDue = 0, held = 0) => ({ platform: "tiktok", day: "2026-12-30", accounts: synced + errors + notDue + held, synced, skipped: notDue + held, errors, refused: errors, notDue });

  it("the account sync: broken accounts are retried every run, so healthy ones that were not due still count", () => {
    // Two expired connections tried alone, six healthy accounts not due this run: a good run.
    expect(platformSyncFailed({ instagram: sync(0, 2, 6), facebook: sync(0, 0), tiktok: null })).toBeNull();
    // An outage: every account is due, and every one fails.
    expect(platformSyncFailed({ instagram: sync(0, 8), facebook: sync(0, 1), tiktok: tiktok(0, 5) })).toBe("Nothing got through: 8 Instagram accounts, 1 Facebook Pages, 5 TikTok accounts failed.");
    // One platform dead while another works is not this rule's to catch (see lib/jobVerdicts.ts).
    expect(platformSyncFailed({ instagram: sync(4, 0), facebook: sync(1, 0), tiktok: tiktok(0, 5) })).toBeNull();
    expect(platformSyncFailed({ instagram: sync(0, 3), facebook: sync(0, 0), tiktok: tiktok(0, 0, 2) })).toBeNull();
    expect(platformSyncFailed({ instagram: sync(0, 0), facebook: sync(0, 0), tiktok: null })).toBeNull();
    // Broken TikTok connections waiting for their hourly try are not proof that anything works.
    expect(platformSyncFailed({ instagram: sync(0, 3), facebook: sync(0, 0), tiktok: tiktok(0, 0, 0, 5) })).toBe("Nothing got through: 3 Instagram accounts failed.");
    // Broken accounts are tried first; with healthy ones still waiting when the time ran out, the run is not judged.
    expect(platformSyncFailed({ instagram: { ...sync(0, 4), due: 9, leftForNextRun: 5 }, facebook: sync(0, 0), tiktok: null })).toBeNull();
    expect(platformSyncFailed({ instagram: sync(0, 3), facebook: sync(0, 0), tiktok: { ...tiktok(0, 2), accounts: 6 } })).toBeNull();
    // An older result without the not-due count still reads.
    expect(platformSyncFailed({ instagram: { due: 2, synced: 0, failed: 2, leftForNextRun: 0 }, facebook: null, tiktok: null })).toBe("Nothing got through: 2 Instagram accounts failed.");
  });

  it("counts the usable accounts that were synced within the window", () => {
    const now = Date.parse("2026-12-30T12:00:00Z"), at = (min: number) => new Date(now - min * 60_000).toISOString();
    const row = (last: string | null, over: object = {}) => ({ user_id: "u", access_token: "t", last_synced_at: last, ...over }) as Parameters<typeof notDueCount>[0][number];
    expect(notDueCount([row(at(5)), row(at(29)), row(at(31)), row(null), row(at(5), { access_token: null }), row(at(5), { plan_suspended_at: at(100) }), row(at(5), { is_active: false })], now)).toBe(2);
  });

  it("the daily snapshot: a row already written today got through", () => {
    const snap = (written: number, errors: number, skipped = 0) => ({ day: "2026-12-30", accounts: written + errors + skipped, written, skipped, errors });
    // Healthy accounts were written earlier in the day; three expired ones fail: a good run.
    expect(dailySnapshotFailed({ ...snap(0, 3, 5), facebook: snap(0, 0, 1), youtube: null, tiktok: tiktok(0, 3, 2) })).toBeNull();
    expect(dailySnapshotFailed({ ...snap(0, 4), facebook: snap(0, 1), youtube: snap(0, 2), tiktok: null })).toBe("Nothing got through: 4 Instagram snapshots, 1 Facebook snapshots, 2 YouTube snapshots failed.");
    expect(dailySnapshotFailed({ ...snap(0, 4), facebook: snap(1, 0), youtube: null, tiktok: null })).toBeNull();
  });

  it("automatic replies: brands, never single replies", () => {
    const run = { brands: 4, ran: 0, sent: 0, failed: 0, notEntitled: 0, errors: 0, outOfTime: 0 };
    expect(autoRepliesFailed({ ...run, errors: 3 })).toBe("Nothing got through: 3 brands failed.");
    // Three sends refused for one brand (a lost permission, deleted comments) is that brand's, not the job's.
    expect(autoRepliesFailed({ ...run, ran: 1, failed: 3 })).toBeNull();
    expect(autoRepliesFailed({ ...run, notEntitled: 1, errors: 3 })).toBeNull();
    expect(autoRepliesFailed({ ...run, overBudget: 1, errors: 2 })).toBeNull();
    expect(autoRepliesFailed({ ...run, errors: 3, outOfTime: 1 })).toBeNull();
  });

  it("daily insights: a brand that was not due was refreshed lately", () => {
    const run = { brands: 5, due: 2, refreshed: 0, deferredYouTube: 0, outOfTime: 0, errors: 2 };
    expect(dailyInsightsFailed(run)).toBeNull();
    expect(dailyInsightsFailed({ ...run, brands: 2 })).toBe("Nothing got through: 2 brands failed.");
    expect(dailyInsightsFailed({ ...run, brands: 2, refreshed: 1, errors: 1 })).toBeNull();
    expect(dailyInsightsFailed({ ...run, brands: 4, due: 4, outOfTime: 2 })).toBeNull();
  });

  it("weekly plans: the timer's run only reminds, so a reminder or a skip got through", () => {
    const run = { owners: 52, due: 0, generated: 0, reminded: 0, skipped: {}, errors: 2 };
    expect(weeklyPlansFailed({ ...run, reminded: 50 })).toBeNull();
    expect(weeklyPlansFailed({ ...run, skipped: { not_due: 50 } })).toBeNull();
    expect(weeklyPlansFailed({ ...run, generated: 1 })).toBeNull();
    expect(weeklyPlansFailed(run)).toBe("Nothing got through: 2 owners failed.");
    expect(weeklyPlansFailed({ ...run, errors: 0 })).toBeNull();
  });

  it("repost suggestions: unreadable settings fail the run; a brand with nothing to suggest got through", () => {
    expect(repostFailed({ brands: 0, drafts: 0, skipped: { settings_unreadable: 1 } })).toBe("The repost settings could not be read.");
    expect(repostFailed({ brands: 2, drafts: 0, skipped: { error: 1, draft_failed: 1 } })).toBe("Nothing got through: 2 brands failed.");
    expect(repostFailed({ brands: 3, drafts: 0, skipped: { error: 1, draft_failed: 1, plan: 1 } })).toBeNull();
    expect(repostFailed({ brands: 3, drafts: 1, skipped: { error: 2 } })).toBeNull();
    // Out of time with brands not reached: the run cannot say the rest would have failed.
    expect(repostFailed({ brands: 3, drafts: 0, skipped: { error: 2, time_budget: 1 } })).toBeNull();
  });

  it("Autopilot: a brand looked at or passed over, or a video made or held, got through", () => {
    const run = { analysed: 0, looked: 0, skipped: 0, errors: 2, recovered: 0, made: null as string | null };
    expect(autopilotFailed(run)).toBe("Nothing got through: 2 brands failed.");
    expect(autopilotFailed({ ...run, made: "failed" })).toBe("Nothing got through: 2 brands failed.");
    expect(autopilotFailed({ ...run, made: "created" })).toBeNull();
    expect(autopilotFailed({ ...run, made: "held:limit" })).toBeNull();
    expect(autopilotFailed({ ...run, skipped: 1 })).toBeNull();
    expect(autopilotFailed({ ...run, looked: 3, errors: 0 })).toBeNull();
  });

  it("a run stopped by its budget, or a result of another shape, stays a good run", () => {
    for (const f of [platformSyncFailed, dailySnapshotFailed, autoRepliesFailed, dailyInsightsFailed, weeklyPlansFailed, repostFailed, autopilotFailed]) {
      expect(f({ stopped: "job_budget" })).toBeNull();
      expect(f(null)).toBeNull();
      expect(f("done")).toBeNull();
    }
  });
});
