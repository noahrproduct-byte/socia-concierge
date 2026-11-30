// The one removal step (removal.ts), directly: count caps on supporting text from the bottom, then the character
// budget from the bottom, never a mandatory unit, and a hierarchy check that throws when the result is broken.
// Pure units, no retrieval.

import { describe, expect, it } from "vitest";
import { checkHierarchy, levelOf, removeFromBottom, SUPPORT_LEVEL, type Removal, type RemovalUnit } from "./removal";
import { CONFLICT_PRIORITY, type ConflictRank } from "./types";

type U = RemovalUnit;
const u = (label: string, rank: ConflictRank | null, chars: number, o: Partial<U> = {}): U => ({ label, rank, chars, mandatory: false, capKey: null, value: null, ...o });
const valued = (label: string, rank: ConflictRank, chars: number, valueRank: ConflictRank, paths: string[], o: Partial<U> = {}): U => u(label, rank, chars, { value: { rank: valueRank, paths }, ...o });
const M = (label: string, chars: number, o: Partial<U> = {}): U => u(label, "project_instruction", chars, { mandatory: true, ...o });
const NO_CAPS = {};
const none = new Map<string, U | null>();
const labels = (xs: readonly U[]) => xs.map((x) => x.label);
const gone = (xs: readonly Removal<U>[]) => xs.map((x) => [x.unit.label, x.stage]);

describe("levelOf", () => {
  it("is the rank's place on the ladder, and supporting text is below every rank", () => {
    CONFLICT_PRIORITY.forEach((r, i) => expect(levelOf({ rank: r })).toBe(i));
    expect(levelOf({ rank: null })).toBe(SUPPORT_LEVEL);
    expect(SUPPORT_LEVEL).toBeGreaterThan(levelOf({ rank: "hypothesis" }));
  });
});

describe("removeFromBottom: count caps", () => {
  it("removes the last units of a cap key while there are more than the cap, and leaves other keys and ranked units alone", () => {
    const order = [M("words", 5), u("pref", "confirmed_preference", 5), u("t1", null, 5, { capKey: "techniques" }), u("r1", null, 5, { capKey: "references" }),
      u("t2", null, 5, { capKey: "techniques" }), u("r2", null, 5, { capKey: "references" }), u("t3", null, 5, { capKey: "techniques" }), u("footage", null, 5)];
    const res = removeFromBottom(order, { caps: { techniques: 1, references: 5 }, maxChars: 1e9 }, none);
    expect(gone(res.removed)).toEqual([["t2", "cap"], ["t3", "cap"]]);
    expect(labels(res.kept)).toEqual(["words", "pref", "t1", "r1", "r2", "footage"]);
    expect(res.overBudget).toBe(false);
  });

  it("a cap of zero removes every unit of that key; a key with no cap is never capped", () => {
    const order = [u("a", null, 1, { capKey: "patterns" }), u("b", null, 1, { capKey: "patterns" }), u("c", null, 1, { capKey: "other" })];
    expect(gone(removeFromBottom(order, { caps: { patterns: 0 }, maxChars: 1e9 }, none).removed)).toEqual([["a", "cap"], ["b", "cap"]]);
  });

  it("refuses a count cap on a ranked or mandatory unit", () => {
    expect(() => removeFromBottom([u("pref", "confirmed_preference", 1, { capKey: "preferences" })], { caps: { preferences: 0 }, maxChars: 1e9 }, none)).toThrow(/count cap applies to supporting text only/);
    expect(() => removeFromBottom([M("words", 1, { capKey: "x", rank: null })], { caps: { x: 0 }, maxChars: 1e9 }, none)).toThrow(/count cap applies to supporting text only/);
  });
});

describe("removeFromBottom: the order it is given", () => {
  it("refuses an order whose levels rise back", () => {
    expect(() => removeFromBottom([u("guess", "hypothesis", 1), u("stated", "confirmed_preference", 1)], { caps: NO_CAPS, maxChars: 1e9 }, none)).toThrow(/Removal order broken: stated ranks above guess/);
    expect(() => removeFromBottom([u("footage", null, 1), u("guess", "hypothesis", 1)], { caps: NO_CAPS, maxChars: 1e9 }, none)).toThrow(/Removal order broken/);
  });

  it("refuses a mandatory unit after a non-mandatory one", () => {
    expect(() => removeFromBottom([u("chosen", "project_instruction", 1), M("words", 1)], { caps: NO_CAPS, maxChars: 1e9 }, none)).toThrow(/mandatory words comes after chosen/);
  });
});

describe("removeFromBottom: the character budget", () => {
  const order = [M("words", 10), M("platform", 5), u("chosen", "project_instruction", 20), u("stated", "confirmed_preference", 30), u("principle", "professional_principle", 7), u("footage", null, 3), u("guide", null, 4)];

  it("removes one unit at a time from the bottom until the rest fits, and stops there", () => {
    // 79 in all. 50 fits after guide, footage, principle (65) and stated (35): 35 <= 50.
    const res = removeFromBottom(order, { caps: NO_CAPS, maxChars: 50 }, none);
    expect(gone(res.removed)).toEqual([["stated", "budget"], ["principle", "budget"], ["footage", "budget"], ["guide", "budget"]]);
    expect(labels(res.kept)).toEqual(["words", "platform", "chosen"]);
    expect(res).toMatchObject({ mandatoryChars: 15, overBudget: false });
    // One more character of room changes nothing: removal does not refill below a removed unit.
    expect(labels(removeFromBottom(order, { caps: NO_CAPS, maxChars: 64 }, none).kept)).toEqual(["words", "platform", "chosen"]);
    expect(labels(removeFromBottom(order, { caps: NO_CAPS, maxChars: 65 }, none).kept)).toEqual(["words", "platform", "chosen", "stated"]);
  });

  it("never skips a large unit to keep a smaller one below it (no greedy fill)", () => {
    // Room for words (10) plus 9: stated (30) does not fit, principle (7) would, but it ranks below stated.
    const res = removeFromBottom([M("words", 10), u("stated", "confirmed_preference", 30), u("principle", "professional_principle", 7), u("footage", null, 1)], { caps: NO_CAPS, maxChars: 19 }, none);
    expect(labels(res.kept)).toEqual(["words"]);
    expect(gone(res.removed)).toEqual([["stated", "budget"], ["principle", "budget"], ["footage", "budget"]]);
  });

  it("never removes a mandatory unit; when they alone are over, everything else goes and overBudget is true", () => {
    for (const maxChars of [0, 1, 14]) {
      const res = removeFromBottom(order, { caps: NO_CAPS, maxChars }, none);
      expect(labels(res.kept), String(maxChars)).toEqual(["words", "platform"]);
      expect(res, String(maxChars)).toMatchObject({ mandatoryChars: 15, overBudget: true });
    }
    expect(removeFromBottom(order, { caps: NO_CAPS, maxChars: 15 }, none)).toMatchObject({ overBudget: false });
  });

  it("the caps come first, and the budget counts only what the caps left", () => {
    const o = [M("words", 10), u("t1", null, 5, { capKey: "techniques" }), u("t2", null, 50, { capKey: "techniques" })];
    const res = removeFromBottom(o, { caps: { techniques: 1 }, maxChars: 15 }, none);
    expect(gone(res.removed)).toEqual([["t2", "cap"]]);
    expect(labels(res.kept)).toEqual(["words", "t1"]);
  });

  it("records every removal once, strongest first, with its stage", () => {
    const o = [M("words", 1), u("stated", "confirmed_preference", 1), u("t1", null, 1, { capKey: "techniques" }), u("t2", null, 1, { capKey: "techniques" }), u("footage", null, 1)];
    const res = removeFromBottom(o, { caps: { techniques: 1 }, maxChars: 1 }, none);
    expect(gone(res.removed)).toEqual([["stated", "budget"], ["t1", "budget"], ["t2", "cap"], ["footage", "budget"]]);
    expect(res.kept.length + res.removed.length).toBe(o.length);
  });

  it("removes a winner and a loser of one rank in the order given, value or not", () => {
    const win = valued("win", "confirmed_preference", 5, "confirmed_preference", ["pacing.rhythm"]);
    const note = u("note", "confirmed_preference", 5);
    const lose = valued("lose", "confirmed_preference", 5, "confirmed_preference", ["pacing.rhythm"]);
    const res = removeFromBottom([M("words", 1), win, note, lose], { caps: NO_CAPS, maxChars: 6 }, new Map([["pacing.rhythm", win]]));
    expect(labels(res.kept)).toEqual(["words", "win"]);
    expect(gone(res.removed)).toEqual([["note", "budget"], ["lose", "budget"]]);
  });

  it("a winner ranks at or above what it beat, so the budget reaches the loser first and never keeps it while the winner goes", () => {
    const stated = valued("stated", "confirmed_preference", 5, "confirmed_preference", ["pacing.rhythm"]);
    const chosen = valued("chosen", "competitive_pattern", 5, "competitive_pattern", ["pacing.rhythm"]);
    const order = [M("words", 1), stated, chosen];
    const winners = new Map([["pacing.rhythm", stated]]);
    expect(labels(removeFromBottom(order, { caps: NO_CAPS, maxChars: 6 }, winners).kept)).toEqual(["words", "stated"]);
    expect(labels(removeFromBottom(order, { caps: NO_CAPS, maxChars: 5 }, winners).kept)).toEqual(["words"]);
  });
});

describe("removeFromBottom: one rank per item", () => {
  it("refuses a unit whose value competes at another rank than the unit's own", () => {
    // What d8bcd721 allowed: a chosen reference ranked as an instruction for this video while its value competed as a competitive pattern.
    expect(() => removeFromBottom([M("words", 1), valued("chosen", "project_instruction", 5, "competitive_pattern", ["pacing.rhythm"])], { caps: NO_CAPS, maxChars: 1e9 }, none))
      .toThrow(/One rank per item: chosen ranks project_instruction but its value competes as competitive_pattern/);
    expect(() => removeFromBottom([valued("named", "project_instruction", 5, "professional_principle", ["cta.kind"])], { caps: NO_CAPS, maxChars: 1e9 }, none)).toThrow(/One rank per item: named/);
    expect(() => removeFromBottom([u("data", null, 5, { value: { rank: "competitive_pattern", paths: ["x"] } })], { caps: NO_CAPS, maxChars: 1e9 }, none)).toThrow(/One rank per item: data ranks supporting/);
    expect(() => removeFromBottom([valued("ref", "competitive_pattern", 5, "competitive_pattern", ["x"])], { caps: NO_CAPS, maxChars: 1e9 }, none)).not.toThrow();
  });
});

describe("checkHierarchy", () => {
  const r = (unit: U, stage: Removal<U>["stage"] = "budget"): Removal<U> => ({ unit, stage });

  it("passes when nothing was removed, or every kept unit ranks at or above every removed one", () => {
    expect(() => checkHierarchy([u("guess", "hypothesis", 1)], [], none)).not.toThrow();
    expect(() => checkHierarchy([M("words", 1), u("a", "confirmed_preference", 1)], [r(u("b", "confirmed_preference", 1)), r(u("c", null, 1), "cap")], none)).not.toThrow();
  });

  it("throws when a kept unit ranks below a removed one, across kinds, value or not", () => {
    expect(() => checkHierarchy([u("footage", null, 1)], [r(u("note", "confirmed_preference", 1))], none)).toThrow(/Hierarchy broken: footage \(supporting\) was kept while note \(confirmed_preference\) was removed/);
    expect(() => checkHierarchy([valued("ref", "competitive_pattern", 1, "competitive_pattern", ["x"])], [r(u("named", "project_instruction", 1))], none)).toThrow(/was kept while named/);
    expect(() => checkHierarchy([u("principle", "professional_principle", 1)], [r(u("t", null, 1)), r(u("stated", "confirmed_preference", 1))], none)).toThrow(/principle \(professional_principle\) was kept while stated/);
  });

  it("throws when a mandatory unit was removed", () => {
    expect(() => checkHierarchy([], [r(M("words", 1))], none)).toThrow(/mandatory words was removed/);
  });

  it("throws when a kept winner's value ranks below a removed value for its path, not when it ranks above or the winner went too", () => {
    const low = valued("low", "project_instruction", 1, "competitive_pattern", ["p"]);
    const high = valued("high", "project_instruction", 1, "confirmed_preference", ["p"]);
    expect(() => checkHierarchy([low], [r(high)], new Map([["p", low]]))).toThrow(/p is won by low \(competitive_pattern\) while high \(confirmed_preference\) was removed/);
    expect(() => checkHierarchy([high], [r(low)], new Map([["p", high]]))).not.toThrow();
    // A path no unit won (a capability limit or a rejection), or a removed winner, is not a kept lower win.
    expect(() => checkHierarchy([low], [r(high)], new Map([["p", null]]))).not.toThrow();
    expect(() => checkHierarchy([low], [r(high)], new Map([["p", high]]))).not.toThrow();
    // Only the paths the removed value speaks to count.
    expect(() => checkHierarchy([low], [r(valued("other", "project_instruction", 1, "confirmed_preference", ["q"]))], new Map([["p", low]]))).not.toThrow();
  });
});

describe("checkHierarchy compares real ranks, never a lifted level", () => {
  const r = (unit: U): Removal<U> => ({ unit, stage: "budget" });
  // d8bcd721 lifted a winner to the level of what it beat (liftedTo) and judged it there. The field is gone; a unit
  // that still carries it is judged by its real rank.
  const lifted = (x: U): U => Object.assign(x, { liftedTo: "project_instruction" });

  it("the reviewer's case: an observed preference or a professional principle kept while a confirmed preference and a named technique go", () => {
    const stated = valued("stated", "confirmed_preference", 5, "confirmed_preference", ["audio.energy"]);
    const named = u("named", "professional_principle", 5);
    for (const kept of [valued("observed", "observed_preference", 5, "observed_preference", ["pacing.rhythm"]), valued("principle", "professional_principle", 5, "professional_principle", ["pacing.rhythm"])]) {
      expect(() => checkHierarchy([lifted(kept)], [r(stated), r(named)], new Map([["pacing.rhythm", kept]])), kept.label)
        .toThrow(new RegExp(`Hierarchy broken: ${kept.label} \\(${kept.rank}\\) was kept while stated \\(confirmed_preference\\) was removed`));
    }
    // The same with the named technique at the rank d8bcd721 gave it.
    expect(() => checkHierarchy([lifted(valued("observed", "observed_preference", 5, "observed_preference", ["pacing.rhythm"]))], [r(u("named", "project_instruction", 5))], none))
      .toThrow(/observed \(observed_preference\) was kept while named \(project_instruction\) was removed/);
  });

  it("a lower real rank kept over a removed higher one throws at every pair of ranks; the same rank or higher passes", () => {
    const ranks: (ConflictRank | null)[] = [...CONFLICT_PRIORITY, null];
    for (const hi of ranks) for (const lo of ranks) {
      const keptLo = lifted(u("kept", lo, 1));
      const call = () => checkHierarchy([keptLo], [r(u("gone", hi, 1))], none);
      if (levelOf({ rank: lo }) > levelOf({ rank: hi })) expect(call, `${lo} kept over ${hi}`).toThrow(/Hierarchy broken: kept/);
      else expect(call, `${lo} kept over ${hi}`).not.toThrow();
    }
  });
});
