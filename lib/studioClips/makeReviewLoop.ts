// Look, correct, look again (Noah's editing brief, 2026-12-15, part 5). The order, the bounds and which version is kept;
// the browser gives the steps (components/studio/makeReviewClient.ts). Bounded: at most DRAFT_LOOKS looks before the
// export, one after it, and one correction with one more export and look. Never a third correction. Pure.
//
//   1. The cut is looked at drawn, before the slow export, and corrected while something is wrong.
//   2. It is exported and the file itself is looked at, with its sound. When the last correction hasn't been seen yet,
//      that look is of the whole video.
//   3. Still wrong, and correctable: corrected, exported and looked at once more. The better of the two is kept.
//
// The cut handed back, the file and the cut that is stored are one and the same video. A save that gave no answer may
// still have been stored, so the cut in hand is stored again at the end; where even that fails, the person is told.
import { blocking, weight, type MakeIssue, type MakeVerdict } from "./makeReview";

export const DRAFT_LOOKS = 2;
const SAVE_TRIES = 3;
export const NOT_STORED = "The editor has a different version of this video. Download this file to keep exactly what you see here.";

/** One answered look: what is wrong, and the cut with SOCIA's corrections on it when it could make any. */
export type Looked<E> = { issues: MakeIssue[]; edl: E | null; applied: string[] };
/** What the look before found and what was done about it, so the next one checks it really worked. */
export type Before = { issues: MakeIssue[]; applied: string[] };

export type LoopSteps<E, O> = {
  /** Null when there was no answer to read (no connection, a limit, an unreadable answer) or not all of it could be seen. */
  look(edl: E, ask: { stage: "draft" | "file"; whole: boolean; before: Before | null; out?: O }): Promise<Looked<E> | null>;
  /** The cut stored, as the server kept it; null when there was no answer. `back`: an earlier version is put back. */
  save(edl: E, back: boolean): Promise<E | null>;
  render(edl: E): Promise<O>;
  /** What the measured check of the file found wrong (black, frozen, silent, the wrong length); null when it couldn't be measured. */
  faults(out: O): string[] | null;
};

export async function makeReviewed<E, O>(start: E, steps: LoopSteps<E, O>): Promise<{ edl: E; out: O; verdict: MakeVerdict }> {
  let edl = start, stored: E | null = start, looks = 0, before: Before | null = null, seen = false;
  const fixed: string[] = [];
  let best: { edl: E; weight: number; fixedCount: number } | null = null;

  const save = async (e: E): Promise<E | null> => { const kept = await steps.save(e, false); stored = kept; return kept; };
  /** The version in hand is the one stored, whatever happened on the way. */
  const putBack = async (e: E): Promise<boolean> => {
    for (let i = 0; i < SAVE_TRIES && stored !== e; i++) stored = (await steps.save(e, true)) ? e : null;
    return stored === e;
  };
  const done = async (e: E, out: O, issues: MakeIssue[] | null, fixes: string[]) => {
    const same = await putBack(e);
    const verdict = judged(issues, steps.faults(out), fixes, looks);
    return { edl: e, out, verdict: same ? verdict : { ...verdict, state: "needs_work" as const, issues: [...verdict.issues, { severity: "major" as const, at: null, what: NOT_STORED, cause: "" }] } };
  };

  for (let i = 0; i < DRAFT_LOOKS; i++) {
    const l: Looked<E> | null = await steps.look(edl, { stage: "draft", whole: true, before });
    if (!l) break;
    looks++;
    const w = weight(l.issues);
    // The correction made it worse: back to the version before it, which is corrected no further here.
    if (best && w > best.weight) { edl = best.edl; await putBack(edl); fixed.length = best.fixedCount; before = null; seen = false; break; }
    best = { edl, weight: w, fixedCount: fixed.length };
    if (!blocking(l.issues).length) { seen = true; break; }
    const kept: E | null = l.edl ? await save(l.edl) : null;
    if (!kept) break;
    edl = kept; seen = false;
    before = { issues: blocking(l.issues), applied: l.applied };
    fixed.push(...l.applied);
  }

  const out = await steps.render(edl);
  const first = await steps.look(edl, { stage: "file", whole: !seen, before, out });
  if (first) looks++;
  if (!first || !blocking(first.issues).length || !first.edl) return done(edl, out, first?.issues ?? null, fixed);

  // One last correction. The version in hand is kept unless the new one is seen to be better.
  const kept = await save(first.edl);
  if (!kept) return done(edl, out, first.issues, fixed);
  // A finished video is in hand: an export that fails now loses the correction, never the video.
  const again = await steps.render(kept).catch((e) => { if ((e as Error)?.name === "AbortError") throw e; return null; });
  if (again == null) return done(edl, out, first.issues, fixed);
  const second = await steps.look(kept, { stage: "file", whole: true, before: { issues: blocking(first.issues), applied: first.applied }, out: again });
  if (second) looks++;
  const better = second && weight(second.issues) < weight(first.issues) && (steps.faults(again)?.length ?? Infinity) <= (steps.faults(out)?.length ?? Infinity);
  // Also where the earlier cut can't be put back: the new file goes with the cut that is stored.
  if (better || !(await putBack(edl))) return done(kept, again, second?.issues ?? null, [...fixed, ...first.applied]);
  return done(edl, out, first.issues, fixed);
}

/** Ready only when the finished file was looked at and measured, and nothing in it is wrong. */
export function judged(issues: MakeIssue[] | null, faults: string[] | null, fixed: string[], looks: number): MakeVerdict {
  const all: MakeIssue[] = [...(faults ?? []).map((what) => ({ severity: "critical" as const, at: null, what, cause: "" })), ...(issues ?? [])];
  return { state: blocking(all).length ? "needs_work" : issues && faults ? "ready" : "not_checked", issues: all, fixed: [...new Set(fixed)], looks, watched: issues != null };
}
