// Results joined to decisions (./fromResults.ts): records made by decisionRecordFrom, the lessons rule's own minimums,
// "no record" counted, and values that are not kept never compared. Pure.

import { describe, expect, it } from "vitest";
import { decisionRecordFrom } from "@/lib/creativeDecision/record";
import type { CutDecision } from "@/lib/creativeDecision/types";
import { resolveConflicts, type Candidate } from "@/lib/editingKnowledge/conflicts";
import { EVIDENCE_KINDS } from "@/lib/editingKnowledge/evidence";
import type { PersonalizeChange } from "@/lib/editingKnowledge/personalize";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import type { EditingContextPackage, Provenance } from "@/lib/editingKnowledge/types";
import { LESSON_RATIO, MIN_GROUP, MIN_SETTLED, SMALL_SAMPLE } from "@/lib/studioClips/learn";
import { asEvidence, countedDecisions, keptValue, resultsByDecision, type PostOfCut } from "./fromResults";
import { resultLine, resultsNotes } from "./words";

const prov: Provenance = { library: "preferences", entryId: "p-TEST", source: "TEST", evidence: "confirmed_preference", confidence: "confirmed" };

/** A record whose cut had these style values applied, as today's code would write it. */
function recordWith(values: Record<string, unknown>, applied = true): CutDecision {
  const candidates: Candidate[] = Object.entries(values).map(([path, v], i) => {
    const [section, leaf] = path.split(".");
    return { rank: "confirmed_preference", provenance: prov, style: { [section]: { [leaf]: v } } as StyleSpec, label: `TEST ${path}`, order: i };
  });
  const r = resolveConflicts(candidates);
  const changes: PersonalizeChange[] = r.decisions.map((d) => ({ path: d.path, field: `style.${d.path}`, from: null, to: "TEST", capability: "caption_placement", rank: "confirmed_preference", provenance: prov, what: "TEST" }));
  const pkg = { decisions: r.decisions, constraints: [], parts: {}, budget: { omitted: [] } } as unknown as EditingContextPackage;
  const record = decisionRecordFrom({ pkg, personalized: applied ? { changes, skipped: [] } : null });
  if (!record) throw new Error("no record made");
  return record;
}
const TOP = { "captions.placement": { slot: "top" } };
const BOTTOM = { "captions.placement": { slot: "bottom" } };
let n = 0;
/** A post with a settled result `m` times the account's usual, from a cut carrying `decision` as stored. */
const post = (m: number | null, decision: unknown, opts: { early?: boolean; measured?: boolean; published?: boolean } = {}): PostOfCut => {
  n += 1;
  return {
    buildId: `b${n}`, postId: `p${n}`, decision: decision === undefined ? null : JSON.parse(JSON.stringify(decision)),
    result: opts.published === false ? null : { short: "TEST", text: "TEST", multiplier: m, early: opts.early ?? false, measured: opts.measured ?? true, platform: "Instagram" },
  };
};

describe("the lessons rule's minimums, unchanged", () => {
  it("uses learn.ts's own numbers", () => {
    expect([MIN_SETTLED, MIN_GROUP, LESSON_RATIO, SMALL_SAMPLE]).toEqual([3, 2, 1.25, 8]);
  });

  it("two groups of two that differ by a quarter or more: these posts did better than usual, with both groups' sizes and the sample", () => {
    const out = resultsByDecision([post(2, recordWith(TOP)), post(1.6, recordWith(TOP)), post(0.8, recordWith(BOTTOM)), post(0.9, recordWith(BOTTOM))]);
    expect(out.counts).toEqual({ published: 4, settled: 4, withRecord: 4, noRecord: 0 });
    const top = out.evidence.find((e) => JSON.stringify(e.value) === JSON.stringify({ slot: "top" }))!;
    expect(top).toMatchObject({ source: "results", path: "captions.placement", kind: "style", posts: 2, median: 1.8, rest: { posts: 2, median: expect.closeTo(0.85, 10) }, sampleSize: 4, direction: "better", smallSample: true });
    const bottom = out.evidence.find((e) => JSON.stringify(e.value) === JSON.stringify({ slot: "bottom" }))!;
    expect(bottom.direction).toBe("worse");
    const words = resultLine(top);
    expect(words.direction).toBe("These posts did better than usual.");
    expect(words.counts).toContain("2 posts whose cut had this did 1.8× your usual");
    expect(words.counts).toContain("Out of 4 settled posts");
    expect(words.caution).toBe("Seen together on your posts; this does not show that the choice caused it. A small sample: read it as a hint.");
  });

  it("nothing below three settled posts with a record, below two on either side, or under a quarter's difference", () => {
    expect(resultsByDecision([post(2, recordWith(TOP)), post(2, recordWith(TOP))]).evidence).toEqual([]);
    // One post without it: the other side is too small.
    expect(resultsByDecision([post(2, recordWith(TOP)), post(2, recordWith(TOP)), post(0.5, recordWith(BOTTOM))]).evidence).toEqual([]);
    // 1.2 against 1.0: under LESSON_RATIO.
    expect(resultsByDecision([post(1.2, recordWith(TOP)), post(1.2, recordWith(TOP)), post(1, recordWith(BOTTOM)), post(1, recordWith(BOTTOM))]).evidence).toEqual([]);
  });

  it("only settled posts count: early, unmeasured, without a baseline or not published are left out", () => {
    const out = resultsByDecision([
      post(2, recordWith(TOP)), post(2, recordWith(TOP)), post(0.5, recordWith(BOTTOM)), post(0.5, recordWith(BOTTOM)),
      post(9, recordWith(TOP), { early: true }), post(9, recordWith(TOP), { measured: false }), post(null, recordWith(TOP)), post(null, recordWith(TOP), { published: false }),
    ]);
    expect(out.counts).toEqual({ published: 7, settled: 4, withRecord: 4, noRecord: 0 });
    expect(out.evidence.find((e) => e.path === "captions.placement" && e.direction === "better")?.posts).toBe(2);
  });
});

describe("no record is an honest, counted state", () => {
  it("a cut with no record, one of another version or one that does not read is skipped and counted, never read as a decision", () => {
    const out = resultsByDecision([post(2, null), post(2, { version: 2 }), post(2, { version: 1, junk: true }), post(0.5, undefined)]);
    expect(out).toEqual({ evidence: [], counts: { published: 4, settled: 4, withRecord: 0, noRecord: 4 } });
    expect(resultsNotes(out.counts)).toContain("4 settled posts came from a cut with no record of how it was decided, so they are not counted.");
  });

  it("posts without a record do not join either side", () => {
    const out = resultsByDecision([post(2, recordWith(TOP)), post(1.8, recordWith(TOP)), post(0.6, recordWith(BOTTOM)), post(0.7, recordWith(BOTTOM)), post(5, null), post(5, null)]);
    expect(out.counts).toEqual({ published: 6, settled: 6, withRecord: 4, noRecord: 2 });
    expect(out.evidence.every((e) => e.sampleSize === 4)).toBe(true);
  });
});

describe("only values that are kept are compared", () => {
  it("a free-text marker or a too-large marker anywhere in a value is a value that is not kept", () => {
    expect(keptValue({ text: true, chars: 12 })).toBe(false);
    expect(keptValue({ tooLarge: true })).toBe(false);
    expect(keptValue({ a: [1, { b: { text: true, chars: 3 } }] })).toBe(false);
    expect(keptValue(null)).toBe(false);
    expect(keptValue({ slot: "top" })).toBe(true);
    expect(keptValue(false)).toBe(true);
  });

  it("a free-text value in a real record is a marker, and is never counted, compared or shown", () => {
    const opening = (s: string) => recordWith({ "shots.opening": s });
    const rec = opening("the finished dish, close ZQSECRET");
    const prop = rec.properties.find((p) => p.path === "shots.opening")!;
    expect(prop.value).toEqual({ text: true, chars: "the finished dish, close ZQSECRET".length });
    expect(countedDecisions(rec).size).toBe(0);
    // Two "values" of the same length would compare equal as markers: they are not compared at all.
    const out = resultsByDecision([post(2, opening("aaaa")), post(2, opening("bbbb")), post(0.5, recordWith(BOTTOM)), post(0.5, recordWith(BOTTOM))]);
    expect(out.evidence.filter((e) => e.path === "shots.opening")).toEqual([]);
    expect(JSON.stringify(out)).not.toContain("ZQSECRET");
  });

  it("a decision that was not applied (given as guidance only) is not counted as on the cut", () => {
    const guidance = recordWith(TOP, false);
    expect(guidance.properties.find((p) => p.path === "captions.placement")?.execution).toBe("guidance");
    expect(countedDecisions(guidance).size).toBe(0);
  });
});

describe("as evidence", () => {
  it("is a statistical association with its counts, never a cause", () => {
    const out = resultsByDecision([post(2, recordWith(TOP)), post(1.6, recordWith(TOP)), post(0.8, recordWith(BOTTOM)), post(0.9, recordWith(BOTTOM))]);
    const ev = asEvidence(out.evidence[0]);
    expect(ev.kind).toBe("statistical_association");
    expect(EVIDENCE_KINDS[ev.kind]).toContain("does not show that one causes the other");
    expect(ev.note).toMatch(/^2 posts whose cut had this .* 4 settled posts with a decision record\. Seen together, not shown to cause it\.$/);
  });
});
