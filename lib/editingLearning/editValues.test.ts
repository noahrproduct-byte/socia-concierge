// A value set by hand in the editor as a value of the shared style schema (./editValues.ts). Pure.

import { describe, expect, it } from "vitest";
import { FEEDBACK_KINDS, FEEDBACK_THINGS } from "@/lib/editingDna/feedback";
import { readExistingStyle } from "@/lib/editingKnowledge/existingStyle";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { CAPTION_ANIMATIONS, CAPTION_STYLES, DEFAULT_STYLE, FONTS, TEXT_BOXES } from "@/lib/studioClips/style";
import { TRANSITIONS } from "@/lib/studioClips/types";
import { FONT_CATEGORY, editValueWords, hasStylePlace, sameChangeKey, stable, styleValueOf } from "./editValues";

describe("the translation is the brand style's own", () => {
  it("every editor font has the category existingStyle.ts gives it, read through the brand's saved style", () => {
    expect(styleValueOf("font", "serif")).toBeNull();
    for (const f of FONTS) {
      const read = readExistingStyle({ video: { brand: { style: { ...DEFAULT_STYLE, font: f.id } } } }, "ws-TEST");
      const typo = read.preferences.find((p) => p.category === "typography");
      const theirs = typo?.value?.typography?.font?.category;
      // A font the brand's style does not keep (the paired hook's italic serif) is not a value here either.
      if (theirs === undefined) { expect(styleValueOf("font", f.id), f.id).toBeNull(); continue; }
      expect(theirs, f.id).toBe(FONT_CATEGORY[f.id]);
      expect(styleValueOf("font", f.id), f.id).toEqual({ typography: { font: { category: FONT_CATEGORY[f.id], match: "exact", supportedFontId: f.id } } });
    }
  });

  it("every text box translates as the brand's saved style translates it, the accent box without a colour the row does not keep", () => {
    for (const box of TEXT_BOXES) {
      const read = readExistingStyle({ video: { brand: { style: { ...DEFAULT_STYLE, textBox: box } } } }, "ws-TEST");
      const typo = read.preferences.find((p) => p.category === "typography")?.value?.typography;
      const mine = styleValueOf("text_background", box)?.typography;
      const { font: _f, ...theirs } = typo ?? {};
      if (box === "accent") expect(mine).toEqual({ background: { kind: "box" } });
      else expect(mine, box).toEqual(theirs);
    }
  });

  it("caption styles, animations and positions map to the schema's own ids; lower has no slot", () => {
    for (const c of CAPTION_STYLES) expect(styleValueOf("caption_style", c.id)).toEqual({ captions: { style: c.id } });
    for (const a of CAPTION_ANIMATIONS) expect(styleValueOf("caption_animation", a.id)).toEqual({ captions: { animation: a.id } });
    for (const s of ["top", "middle", "bottom"]) expect(styleValueOf("caption_position", s)).toEqual({ captions: { placement: { slot: s } } });
    expect(styleValueOf("caption_position", "lower")).toBeNull();
    // The caption style's own way of coming in is no value.
    expect(styleValueOf("caption_animation", null)).toBeNull();
  });

  it("the transitions only where every join is one transition that is not a plain cut", () => {
    for (const t of TRANSITIONS.filter((t) => t.id !== "cut")) expect(styleValueOf("transitions", { [t.id]: 3 })).toEqual({ transitions: { preferred: [t.id] } });
    expect(styleValueOf("transitions", { cut: 4 })).toBeNull();
    expect(styleValueOf("transitions", { cut: 1, fade: 2 })).toBeNull();
    expect(styleValueOf("transitions", { warp: 2 })).toBeNull();
  });

  it("nothing is invented: the caption size, the highlight, captions following the font, and things with no style path have no value", () => {
    expect(styleValueOf("caption_size", "l")).toBeNull();
    expect(styleValueOf("caption_highlight", "#ffcc00")).toBeNull();
    expect(styleValueOf("caption_font", "same_as_text")).toBeNull();
    expect(styleValueOf("captions_shown", true)).toBeNull();
    expect(styleValueOf("opening_shot", { clip: "c", from: 1 })).toBeNull();
    expect(styleValueOf("shots", 4)).toBeNull();
    expect(styleValueOf("font", "comic-sans")).toBeNull();
    expect(styleValueOf("brand_colour", "red")).toBeNull();
    for (const k of FEEDBACK_KINDS) expect(hasStylePlace(k), k).toBe(FEEDBACK_THINGS[k].path !== null);
  });

  it("the brand colour and the length are values of one thing each, and every value given is one the schema stores", () => {
    expect(styleValueOf("brand_colour", "#aa3300")).toEqual({ color: { brandColors: ["#aa3300"] } });
    expect(styleValueOf("length", 31.2)).toEqual({ pacing: { durationSec: { min: 31.2, max: 31.2 } } });
    expect(styleValueOf("length", 0)).toBeNull();
    for (const k of FEEDBACK_KINDS) for (const v of ["top", "anton", "outline", "#aa3300", 12, { fade: 2 }, "pop", "classic"]) {
      const s = styleValueOf(k, v as never);
      if (s) expect(styleSpec.safeParse(s).success, `${k} ${JSON.stringify(v)}`).toBe(true);
    }
  });
});

describe("the same change, and its words", () => {
  it("transitions group by which are used, not how many joins; other values by their value, keys in order", () => {
    expect(sameChangeKey("transitions", { fade: 2 })).toBe(sameChangeKey("transitions", { fade: 7 }));
    expect(sameChangeKey("transitions", { fade: 2, cut: 1 })).not.toBe(sameChangeKey("transitions", { fade: 2 }));
    expect(stable({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(stable({ a: [2, { c: 2, d: 1 }], b: 1 }));
    expect(sameChangeKey("caption_position", "top")).toBe('"top"');
  });

  it("says a value as the editor names it, and nothing where the cut had none", () => {
    expect(editValueWords("caption_position", "top")).toBe("the top");
    expect(editValueWords("font", "anton")).toBe("Anton");
    expect(editValueWords("text_background", "dark")).toBe("Dark box");
    expect(editValueWords("transitions", { fade: 3 })).toBe("Fade throughout");
    expect(editValueWords("caption_font", "same_as_text")).toBe("the same as the text");
    expect(editValueWords("font", null)).toBeNull();
  });
});
