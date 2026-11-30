// The one removal step (removal.ts), directly: count caps on supporting text from the bottom, then the character
// budget from the bottom, never a mandatory unit, and a hierarchy check that throws when the result is broken.
// Pure units, no retrieval.

import { describe, expect, it } from "vitest";
import { checkHierarchy, levelOf, liftWinners, removeFromBottom, SUPPORT_LEVEL, type Removal, type RemovalUnit } from "./removal";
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

  it("refuses a result in which the given winners show a path won below a removed value (the hierarchy check runs)", () => {
    // The caller says the chosen reference's competitive value won the pace, but a stated value ranks above it and goes.
    const chosen = valued("chosen", "project_instruction", 5, "competitive_pattern", ["pacing.rhythm"]);
    const stated = valued("stated", "confirmed_preference", 5, "confirmed_preference", ["pacing.rhythm"]);
    expect(() => removeFromBottom([M("words", 1), chosen, stated], { caps: NO_CAPS, maxChars: 6 }, new Map([["pacing.rhythm", chosen]]))).toThrow(/Hierarchy broken: pacing.rhythm is won by chosen \(competitive_pattern\) while stated \(confirmed_preference\) was removed/);
    // With the true winner it passes.
    expect(labels(removeFromBottom([M("words", 1), chosen, stated], { caps: NO_CAPS, maxChars: 6 }, new Map([["pacing.rhythm", stated]])).kept)).toEqual(["words", "chosen"]);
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

describe("liftWinners: a winner never comes after a unit whose value it beat", () => {
  // The gap it closes: a chosen reference ranks as an instruction for this video, its value as a competitive pattern.
  const setup = () => {
    const words = M("words", 1);
    const chosen = valued("chosen", "project_instruction", 10, "competitive_pattern", ["pacing.rhythm"]);
    const named = u("named", "project_instruction", 10);
    const stated = valued("stated", "confirmed_preference", 5, "confirmed_preference", ["pacing.rhythm"]);
    const principle = u("principle", "professional_principle", 3);
    const footage = u("footage", null, 3);
    return { words, chosen, named, stated, principle, footage, order: [words, chosen, named, stated, principle, footage] };
  };

  it("moves the winner up to the place of the highest unit it beat, before it, and leaves the rest of the order alone", () => {
    const { words, chosen, named, stated, principle, footage, order } = setup();
    const winners = new Map([["pacing.rhythm", stated]]);
    const losers = new Map([["pacing.rhythm", [chosen]]]);
    const lifted = liftWinners(order, winners, losers);
    expect(labels(lifted)).toEqual(["words", "stated", "chosen", "named", "principle", "footage"]);
    expect(stated.liftedTo).toBe("project_instruction");
    expect(stated.rank).toBe("confirmed_preference");
    for (const x of [words, chosen, named, principle, footage]) expect(x.liftedTo, x.label).toBeNull();
    expect(levelOf(stated)).toBe(levelOf(chosen));
    // The budget reaches named, then chosen, before stated.
    const res = removeFromBottom(lifted, { caps: NO_CAPS, maxChars: 6 }, winners, losers);
    expect(labels(res.kept)).toEqual(["words", "stated"]);
    expect(gone(res.removed)).toEqual([["chosen", "budget"], ["named", "budget"], ["principle", "budget"], ["footage", "budget"]]);
  });

  it("follows a chain until nothing moves, and is the identity when no winner ranks below what it beat", () => {
    const a = valued("a", "project_instruction", 1, "hypothesis", ["p"]);
    const b = valued("b", "confirmed_preference", 1, "observed_preference", ["p", "q"]);
    const c = valued("c", "hypothesis", 1, "professional_principle", ["q"]);
    // b beat a on p; c beat b on q: c goes up to a's place too, before b, before a.
    const winners = new Map([["p", b], ["q", c]]);
    const losers = new Map([["p", [a]], ["q", [b]]]);
    expect(labels(liftWinners([a, b, c], winners, losers))).toEqual(["c", "b", "a"]);
    expect([a.liftedTo, b.liftedTo, c.liftedTo]).toEqual([null, "project_instruction", "project_instruction"]);
    const { order } = setup();
    expect(liftWinners(order, new Map(), new Map())).toEqual(order);
  });

  it("does not count a loser whose value a rejection struck for the path (it lost to the rejection)", () => {
    const chosen = valued("chosen", "project_instruction", 1, "competitive_pattern", []);
    const stated = valued("stated", "confirmed_preference", 1, "confirmed_preference", ["p"]);
    expect(labels(liftWinners([chosen, stated], new Map([["p", stated]]), new Map([["p", [chosen]]])))).toEqual(["chosen", "stated"]);
    expect(stated.liftedTo).toBeNull();
  });
});

describe("removeFromBottom and checkHierarchy: a losing value never stays while its winner goes", () => {
  const chosen = valued("chosen", "project_instruction", 5, "competitive_pattern", ["pacing.rhythm"]);
  const stated = valued("stated", "confirmed_preference", 5, "confirmed_preference", ["pacing.rhythm"]);
  const winners = new Map([["pacing.rhythm", stated]]);
  const losers = new Map([["pacing.rhythm", [chosen]]]);

  it("refuses an order in which a loser comes before the unit that beat it", () => {
    expect(() => removeFromBottom([M("words", 1), chosen, stated], { caps: NO_CAPS, maxChars: 1e9 }, winners, losers)).toThrow(/Removal order broken: chosen lost pacing.rhythm to stated but comes before it/);
  });

  it("throws when a kept unit carries a value that lost a path whose winner was removed, not otherwise", () => {
    const r = (unit: U): Removal<U> => ({ unit, stage: "budget" });
    expect(() => checkHierarchy([chosen], [r(stated)], winners, losers)).toThrow(/Hierarchy broken: chosen was kept with the value that lost pacing.rhythm while the winner stated was removed/);
    // Kept winner, removed loser: fine once the winner stands at the loser's level (as liftWinners leaves it).
    const lifted = valued("lifted", "confirmed_preference", 5, "confirmed_preference", ["pacing.rhythm"], { liftedTo: "project_instruction" });
    expect(() => checkHierarchy([lifted], [r(chosen)], new Map([["pacing.rhythm", lifted]]), losers)).not.toThrow();
    // A loser struck for the path (not in its value's paths) lost to a rejection: it may stay.
    const struck = valued("struck", "project_instruction", 5, "competitive_pattern", []);
    expect(() => checkHierarchy([struck], [r(stated)], winners, new Map([["pacing.rhythm", [struck]]]))).not.toThrow();
  });
});
