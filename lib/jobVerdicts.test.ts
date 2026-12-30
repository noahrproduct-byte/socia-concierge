import { describe, expect, it } from "vitest";
import { allFailed, PART_FAILED_MIN } from "./jobHealth";
import { aiPollFailed, autoRepliesFailed, autopilotFailed, dailyInsightsFailed, dailySnapshotFailed, platformSyncFailed, repostFailed, weeklyPlansFailed } from "./jobVerdicts";

describe("allFailed", () => {
  it("is a good run when there was nothing to do, or anything succeeded in a small part", () => {
    expect(allFailed([])).toBeNull();
    expect(allFailed([{ what: "accounts", tried: 0, failed: 0 }, null, undefined])).toBeNull();
    expect(allFailed([{ what: "accounts", tried: 5, failed: 4 }])).toBeNull();
    // One account, one failure: that customer's connection, not the job.
    expect(allFailed([{ what: "accounts", tried: 1, failed: 1 }])).toBeNull();
  });

  it("fails a run in which nothing succeeded across two or more tries", () => {
    expect(allFailed([{ what: "accounts", tried: 2, failed: 2 }])).toBe("Nothing succeeded: 2 of 2 accounts failed.");
    expect(allFailed([{ what: "Instagram accounts", tried: 1, failed: 1 }, { what: "Facebook Pages", tried: 1, failed: 1 }]))
      .toBe("Nothing succeeded: 1 of 1 Instagram accounts, 1 of 1 Facebook Pages failed.");
  });

  it("fails a run when one whole part of three or more failed, even if another part went well", () => {
    expect(PART_FAILED_MIN).toBe(3);
    const ok = { what: "Instagram accounts", tried: 6, failed: 0 };
    expect(allFailed([ok, { what: "TikTok accounts", tried: 5, failed: 5 }])).toBe("All failed: 5 of 5 TikTok accounts.");
    expect(allFailed([ok, { what: "Facebook Pages", tried: 2, failed: 2 }])).toBeNull();
  });

  it("never counts more failures than tries, and ignores numbers that are not counts", () => {
    expect(allFailed([{ what: "accounts", tried: 2, failed: 9 }])).toBe("Nothing succeeded: 2 of 2 accounts failed.");
    expect(allFailed([{ what: "accounts", tried: Number.NaN, failed: 3 }])).toBeNull();
    expect(allFailed([{ what: "accounts", tried: -4, failed: -4 }])).toBeNull();
  });
});

describe("each job's own result", () => {
  const sync = (synced: number, failed: number) => ({ due: synced + failed, synced, failed, leftForNextRun: 0 });
  const tiktok = (synced: number, errors: number) => ({ platform: "tiktok", day: "2026-12-30", accounts: synced + errors, synced, skipped: 0, errors, refused: errors });

  it("the 30-minute sync: a dead platform fails the run, a quiet one does not", () => {
    expect(platformSyncFailed({ instagram: sync(4, 0), facebook: sync(1, 0), tiktok: tiktok(0, 5) })).toBe("All failed: 5 of 5 TikTok accounts.");
    expect(platformSyncFailed({ instagram: sync(0, 3), facebook: sync(0, 1), tiktok: null })).toBe("Nothing succeeded: 3 of 3 Instagram accounts, 1 of 1 Facebook Pages failed.");
    expect(platformSyncFailed({ instagram: sync(4, 1), facebook: sync(0, 0), tiktok: tiktok(2, 1) })).toBeNull();
    expect(platformSyncFailed({ instagram: sync(0, 0), facebook: sync(0, 0), tiktok: null })).toBeNull();
  });

  it("the daily snapshot reads Instagram at the top level and the others by name", () => {
    const snap = (written: number, errors: number) => ({ day: "2026-12-30", accounts: written + errors, written, skipped: 0, errors });
    expect(dailySnapshotFailed({ ...snap(0, 4), facebook: snap(1, 0), youtube: null, tiktok: null })).toBe("All failed: 4 of 4 Instagram snapshots.");
    expect(dailySnapshotFailed({ ...snap(3, 1), facebook: snap(0, 1), youtube: snap(0, 2), tiktok: tiktok(1, 0) })).toBeNull();
    // Already written today: nothing tried, nothing failed.
    expect(dailySnapshotFailed({ day: "2026-12-30", accounts: 6, written: 0, skipped: 6, errors: 0, facebook: null })).toBeNull();
  });

  it("the AI poll", () => {
    expect(aiPollFailed({ clips: 0, generations: 0, errors: 2, removedUploads: 0 })).toBe("Nothing succeeded: 2 of 2 open AI jobs failed.");
    expect(aiPollFailed({ clips: 1, generations: 0, errors: 2, removedUploads: 0 })).toBeNull();
    expect(aiPollFailed({ clips: 0, generations: 0, errors: 0, removedUploads: 3 })).toBeNull();
  });

  it("automatic replies: brands and sends are counted apart", () => {
    const run = { brands: 4, ran: 4, sent: 0, failed: 3, notEntitled: 0, errors: 0, outOfTime: 0 };
    expect(autoRepliesFailed(run)).toBe("All failed: 3 of 3 replies.");
    expect(autoRepliesFailed({ ...run, sent: 1 })).toBeNull();
    expect(autoRepliesFailed({ ...run, ran: 0, failed: 0, errors: 2 })).toBe("Nothing succeeded: 2 of 2 brands failed.");
  });

  it("daily insights and weekly plans", () => {
    expect(dailyInsightsFailed({ brands: 5, due: 2, refreshed: 0, deferredYouTube: 0, outOfTime: 0, errors: 2 })).toBe("Nothing succeeded: 2 of 2 brands failed.");
    expect(dailyInsightsFailed({ brands: 5, due: 2, refreshed: 1, deferredYouTube: 0, outOfTime: 0, errors: 1 })).toBeNull();
    expect(weeklyPlansFailed({ owners: 3, due: 3, generated: 0, reminded: 0, skipped: { gave_up: 1 }, errors: 2 })).toBe("Nothing succeeded: 2 of 2 plans failed.");
    expect(weeklyPlansFailed({ owners: 3, due: 0, generated: 0, reminded: 3, skipped: { not_due: 3 }, errors: 0 })).toBeNull();
  });

  it("repost suggestions: unreadable settings fail the run; a brand with nothing to suggest does not", () => {
    expect(repostFailed({ brands: 0, drafts: 0, skipped: { settings_unreadable: 1 } })).toBe("The repost settings could not be read.");
    expect(repostFailed({ brands: 3, drafts: 0, skipped: { error: 1, draft_failed: 1, plan: 1 } })).toBe("Nothing succeeded: 2 of 2 brands failed.");
    expect(repostFailed({ brands: 3, drafts: 0, skipped: { nothing_eligible: 2, plan: 1 } })).toBeNull();
    expect(repostFailed({ brands: 3, drafts: 1, skipped: { error: 2 } })).toBeNull();
  });

  it("Autopilot: a made video counts as work that succeeded", () => {
    expect(autopilotFailed({ analysed: 0, looked: 0, skipped: 1, errors: 2, recovered: 0, made: "failed" })).toBe("Nothing succeeded: 2 of 2 brands failed.");
    expect(autopilotFailed({ analysed: 0, looked: 0, skipped: 0, errors: 1, recovered: 0, made: "created" })).toBeNull();
    expect(autopilotFailed({ analysed: 2, looked: 3, skipped: 0, errors: 0, recovered: 0, made: null })).toBeNull();
  });

  it("a run stopped by its budget, or a result of another shape, stays a good run", () => {
    for (const f of [platformSyncFailed, dailySnapshotFailed, aiPollFailed, autoRepliesFailed, dailyInsightsFailed, weeklyPlansFailed, repostFailed, autopilotFailed]) {
      expect(f({ stopped: "job_budget" })).toBeNull();
      expect(f(null)).toBeNull();
      expect(f("done")).toBeNull();
    }
  });
});
