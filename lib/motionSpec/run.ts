// Where a cut's motion design has got to, kept on the stored cut beside the automatic check's record (qc) and, like
// it, never taken from the browser: a save keeps the stored one (lib/studioClips/server.ts saveBuild). It lives here,
// not in types.ts, whose lines are pinned. Pure.
import type { Edl } from "@/lib/studioClips/types";

/**
 * running: a design step holds the cut (since `at`). designed: its moments are written and their review is due.
 * done: finished, whether reviewed, left clean, or failed: a cut is designed once and never paid for twice.
 */
export type MotionRun = { state: "running" | "designed" | "done"; at: string };

/** A design step runs well inside the route's five minutes; one still "running" after this was cut off, and is over. */
export const RUN_STALE_MS = 6 * 60_000;

export const runOf = (e: Edl | null | undefined): MotionRun | undefined => (e as (Edl & { motionRun?: MotionRun }) | null | undefined)?.motionRun;
export const withRun = (e: Edl, run: MotionRun): Edl => ({ ...e, motionRun: run }) as Edl;
export const withoutRun = (e: Edl): Edl => { const { motionRun: _r, ...rest } = e as Edl & { motionRun?: MotionRun }; return rest as Edl; };

/** What is due on this cut: design (never started), wait (another request is designing), review, or nothing. */
export function motionDue(e: Edl, now: number = Date.now()): "design" | "wait" | "review" | null {
  const run = runOf(e);
  if (!run) return "design";
  if (run.state === "designed") return "review";
  if (run.state === "running" && now - Date.parse(run.at) < RUN_STALE_MS) return "wait";
  return null;
}

/** What the designs rest on: the cut's shots, covers, lines and scenes (ids aside: a save renumbers them). Music, the
 *  voice, captions and the check's record may change meanwhile without touching them. */
export const designBasis = (e: Edl): string => JSON.stringify({ segments: e.segments, covers: e.covers ?? null, text: e.text ?? [], scenes: (e.scenes ?? []).map(({ id: _id, ...s }) => s) });
