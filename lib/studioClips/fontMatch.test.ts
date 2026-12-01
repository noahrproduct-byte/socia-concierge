// The font matcher (lib/studioClips/fontMatch.ts): a learned face is matched to a font the editor really has by
// category, weight, width and traits, and an exact match is said only when the name is one of those fonts (Noah,
// 2026-11-29: "Do not automatically map every learned serif font to Playfair Display").
import { describe, expect, it } from "vitest";
import { faceFromRead, fontMatchLine, matchFont, shippedWeights, weightFromName, weightOf } from "./fontMatch";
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
  it("a name that is one of the editor's fonts is that face; exact only at a weight the editor has for it", () => {
    // With nothing else read, a weight in the name is the best evidence there is (until 2026-11-30 it was dropped).
    expect(matchFont({ name: "Montserrat ExtraBold" })).toMatchObject({ font: "montserrat", match: "exact", weight: 800 });
    expect(matchFont({ name: "playfair display", weight: 600 })).toMatchObject({ font: "playfair", match: "exact", weight: 600 });
    // A family that comes in one weight only is exact by its name.
    expect(matchFont({ name: "Bebas Neue" })).toMatchObject({ font: "bebas", match: "exact" });
    expect(matchFont({ name: "Anton", weight: 700 })).toMatchObject({ font: "anton", match: "exact", weight: 400 });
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
    expect(read.identity.fontMatch).toMatchObject({ font: "poppins", match: "exact", weight: 700 });
    const edited = applyStyleEdits(read, { identity: { font: "serif", type: "Light serif" } }, new Date("2026-11-29T00:00:00Z"));
    // The name still says Poppins; the words now say light, which the editor doesn't have for it: the closest weight, approximate.
    expect(edited.identity.fontMatch).toMatchObject({ font: "poppins", match: "approximate", weight: 600 });
    const noName = applyStyleEdits({ ...read, identity: { ...read.identity, fontName: undefined } }, { identity: { font: "serif", type: "Light serif" } }, new Date("2026-11-29T00:00:00Z"));
    expect(noName.identity.fontMatch).toMatchObject({ font: "playfair", match: "approximate" });
    // A read saved before matches were kept gets one worked out.
    expect(fontMatchOf(base)).toMatchObject({ font: "playfair", match: "approximate" });
  });
  it("is shown as the font or as the closest match, in plain words", () => {
    expect(fontNote(matchFont({ name: "Montserrat Bold" }))).toBe("Your font: Montserrat.");
    expect(fontNote(matchFont({ name: "Montserrat" }))).toBe("Closest font match: Montserrat.");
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

// Noah, 2026-11-30: "For font weights, explicit customer selections take priority. Otherwise, reproduce the analyzed or
// learned visual style using the closest supported font and weight. Do not claim an exact match when only an
// approximation is possible."
describe("font weights: the person's pick, then what was seen, then a read name", () => {
  it("the person's own pick wins over the weight seen and the name read", () => {
    expect(weightOf({ name: "Montserrat Bold", weight: 600, picked: { weight: 800 } })).toMatchObject({ weight: 800, from: "picked" });
    // A name they typed themselves: its weight words are their choice, and its face is the face.
    expect(matchFont({ name: "Inter", category: "sans", weight: 600, picked: { name: "Montserrat ExtraBold" } })).toMatchObject({ font: "montserrat", weight: 800, match: "exact" });
    expect(matchFont({ name: "Montserrat", weight: 600, picked: { weight: 800 } }).reason).toMatch(/^You picked it/);
  });
  it("a weight in a name SOCIA read is evidence: the weight seen in the video wins over it", () => {
    expect(weightOf({ name: "Montserrat ExtraBold", weight: 600 })).toMatchObject({ weight: 600, from: "seen", nameWeight: 800 });
    const m = matchFont({ name: "Montserrat ExtraBold", weight: 600 });
    expect(m).toMatchObject({ font: "montserrat", weight: 600, match: "approximate" });
    expect(m.reason).toMatch(/says ExtraBold, but the type in the videos looks semibold; the closest weight the editor has to that is SemiBold \(600\)/);
    expect(matchFont({ name: "Montserrat SemiBold", weight: 800 })).toMatchObject({ font: "montserrat", weight: 800, match: "approximate" });
  });
  it("with nothing seen, the read name's weight is used", () => {
    expect(weightOf({ name: "Montserrat ExtraBold" })).toMatchObject({ weight: 800, from: "name" });
    expect(matchFont(faceFromRead({ font: "sans", fontName: "Montserrat ExtraBold", type: "" }))).toMatchObject({ weight: 800, match: "exact" });
    // The words about the type are what was seen: "bold" (700) wins over the name's ExtraBold.
    expect(matchFont(faceFromRead({ font: "sans", fontName: "Montserrat ExtraBold", type: "Bold sans in sentence case" }))).toMatchObject({ weight: 700, match: "approximate" });
  });
  it("exact only when the face and the weight are both the editor's: the right face at a weight it lacks is approximate", () => {
    expect(matchFont({ name: "Inter", weight: 400 })).toMatchObject({ font: "inter", weight: 600, match: "approximate" });
    expect(matchFont({ name: "Inter", weight: 400 }).reason).toBe("Inter is one of the editor's fonts, but not at Regular (400); the closest weight it has is SemiBold (600).");
    expect(matchFont({ name: "Inter", weight: 700 })).toMatchObject({ font: "inter", weight: 700, match: "exact" });
    expect(matchFont({ name: "Montserrat" })).toMatchObject({ font: "montserrat", weight: 700, match: "approximate" });
    expect(matchFont({ name: "Montserrat" }).reason).toMatch(/the weight couldn't be read/);
    // A weight read only roughly ("heavy" is 850) is never exact.
    expect(matchFont(faceFromRead({ font: "sans", fontName: "Montserrat", type: "Heavy sans" }))).toMatchObject({ weight: 800, match: "approximate" });
    // No name: the closest face by how it looks, always approximate.
    expect(matchFont({ category: "sans", weight: 700, width: "wide" }).match).toBe("approximate");
  });
  it("the Settings line names only the face cuts draw, says where it applies, and reports a weight only as picked or read", () => {
    // Only a new video from a brief with no brand preset and no approved style sheet draws the learned face
    // (brief/route.ts ownLook), so the line says so rather than implying every new cut. Those cuts draw the face, not
    // the weight (EdlStyle has no weight), so no line states a weight as the editor's.
    expect(fontMatchLine(matchFont({ name: "Montserrat ExtraBold" }))).toBe("Font for new edited videos from a brief, when no brand style or approved style sheet is set and no reference video is added: Montserrat. Weight read: ExtraBold, not used in new cuts yet.");
    // The right face at a weight it lacks: the face is still the editor's, and the line says so; the whole match stays approximate.
    const inter = matchFont({ name: "Inter", weight: 400 });
    expect(inter).toMatchObject({ face: "exact", match: "approximate" });
    expect(fontMatchLine(inter)).toBe("Font for new edited videos from a brief, when no brand style or approved style sheet is set and no reference video is added: Inter. Weight read: Regular, not used in new cuts yet.");
    // No name: the closest face by how it looks.
    const serif = matchFont({ category: "serif", weight: 300 });
    expect(serif).toMatchObject({ face: "approximate", match: "approximate" });
    expect(fontMatchLine(serif)).toBe("Closest editor font for new edited videos from a brief, when no brand style or approved style sheet is set and no reference video is added: Playfair Display. Weight read: Light, not used in new cuts yet.");
    // No weight known: the face only.
    expect(fontMatchLine(matchFont({ name: "Montserrat" }))).toBe("Font for new edited videos from a brief, when no brand style or approved style sheet is set and no reference video is added: Montserrat.");
    expect(fontMatchLine(matchFont({}))).toBe("Closest editor font for new edited videos from a brief, when no brand style or approved style sheet is set and no reference video is added: Montserrat.");
    // A weight the person picked is said as theirs.
    expect(fontMatchLine(matchFont({ name: "Inter", picked: { weight: 700 } }))).toBe("Font for new edited videos from a brief, when no brand style or approved style sheet is set and no reference video is added: Inter. Weight you picked: Bold, not used in new cuts yet.");
    for (const m of [matchFont({ name: "Montserrat ExtraBold" }), inter, serif]) expect(fontMatchLine(m)).not.toMatch(/ExtraBold\.$|SemiBold\.$|Bold\.$/);
  });
  it("a match recorded with an older rule is worked out again from the read", () => {
    const stale = {
      version: 1, read_at: "2026-11-29T00:00:00Z", sources: [], measured: { own: { seconds: null, cutsPer10s: null, palette: [] }, competitors: { seconds: null, cutsPer10s: null } },
      identity: { background: "#000000", text: "#FFFFFF", accent: "#B29377", palette: [], font: "sans", fontName: "Inter", type: "Regular sans", fontMatch: { font: "inter", label: "Inter", weight: 600, match: "exact", reason: "" }, logo: { spot: "none", what: "" }, characters: "", stage: "", formats: [] },
      structure: { hooks: [], pacing: "", spines: [], endings: [] }, limitations: [], confirmed_at: null,
    } as unknown as VideoStyle;
    expect(fontMatchOf(stale)).toMatchObject({ font: "inter", match: "approximate" });
  });
});
