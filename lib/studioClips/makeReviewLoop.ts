// Look, correct, look again (Noah's editing brief, 2026-12-15, part 5). The order, the bounds and which version is kept;
// the browser gives the steps (components/studio/makeReviewClient.ts). Bounded: at most DRAFT_LOOKS looks before the
// export, one after it, and one correction with one more export and look. Never a third correction. Pure.
//
//   1. The cut is looked at drawn, before the slow export, and corrected while something is wrong.
//   2. It is exported and the file itself is looked at, with its sound. When the last correction hasn't been seen yet,
//      that look is of the whole video.
//   3. Still wrong, and correctable: corrected, exported and looked at once more. The better of the two is kept.
import { blocking, weight, type MakeIssue, type MakeVerdict } from "./makeReview";

export const DRAFT_LOOKS = 2;

/** One answered look: what is wrong, and the cut with SOCIA's corrections on it when it could make any. */
export type Looked<E> = { issues: MakeIssue[]; edl: E | null; applied: string[] };
/** What the look before found and what was done about it, so the next one checks it really worked. */
export type Before = { issues: MakeIssue[]; applied: string[] };

export type LoopSteps<E, O> = {
  /** Null when there was no answer to read (no connection, a limit, an unreadable answer). */
  look(edl: E, ask: { stage: "draft" | "file"; whole: boolean; before: Before | null; out?: O }): Promise<Looked<E> | null>;
  /** The cut stored, as the server kept it; null when it couldn't be. */
  save(edl: E): Promise<E | null>;
  render(edl: E): Promise<O>;
  /** What the measured check of the file found wrong (black, frozen, silent, the wrong length). */
  faults(out: O): string[];
};

export async function makeReviewed<E, O>(start: E, steps: LoopSteps<E, O>): Promise<{ edl: E; out: O; verdict: MakeVerdict }> {
  let edl = start, looks = 0, before: Before | null = null, seen = false;
  const fixed: string[] = [];
  let best: { edl: E; weight: number; fixedCount: number } | null = null;

  for (let i = 0; i < DRAFT_LOOKS; i++) {
    const l: Looked<E> | null = await steps.look(edl, { stage: "draft", whole: true, before });
    if (!l) break;
    looks++;
    const w = weight(l.issues);
    // The correction made it worse: back to the version before it, which is corrected no further here.
    if (best && w > best.weight) {
      const back = await steps.save(best.edl);
      if (back) { edl = back; fixed.length = best.fixedCount; before = null; }
      seen = false;
      break;
    }
    best = { edl, weight: w, fixedCount: fixed.length };
    if (!blocking(l.issues).length) { seen = true; break; }
    const kept: E | null = l.edl ? await steps.save(l.edl) : null;
    if (!kept) break;
    edl = kept; seen = false;
    before = { issues: blocking(l.issues), applied: l.applied };
    fixed.push(...l.applied);
  }

  const out = await steps.render(edl);
  const first = await steps.look(edl, { stage: "file", whole: !seen, before, out });
  if (!first) return { edl, out, verdict: judged(null, steps.faults(out), fixed, looks) };
  looks++;
  if (!blocking(first.issues).length || !first.edl) return { edl, out, verdict: judged(first.issues, steps.faults(out), fixed, looks) };

  // One last correction. The version in hand is kept unless the new one is seen to be better.
  const kept = await steps.save(first.edl);
  if (kept) {
    // A finished video is in hand: an export that fails now loses the correction, never the video.
    const again = await steps.render(kept).catch((e) => { if ((e as Error)?.name === "AbortError") throw e; return null; });
    if (!again) { const back = await steps.save(edl); return { edl: back ?? edl, out, verdict: judged(first.issues, steps.faults(out), fixed, looks) }; }
    const second = await steps.look(kept, { stage: "file", whole: true, before: { issues: blocking(first.issues), applied: first.applied }, out: again });
    if (second) looks++;
    if (second && weight(second.issues) < weight(first.issues) && steps.faults(again).length <= steps.faults(out).length) {
      return { edl: kept, out: again, verdict: judged(second.issues, steps.faults(again), [...fixed, ...first.applied], looks) };
    }
    const back = await steps.save(edl);
    // The earlier cut couldn't be put back: the file and the stored cut must be the same video, so the new one is kept.
    if (!back) return { edl: kept, out: again, verdict: judged(second?.issues ?? null, steps.faults(again), [...fixed, ...first.applied], looks) };
    edl = back;
  }
  return { edl, out, verdict: judged(first.issues, steps.faults(out), fixed, looks) };
}

/** Ready only when the finished file was looked at and nothing in it is wrong. */
export function judged(issues: MakeIssue[] | null, faults: string[], fixed: string[], looks: number): MakeVerdict {
  const all: MakeIssue[] = [...faults.map((what) => ({ severity: "critical" as const, at: null, what, cause: "" })), ...(issues ?? [])];
  return { state: blocking(all).length ? "needs_work" : issues ? "ready" : "not_checked", issues: all, fixed: [...new Set(fixed)], looks };
}
