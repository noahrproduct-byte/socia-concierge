// When a scheduled job's own result says that nothing in it got through. Each function reads one job's result and
// gives trackJob (lib/jobHealth.ts) a reason, or null for a good run. Before this, a run in which every account or
// every brand failed was recorded as a good finish, because the job itself did not throw.
//
// A unit "passed" when it went through without an error: it did its work, was correctly skipped, or was not due
// because it went well lately (see allFailed for why the last two count). Results are read loosely (any shape, missing
// numbers count as 0): a run stopped by its budget returns `{ stopped }` and must stay a good run. Pure.
//
// Not covered, on purpose:
// - One platform failing completely while another works (every TikTok account refused, Instagram fine). The job has
//   one health row, so failing it would hide the working platforms. It needs a row per platform.
// - The AI poll: a stuck job is polled again every minute while finished ones drop out, and its error count also holds
//   upload clean-up, so its counts cannot tell a dead poll from two stuck jobs.
// - Trend watch, niche scan and the studio clean-up: they report no failure counts.
import { allFailed, type Tally } from "./jobHealth";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const num = (v: unknown, key: string): number => { const n = obj(v)[key]; return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0; };
const sum = (v: unknown, keys: string[]): number => keys.reduce((n, k) => n + num(v, k), 0);
const total = (v: unknown): number => Object.values(obj(v)).reduce((n: number, x) => n + (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0), 0);

const tiktokPart = (v: unknown): Tally => ({ what: "TikTok accounts", passed: sum(v, ["synced", "notDue"]), failed: num(v, "errors") });
/** TikTok accounts that were due and not reached before the time ran out. `skipped` are the ones not due. */
const tiktokUnreached = (v: unknown): number => Math.max(0, num(v, "accounts") - sum(v, ["skipped", "synced", "errors"]));

/** The account sync: Instagram, Facebook and TikTok (lib/igSyncJob.ts PlatformSyncRun). Not due = synced well lately. */
export const platformSyncFailed = (r: unknown): string | null => {
  const { instagram, facebook, tiktok } = obj(r);
  return allFailed([
    { what: "Instagram accounts", passed: sum(instagram, ["synced", "notDue"]), failed: num(instagram, "failed") },
    { what: "Facebook Pages", passed: sum(facebook, ["synced", "notDue"]), failed: num(facebook, "failed") },
    tiktokPart(tiktok),
  ], num(instagram, "leftForNextRun") + num(facebook, "leftForNextRun") + tiktokUnreached(tiktok));
};

/** The daily snapshot (app/api/sync/daily). Skipped = today's row is already there. A step that threw is an `error`. */
export const dailySnapshotFailed = (r: unknown): string | null => {
  const snap = (what: string, v: unknown): Tally => ({ what, passed: sum(v, ["written", "skipped"]), failed: num(v, "errors") });
  const unreached = (v: unknown) => Math.max(0, num(v, "accounts") - sum(v, ["written", "skipped", "errors"]));
  const { facebook, youtube, tiktok } = obj(r);
  return allFailed([snap("Instagram snapshots", r), snap("Facebook snapshots", facebook), snap("YouTube snapshots", youtube), tiktokPart(tiktok)],
    unreached(r) + unreached(facebook) + unreached(youtube) + tiktokUnreached(tiktok));
};

/** Automatic replies (lib/commentAuto.ts AutoRun): brands, not single replies; one brand's lost permission is its own. */
export const autoRepliesFailed = (r: unknown): string | null => allFailed([
  { what: "brands", passed: sum(r, ["ran", "notEntitled", "overBudget"]), failed: num(r, "errors") },
], num(r, "outOfTime"));

/** Daily insights (lib/intel/dailyRun.ts DailyIntelRun). A brand that is not due was refreshed lately. */
export const dailyInsightsFailed = (r: unknown): string | null => allFailed([
  { what: "brands", passed: num(r, "refreshed") + Math.max(0, num(r, "brands") - num(r, "due")), failed: num(r, "errors") },
], num(r, "outOfTime"));

/** Weekly plans (lib/weeklyPlanJob.ts WeeklyPlanRun): the timer's run reminds, a forced run makes plans; a skip passed. */
export const weeklyPlansFailed = (r: unknown): string | null => allFailed([
  { what: "owners", passed: sum(r, ["generated", "reminded"]) + total(obj(r).skipped), failed: num(r, "errors") },
]);

/** Repost suggestions (lib/repostJob.ts): unreadable settings fail the run; a brand with nothing to suggest passed. */
export const repostFailed = (r: unknown): string | null => {
  const skipped = obj(r).skipped;
  if (num(skipped, "settings_unreadable")) return "The repost settings could not be read.";
  const bad = sum(skipped, ["error", "draft_failed"]);
  return allFailed([{ what: "brands", passed: num(r, "drafts") + Math.max(0, total(skipped) - bad - num(skipped, "time_budget")), failed: bad }], num(skipped, "time_budget"));
};

/** Autopilot (app/api/jobs/autopilot): brands looked at or passed over, and the one video it may make or hold. */
export const autopilotFailed = (r: unknown): string | null => {
  const made = obj(r).made;
  return allFailed([{ what: "brands", passed: sum(r, ["looked", "skipped"]) + (typeof made === "string" && made !== "failed" ? 1 : 0), failed: num(r, "errors") }]);
};
