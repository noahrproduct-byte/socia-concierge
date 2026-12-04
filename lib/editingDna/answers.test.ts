import { describe, expect, it } from "vitest";
import { pref, stated, WS_A } from "@/lib/editingKnowledge/testFixtures";
import { DECISION_SOURCE, answerFor, answerTo, answers, answersAt, collidesWith, own, ownBrandWide } from "./answers";

const CUTS = { pacing: { cutsPerMin: { min: 20, max: 30 } } };
/** An answer the customer gave to the cuts-a-minute pattern. */
const pace = (over: object = {}, row: object = {}) => pref(WS_A, { ...stated, source: DECISION_SOURCE.confirmed, category: "pacing", name: "TEST A cuts a minute", value: CUTS, ...over }, row);
const no = (over: object = {}, row: object = {}) => pace({ kind: "rejected", source: DECISION_SOURCE.rejected, ...over }, row);

describe("an answer to a pattern is a preference made by answering it", () => {
  it("made by confirming or rejecting what SOCIA found, for the whole brand, about that path and nothing else", () => {
    expect(answers(pace(), "pacing.cutsPerMin")).toBe(true);
    expect(answers(no(), "pacing.cutsPerMin")).toBe(true);
    expect(answers(pace(), "pacing.avgShotSec")).toBe(false);
  });

  it("not a preference the customer added or changed by hand, or stated anywhere else, whatever path it speaks to", () => {
    for (const source of [DECISION_SOURCE.added, DECISION_SOURCE.changed, "TEST customer instruction", "Stated in the editor"]) {
      const theirs = pace({ source, value: { pacing: { cutsPerMin: { min: 40, max: 60 } } } });
      expect(answers(theirs, "pacing.cutsPerMin"), source).toBe(false);
      expect(ownBrandWide(theirs), source).toBe(true);
      // Even with the pattern's own value: it was not made by answering the pattern.
      expect(answers(pace({ source }), "pacing.cutsPerMin"), source).toBe(false);
    }
  });

  it("not one SOCIA only observed or inferred, not one for a project, a format or a platform, not one that is no longer used, not one that says more", () => {
    expect(answers(pace({ kind: "observed", confidence: "low" }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ kind: "inferred", confidence: "low" }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ kind: "temporary", projectId: "11111111-5555-4000-8000-000000000001" }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ formats: ["talking_head"] }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ platforms: ["instagram"] }), "pacing.cutsPerMin")).toBe(false);
    for (const status of ["removed", "deprecated", "superseded"] as const) expect(answers(pace({}, { status }), "pacing.cutsPerMin"), status).toBe(false);
    expect(answers(pace({ value: { pacing: { cutsPerMin: { min: 20, max: 30 }, rhythm: "fast" } } }), "pacing.cutsPerMin")).toBe(false);
    expect(answers(pace({ value: { pacing: {} } }), "pacing.cutsPerMin")).toBe(false);
  });

  it("of two, the one changed last is the one a new answer replaces, the same way whatever order they come in", () => {
    const older = pace({}, { updatedAt: "2026-12-01T00:00:00.000Z" });
    const newer = no({}, { updatedAt: "2026-12-02T00:00:00.000Z" });
    const other = pace({ value: { pacing: { avgShotSec: { min: 1, max: 2 } } } });
    for (const list of [[older, newer, other], [other, newer, older]]) expect(answerFor("pacing.cutsPerMin", list)?.id).toBe(newer.id);
    expect(answersAt("pacing.cutsPerMin", [older, newer, other]).map((p) => p.id).sort()).toEqual([older.id, newer.id].sort());
    // Changed at the same instant: the one with the later id, whatever order they come in.
    const [a, b] = [pace({}, { updatedAt: "2026-12-02T00:00:00.000Z" }), pace({}, { updatedAt: "2026-12-02T00:00:00.000Z" })];
    const later = a.id > b.id ? a : b;
    for (const list of [[a, b], [b, a]]) expect(answerFor("pacing.cutsPerMin", list)?.id).toBe(later.id);
    expect(answerFor("pacing.cutsPerMin", [other])).toBeNull();
    expect(answerFor("pacing.cutsPerMin", [])).toBeNull();
  });
});

describe("what the profile shows as the answer to a pattern as it stands now", () => {
  const pattern = { path: "pacing.cutsPerMin", value: CUTS };
  it("the answer, and that it is about the value the pattern has now", () => {
    const yes = pace();
    expect(answerTo(pattern, [yes])).toEqual({ preferenceId: yes.id, standing: "stated", matches: true });
    const nope = no();
    expect(answerTo(pattern, [nope])).toEqual({ preferenceId: nope.id, standing: "rejected", matches: true });
    expect(answerTo(pattern, [])).toBeNull();
  });

  it("an answer given when the pattern's value was different is said to be that, never shown as an answer to the new value", () => {
    const old = pace({ value: { pacing: { cutsPerMin: { min: 10, max: 15 } } } });
    expect(answerTo(pattern, [old])).toEqual({ preferenceId: old.id, standing: "stated", matches: false });
    // A pattern with no usual value has no value an answer could be about.
    expect(answerTo({ path: "pacing.cutsPerMin", value: null }, [pace()])).toMatchObject({ matches: false });
  });

  it("a preference the customer wrote themselves is never shown as an answer, with the pattern's value or another", () => {
    expect(answerTo(pattern, [pace({ source: DECISION_SOURCE.added, value: { pacing: { cutsPerMin: { min: 40, max: 60 } } } })])).toBeNull();
    expect(answerTo(pattern, [pace({ source: DECISION_SOURCE.added })])).toBeNull();
  });

  it("stated and rejected for the same value at once (two answers that arrived together): the rejection is shown, because a cut obeys it", () => {
    const yes = pace({}, { updatedAt: "2026-12-03T00:00:00.000Z" });
    const nope = no({}, { updatedAt: "2026-12-02T00:00:00.000Z" });
    for (const list of [[yes, nope], [nope, yes]]) expect(answerTo(pattern, list)).toEqual({ preferenceId: nope.id, standing: "rejected", matches: true });
    // A matching answer is shown before an older one about another value, whichever changed last.
    const stale = no({ value: { pacing: { cutsPerMin: { min: 1, max: 2 } } } }, { updatedAt: "2026-12-09T00:00:00.000Z" });
    expect(answerTo(pattern, [stale, yes])).toEqual({ preferenceId: yes.id, standing: "stated", matches: true });
  });
});

describe("what a new preference of the customer's own would collide with", () => {
  const OTHER = { pacing: { cutsPerMin: { min: 40, max: 60 } } };
  const added = (over: object = {}, row: object = {}) => pace({ source: DECISION_SOURCE.added, value: OTHER, name: "TEST I want 40 to 60", ...over }, row);

  it("a second stated value for the same thing, whatever the two values are", () => {
    const mine = added();
    expect(collidesWith({ kind: "explicit", value: CUTS }, [mine])?.id).toBe(mine.id);
    expect(collidesWith({ kind: "explicit", value: OTHER }, [mine])?.id).toBe(mine.id);
    // One that says several things collides on any of them.
    expect(collidesWith({ kind: "explicit", value: { pacing: { rhythm: "fast", cutsPerMin: { min: 1, max: 2 } } } }, [mine])?.id).toBe(mine.id);
    expect(collidesWith({ kind: "explicit", value: { pacing: { rhythm: "fast" } } }, [mine])).toBeNull();
  });

  it("the same value both wanted and not wanted, or the same rejection twice; a rejection of one value beside a stated other value is not one", () => {
    const mine = added();
    expect(collidesWith({ kind: "rejected", value: OTHER }, [mine])?.id).toBe(mine.id);
    expect(collidesWith({ kind: "rejected", value: CUTS }, [mine])).toBeNull();
    const nope = no();
    expect(collidesWith({ kind: "explicit", value: CUTS }, [nope])?.id).toBe(nope.id);
    expect(collidesWith({ kind: "explicit", value: OTHER }, [nope])).toBeNull();
    expect(collidesWith({ kind: "rejected", value: CUTS }, [nope])?.id).toBe(nope.id);
    expect(collidesWith({ kind: "rejected", value: OTHER }, [nope])).toBeNull();
  });

  it("never with the preference being replaced, with SOCIA's, with one project's instruction, or with one no longer used", () => {
    const mine = added();
    expect(collidesWith({ kind: "explicit", value: CUTS }, [mine], mine.id)).toBeNull();
    for (const p of [added({ kind: "observed", confidence: "low" }), added({ kind: "temporary", projectId: "11111111-5555-4000-8000-000000000001" }), added({}, { status: "removed" })]) {
      expect(own(p)).toBe(false);
      expect(collidesWith({ kind: "explicit", value: CUTS }, [p])).toBeNull();
      expect(collidesWith({ kind: "rejected", value: OTHER }, [p])).toBeNull();
    }
  });

  it("wanted and not wanted is what a cut would do with the two: a stated value that has the rejected one collides, both ways round", () => {
    const RANGE = { cutsPerMin: { min: 20.25, max: 33.75 } };
    const fastOpening = pace({ source: DECISION_SOURCE.added, name: "TEST my fast opening", value: { pacing: { opening: { ...RANGE, rhythm: "fast" } } } });
    const noRange = no({ value: { pacing: { opening: RANGE } } });
    // The customer states more than the rejection names: the resolver strikes it, so it is a collision.
    expect(collidesWith({ kind: "rejected", value: { pacing: { opening: RANGE } } }, [fastOpening])?.id).toBe(fastOpening.id);
    expect(collidesWith({ kind: "explicit", value: { pacing: { opening: { ...RANGE, rhythm: "fast" } } } }, [noRange])?.id).toBe(noRange.id);
    // A rejection that names more than the stated value says is not had by it, and does not strike it.
    const justRange = pace({ source: DECISION_SOURCE.added, value: { pacing: { opening: RANGE } } });
    expect(collidesWith({ kind: "rejected", value: { pacing: { opening: { ...RANGE, rhythm: "fast" } } } }, [justRange])).toBeNull();
    expect(collidesWith({ kind: "rejected", value: { pacing: { opening: { rhythm: "slow" } } } }, [fastOpening])).toBeNull();
    expect(collidesWith({ kind: "rejected", value: { pacing: { opening: { rhythm: "fast" } } } }, [fastOpening])?.id).toBe(fastOpening.id);
    // A list: every rejected item has to be in the stated list.
    const cuts = pace({ source: DECISION_SOURCE.added, category: "transitions", value: { transitions: { preferred: ["cut", "fade"] } } });
    expect(collidesWith({ kind: "rejected", value: { transitions: { preferred: ["fade"] } } }, [cuts])?.id).toBe(cuts.id);
    expect(collidesWith({ kind: "rejected", value: { transitions: { preferred: ["zoom"] } } }, [cuts])).toBeNull();
  });

  it("across what they are for: wanted and not wanted collide wherever the two can meet on one video; two stated values only for exactly the same videos", () => {
    const forTalking = added({ value: CUTS, formats: ["talking_head"], name: "TEST talking: 20 to 30" });
    const forInstagram = added({ value: CUTS, platforms: ["instagram"], name: "TEST instagram: 20 to 30" });
    // A brand-wide rejection would strike the customer's value for one format or one platform on those videos.
    expect(collidesWith({ kind: "rejected", value: CUTS }, [forTalking])?.id).toBe(forTalking.id);
    expect(collidesWith({ kind: "rejected", value: CUTS }, [forInstagram])?.id).toBe(forInstagram.id);
    // And a rejection for one format strikes a brand-wide stated value on that format.
    const noForTalking = no({ formats: ["talking_head"] });
    expect(collidesWith({ kind: "explicit", value: CUTS }, [noForTalking])?.id).toBe(noForTalking.id);
    // Two that never meet do not collide: different formats; the same format on different platforms.
    expect(collidesWith({ kind: "rejected", value: CUTS, formats: ["restaurant"] }, [forTalking])).toBeNull();
    expect(collidesWith({ kind: "rejected", value: CUTS, formats: ["talking_head"], platforms: ["tiktok"] }, [added({ value: CUTS, formats: ["talking_head"], platforms: ["instagram"] })])).toBeNull();
    expect(collidesWith({ kind: "rejected", value: CUTS, formats: ["talking_head"] }, [forInstagram])?.id).toBe(forInstagram.id);
    // A stated value for the whole brand beside one for a format is the format's own value coming first, not a collision.
    expect(collidesWith({ kind: "explicit", value: OTHER }, [forTalking])).toBeNull();
    expect(collidesWith({ kind: "explicit", value: OTHER }, [forInstagram])).toBeNull();
    expect(collidesWith({ kind: "explicit", value: OTHER, platforms: ["instagram"] }, [forInstagram])?.id).toBe(forInstagram.id);
    expect(collidesWith({ kind: "explicit", value: OTHER, platforms: ["tiktok"] }, [forInstagram])).toBeNull();
    expect(collidesWith({ kind: "explicit", value: OTHER, formats: ["talking_head"] }, [added()])).toBeNull();
    expect(collidesWith({ kind: "explicit", value: OTHER, formats: ["talking_head"] }, [forTalking])?.id).toBe(forTalking.id);
    // The same rejection twice is a repeat only for exactly the same videos.
    expect(collidesWith({ kind: "rejected", value: CUTS, formats: ["talking_head"] }, [noForTalking])?.id).toBe(noForTalking.id);
    expect(collidesWith({ kind: "rejected", value: CUTS }, [noForTalking])).toBeNull();
  });
});
