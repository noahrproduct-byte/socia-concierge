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
 * failed: a design was tried and none came of it. lost: designs whose footage the last remake no longer has.
 * shelf: designs paid for that are not on the cut as it stands (Shelved), so they are never lost and never paid for twice.
 */
export type MotionRun = { state: "fresh" | "running" | "designed" | "done" | "skipped"; at: string; was?: "running" | "designed" | "done"; failed?: true; lost?: number; shelf?: Shelved[] };
/**
 * Designs put aside, with the cut they were drawn for (carry.ts footageOf): None was chosen, the footage or the frame's
 * shape changed, or they were finished after the cut had moved on. The next make takes back what fits. due: their
 * review is still to come. off: SOCIA's check of the finished video took them off; they come back only if SOCIA takes
 * that correction back, never with a remake. What a design's own review or the person removed is never here.
 */
export type Shelved = { from: Edl; scenes: NonNullable<Edl["scenes"]>; due?: true; off?: true };

/** A design step runs well inside the route's five minutes; one still "running" after this was cut off, and is over. */
export const RUN_STALE_MS = 6 * 60_000;

export const runOf = (e: Edl | null | undefined): MotionRun | undefined => (e as (Edl & { motionRun?: MotionRun }) | null | undefined)?.motionRun;
export const withRun = (e: Edl, run: MotionRun): Edl => ({ ...e, motionRun: run }) as Edl;
/** A version kept in the history: the shelf stays on the live cut alone. The same object when it has none. */
export const withoutShelf = (e: Edl): Edl => { const run = runOf(e); if (!run?.shelf) return e; const { shelf: _s, ...rest } = run; void _s; return withRun(e, rest); };
/** A step's news on the stored record: what is on the shelf stays, and the person's choice of no graphics stands. */
export function stepped(stored: MotionRun | undefined, next: MotionRun): MotionRun {
  if (stored?.state === "skipped" && next.state !== "skipped") return { ...stored, was: next.state === "fresh" ? "done" : next.state, ...(next.failed ? { failed: true } : {}) };
  return stored?.shelf && !next.shelf ? { ...next, shelf: stored.shelf } : next;
}
/** The stored cut is the make screen's own last save: anything saved since, by a person or another step, takes the mark
 *  away, so a correction that comes back minutes later never goes over it (server.ts saveBuildEdl). Server's own, like motionRun. */
type Marked = Edl & { motionRun?: MotionRun; makeSaved?: true };
export const isMakeSave = (e: Edl | null | undefined): boolean => Boolean((e as Marked | null | undefined)?.makeSaved);
export const asMakeSave = (e: Edl): Edl => ({ ...e, makeSaved: true }) as Edl;
const withoutMark = (e: Edl): Edl => { const { makeSaved: _m, ...rest } = e as Marked; return rest as Edl; };
/** A correction of SOCIA's that came after somebody else changed the cut: not saved. */
export class CutChanged extends Error { constructor() { super("This video was changed since, so SOCIA's correction wasn't saved."); } }
/** A cut to save from the editor says how far its design had got in the copy this tab last had from the server, not in the
 *  version an undo went back to: so the server can tell a design taken off from one this tab never saw (carry.ts savedDesigns). */
export const withSeenRun = (e: Edl, last: Edl | null | undefined): Edl => { const run = runOf(last); return run ? withRun(e, run) : e; };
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
 * Made again by the make screen it is a new cut of SOCIA's, whatever was changed by hand on the one before: where no
 * design ever started for this video, one is due.
 */
export function runAfterSave(stored: MotionRun | undefined, by: SavedBy | undefined, untouched: boolean, at: string, craft?: { none: boolean; correction: boolean; /** a cut SOCIA designs for: its own, with the designs on */ able?: boolean }): MotionRun | undefined {
  if (craft && by === "make") {
    if (craft.correction) return stored;
    if (craft.none) {
      if (!stored && !untouched && !craft.able) return undefined;
      if (stored?.state === "skipped") return stored;
      // One still being designed goes on (it is paid for) and is put on the shelf; its own start time says when it is over.
      const was = stored && stored.state !== "fresh" ? stored.state : null;
      // So does a review under way or cut off: told a new start, the next request waited out a review that had ended long ago.
      return { state: "skipped", at: was === "running" || was === "designed" ? stored!.at : at, ...(was ? { was } : {}), ...(stored?.failed ? { failed: true } : {}), ...(stored?.shelf ? { shelf: stored.shelf } : {}) };
    }
    if (stored?.state === "skipped") return { state: stored.was ?? "fresh", at: stored.was === "running" || stored.was === "designed" ? stored.at : at, ...(stored.failed ? { failed: true } : {}), ...(stored.shelf ? { shelf: stored.shelf } : {}) };
  }
  if (stored && stored.state !== "fresh") return stored;
  if (by === "make" && (stored || untouched || craft?.able)) return { state: "fresh", at };
  return by === "socia" ? stored : undefined;
}

/** The cut after a change written outside a save (its music, its voiceover): the person's own change ends a design that
 *  has not started, exactly as a save of theirs does; the make screen's keeps it due. */
export const afterChange = (e: Edl, by: unknown): Edl => (savedBy(by) ? e : runOf(e)?.state === "fresh" ? withoutRun(e) : isMakeSave(e) ? withoutMark(e) : e);

/** What the designs rest on: the cut's shots, covers, lines and scenes (ids aside: a save renumbers them). Music, the
 *  voice, captions and the check's record may change meanwhile without touching them. */
export const designBasis = (e: Edl): string => JSON.stringify({ segments: e.segments, covers: e.covers ?? null, text: e.text ?? [], scenes: (e.scenes ?? []).map(({ id: _id, ...s }) => s) });
