// The learning work's customer-facing sentences (./words.ts): sentence case, no dashes as punctuation, counts with what
// they are out of, results never worded as a cause.

import { describe, expect, it } from "vitest";
import { ALREADY_YOURS } from "@/lib/editingDna/answers";
import * as W from "./words";

const every = (): string[] => [
  ...Object.values(W.LEARNED_WORDS),
  ...Object.values(W.REMEMBER_NOTES).map((v) => (typeof v === "function" ? (v as (a: string, b: string) => string)("the font", "Anton") : v)),
  W.ownBlocks("TEST mine"),
  W.proposalSays({ kind: "font", thing: "the font", toWords: "Anton", cuts: 3, of: 5, everyCut: true }),
  W.proposalSays({ kind: "font", thing: "the font", toWords: "Anton", cuts: 3, of: 5, everyCut: false }),
  W.proposalFrom([{ words: "Montserrat", cuts: 2 }, { words: null, cuts: 1 }]),
  ...Object.values(W.resultLine({ posts: 2, median: 1.5, rest: { posts: 3, median: 0.9 }, sampleSize: 5, direction: "better", smallSample: true })),
  ...W.resultsNotes({ published: 6, settled: 5, withRecord: 4, noRecord: 1 }),
];

describe("the words", () => {
  it("no em or en dash, sentence case, and no claim of cause", () => {
    for (const s of every()) {
      expect(s, s).not.toMatch(/[—–]/);
      expect(s.charAt(0), s).toBe(s.charAt(0).toUpperCase());
      expect(s, s).not.toMatch(/\b(because of|caused by|thanks to|leads to|drives|boosts|will go viral)\b/i);
      if (/caus/i.test(s)) expect(s, s).toMatch(/(do|does) not show that (the|a) choice caused/);
    }
  });

  it("the line that names their own preference begins as the decisions' own does", () => {
    expect(W.ownBlocks("TEST mine").startsWith(ALREADY_YOURS)).toBe(true);
  });

  it("counts say what they are out of, and one is said as one", () => {
    expect(W.proposalSays({ kind: "caption_position", thing: "where the captions sit", toWords: "the top", cuts: 4, of: 5, everyCut: true })).toBe("You changed where the captions sit to the top in 4 of the last 5 cuts you changed by hand.");
    expect(W.proposalSays({ kind: "transitions", thing: "the transitions", toWords: "Fade throughout", cuts: 3, of: 4, everyCut: false })).toBe("You changed the transitions to Fade throughout in 3 of the last 4 cuts you changed by hand that had more than one shot.");
    expect(W.proposalFrom([{ words: "the bottom", cuts: 1 }])).toBe("SOCIA had set it to the bottom on 1 cut.");
    expect(W.proposalFrom([{ words: null, cuts: 3 }])).toBe("3 cuts had none set.");
    expect(W.resultsNotes({ published: 1, settled: 0, withRecord: 0, noRecord: 0 })[0]).toBe("1 post made from SOCIA's cuts has been published; 0 of them have results that have settled (3 days after posting, against the account's own median).");
  });

  it("a proposal's saved name carries its counts and fits the store's 120 characters", () => {
    expect(W.proposalName({ kind: "caption_position", thing: "where the captions sit", toWords: "the top", cuts: 4, of: 5, everyCut: true })).toBe("Where the captions sit: the top (4 of the last 5 cuts you changed by hand)");
    for (const everyCut of [true, false]) expect(W.proposalName({ kind: "caption_animation", thing: "how the captions come in", toWords: "x".repeat(300), cuts: 10, of: 10, everyCut }).length).toBeLessThanOrEqual(120);
    // Review: the value is never cut to make room for the counts. Where the sentence's own words do not fit beside
    // it, the short form of the counts is used, and it is still true ("counted" names the cuts the rule counted).
    const scale = W.proposalName({ kind: "caption_animation", thing: "how the captions come in", toWords: "Scale bounce", cuts: 6, of: 10, everyCut: false });
    expect(scale).toBe("How the captions come in: Scale bounce (6 of 10 cuts counted)");
    const font = W.proposalName({ kind: "caption_font", thing: "the captions' font", toWords: "Montserrat (CapCut Classic)", cuts: 6, of: 10, everyCut: false });
    expect(font).toMatch(/^Captions' font: Montserrat \(CapCut Classic\) \(6 of /);
    for (const name of [scale, font]) expect(name.length).toBeLessThanOrEqual(120);
    expect(W.LEARNED_WORDS.no).toBe("Do not offer this again");
    expect(W.LEARNED_WORDS.lead).toMatch(/Nothing changes until you say yes, and a yes is used only once your editing style is confirmed\.$/);
    expect(W.rememberedName("the font", "Anton")).toBe("Font: Anton");
  });
});
