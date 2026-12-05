import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { RANGE_NOTES, limitsOf, rangeIn, rangeThings, rangeValue } from "./ownRange";
import { MEASURES } from "./patterns";
import { rangeHint, readRange } from "./rangeWords";
import { patternName, unitOf } from "./words";

describe("a range the customer sets by hand", () => {
  it("is built from one of SOCIA's measures and two numbers, at that measure's own place, named for what it is about", () => {
    expect(rangeValue("pacing.durationSec", 15, 25)).toEqual({ ok: true, path: "pacing.durationSec", category: "pacing", name: "The length in seconds", range: { min: 15, max: 25 }, value: { pacing: { durationSec: { min: 15, max: 25 } } } });
    // A third's pace is kept one level down, as a finding's is.
    expect(rangeValue("pacing.opening", 10, 20)).toMatchObject({ ok: true, name: "Cuts a minute in the opening third", value: { pacing: { opening: { cutsPerMin: { min: 10, max: 20 } } } } });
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
    expect(no("pacing.durationSec", 15, 3600.01)).toBe("The length in seconds can be from 0 to 3600.");
    expect(no("pacing.durationSec", -1, 20)).toBe("The length in seconds can be from 0 to 3600.");
    expect(no("pacing.cutsPerMin", 0, 601)).toBe("Cuts a minute can be from 0 to 600.");
    expect(no("pacing.shotLengthCv", 0, 10.5)).toBe("The spread of shot lengths can be from 0 to 10.");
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

describe("the two numbers as a person types them", () => {
  const things = rangeThings().map((t) => ({ ...t, name: patternName(t), unit: unitOf(t.path) }));
  const length = things.find((t) => t.path === "pacing.durationSec")!;

  it("are read as numbers, a comma taken as the decimal point, and anything else is not a number", () => {
    expect(readRange("15", "25", length)).toEqual({ ok: true, min: 15, max: 25 });
    expect(readRange(" 1,5 ", "2.345", length)).toEqual({ ok: true, min: 1.5, max: 2.35 });
    for (const bad of ["", " ", "abc", "1e3", "1.", ".5", "1 2", "15s", "--1", "Infinity", "0x10"]) {
      expect(readRange(bad, "25", length), bad).toEqual({ ok: false, error: "Give both numbers." });
      expect(readRange("15", bad, length), bad).toEqual({ ok: false, error: "Give both numbers." });
    }
  });

  it("are refused on the screen with the sentence the server would give, for every measure", () => {
    for (const t of things) {
      const cases: [string, string][] = [[String(t.min), String(t.max)], [String(t.max), String(t.min)], [String(t.min - 1), String(t.max)], [String(t.min), String(t.max + 1)], ["1", "2"], ["2", "1"], ["1.005", "1.004"]];
      for (const [from, to] of cases) {
        const here = readRange(from, to, t);
        const there = rangeValue(t.path, Number(from), Number(to));
        expect(here.ok ? { min: here.min, max: here.max } : here.error, `${t.path} ${from} ${to}`).toEqual(there.ok ? there.range : there.error);
      }
    }
  });

  it("the numbers a preference already has are not a change", () => {
    expect(readRange("19", "22", length, { min: 19, max: 22 })).toEqual({ ok: false, error: "Those are the numbers it already has." });
    expect(readRange("19.001", "22", length, { min: 19, max: 22 })).toEqual({ ok: false, error: RANGE_NOTES.unchanged });
    expect(readRange("19", "23", length, { min: 19, max: 22 })).toEqual({ ok: true, min: 19, max: 23 });
    expect(readRange("19", "22", length, null)).toEqual({ ok: true, min: 19, max: 22 });
  });

  it("each thing says which numbers it can hold, with its unit where it has one", () => {
    expect(things.map((t) => `${t.name}: ${rangeHint(t)}`)).toEqual([
      "Video length: 0 to 3600 seconds", "Average shot length: 0 to 3600 seconds", "Length of the first shot: 0 to 3600 seconds", "Cuts a minute: 0 to 600 cuts a minute",
      "Pace of the opening third: 0 to 600 cuts a minute", "Pace of the middle third: 0 to 600 cuts a minute", "Pace of the last third: 0 to 600 cuts a minute", "How even the cutting is: 0 to 10",
    ]);
    expect(unitOf("captions.style")).toBe("");
  });

  it("the words the screen uses pull in nothing: no style schema reaches the browser through them", () => {
    const source = readFileSync(new URL("./rangeWords.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/^\s*import\s/m);
    for (const s of Object.values(RANGE_NOTES).map((v) => (typeof v === "function" ? v("the length in seconds", { min: 0, max: 3600 }) : v))) {
      expect(s).toMatch(/^[A-Z].*\.$/);
      expect(s).not.toMatch(/—|–|undefined|NaN/);
    }
  });
});
