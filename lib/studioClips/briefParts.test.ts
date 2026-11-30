import { describe, expect, it } from "vitest";
import { askedOf, joinText, partsForModel, settingsOf, storedAskedOf } from "./briefParts";
import { STYLE_TEMPLATES, styleLines, styleName, withStyle, withoutStyleLines } from "./styleTemplates";
import { briefText } from "./reference";
import { PICTURE_BRIEF } from "./quickEdit";
import type { EdlBrief } from "./types";

const typed = "Make a 14 second video. Open on the question.";
const chosen = "Make it about 15 seconds long.";
const expanded = "Open on the founder asking the question at 0:19, then lay the laptop shots over the second line.";
const style = "The style SOCIA read from this account's videos: fast-paced montage, calm luxury looks, behind the scenes of the process.";

describe("who said what stays apart in the brief", () => {
  it("only what the person typed is called their own words when the model is briefed", () => {
    const out = partsForModel({ prompt: typed, expanded, chosen, guide: joinText(PICTURE_BRIEF, style) })!;
    const own = /The person's own words:\n"""\n([\s\S]*?)\n"""/.exec(out)![1];
    expect(own).toBe(typed);
    // SOCIA's guide, its fuller version and the account's style are all there for the model, under SOCIA's name.
    const guidance = out.slice(out.indexOf("SOCIA's own guidance"));
    expect(guidance).toContain("show the making in the order it happens");
    expect(guidance).toContain("fast-paced montage");
    expect(guidance).toMatch(/not a request from the person/);
    expect(out).toMatch(/SOCIA's fuller version of those words \(written by SOCIA/);
    expect(out).toMatch(/Settings the person chose for this video \(follow them\):\n"""\nMake it about 15 seconds long\.\n"""/);
    // The order: the person first.
    expect(out.indexOf("The person's own words")).toBe(0);
  });

  it("is what the saved cut's brief hands the model too, on a first cut and on a cut made again", () => {
    const brief: EdlBrief = { prompt: typed, chosen, guide: PICTURE_BRIEF, reference: "Reference: 9 shots in 12 seconds.", referenceName: "ref.mp4" };
    const text = briefText(brief);
    expect(/The person's own words:\n"""\n([\s\S]*?)\n"""/.exec(text)![1]).toBe(typed);
    expect(text).toContain("SOCIA's own guidance");
    expect(text.endsWith("Reference: 9 shots in 12 seconds.")).toBe(true);
  });

  it("reads the editor's own settings from the person's words and choices, never from SOCIA's guidance", () => {
    expect(askedOf({ prompt: typed, chosen, expanded, guide: "Cut every pause longer than 0.1 seconds." })).toBe(`${typed}\n\n${chosen}`);
    expect(askedOf({ prompt: null, guide: PICTURE_BRIEF })).toBeNull();
  });

  it("says so when the person typed nothing and the brief is SOCIA's", () => {
    const out = partsForModel({ prompt: null, expanded })!;
    expect(out).not.toContain("The person's own words");
    expect(out).toMatch(/^A brief SOCIA wrote for this video \(the person typed nothing of their own\):/);
  });

  it("never shortens the person's words: SOCIA's guidance gives way first", () => {
    const long = "word ".repeat(380).trim();
    const out = partsForModel({ prompt: long, chosen, guide: PICTURE_BRIEF }, long.length + 120)!;
    expect(out).toContain(long);
    expect(out).not.toContain("SOCIA's own guidance");
  });

  it("gives up SOCIA's guidance before a setting the person chose, even when the guidance is the shorter of the two", () => {
    const manyChoices = "Make it about 15 seconds long. ".repeat(12).trim();
    const shortGuide = "Keep every shot short.";
    const out = partsForModel({ prompt: typed, chosen: manyChoices, guide: shortGuide }, typed.length + manyChoices.length + 140)!;
    expect(out).toContain(manyChoices);
    expect(out).not.toContain(shortGuide);
  });

  it("keeps an older cut, whose brief was one text, working as it did", () => {
    const old: EdlBrief = { prompt: `${typed}\n\n${PICTURE_BRIEF}`, reference: null, referenceName: null };
    expect(briefText(old)).toBe(`The person's own words:\n"""\n${typed}\n\n${PICTURE_BRIEF}\n"""`);
    expect(askedOf(old)).toBe(old.prompt);
  });
});

describe("a style the person chose", () => {
  // The sheet approved for the account, its lines as the brief route writes them (app/api/studio/projects/[id]/brief).
  const SHEET = { direction: { pace: "fast" }, notes: ['Your look: heavy sans, all caps.', 'Openings that work in your niche: "Wait for it"; "Best pizza in town"'], cutPauses: true };
  const lines = styleLines(SHEET, { name: styleName(null, true), hasDirection: false });
  const routeChosen = joinText(chosen, lines)!;

  it("is given to the model with the settings they chose, sets the pace, and is never read as this video's request", () => {
    const parts = { prompt: typed, chosen: routeChosen, guide: PICTURE_BRIEF };
    const out = partsForModel(parts)!;
    expect(/Settings the person chose for this video \(follow them\):\n"""\n([\s\S]*?)\n"""/.exec(out)![1]).toBe(routeChosen);
    expect(settingsOf(parts)).toContain("Cut every pause longer than 0.1 seconds.");
    expect(askedOf(parts)).toBe(`${typed}\n\n${chosen}`);
  });

  it("is taken off by every name the route writes or has written, and nothing else is", () => {
    const names = [...STYLE_TEMPLATES.map((t) => styleName(t, false)), styleName(null, true), styleName(null, false), "The style you approved", "Follow this account's style"];
    for (const name of names) {
      const l = styleLines(SHEET, { name, hasDirection: false });
      expect(withoutStyleLines(joinText(chosen, l)), name).toBe(chosen);
      expect(withoutStyleLines(l), name).toBeNull();
    }
    // Only the style's lines are, at the end: the settings before them, and text that only mentions a style, stay.
    expect(withoutStyleLines(chosen)).toBe(chosen);
    expect(withoutStyleLines('Make it like the Simple style: "day 1" on screen.')).toBe('Make it like the Simple style: "day 1" on screen.');
    expect(withoutStyleLines(null)).toBeNull();
  });
});

describe("a brief stored on a cut, read again by \"Make it again\" (storedAskedOf)", () => {
  const SHEET = { direction: {}, notes: ['Openings that work in your niche: "Wait for it"'] };
  const own = 'Put "Day 1 of 30" on screen.';

  it("one text, before the brief had parts: the person's words and SOCIA's guide, without the style's lines", () => {
    // As the route wrote it then: the prompt, SOCIA's guide, then the style (withStyle).
    const prompt = withStyle(`${own}\n\n${PICTURE_BRIEF}`, styleLines(SHEET, { name: "Follow this account's style", hasDirection: false }), 6000)!;
    const old: EdlBrief = { prompt, reference: null, referenceName: null };
    expect(storedAskedOf(old)).toBe(`${own}\n\n${PICTURE_BRIEF}`);
    expect(storedAskedOf(old)).not.toContain("Wait for it");
    // The settings still read all of it, as they do on main.
    expect(settingsOf(old)).toBe(prompt);
    // A ready-made style, and a brief with no style at all.
    expect(storedAskedOf({ prompt: withStyle(own, styleLines(SHEET, { name: "Fast and punchy style", hasDirection: true }), 6000), reference: null, referenceName: null })).toBe(own);
    expect(storedAskedOf({ prompt: own, reference: null, referenceName: null })).toBe(own);
  });

  it("one text with the person's own words kept apart (asked): those words", () => {
    const prompt = withStyle(`${own}\n\n${PICTURE_BRIEF}`, styleLines(SHEET, { name: "Follow this account's style", hasDirection: true }), 6000)!;
    expect(storedAskedOf({ prompt, asked: own, reference: null, referenceName: null })).toBe(own);
  });

  it("four parts, the style's lines inside what they chose (main before this change): without them", () => {
    for (const name of ["The style approved for this account", "The style you approved", "Simple style"]) {
      const b: EdlBrief = { prompt: own, chosen: joinText(chosen, styleLines(SHEET, { name, hasDirection: false }))!, guide: PICTURE_BRIEF, reference: null, referenceName: null };
      expect(storedAskedOf(b), name).toBe(`${own}\n\n${chosen}`);
      expect(settingsOf(b), name).toContain("Wait for it");
    }
    // SOCIA's version alone (the person typed nothing): nothing of theirs.
    expect(storedAskedOf({ prompt: null, expanded: own, reference: null, referenceName: null })).toBeNull();
  });

  it("four parts as written today: the same as a new cut reads it", () => {
    const b: EdlBrief = { prompt: own, chosen: joinText(chosen, styleLines(SHEET, { name: styleName(null, true), hasDirection: true }))!, reference: null, referenceName: null };
    expect(storedAskedOf(b)).toBe(askedOf(b));
    expect(storedAskedOf(b)).toBe(`${own}\n\n${chosen}`);
  });
});
