// Results joined to decisions (roadmap 7a): how the published posts whose cuts carried a decision did against the
// account's usual, counted for each decision a cut's record names (its path and its value). Pure. It changes no cut
// and no preference, and it says what was seen together, never that a decision caused a result.
//
// What is read, and nothing else:
//   - a post's result as lib/studioClips/learnLoad.ts reads it today (lib/postResults.ts: the account's OWN median as
//     the baseline, MIN_SAMPLE posts before there is one, early results flagged), and settled by the same rule as the
//     lessons (lib/studioClips/learn.ts `settled`): published, measured, against a median, past the early window;
//   - the decision record of the cut the post came from (`edl.decision`, read with readDecision). A post whose cut
//     has no record, or one that does not read, is skipped and counted as "no record". Until the decision step writes
//     records, every cut is one of those, and that is said.
//
// THE RULE: the lessons rule of lib/studioClips/learn.ts, its own minimums, unchanged:
//   - at least MIN_SETTLED (3) settled posts with a record before anything is said;
//   - for one decision (a path and a value the cut had): at least MIN_GROUP (2) of those posts whose cut had it, and
//     at least MIN_GROUP whose cut did not;
//   - the two groups' medians (each post's result against the account's usual) differ by at least LESSON_RATIO
//     (1.25 times);
//   - below SMALL_SAMPLE (8) settled posts with a record, every finding is marked a small sample.
// Then the words say how the posts that used it did against the account's usual (a median above 1 is better than
// usual), with both groups' numbers and sizes.
//
// Which decisions are counted: a property the record says was applied (`execution` "applied": the value is on the
// cut), with a value that is kept. A free-text value is stored as a marker with its length ({ text: true, chars })
// and a value too large to keep as { tooLarge: true } (lib/creativeDecision/record.ts): a value holding either is a
// value that is not kept, and is never compared or shown. A null value (nothing could win) is not a value either.

import type { CutDecision } from "@/lib/creativeDecision/types";
import { readDecision } from "@/lib/creativeDecision/record";
import type { Evidence } from "@/lib/editingKnowledge/evidence";
import type { PatternSource } from "@/lib/editPatterns/types";
import { median } from "@/lib/metrics";
import { LESSON_RATIO, MIN_GROUP, MIN_SETTLED, SMALL_SAMPLE, settled, type StudioOutcome } from "@/lib/studioClips/learn";
import { stable } from "./editValues";

/** One published (or not yet published) post of a cut, with the cut's stored decision record as it is (unread). */
export type PostOfCut = Pick<StudioOutcome, "buildId" | "postId" | "result"> & { decision: unknown };

export type ResultsEvidence = {
  /** The pattern library's source for an account's own results (lib/editPatterns/types.ts). */
  source: Extract<PatternSource, "results">;
  /** The decision: its path in the record, its kind there, and its value. */
  path: string; kind: "style" | "execution"; value: unknown;
  /** The posts whose cut had it, and their median result against the account's usual (1 is usual). */
  posts: number; median: number;
  /** The settled posts with a record whose cut did not have it, and their median. */
  rest: { posts: number; median: number };
  /** Every settled post with a record: the sample both groups come from. */
  sampleSize: number;
  /** How the posts that used it did against the account's usual: their median above 1, below 1, or at 1. */
  direction: "better" | "worse" | "usual";
  smallSample: boolean;
  /** What the multiplier compares. */
  basis: "against this account's own median";
};

export type ResultsCounts = {
  /** Posts of cuts that have been published. */
  published: number;
  /** Of those, settled (the lessons rule). */
  settled: number;
  /** Of the settled ones, whose cut carries a record that reads, and whose cut carries none (or one that does not read). */
  withRecord: number; noRecord: number;
};

export type ResultsByDecision = { evidence: ResultsEvidence[]; counts: ResultsCounts };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Whether a value is one that is kept: not null, and holding no free-text marker and no too-large marker anywhere in it. */
export function keptValue(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  const stack: unknown[] = [v];
  while (stack.length) {
    const x = stack.pop();
    if (Array.isArray(x)) { stack.push(...x); continue; }
    if (isObj(x)) {
      if (x.text === true && typeof x.chars === "number") return false;
      if (x.tooLarge === true) return false;
      stack.push(...Object.values(x));
    }
  }
  return true;
}

/** The decisions a record names that the rule counts, each once: "path|kind|value" to the decision. */
export function countedDecisions(record: CutDecision): Map<string, { path: string; kind: "style" | "execution"; value: unknown }> {
  const out = new Map<string, { path: string; kind: "style" | "execution"; value: unknown }>();
  for (const p of record.properties) {
    if (p.execution !== "applied" || !keptValue(p.value)) continue;
    out.set(`${p.path}|${p.kind}|${stable(p.value)}`, { path: p.path, kind: p.kind, value: p.value });
  }
  return out;
}

/** The results evidence for a brand's posts, by the rule in the header. Pure. */
export function resultsByDecision(posts: readonly PostOfCut[]): ResultsByDecision {
  const published = posts.filter((p) => p.result);
  const done = published.filter(settled);
  const read = done.map((p) => ({ m: p.result!.multiplier!, record: readDecision(p.decision) }));
  const withRecord = read.filter((r): r is { m: number; record: CutDecision } => r.record !== null);
  const counts: ResultsCounts = { published: published.length, settled: done.length, withRecord: withRecord.length, noRecord: done.length - withRecord.length };
  if (withRecord.length < MIN_SETTLED) return { evidence: [], counts };
  const each = withRecord.map((r) => ({ m: r.m, decisions: countedDecisions(r.record) }));
  const all = new Map<string, { path: string; kind: "style" | "execution"; value: unknown }>();
  for (const e of each) for (const [k, d] of e.decisions) if (!all.has(k)) all.set(k, d);
  const evidence: ResultsEvidence[] = [];
  for (const [k, d] of Array.from(all.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    const yes = each.filter((e) => e.decisions.has(k)).map((e) => e.m);
    const no = each.filter((e) => !e.decisions.has(k)).map((e) => e.m);
    if (yes.length < MIN_GROUP || no.length < MIN_GROUP) continue;
    const my = median(yes), mn = median(no);
    if (my == null || mn == null || my <= 0 || mn <= 0) continue;
    if (Math.max(my, mn) / Math.min(my, mn) < LESSON_RATIO) continue;
    evidence.push({
      source: "results", path: d.path, kind: d.kind, value: d.value, posts: yes.length, median: my, rest: { posts: no.length, median: mn },
      sampleSize: withRecord.length, direction: my > 1 ? "better" : my < 1 ? "worse" : "usual", smallSample: withRecord.length < SMALL_SAMPLE,
      basis: "against this account's own median",
    });
  }
  return { evidence, counts };
}

/**
 * The same as evidence a knowledge entry can carry (lib/editingKnowledge/evidence.ts): a statistical association,
 * which "does not show that one causes the other". The note carries the counts and the sample.
 */
export function asEvidence(e: ResultsEvidence): Evidence {
  const n = (x: number) => Math.round(x * 100) / 100;
  return {
    kind: "statistical_association",
    source: "This account's own published posts made in SOCIA",
    note: `${e.posts} posts whose cut had this did ${n(e.median)} times the account's median; ${e.rest.posts} whose cut did not did ${n(e.rest.median)} times. ${e.sampleSize} settled posts with a decision record. Seen together, not shown to cause it.`.slice(0, 500),
  };
}
