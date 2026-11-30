// The font matcher (lib/studioClips/fontMatch.ts): a learned face is matched to a font the editor really has by
// category, weight, width and traits, and an exact match is said only when the name is one of those fonts (Noah,
// 2026-11-29: "Do not automatically map every learned serif font to Playfair Display").
import { describe, expect, it } from "vitest";
import { faceFromRead, matchFont, shippedWeights, weightFromName } from "./fontMatch";
import { edlStyleFromVideoStyle, fontNote, sheetFromVideoStyle } from "./styleTemplates";
import { applyStyleEdits, cleanStyleRead, fontMatchOf, type VideoStyle } from "../videoStyle";
import { DEFAULT_STYLE, sanitizeStyle } from "./style";

describe("the supported set is the editor's real fonts and weights", () => {
  it("reads the weights from the served files", () => {
    expect(shippedWeights("playfair")).toEqual([600, 700]);
    expect(shippedWeights("montserrat")).toEqual([600, 700, 800]);
    expect(shippedWeights("anton")).toEqual([400]);
  });
  it("never answers with a face a whole video can't be set in", () => {
    for (const face of [{ category: "serif" as const, weight: 400 }, { name: "Instrument Serif" }, { category: "sans" as const }]) {
      expect(sanitizeStyle({ font: matchFont(face).font })!.font).toBe(matchFont(face).font);
    }
  });
});

describe("exact and approximate", () => {
  it("a name that is one of the editor's fonts is exact, whatever weight or style words come with it", () => {
    // The weight in the name is the font's own (until 2026-11-30 it was dropped and every name came back 700).
    expect(matchFont({ name: "Montserrat ExtraBold" })).toMatchObject({ font: "montserrat", match: "exact", weight: 800 });
    expect(matchFont({ name: "Montserrat SemiBold", weight: 800 })).toMatchObject({ font: "montserrat", weight: 600 });
    expect(matchFont({ name: "Montserrat" })).toMatchObject({ font: "montserrat", weight: 700 });
    expect(matchFont({ name: "playfair display", weight: 600 })).toMatchObject({ font: "playfair", match: "exact", weight: 600 });
    expect(matchFont({ name: "Bebas Neue" })).toMatchObject({ font: "bebas", match: "exact" });
  });
  it("anything else is the closest by how it looks, said as an approximation with a reason", () => {
    const m = matchFont({ name: "Helvetica Neue", category: "sans", weight: 700 });
    expect(m.match).toBe("approximate");
    expect(m.reason).toMatch(/Helvetica Neue isn't one of the editor's fonts/);
    expect(m.reason).toMatch(/closest to bold sans-serif/);
  });
  it("an empty or unreadable face is the clean default, as an approximation, with why", () => {
    expect(matchFont({})).toMatchObject({ font: DEFAULT_STYLE.font, match: "approximate", reason: "Nothing about the type could be read, so SOCIA uses its clean default." });
    expect(matchFont(null)).toMatchObject({ font: DEFAULT_STYLE.font, match: "approximate" });
    expect(matchFont({ name: "Comic Neue" })).toMatchObject({ font: DEFAULT_STYLE.font, match: "approximate" });
  });
});

describe("no category maps to one fixed face regardless of weight and proportions", () => {
  it("sans: weight and width pick different faces", () => {
    expect(matchFont({ category: "sans", weight: 400, width: "normal" }).font).toBe("inter");
    expect(matchFont({ category: "sans", weight: 850, width: "condensed" }).font).toBe("intertight");
    expect(matchFont({ category: "sans", weight: 800, width: "wide" }).font).toBe("montserrat");
    expect(matchFont({ category: "sans", weight: 800, width: "wide", traits: ["geometric"] }).font).toBe("montserrat");
  });
  it("condensed: a bold one and a black one are different faces", () => {
    expect(matchFont({ category: "condensed", weight: 700 }).font).toBe("bebas");
    expect(matchFont({ category: "condensed", weight: 900 }).font).toBe("anton");
    // A regular condensed face: Bebas Neue (700 looks) is nearer 400 than Anton (900 looks); a tie used to go to file order.
    expect(matchFont({ category: "condensed", weight: 400, width: "condensed" }).font).toBe("bebas");
    expect(matchFont(faceFromRead({ font: "condensed", type: "Regular condensed" })).font).toBe("bebas");
  });
  it("serif: the editor has one serif face (Playfair Display, 600 and 700), so serifs differ in the weight chosen; a slab serif is not Playfair", () => {
    const light = matchFont({ category: "serif", weight: 300, width: "condensed" });
    const heavy = matchFont({ category: "serif", weight: 800, width: "wide" });
    expect([light.font, light.weight]).toEqual(["playfair", 600]);
    expect([heavy.font, heavy.weight]).toEqual(["playfair", 700]);
    expect(light.match).toBe("approximate");
    expect(matchFont({ category: "slab", weight: 700 }).font).toBe("spacemono");
  });
  it("rounded, mono", () => {
    expect(matchFont({ category: "rounded", weight: 800 }).font).toBe("nunito");
    expect(matchFont({ category: "mono" }).font).toBe("spacemono");
  });
});

describe("script and handwritten", () => {
  it("never puts a script face on the words by default, and says so", () => {
    const m = matchFont({ category: "script", traits: ["brush"] });
    expect(m).toMatchObject({ font: DEFAULT_STYLE.font, match: "approximate" });
    expect(m.reason).toMatch(/not for the words on screen/);
  });
  it("reports Kaushan Script honestly when a script face is allowed", () => {
    expect(matchFont({ category: "script" }, { allowScript: true })).toMatchObject({ font: "kaushan", match: "approximate" });
    expect(matchFont({ name: "Kaushan Script" }, { allowScript: true })).toMatchObject({ font: "kaushan", match: "exact" });
  });
});

describe("the learned style uses it, records it and shows it", () => {
  const base = {
    version: 1, read_at: "2026-11-28T00:00:00Z", sources: [], measured: { own: { seconds: null, cutsPer10s: null, palette: [] }, competitors: { seconds: null, cutsPer10s: null } },
    identity: { background: "#000000", text: "#FFFFFF", accent: "#B29377", palette: [], font: "serif", type: "Light, elegant serif in sentence case", logo: { spot: "none", what: "" }, characters: "", stage: "", formats: [] },
    structure: { hooks: [], pacing: "", spines: [], endings: [] }, limitations: [], confirmed_at: null,
  } as unknown as VideoStyle;
  it("reads the type's words as weight, width and traits", () => {
    expect(faceFromRead({ font: "sans", type: "Heavy, tight-set sans-serif in sentence case" })).toMatchObject({ category: "sans", weight: 850 });
    expect(faceFromRead({ font: "condensed", type: "Bold condensed capitals" })).toMatchObject({ category: "condensed", weight: 700, width: "condensed", traits: expect.arrayContaining(["caps"]) });
    expect(faceFromRead({ font: "handwritten", type: "" })).toMatchObject({ category: "script" });
    expect(faceFromRead({ font: "serif", type: "a slab serif, bold" })).toMatchObject({ category: "slab" });
  });
  it("the editor style takes the matched face for lines and captions; handwriting never becomes it", () => {
    const st = edlStyleFromVideoStyle(base)!;
    expect(st.font).toBe("playfair");
    expect(st.captions.font).toBe("playfair");
    expect(edlStyleFromVideoStyle({ ...base, identity: { ...base.identity, font: "handwritten" } } as VideoStyle)!.font).toBe(DEFAULT_STYLE.font);
    expect(edlStyleFromVideoStyle({ ...base, identity: { ...base.identity, font: "condensed", type: "Black condensed capitals" } } as VideoStyle)!.font).toBe("anton");
  });
  it("is recorded with the read and follows the person's edits", () => {
    const read = cleanStyleRead({ identity: { font: "sans", fontName: "Poppins", type: "Bold geometric sans" } }, { sources: [], palette: [], own: { seconds: null, cutsPer10s: null }, competitors: { seconds: null, cutsPer10s: null }, now: new Date("2026-11-29T00:00:00Z") });
    expect(read.identity.fontName).toBe("Poppins");
    expect(read.identity.fontMatch).toMatchObject({ font: "poppins", match: "exact" });
    const edited = applyStyleEdits(read, { identity: { font: "serif", type: "Light serif" } }, new Date("2026-11-29T00:00:00Z"));
    expect(edited.identity.fontMatch).toMatchObject({ font: "poppins", match: "exact" }); // the name still says Poppins
    const noName = applyStyleEdits({ ...read, identity: { ...read.identity, fontName: undefined } }, { identity: { font: "serif", type: "Light serif" } }, new Date("2026-11-29T00:00:00Z"));
    expect(noName.identity.fontMatch).toMatchObject({ font: "playfair", match: "approximate" });
    // A read saved before matches were kept gets one worked out.
    expect(fontMatchOf(base)).toMatchObject({ font: "playfair", match: "approximate" });
  });
  it("is shown as the font or as the closest match, in plain words", () => {
    expect(fontNote(matchFont({ name: "Montserrat" }))).toBe("Your font: Montserrat.");
    expect(fontNote(fontMatchOf(base))).toBe("Closest font match: Playfair Display.");
    expect(sheetFromVideoStyle(base)!.notes).toContain("Closest font match: Playfair Display.");
  });
});

describe("a weight in the font's name", () => {
  it("reads thin to black, the two-word forms too", () => {
    expect(weightFromName("Inter Thin")).toBe(100);
    expect(weightFromName("Poppins ExtraLight")).toBe(200);
    expect(weightFromName("Lato Light Italic")).toBe(300);
    expect(weightFromName("Roboto Regular")).toBe(400);
    expect(weightFromName("Roboto Medium")).toBe(500);
    expect(weightFromName("Montserrat Semi Bold")).toBe(600);
    expect(weightFromName("Helvetica Bold")).toBe(700);
    expect(weightFromName("Montserrat Extra-Bold")).toBe(800);
    expect(weightFromName("Futura Black")).toBe(900);
    expect(weightFromName("Playfair Display")).toBeNull();
    expect(weightFromName(null)).toBeNull();
  });
  it("an unknown name's weight steers the approximation", () => {
    expect(matchFont({ name: "Futura ExtraBold", category: "sans" }).reason).toContain("heavy");
  });
});
