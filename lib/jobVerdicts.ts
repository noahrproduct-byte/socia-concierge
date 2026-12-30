// When a scheduled job's own result says none of its work succeeded. Each function reads one job's result and gives
// trackJob (lib/jobHealth.ts) a reason, or null for a good run. Before this, a run in which every account or every
// brand failed was recorded as a good finish, because the job itself did not throw.
//
// Results are read loosely (any shape, missing numbers count as 0): a run stopped by its budget returns
// `{ stopped }` and must stay a good run. Pure.
import { allFailed, type Tally } from "./jobHealth";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const num = (v: unknown, key: string): number => { const n = obj(v)[key]; return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0; };
/** A part that counts its good and bad units under two names. */
const part = (what: string, v: unknown, good: string, bad: string): Tally => ({ what, tried: num(v, good) + num(v, bad), failed: num(v, bad) });

/** The 30-minute sync: Instagram, Facebook and TikTok accounts (lib/igSyncJob.ts PlatformSyncRun). */
export const platformSyncFailed = (r: unknown): string | null => allFailed([
  part("Instagram accounts", obj(r).instagram, "synced", "failed"),
  part("Facebook Pages", obj(r).facebook, "synced", "failed"),
  part("TikTok accounts", obj(r).tiktok, "synced", "errors"),
]);

/** The daily snapshot: one row per account per platform (app/api/sync/daily). A step that threw is already an `error`. */
export const dailySnapshotFailed = (r: unknown): string | null => allFailed([
  part("Instagram snapshots", r, "written", "errors"),
  part("Facebook snapshots", obj(r).facebook, "written", "errors"),
  part("YouTube snapshots", obj(r).youtube, "written", "errors"),
  part("TikTok accounts", obj(r).tiktok, "synced", "errors"),
]);

/** The AI poll: open clip and generation jobs (lib/aiStudio/runner.ts). */
export const aiPollFailed = (r: unknown): string | null => allFailed([
  { what: "open AI jobs", tried: num(r, "clips") + num(r, "generations") + num(r, "errors"), failed: num(r, "errors") },
]);

/** Automatic replies: brands looked at, and replies sent (lib/commentAuto.ts AutoRun). */
export const autoRepliesFailed = (r: unknown): string | null => allFailed([
  part("brands", r, "ran", "errors"),
  part("replies", r, "sent", "failed"),
]);

/** Daily insights: brands refreshed (lib/intel/dailyRun.ts DailyIntelRun). */
export const dailyInsightsFailed = (r: unknown): string | null => allFailed([part("brands", r, "refreshed", "errors")]);

/** Weekly plans: plans made (lib/weeklyPlanJob.ts WeeklyPlanRun). A skipped owner is not a failure. */
export const weeklyPlansFailed = (r: unknown): string | null => allFailed([part("plans", r, "generated", "errors")]);

/** Repost suggestions (lib/repostJob.ts): drafts made against drafts that failed; unreadable settings fail the run. */
export const repostFailed = (r: unknown): string | null => {
  const skipped = obj(r).skipped;
  if (num(skipped, "settings_unreadable")) return "The repost settings could not be read.";
  const bad = num(skipped, "error") + num(skipped, "draft_failed");
  return allFailed([{ what: "brands", tried: num(r, "drafts") + bad, failed: bad }]);
};

/** Autopilot (app/api/jobs/autopilot): brands looked at and the one video it may make. */
export const autopilotFailed = (r: unknown): string | null => allFailed([
  { what: "brands", tried: num(r, "looked") + num(r, "errors") + (obj(r).made === "created" ? 1 : 0), failed: num(r, "errors") },
]);
