import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { pref, stated, WS_A } from "@/lib/editingKnowledge/testFixtures";
import { DECISION_SOURCE } from "./answers";
import { MEASURED_LEAVES } from "@/lib/editingKnowledge/style";
import { EDITOR_ACTS, EFFECT, RANGE_NOTES, changeableRange, endsBy, limitsOf, rangeEffect, rangeIn, rangeThings, rangeValue } from "./ownRange";
import { MEASURES } from "./patterns";
import { preferenceView } from "./profileView";
import { addRangeBody, changeRangeBody, rangeHint, readRange } from "./rangeWords";
import { awaitsAnswer, ownBlocksWords, patternName, rangeNote, supportWords, unitOf } from "./words";

describe("a range the customer sets by hand", () => {
  it("is built from one of SOCIA's measures and two numbers, at that measure's own place, named as the form lists it", () => {
    expect(rangeValue("pacing.durationSec", 15, 25)).toEqual({ ok: true, path: "pacing.durationSec", category: "pacing", name: "Video length", range: { min: 15, max: 25 }, value: { pacing: { durationSec: { min: 15, max: 25 } } } });
    // A third's pace is kept one level down, as a finding's is.
    expect(rangeValue("pacing.opening", 10, 20)).toMatchObject({ ok: true, name: "Pace of the opening third", value: { pacing: { opening: { cutsPerMin: { min: 10, max: 20 } } } } });
    // The name kept is the one the person picked in the form.
    for (const t of rangeThings()) { const made = rangeValue(t.path, t.min, t.max); expect(made.ok && made.name, t.path).toBe(t.name); }
    // Every measure can be set, and what is made is what a finding about it would suggest.
    for (const m of MEASURES) {
      const l = limitsOf(m.path)!;
      const made = rangeValue(m.path, l.min, l.max);
      expect(made.ok && made.value, m.path).toEqual(m.value(l));
    }
    // One number for both ends is a range.
    expect(rangeValue("pacing.cutsPerMin", 20, 20)).toMatchObject({ ok: true, range: { min: 20, max: 20 } });
  });

  it("keeps two places, like a finding's numbers", () => {
    expect(rangeValue("pacing.avgShotSec", 1.234, 2.345)).toMatchObject({ ok: true, range: { min: 1.23, max: 2.35 }, value: { pacing: { avgShotSec: { min: 1.23, max: 2.35 } } } });
    expect(rangeValue("pacing.avgShotSec", -0.001, 2)).toMatchObject({ ok: true, range: { min: 0, max: 2 } });
  });

  it("is refused with a sentence a person can act on", () => {
    const no = (path: string, min: unknown, max: unknown) => { const r = rangeValue(path, min, max); return r.ok ? "made" : r.error; };
    expect(no("pacing.rhythm", 1, 2)).toBe("That is not something a range can be set for.");
    expect(no("captions.style", 1, 2)).toBe(RANGE_NOTES.unknown);
    expect(no("pacing.durationSec.min", 1, 2)).toBe(RANGE_NOTES.unknown);
    for (const bad of [undefined, null, "15", NaN, Infinity, {}, [15]]) {
      expect(no("pacing.durationSec", bad, 25), String(bad)).toBe("Give both numbers.");
      expect(no("pacing.durationSec", 15, bad), String(bad)).toBe(RANGE_NOTES.numbers);
    }
    expect(no("pacing.durationSec", 25, 15)).toBe("The first number cannot be higher than the second.");
    expect(no("pacing.durationSec", 15, 3600.01)).toBe("Video length can be from 0 to 3600 seconds.");
    expect(no("pacing.durationSec", -1, 20)).toBe("Video length can be from 0 to 3600 seconds.");
    expect(no("pacing.cutsPerMin", 0, 601)).toBe("Cuts a minute can be from 0 to 600 cuts a minute.");
    expect(no("pacing.shotLengthCv", 0, 10.5)).toBe("How even the cutting is can be from 0 to 10.");
  });

  it("the numbers each measure can hold are the style schema's own, end for end", () => {
    for (const m of MEASURES) {
      const l = limitsOf(m.path)!;
      const ok = (min: number, max: number) => styleSpec.safeParse(m.value({ min, max })).success;
      expect([ok(l.min, l.min), ok(l.max, l.max), ok(l.min, l.max)], m.path).toEqual([true, true, true]);
      expect([ok(l.min - 0.01, l.min), ok(l.max, l.max + 0.01)], m.path).toEqual([false, false]);
    }
    expect(limitsOf("pacing.durationSec")).toEqual({ min: 0, max: 3600 });
    expect(limitsOf("pacing.rhythm")).toBeNull();
    // The list the form is given: every measure, in the order findings are shown.
    expect(rangeThings().map((t) => t.path)).toEqual(MEASURES.map((m) => m.path));
  });
});

describe("the range a stored value holds", () => {
  it("is found only where the value is exactly one range at one measure's place", () => {
    expect(rangeIn({ pacing: { durationSec: { min: 15, max: 25 } } })).toEqual({ path: "pacing.durationSec", min: 15, max: 25 });
    expect(rangeIn({ pacing: { opening: { cutsPerMin: { min: 10, max: 20 } } } })).toEqual({ path: "pacing.opening", min: 10, max: 20 });
    // What rangeValue makes is always read back as it was made.
    for (const m of MEASURES) { const made = rangeValue(m.path, 1, 2); expect(made.ok && rangeIn(made.value), m.path).toEqual({ path: m.path, min: 1, max: 2 }); }
    // Two things at once, a value of another shape, a place no measure owns, nothing at all.
    expect(rangeIn({ pacing: { durationSec: { min: 15, max: 25 }, rhythm: "fast" } })).toBeNull();
    expect(rangeIn({ pacing: { durationSec: { min: 15, max: 25 } }, captions: { style: "subtitle" } })).toBeNull();
    expect(rangeIn({ pacing: { opening: { cutsPerMin: { min: 10, max: 20 }, avgShotSec: { min: 1, max: 2 } } } })).toBeNull();
    expect(rangeIn({ pacing: { rhythm: "fast" } })).toBeNull();
    expect(rangeIn({ audio: { tempoBpm: { min: 90, max: 120 } } })).toBeNull();
    expect(rangeIn({})).toBeNull();
    expect(rangeIn(null)).toBeNull();
  });
});

describe("which preferences have numbers the screen can change", () => {
  const RANGE = { pacing: { durationSec: { min: 15, max: 25 } } };
  const made = (over: Partial<Parameters<typeof pref>[1]> = {}) => pref(WS_A, { ...stated, source: DECISION_SOURCE.confirmed, category: "pacing", name: "TEST range", value: RANGE, ...over } as Parameters<typeof pref>[1]);

  it("any preference of the brand's style that holds one range at one measure's place, whoever holds it and wherever it was made", () => {
    for (const source of [...Object.values(DECISION_SOURCE), "TEST customer instruction"]) expect(changeableRange(made({ source })), source).toEqual({ path: "pacing.durationSec", min: 15, max: 25 });
    expect(changeableRange(made({ kind: "rejected", source: DECISION_SOURCE.rejected }))).toEqual({ path: "pacing.durationSec", min: 15, max: 25 });
    // Something SOCIA noticed too: how it is changed (by a copy that takes its place) is the rule's, in decisions.ts.
    expect(changeableRange(made({ kind: "observed", confidence: "medium" }))).toEqual({ path: "pacing.durationSec", min: 15, max: 25 });
    expect(changeableRange(made({ kind: "inferred", confidence: "low" }))).toEqual({ path: "pacing.durationSec", min: 15, max: 25 });
    // One project's instruction is not part of the brand's style, and a value that is not one range has no two numbers.
    expect(changeableRange(made({ kind: "temporary", projectId: "00000000-0000-4000-8000-00000000aaaa" }))).toBeNull();
    expect(changeableRange(made({ value: { pacing: { rhythm: "fast" } } }))).toBeNull();
    expect(changeableRange(made({ value: { pacing: { durationSec: { min: 15, max: 25 }, rhythm: "fast" } } }))).toBeNull();
    // As a person is shown it: for one that is still part of the brand, not for one that was removed.
    expect(preferenceView(made()).range).toEqual({ path: "pacing.durationSec", min: 15, max: 25 });
    // The sentence about what the editor does with a range is a sentence about something the customer wants, for
    // every video of the brand. It is given for exactly that, and for no holder it would be false for.
    expect(preferenceView(made()).effect).toBe(rangeEffect("pacing.durationSec", "row"));
    expect(preferenceView(made({ source: "TEST customer instruction" })).effect).toBe(rangeEffect("pacing.durationSec", "row"));
    for (const [what, over] of [
      ["a rejection: the model is told to avoid it", { kind: "rejected", source: DECISION_SOURCE.rejected }],
      ["for some kinds of video: no cut reads it today", { formats: ["educational"] }],
      ["for some platforms", { platforms: ["tiktok"] }],
      ["one project's", { kind: "temporary", projectId: "00000000-0000-4000-8000-00000000aaaa" }],
      ["something SOCIA noticed", { kind: "observed", confidence: "medium" }],
      ["something SOCIA inferred", { kind: "inferred", confidence: "low" }],
    ] as const) {
      const v = preferenceView(made(over as never));
      expect([what, v.effect]).toEqual([what, null]);
      // Each keeps the line it had, which the screen shows where there is no such sentence.
      expect(v.support.length, what).toBeGreaterThan(0);
    }
    expect(supportWords(preferenceView(made({ kind: "rejected", source: DECISION_SOURCE.rejected })).support[0], "rejected")).toBe("SOCIA is told to avoid this when it makes a new cut this applies to. Nothing is set from it.");
    expect(preferenceView({ ...made(), status: "deprecated" }).range).toBeNull();
  });
});

describe("what is said under a finding when a preference of the customer's own stands in the way of an answer", () => {
  const lead = 'You have a preference of your own about this ("TEST video length")';
  const say = (blocksYes: boolean, blocksNo: boolean, answered: "stated" | "rejected" | null = null) => ownBlocksWords({ name: "TEST video length", blocksYes, blocksNo }, answered);

  it("says which answer is missing and something that clears it, for each case the rule allows", () => {
    expect(say(true, false)).toBe(`${lead}, so you cannot also say this is your style. Remove yours if you want to say that instead.`);
    // Theirs is for one kind of video and has the finding's own value: yes is still offered, no is not.
    expect(say(false, true)).toBe(`${lead}, so you cannot say this is not your style. Remove yours if you want to say that instead.`);
    expect(say(true, true)).toBe(`${lead}, so this cannot be answered. Remove yours if you want to answer this instead.`);
    expect(say(false, false)).toBe("");
  });

  it("never contradicts a button that is there: it speaks only of an answer the screen would otherwise offer", () => {
    // The screen offers "yes" unless the finding is already answered yes, and "no" unless already answered no.
    for (const blocksYes of [true, false]) for (const blocksNo of [true, false]) for (const answered of ["stated", "rejected", null] as const) {
      const [yesOffered, noOffered] = [answered !== "stated" && !blocksYes, answered !== "rejected" && !blocksNo];
      const said = say(blocksYes, blocksNo, answered);
      const where = `${blocksYes} ${blocksNo} ${answered}`;
      if (yesOffered) expect(said, where).not.toMatch(/cannot also say this is your style|cannot be answered/);
      if (noOffered) expect(said, where).not.toMatch(/cannot say this is not your style|cannot be answered/);
      // And where an answer is missing because of theirs, it is said.
      const [yesMissing, noMissing] = [blocksYes && answered !== "stated", blocksNo && answered !== "rejected"];
      expect(said !== "", where).toBe(yesMissing || noMissing);
      // Changing theirs does not always help, so it is never the advice.
      expect(said, where).not.toMatch(/[Cc]hange/);
    }
    // Answered yes, and theirs stands in the way of a no: only that is said.
    expect(say(false, true, "stated")).toBe(`${lead}, so you cannot say this is not your style. Remove yours if you want to say that instead.`);
    expect(say(true, false, "stated")).toBe("");
  });

  it("a finding counts as waiting until it is answered, or, where the customer's own preference stands in the way, until they have chosen between the two", () => {
    const p = (own: { blocksYes: boolean; blocksNo: boolean } | null, over: object = {}) => ({ usual: true, answer: null, own, ...over });
    // Before part 13b a finding both answers were blocked for was not waiting: there was nothing to do about it on
    // the screen. Now there is (keep mine, use discovered, customize), so it waits for that choice.
    expect([awaitsAnswer(p(null)), awaitsAnswer(p({ blocksYes: true, blocksNo: false })), awaitsAnswer(p({ blocksYes: false, blocksNo: true })), awaitsAnswer(p({ blocksYes: true, blocksNo: true }))]).toEqual([true, true, true, true]);
    // Chosen: it no longer waits. A record of a choice says nothing where no preference stands in the way of yes.
    for (const how of ["kept", "customized"]) expect(awaitsAnswer(p({ blocksYes: true, blocksNo: false }, { kept: { how } }))).toBe(false);
    expect(awaitsAnswer(p({ blocksYes: true, blocksNo: true }, { kept: { how: "kept" } }))).toBe(false);
    expect(awaitsAnswer(p({ blocksYes: false, blocksNo: true }, { kept: { how: "kept" } }))).toBe(true);
    expect(awaitsAnswer(p(null, { kept: null }))).toBe(true);
    expect(awaitsAnswer(p(null, { usual: false }))).toBe(false);
    expect(awaitsAnswer(p(null, { answer: { matches: true } }))).toBe(false);
    expect(awaitsAnswer(p(null, { answer: { matches: false } }))).toBe(true);
  });
});

describe("the ends of what a measure can hold", () => {
  const between = (lo: number, hi: number) => (x: number) => x >= lo && x <= hi;

  it("are numbers that were tried and accepted, to two places, wherever the run of accepted numbers sits", () => {
    expect(endsBy(between(0, 3600))).toEqual({ min: 0, max: 3600 });
    expect(endsBy(between(-70, 5))).toEqual({ min: -70, max: 5 });
    expect(endsBy(between(-100, 100))).toEqual({ min: -100, max: 100 });
    // Zero is not accepted: another starting number is found.
    expect(endsBy(between(5, 20))).toEqual({ min: 5, max: 20 });
    expect(endsBy(between(-30, -8))).toEqual({ min: -30, max: -8 });
    // An end that is not on a two-place number is stated inside it, never past it.
    expect(endsBy(between(0, 10.004))).toEqual({ min: 0, max: 10 });
    expect(endsBy(between(0, 9.996))).toEqual({ min: 0, max: 9.99 });
    expect(endsBy(between(-0.004, 1))).toEqual({ min: 0, max: 1 });
    expect(endsBy(between(0.004, 1))).toEqual({ min: 0.01, max: 1 });
  });

  it("an end that is not found is not stated: there are then no limits at all, and no range is set for that measure", () => {
    expect(endsBy((x) => x >= 0)).toBeNull();
    expect(endsBy((x) => x <= 100)).toBeNull();
    expect(endsBy(() => true)).toBeNull();
    expect(endsBy(() => false)).toBeNull();
    expect(endsBy(between(5000, 6000))).toBeNull();
  });
});

describe("what a person is told the editor does with a range, before they set one", () => {
  it("every thing a range can be set for but the video's length says the same true thing: guidance for the editing model, no editor setting, no check; the length says that on a post SOCIA suggests the editor also trims the cut toward it", () => {
    const things = rangeThings();
    expect(things).toHaveLength(MEASURES.length);
    // The one exception, by name: a confirmed length is held on a cut (lib/editingKnowledge/lengthAim.ts).
    expect(things.find((t) => t.path === "pacing.durationSec")!.effect).toBe("A range set here is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it. For a post SOCIA suggests from your footage, SOCIA trims a cut that runs longer toward the top of the range, keeping its opening shot whole. For a video made from a brief, a reference or a voiceover, what is asked for that video comes first, and nothing is trimmed to meet the range. It is not done for a cut made again from an earlier one, or for a range that ends under three seconds. A shorter cut is not made longer, and later steps in making the cut can change its length, so a cut can end outside these numbers. The cut says how long it runs.");
    for (const t of things) {
      expect(t.effect, t.path).toBe(rangeEffect(t.path, "form"));
      // Nothing promises a setting that is not planned, and nothing says the editor applies, sets or follows it.
      expect(t.effect, t.path).not.toMatch(/\byet\b|\bwill\b|applies it|sets it|follows it|supported/i);
      expect(t.effect, t.path).not.toMatch(/—|–|undefined|NaN/);
      if (t.path === "pacing.durationSec") continue;
      expect(t.effect, t.path).toMatch(/no cut is checked against it\./);
      expect(t.effect, t.path).toMatch(MEASURED_LEAVES[t.path] ? /Nothing in SOCIA's editor can aim at a number for it/ : /SOCIA's editor has no setting for it/);
    }
    expect(rangeEffect("captions.style", "form")).toBe("");
  });

  it("the sentence fits where it is said: the form and a finding say when a cut reads it, a row leaves that to its standing line", () => {
    // The video's length, said where it is said: used, and also guidance (lib/editingKnowledge/lengthAim.ts).
    const len = (["form", "finding", "row", "answered", "blocked"] as const).map((at) => rangeEffect("pacing.durationSec", at));
    expect(len.map((s) => s.slice(0, s.indexOf(". ") + 1))).toEqual([
      "A range set here is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it.",
      "If you say this is your style, it is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it.",
      "It is guidance for the editing model when SOCIA makes a new cut, and on a post SOCIA suggests the editor also trims the cut toward it.",
      "It is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it.",
      "A range for this is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it.",
    ]);
    for (const s of len) expect(s.slice(s.indexOf(". ") + 2)).toBe(EDITOR_ACTS.length);
    expect(len[2]).not.toMatch(/confirm/);
    for (const m of MEASURES.filter((x) => x.path !== "pacing.durationSec")) {
      const [form, finding, row, answered, blocked] = (["form", "finding", "row", "answered", "blocked"] as const).map((at) => rangeEffect(m.path, at));
      // A finding the customer cannot say yes to: nothing about what saying yes would do.
      expect(blocked, m.path).toMatch(/^A range for this is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style\. /);
      expect(blocked, m.path).not.toMatch(/If you say/);
      // A finding the customer has said is their style: a fact, no longer an "if".
      expect(answered, m.path).toMatch(/^It is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style\. /);
      // Made in My Editing Style, so read only under the confirmed editing style; and a finding only once it is answered.
      expect(form, m.path).toMatch(/^A range set here is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style\. /);
      expect(finding, m.path).toMatch(/^If you say this is your style, it is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style\. /);
      // A row may be a preference the customer already had, which a cut reads today: no "when" of its own.
      expect(row, m.path).toMatch(/^It is guidance for the editing model when SOCIA makes a new cut\. /);
      expect(row, m.path).not.toMatch(/confirm/);
      // What follows the first sentence is the same wherever it is said.
      const rest = (s: string) => s.slice(s.indexOf(". ") + 2);
      expect([rest(finding), rest(row), rest(answered), rest(blocked)], m.path).toEqual([rest(form), rest(form), rest(form), rest(form)]);
      // A hand-typed range was not measured from anybody's videos, and no sentence says it was.
      for (const s of [form, finding, row]) expect(s, m.path).not.toMatch(/how your videos measure/);
    }
  });

  it("length and every measure of pace say what the editor does to a cut whatever is set, and that a cut can come out outside the range (./editorLimits.test.ts shows the editor doing each thing)", () => {
    expect(rangeEffect("pacing.durationSec", "form")).toBe(`${EFFECT.length("form")} ${EDITOR_ACTS.length}`);
    expect(EFFECT.length("form")).toBe("A range set here is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it.");
    for (const path of ["pacing.openingShotSec", "pacing.avgShotSec", "pacing.cutsPerMin", "pacing.opening", "pacing.middle", "pacing.ending", "pacing.shotLengthCv"]) expect(rangeEffect(path, "finding"), path).toBe(`${EFFECT.guidance("finding")} ${EDITOR_ACTS.shots}`);
    // Every measure of pace has such a sentence: none is left with the bare one. The length says what is done with
    // the range, and that a cut can still end a little outside it.
    for (const m of MEASURES.filter((x) => x.path.startsWith("pacing.") && x.path !== "pacing.durationSec")) expect(rangeEffect(m.path, "form"), m.path).toMatch(/Whatever the numbers are, .* So a cut can come out outside these numbers\.$/);
    expect(rangeEffect("pacing.durationSec", "form")).toMatch(/ so a cut can end outside these numbers\. The cut says how long it runs\.$/);
    // The case the consolidated review found: 8 to 10 seconds for the first shot is kept, and the person is told
    // before they set it that a cut can come out outside it. No number is promised in its place.
    expect(rangeValue("pacing.openingShotSec", 8, 10).ok).toBe(true);
    for (const m of MEASURES) for (const at of ["form", "finding", "answered", "blocked", "row"] as const) expect(rangeEffect(m.path, at).replace(/^.*?\. /, ""), `${m.path} ${at}`).not.toMatch(/\d/);
    // The five measured things have no such steps and no setting at all.
    for (const path of Object.keys(MEASURED_LEAVES)) expect(rangeEffect(path, "form"), path).toBe(EFFECT.measured("form"));
  });
});

describe("the two numbers as a person types them", () => {
  const things = rangeThings();
  const length = things.find((t) => t.path === "pacing.durationSec")!;

  it("are read as numbers, a comma taken as the decimal point, and anything else is not a number", () => {
    expect(readRange("15", "25", length)).toEqual({ ok: true, min: 15, max: 25 });
    expect(readRange(" 1,5 ", "2.345", length)).toEqual({ ok: true, min: 1.5, max: 2.35 });
    expect(readRange("1,25", "2", length)).toEqual({ ok: true, min: 1.25, max: 2 });
    // Nothing typed, and the field it is missing from.
    expect(readRange("", "25", length)).toEqual({ ok: false, error: "Give both numbers.", fields: ["from"] });
    expect(readRange("15", "  ", length)).toEqual({ ok: false, error: "Give both numbers.", fields: ["to"] });
    expect(readRange("", "", length)).toEqual({ ok: false, error: "Give both numbers.", fields: ["from", "to"] });
    // Something typed that is not a number, and the field it is in.
    for (const bad of ["abc", "1e3", "1.", ".5", "1 2", "15s", "--1", "Infinity", "0x10", "1,", "1,2,3"]) {
      expect(readRange(bad, "25", length), bad).toEqual({ ok: false, error: "Write each number plainly, like 1200 or 1.5.", fields: ["from"] });
      expect(readRange("15", bad, length), bad).toEqual({ ok: false, error: RANGE_NOTES.plain, fields: ["to"] });
    }
  });

  it("a comma that could be a thousands separator is not guessed at: 1,200 is refused, never saved as 1.2", () => {
    for (const odd of ["1,200", "12,345", "1,2000"]) expect(readRange("10", odd, length), odd).toEqual({ ok: false, error: RANGE_NOTES.plain, fields: ["to"] });
    expect(readRange("10", "1200", length)).toEqual({ ok: true, min: 10, max: 1200 });
  });

  it("says which field a refusal is about", () => {
    expect(readRange("25", "15", length)).toMatchObject({ error: RANGE_NOTES.order, fields: ["from", "to"] });
    expect(readRange("-1", "15", length)).toMatchObject({ error: "Video length can be from 0 to 3600 seconds.", fields: ["from"] });
    expect(readRange("15", "3601", length)).toMatchObject({ fields: ["to"] });
    expect(readRange("3601", "3602", length)).toMatchObject({ fields: ["from", "to"] });
    expect(readRange("19", "22", length, { min: 19, max: 22 })).toMatchObject({ fields: ["from", "to"] });
  });

  it("are refused on the screen with the sentence the server would give, for every measure", () => {
    for (const t of things) {
      const cases: [string, string][] = [[String(t.min), String(t.max)], [String(t.max), String(t.min)], [String(t.min - 1), String(t.max)], [String(t.min), String(t.max + 1)], ["1", "2"], ["2", "1"], ["1.005", "1.004"], ["0", "0"], ["0", "0.004"], ["0", "0.01"], ["-1", "0"]];
      for (const [from, to] of cases) {
        const here = readRange(from, to, t);
        const there = rangeValue(t.path, Number(from), Number(to));
        expect(here.ok ? { min: here.min, max: here.max } : here.error, `${t.path} ${from} ${to}`).toEqual(there.ok ? there.range : there.error);
      }
    }
  });

  it("a length of 0 to 0 seconds describes nothing and is refused, on the screen and by the server; 0 stays a real answer elsewhere", () => {
    const seconds = things.filter((t) => t.unit === "seconds");
    expect(seconds.map((t) => t.path)).toEqual(["pacing.durationSec", "pacing.avgShotSec", "pacing.openingShotSec"]);
    for (const t of seconds) {
      const said = `${t.name} cannot be 0 to 0 seconds. Give a second number above 0.`;
      expect(readRange("0", "0", t), t.path).toEqual({ ok: false, error: said, fields: ["to"] });
      expect(rangeValue(t.path, 0, 0), t.path).toEqual({ ok: false, error: said });
      // Kept to two places first, so a number that rounds to 0 is 0.
      expect(rangeValue(t.path, 0, 0.004), t.path).toEqual({ ok: false, error: said });
      expect(rangeValue(t.path, 0, 0.01).ok, t.path).toBe(true);
      expect(readRange("0", "5", t), t.path).toEqual({ ok: true, min: 0, max: 5 });
    }
    // No cuts at all in a minute, shots all one length, a black picture: each is something a video can be.
    for (const t of things.filter((x) => x.unit !== "seconds" && x.min <= 0 && x.max >= 0)) {
      expect(rangeValue(t.path, 0, 0).ok, t.path).toBe(true);
      expect(readRange("0", "0", t).ok, t.path).toBe(true);
    }
  });

  it("the numbers a preference already has are not a change", () => {
    expect(readRange("19", "22", length, { min: 19, max: 22 })).toMatchObject({ ok: false, error: "Those are the numbers it already has." });
    expect(readRange("19.001", "22", length, { min: 19, max: 22 })).toMatchObject({ ok: false, error: RANGE_NOTES.unchanged });
    expect(readRange("19", "23", length, { min: 19, max: 22 })).toEqual({ ok: true, min: 19, max: 23 });
    expect(readRange("19", "22", length, null)).toEqual({ ok: true, min: 19, max: 22 });
  });

  it("each thing says which numbers it can hold, with its unit where it has one, and what its scale means where a number would not say", () => {
    // "How even the cutting is" runs the other way from what its name suggests: 0 is the most even.
    expect(things.filter((t) => t.note).map((t) => [t.name, t.note])).toEqual([["How even the cutting is", "0 means every shot is the same length. A higher number means the shots differ more in length."]]);
    expect(rangeNote("pacing.durationSec")).toBe("");
    for (const t of things) expect([t.name, t.unit], t.path).toEqual([patternName(MEASURES.find((m) => m.path === t.path)!), unitOf(t.path)]);
    // What the screen sends: the two bodies the routes take (the routes' own tests send these).
    expect(addRangeBody("pacing.durationSec", 15, 25)).toEqual({ addRange: { path: "pacing.durationSec", min: 15, max: 25 } });
    expect(changeRangeBody(15, 25)).toEqual({ range: { min: 15, max: 25 } });
    expect(things.map((t) => `${t.name}: ${rangeHint(t)}`)).toEqual([
      "Video length: 0 to 3600 seconds", "Average shot length: 0 to 3600 seconds", "Length of the first shot: 0 to 3600 seconds", "Cuts a minute: 0 to 600 cuts a minute",
      "Pace of the opening third: 0 to 600 cuts a minute", "Pace of the middle third: 0 to 600 cuts a minute", "Pace of the last third: 0 to 600 cuts a minute", "How even the cutting is: 0 to 10",
      // What a finding can be about, a range can be set for: the picture's four measures and the loudness came with their findings.
      "Brightness of the picture: 0 to 100 (0 is black, 100 is white)", "Contrast of the picture: 0 to 100 (0 is flat, 100 is the widest there is)",
      "Strength of colour: 0 to 100 (0 is grey, a pure red is about 72)", "Colour balance: -100 to 100 (below 0 is cooler, above 0 is warmer)", "Loudness: -70 to 5 LUFS (nearer 0 is louder)",
    ]);
    // A scale that runs below zero is typed and kept like any other.
    const loud = things.find((t) => t.path === "audio.loudnessLufs")!;
    expect(readRange("-16", "-12", loud)).toEqual({ ok: true, min: -16, max: -12 });
    expect(readRange("-12", "-16", loud)).toMatchObject({ ok: false, error: RANGE_NOTES.order });
    expect(readRange("-71", "-12", loud)).toEqual({ ok: false, error: "Loudness can be from -70 to 5 LUFS (nearer 0 is louder).", fields: ["from"] });
    expect(rangeValue("audio.loudnessLufs", -16, -12)).toMatchObject({ ok: true, category: "audio", name: "Loudness", value: { audio: { loudnessLufs: { min: -16, max: -12 } } } });
    expect(rangeValue("color.pictureWarmth", -9, -3)).toMatchObject({ ok: true, category: "color", name: "Colour balance", value: { color: { pictureWarmth: { min: -9, max: -3 } } } });
    expect(unitOf("captions.style")).toBe("");
  });

  it("the words the screen uses pull in nothing: no style schema reaches the browser through them", () => {
    const source = readFileSync(new URL("./rangeWords.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/^\s*import\s/m);
    for (const s of Object.values(RANGE_NOTES).map((v) => (typeof v === "function" ? v("Video length", { min: 0, max: 3600 }, "seconds") : v))) {
      expect(s).toMatch(/^[A-Z].*\.$/);
      expect(s).not.toMatch(/—|–|undefined|NaN/);
    }
  });
});
