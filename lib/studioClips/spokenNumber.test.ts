import { describe, expect, it } from "vitest";
import { numberAt, numberTokens, spokenNumbers } from "./spokenNumber";
import { cardsFrom, figureSaid } from "./visualsModel";

// Numbers said in words (./spokenNumber.ts), and a motion card's figure counted as said when it was said in words
// (./visualsModel.ts figureSaid). Digits are read as before.

const read = (s: string) => spokenNumbers(s.split(" "));
const near = (s: string) => s.split(" ").map((text, i) => ({ text, key: `k${i}`, sec: i * 0.3 }));

describe("spokenNumbers", () => {
  it.each([
    ["we sold fifty today", [50]],
    ["two hundred and fifty burgers", [250]],
    ["it went up one point five times", [1.5]],
    ["half of them", [0.5]],
    ["a half", [0.5]],
    ["a thousand people", [1000]],
    ["a hundred", [100]],
    ["twenty percent off", [20]],
    ["five minutes to cook", [5]],
    ["twenty five or twenty-five", [25, 25]],
    ["fifteen hundred", [1500]],
    ["two and a half hours", [2.5]],
    ["three million two hundred thousand views", [3_200_000]],
    ["zero point two five", [0.25]],
    ["Ninety, Nine.", [99]],
  ])("%s", (s, want) => expect(read(s)).toEqual(want));

  it.each([
    ["ordinals and loose words: the fifth dozen a couple a few", []],
    ["pairs are separate numbers: nineteen ninety", [19, 90]],
    ["five fifty", [5, 50]],
    ["point five with no whole number", [5]],
    ["and a hundred is not after a number", [100]],
    ["digits are not read here: 2 million", []],
    ["thousand alone", []],
    ["a thousand thousand", [1000]],
    ["another language: cinquenta", []],
    ["twenty twenty", [20, 20]],
    ["one hundred and", [100]],
  ])("refuses %s", (s, want) => expect(read(s)).toEqual(want));
});

describe("figureSaid with numbers said in words", () => {
  it("counts a figure said in words", () => {
    expect(figureSaid("250", near("we sell two hundred and fifty a day"))).toBe(true);
    expect(figureSaid("1.5x", near("it grew one point five times"))).toBe(true);
    expect(figureSaid("0.5", near("about half of them"))).toBe(true);
    expect(figureSaid("1,000", near("a thousand people came"))).toBe(true);
    expect(figureSaid("20%", near("twenty percent off"))).toBe(true);
    expect(figureSaid("5", near("five minutes"))).toBe(true);
    expect(figureSaid("4.5k", near("four thousand five hundred views"))).toBe(true);
  });

  it("never counts a figure that was not said, in digits or words", () => {
    expect(figureSaid("50", near("two hundred and fifty burgers"))).toBe(false);
    expect(figureSaid("2", near("two hundred and fifty burgers"))).toBe(false);
    expect(figureSaid("1990", near("nineteen ninety"))).toBe(false);
    expect(figureSaid("550", near("five fifty"))).toBe(false);
    expect(figureSaid("0.5", near("point five"))).toBe(false);
    expect(figureSaid("12", near("a dozen eggs"))).toBe(false);
  });

  it("digits as before", () => {
    expect(figureSaid("$1,500", near("we made 1500 dollars"))).toBe(true);
    expect(figureSaid("200", near("we sell 200 a day"))).toBe(true);
    expect(figureSaid("300", near("we sell 200 a day"))).toBe(false);
    expect(figureSaid("not a number", near("fifty"))).toBe(false);
  });

  it("a counter and a progress card said in words are kept", () => {
    const said = near("we sell two hundred burgers a day and we are seventy five percent of the way there");
    const got = cardsFrom({ cards: [{ word: 3, kind: "counter", text: "200" }, { word: 13, kind: "progress", text: "75%" }, { word: 13, kind: "progress", text: "90%" }] }, said);
    expect(got.map((c) => [c.kind, c.text])).toEqual([["counter", "200"], ["progress", "75%"]]);
  });

  it("a hyphenated word that is not all number words is no number", () => {
    for (const w of ["the twenty-first time", "a twenty-something chef", "a one-off"]) {
      const tokens = numberTokens(w.split(" "));
      expect(tokens.some((x, i) => numberAt(tokens, i) !== null), w).toBe(false);
    }
    const ok = numberTokens(["twenty-five"]);
    expect(numberAt(ok, 0)?.value).toBe(25);
  });
});
