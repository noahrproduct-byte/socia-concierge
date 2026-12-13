// When a footage reading ("Understand this footage", lib/studioClips/job.ts) counts as stopped. The job writes
// progress.updatedAt as it goes and at least every HEARTBEAT_MS while it is alive; a serverless function that dies
// leaves the status at "understanding" for good. The understand route lets a stopped run be started again, and
// Content Studio offers "Read again" for it: both use this one check.
import type { UnderstandProgress } from "./types";

/** How often a live run writes progress even when nothing moved (a long model call). */
export const UNDERSTAND_HEARTBEAT_MS = 30_000;
/** Progress older than this means the run stopped. */
export const UNDERSTAND_STALE_MS = 90_000;

/** True when the project says it is being read but its progress is missing, unreadable or too old. Pure. */
export function understandStalled(p: { status: string | null; progress: Pick<UnderstandProgress, "updatedAt"> | null }, now = Date.now()): boolean {
  if (p.status !== "understanding") return false;
  const t = p.progress ? Date.parse(p.progress.updatedAt) : NaN;
  return !(Number.isFinite(t) && now - t < UNDERSTAND_STALE_MS);
}
