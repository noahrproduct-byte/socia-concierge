// Where a cut's motion design has got to, kept on the stored cut beside the automatic check's record (qc) and, like
// it, never taken from the browser: a save keeps the stored one (lib/studioClips/server.ts saveBuild). It lives here,
// not in types.ts, whose lines are pinned. Pure.
import type { Edl } from "@/lib/studioClips/types";

/**
 * fresh: SOCIA has just made this cut and saved it itself (the make screen's own save), and nobody has changed it since:
 * its design is due though it has a history. Written only then, so a video made before this existed never has it, and
 * gone with the first save that is not SOCIA's own.
 * running: a design step holds the cut (since `at`). designed: its moments are written and their review is due.
 * done: finished, whether reviewed, left clean, or failed: a cut is designed once and never paid for twice.
 * skipped: the person chose no graphics for this video, so nothing is designed or shown; `was` is how far its design had
 * got before. Made again without that choice, it goes on from there.
 * failed: a design was tried and none came of it. lost: designs whose footage the cut no longer has, left out of it.
 */
export type MotionRun = { state: "fresh" | "running" | "designed" | "done" | "skipped"; at: string; was?: "designed" | "done"; failed?: true; lost?: number };

/** A design step runs well inside the route's five minutes; one still "running" after this was cut off, and is over. */
export const RUN_STALE_MS = 6 * 60_000;

export const runOf = (e: Edl | null | undefined): MotionRun | undefined => (e as (Edl & { motionRun?: MotionRun }) | null | undefined)?.motionRun;
export const withRun = (e: Edl, run: MotionRun): Edl => ({ ...e, motionRun: run }) as Edl;
/** The stored cut is the make screen's own last save: anything saved since, by a person or another step, takes the mark
 *  away, so a correction that comes back minutes later never goes over it (server.ts saveBuildEdl). Server's own, like motionRun. */
type Marked = Edl & { motionRun?: MotionRun; makeSaved?: true };
export const isMakeSave = (e: Edl | null | undefined): boolean => Boolean((e as Marked | null | undefined)?.makeSaved);
export const asMakeSave = (e: Edl): Edl => ({ ...e, makeSaved: true }) as Edl;
const withoutMark = (e: Edl): Edl => { const { makeSaved: _m, ...rest } = e as Marked; return rest as Edl; };
/** A correction of SOCIA's that came after somebody else changed the cut: not saved. */
export class CutChanged extends Error { constructor() { super("This video was changed since, so SOCIA's correction wasn't saved."); } }
/** The cut alone, without the server's records of who saved it and how far its design has got. */
export const withoutRun = (e: Edl): Edl => { const { motionRun: _r, ...rest } = withoutMark(e) as Marked; return rest as Edl; };

/** What is due on this cut: design (never started), wait (another request is designing), review, or nothing. */
export function motionDue(e: Edl, now: number = Date.now()): "design" | "wait" | "review" | null {
  const run = runOf(e);
  if (!run || run.state === "fresh") return "design";
  if (run.state === "designed") return "review";
  if (run.state === "running" && now - Date.parse(run.at) < RUN_STALE_MS) return "wait";
  return null;
}

/** Who a save is from: "make", the make screen saving the cut it has just made; "socia", a step SOCIA takes by itself in
 *  the editor (the automatic look). Anything else, unnamed included, is the person's. */
export type SavedBy = "make" | "socia";
export const savedBy = (v: unknown): SavedBy | undefined => (v === "make" || v === "socia" ? v : undefined);

/**
 * The record a cut carries after a save. The browser only says who saved: "fresh" is given only to a cut the stored row
 * shows was never saved, checked or designed (or is still fresh: made again before it was opened), and any save of the
 * person's takes it away. A design that has started, finished or failed keeps its record through every save.
 * `craft` (STUDIO_CRAFT, designs made inside Make): `none` is the person's choice of no graphics, recorded by the same
 * save as the cut so nothing can come between them; a `correction` is SOCIA correcting that cut, and decides nothing.
 */
export function runAfterSave(stored: MotionRun | undefined, by: SavedBy | undefined, untouched: boolean, at: string, craft?: { none: boolean; correction: boolean }): MotionRun | undefined {
  if (craft && by === "make") {
    if (craft.correction) return stored;
    if (craft.none) return stored?.state === "skipped" ? stored : stored || untouched ? { state: "skipped", at, ...(stored && stored.state !== "fresh" ? { was: stored.state === "designed" ? "designed" as const : "done" as const } : {}) } : undefined;
    if (stored?.state === "skipped") return stored.was ? { state: stored.was, at } : { state: "fresh", at };
  }
  if (stored && stored.state !== "fresh") return stored;
  if (by === "make" && (stored || untouched)) return { state: "fresh", at };
  return by === "socia" ? stored : undefined;
}

/** The cut after a change written outside a save (its music, its voiceover): the person's own change ends a design that
 *  has not started, exactly as a save of theirs does; the make screen's keeps it due. */
export const afterChange = (e: Edl, by: unknown): Edl => (savedBy(by) ? e : runOf(e)?.state === "fresh" ? withoutRun(e) : isMakeSave(e) ? withoutMark(e) : e);

/** What the designs rest on: the cut's shots, covers, lines and scenes (ids aside: a save renumbers them). Music, the
 *  voice, captions and the check's record may change meanwhile without touching them. */
export const designBasis = (e: Edl): string => JSON.stringify({ segments: e.segments, covers: e.covers ?? null, text: e.text ?? [], scenes: (e.scenes ?? []).map(({ id: _id, ...s }) => s) });
