// What is kept of a model's answer about the text on screen (lib/videoObservations/typography.ts). Pure. Every
// answer here is made up: no model is called.
//
// Noah, 2026-12-05: "Do not claim to recognize exact fonts, animations or timing when the available evidence does
// not support that conclusion."

import { describe, expect, it } from "vitest";
import { FONT_CATEGORIES, TEXT_ROLES, TYPOGRAPHY_NOTES, TYPOGRAPHY_VERSION, closestEditorFont, textElement, typographyFrom, typographyPrompt } from "./typography";

const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 2.3 }, { atSec: 6.3 }, { atSec: 9.8 }];
const el = (over: Record<string, unknown> = {}) => ({
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "thick", outlineColor: "#000000", background: "none", backgroundColor: "cannot_tell",
  highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high", ...over,
});
const answer = (elements: unknown[], over: Record<string, unknown> = {}) => ({ hasText: true, elements, ...over });

describe("what is kept of an answer", () => {
  it("a caption seen in two frames keeps what was said of how it looks, with where it was seen worked out from the frames' own times", () => {
    const t = typographyFrom(answer([el()], { hierarchy: ["caption"] }), FRAMES);
    expect(t).toMatchObject({ version: TYPOGRAPHY_VERSION, hasText: true, hierarchy: ["caption"], notes: [] });
    expect(t.elements).toHaveLength(1);
    expect(t.elements[0]).toMatchObject({ role: "caption", frames: [1, 2], weight: "bold", outline: "thick", highlightColor: "#ffd400", animation: "cannot_tell", backgroundColor: "cannot_tell", seen: { firstSec: 2, lastSec: 2.3, frames: 2 } });
  });

  it("\"cannot tell\" is an answer and stays one: it is never turned into a default", () => {
    const blank = Object.fromEntries(["weight", "size", "letterCase", "color", "align", "position", "lineSpacing", "shadow", "outline", "outlineColor", "background", "backgroundColor", "highlight", "highlightColor", "grouping", "animation"].map((k) => [k, "cannot_tell"]));
    const t = typographyFrom(answer([el({ ...blank, font: { category: "cannot_tell", width: "cannot_tell", name: null }, confidence: "low" })]), FRAMES);
    expect(t.elements[0]).toMatchObject({ ...blank, font: { category: "cannot_tell", width: "cannot_tell", name: null } });
    expect(t.notes).toEqual([]);
    // Nothing was seen of the face, so no editor font is offered as a reading of the video.
    expect(closestEditorFont(t.elements[0])).toBeNull();
  });

  it("how text comes on screen is never kept: not from one still, not from frames seconds apart, and not from two taken close together", () => {
    // Two stills, however close, cannot tell one movement from another, or from a cut between them. The frame plan
    // can put two frames half a second apart (a cut every half second; a text change just after a cut), and the
    // second review found a specific kind kept from such a pair. Nothing is kept now, whatever the gap.
    for (const gap of [0.04, 0.1, 0.3, 0.49, 0.5, 0.51, 1, 5]) {
      const frames = [{ atSec: 1 }, { atSec: Math.round((1 + gap) * 100) / 100 }];
      for (const animation of ["none", "pop", "fade", "slide", "typewriter", "word_by_word", "other"]) {
        for (const confidence of ["low", "medium", "high"]) {
          const t = typographyFrom(answer([el({ frames: [0, 1], animation, confidence })]), frames);
          expect([gap, animation, confidence, t.elements[0].animation, t.notes]).toEqual([gap, animation, confidence, "cannot_tell", [TYPOGRAPHY_NOTES.animation(1)]]);
        }
      }
    }
    const t = typographyFrom(answer([el({ frames: [1, 2], animation: "pop" }), el({ role: "headline", frames: [0], animation: "fade" }), el({ role: "call_to_action", frames: [3, 4], animation: "slide" }), el({ role: "label", frames: [3], animation: "cannot_tell" }), el({ role: "end_card", frames: [4], animation: "none" })]), FRAMES);
    expect(t.elements.map((e) => [e.role, e.animation])).toEqual([["caption", "cannot_tell"], ["headline", "cannot_tell"], ["call_to_action", "cannot_tell"], ["label", "cannot_tell"], ["end_card", "cannot_tell"]]);
    // Four claims were left as not known ("none" is a claim too); the one that made none is not counted.
    expect(t.notes).toEqual([TYPOGRAPHY_NOTES.animation(4)]);
    // Nothing anywhere in what is kept says how anything moves.
    expect(JSON.stringify(t.elements)).not.toMatch(/pop|fade|slide|typewriter|word_by_word/);
    // And the model is told not to try.
    expect(typographyPrompt(FRAMES)).toContain('For how text comes on screen ("animation") answer "cannot_tell": single stills do not show movement.');
    expect(typographyPrompt(FRAMES)).not.toMatch(/within half a second/);
  });

  it("a frame that was not sent is not evidence: it is left out, and a thing seen only in such frames is dropped, with both said", () => {
    const t = typographyFrom(answer([el({ frames: [1, 2, 2, 9] }), el({ role: "headline", frames: [7, 8] }), el({ role: "label", frames: [4, 0] })], { hierarchy: ["headline", "caption", "caption", "label"] }), FRAMES);
    expect(t.elements.map((e) => [e.role, e.frames])).toEqual([["caption", [1, 2]], ["label", [0, 4]]]);
    expect(t.notes).toEqual([TYPOGRAPHY_NOTES.frameNotSent(3), TYPOGRAPHY_NOTES.noEvidence(1)]);
    // The order of prominence names only what was seen, each once.
    expect(t.hierarchy).toEqual(["caption", "label"]);
    expect(t.elements[1].seen).toEqual({ firstSec: 0.2, lastSec: 9.8, frames: 2 });
  });

  it("a typeface name is kept only from a reading the model marked as sure, and only when it is one of the editor's fonts, as the editor writes it", () => {
    const named = (name: string, confidence = "high") => el({ font: { category: "serif", width: "normal", name }, confidence });
    const t = typographyFrom(answer([named("playfair display BOLD"), { ...named("Playfair Display", "medium"), role: "headline" }, { ...named("Playfair Display", "low"), role: "label" }]), FRAMES);
    expect(t.elements.map((e) => [e.role, e.font.name, e.font.category])).toEqual([["caption", "Playfair Display", "serif"], ["headline", null, "serif"], ["label", null, "serif"]]);
    expect(t.notes).toEqual([TYPOGRAPHY_NOTES.nameUnsure(2)]);
    // A script face of the editor's is a name too.
    expect(typographyFrom(answer([named("Kaushan Script")]), FRAMES).elements[0].font.name).toBe("Kaushan Script");
  });

  it("none of the words on screen is kept: a name that is not one of the editor's fonts is free text, and is dropped", () => {
    const named = (name: string) => el({ font: { category: "sans", width: "normal", name } });
    // What the second review got kept as a "typeface name", and other ways words could ride in under that key.
    const words = ["Joe's Pizza Grand Opening", "TEST Cafe 50% off", "Helvetica", "Montserrat Joe's Pizza", "Anton by TEST Brand", "Inter Tight Sale Today", "call 555 0100", "Poppins Bold free shipping"];
    const t = typographyFrom(answer(words.map((w) => named(w))), FRAMES);
    expect(t.elements.map((e) => e.font.name)).toEqual(words.map(() => null));
    expect(t.notes).toEqual([TYPOGRAPHY_NOTES.nameNotEditors(words.length)]);
    for (const w of ["Joe", "Pizza", "Cafe", "Helvetica", "Brand", "Sale", "555", "shipping"]) expect(JSON.stringify(t)).not.toContain(w);
    // Every string kept for an element is one of a fixed list, a colour, or an editor font's own name: over a
    // few hundred answers that put free words wherever the shape takes a string, none comes through.
    const fixed = new Set<string>(["cannot_tell", ...TEXT_ROLES, ...FONT_CATEGORIES, "condensed", "normal", "wide", "thin", "light", "regular", "medium", "bold", "heavy", "small", "large", "very_large", "upper", "lower", "mixed", "left", "center", "right",
      "top", "upper_middle", "middle", "lower_middle", "bottom", "tight", "loose", "none", "soft", "hard", "thick", "box", "pill", "band", "per_line", "color", "background", "weight", "size", "one_word", "two_or_three_words", "one_line", "two_lines", "more", "low", "high",
      "Montserrat", "Inter", "TikTok Sans", "Poppins", "Instrument Sans", "Inter Tight", "Nunito", "Anton", "Bebas Neue", "Playfair Display", "Space Mono", "Kaushan Script"]);
    const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);
    let n = 0;
    const names = ["Anton", "anton black", "Inter", "TEST Sale now on", "Bebas Neue Bold", "Space Mono regular italic", "Buy TEST today", "Nunito", "Open 9 to 5"];
    for (const name of names) for (const confidence of ["low", "medium", "high"]) for (const role of TEXT_ROLES) {
      const kept = typographyFrom(answer([{ ...named(name), confidence, role }]), FRAMES);
      for (const str of strings(kept.elements)) { n++; expect(fixed.has(str) || /^#[0-9a-fA-F]{6}$/.test(str), `${name} -> ${str}`).toBe(true); }
    }
    expect(n).toBeGreaterThan(1000);
    // The shape has no other place for words read off the screen: an answer that gives some is not in the shape asked for.
    expect(typographyFrom(answer([el({ sample: "Visit TEST Cafe" })]), FRAMES).notes).toEqual([TYPOGRAPHY_NOTES.unreadable]);
    expect(Object.keys(textElement.shape)).not.toContain("sample");
    expect(typographyPrompt(FRAMES)).not.toMatch(/sample|words as read|its words/);
  });

  it("an answer that is not in the shape asked for keeps nothing and says so; it never throws", () => {
    const bad: unknown[] = [null, undefined, "the captions are bold", 5, [], {}, { hasText: true }, { hasText: "yes", elements: [] }, answer([el({ role: "subtitle" })]), answer([el({ color: "white" })]), answer([el({ weight: "chunky" })]),
      answer([el({ frames: [] })]), answer([el({ extra: 1 })]), answer([el()], { verdict: "great typography" }), answer(Array.from({ length: 13 }, () => el())), answer([el({ font: { category: "sans", width: "normal", name: "x".repeat(61) } })])];
    for (const a of bad) expect(typographyFrom(a, FRAMES), JSON.stringify(a)?.slice(0, 60)).toEqual({ version: 1, hasText: false, elements: [], hierarchy: [], notes: [TYPOGRAPHY_NOTES.unreadable] });
    expect(typographyFrom(answer([el()]), [])).toMatchObject({ elements: [], notes: [TYPOGRAPHY_NOTES.noFrames] });
  });

  it("no text is an answer; text listed under \"no text\" is kept and said", () => {
    expect(typographyFrom({ hasText: false, elements: [] }, FRAMES)).toEqual({ version: 1, hasText: false, elements: [], hierarchy: [], notes: [] });
    const odd = typographyFrom({ hasText: false, elements: [el()] }, FRAMES);
    expect([odd.hasText, odd.elements.length, odd.notes]).toEqual([true, 1, [TYPOGRAPHY_NOTES.hasNone]]);
  });
});

describe("the closest font the editor has is SOCIA's own matcher's word, not the model's", () => {
  it("says itself whether it is exact or an approximation, and a name the model read is only ever evidence", () => {
    const seen = textElement.parse(el({ font: { category: "serif", width: "normal", name: null }, weight: "bold" }));
    const m = closestEditorFont(seen)!;
    expect(m.match).toBe("approximate");
    expect(typeof m.font).toBe("string");
    // The same call with a name the editor ships: the matcher decides, and can say exact.
    const named = closestEditorFont(textElement.parse(el({ font: { category: "sans", width: "normal", name: "Anton" }, weight: "regular" })))!;
    expect([named.font, named.match]).toEqual(["anton", "exact"]);
    // A name the editor does not have is never "exact".
    const other = closestEditorFont(textElement.parse(el({ font: { category: "serif", width: "normal", name: "TEST Canela Deck" }, weight: "bold" })))!;
    expect(other.match).toBe("approximate");
    // Only a name was read, and the editor does not have it: the matcher's fallback is the editor's default, which
    // says nothing about this video, so nothing is offered as closest. A name the editor does have is offered.
    const bare = (name: string) => closestEditorFont(textElement.parse(el({ font: { category: "cannot_tell", width: "cannot_tell", name }, weight: "cannot_tell" })));
    expect(bare("Comic Sans")).toBeNull();
    expect(bare("Anton")?.font).toBe("anton");
  });
});

describe("what a model is asked", () => {
  const p = typographyPrompt(FRAMES);
  it("names every frame with its time, every role and font category the answer may use, and lets every property be not known", () => {
    expect(p).toContain("You are shown 5 still frames from one short video, in order (frame 0: 0.2 s; frame 1: 2.0 s; frame 2: 2.3 s; frame 3: 6.3 s; frame 4: 9.8 s).");
    for (const r of TEXT_ROLES) expect(p, r).toContain(`"${r}"`);
    for (const c of FONT_CATEGORIES) expect(p, c).toContain(`"${c}"`);
    expect(p).toContain('answer "cannot_tell" instead of guessing; that is a good answer');
    expect(p).toContain("Give a typeface name ONLY if you are sure of it; otherwise null.");
    expect(typographyPrompt([{ atSec: 1 }])).toContain("You are shown 1 still frame from one short video, in order (frame 0: 1.0 s).");
  });

  it("asks for what was seen and nothing about a brand, a judgement or a recommendation", () => {
    expect(p).toContain("Do not describe the video, the people or the brand, and do not say whether anything is good.");
    expect(p).not.toMatch(/recommend|should|best practice|viral|—|–/i);
    // Every key the prompt shows is a key the schema takes, and the other way round.
    const shown = Array.from(p.matchAll(/"([a-zA-Z]+)":/g)).map((m) => m[1]);
    const taken = ["hasText", "elements", "hierarchy", ...Object.keys(textElement.shape), ...Object.keys(textElement.shape.font.shape)];
    expect(Array.from(new Set(shown)).sort()).toEqual(Array.from(new Set(taken)).sort());
  });
});
