import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { asksGreyFootage, asksMonochrome, colourParts, GREY_NOTE, greyFootage, monochrome, monochromeNote, neutral } from "./palette";
import { lookCssFilter, lookPlan } from "./look";
import { gradePixel } from "./grade";
import { technicalFindings, repairCut } from "./finishedReview";
import { resolveTheme, setThemeOverride } from "./themes/apply";
import type { Edl } from "./types";
import phrases from "./palette.phrases.json";

// The founder ad's request (rerun 2026-12-14: yellow cards, counter, highlights and ending against it).
const ASKED = "Clean black and white look, bold captions, modern motion graphics like a tech ad.";
const style = (accent: string, highlight: string) => ({ font: "montserrat", accent, textBox: "none", captions: { position: "lower", size: "l", box: false, uppercase: true, preset: "pop", highlight } }) as Edl["style"];
const cut = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 30, max: 60 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 20, role: "body", note: "" }], text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], brief: { asked: ASKED } as never, ...extra }) as Edl;
const review = [{ id: "c1", position: 0, durationSec: 20, words: [] }];
const ids = (e: Edl) => technicalFindings(e, review).map((f) => f.id);

describe("a black and white request is drawn without a colour (founder ad rerun, 2026-12-14)", () => {
  it("reads the look asked for, not something filmed in black and white (sentinel, 2026-12-14)", () => {
    for (const p of [ASKED, "black & white look please", "make it B&W", "monochrome style", "greyscale captions", "Black-and-white captions", "shoot it in black and white", "a black and white, minimal design"]) expect(asksMonochrome(p), p).toBe(true);
    for (const p of ["Show our black and white cookies", "the black & white floor tiles", "my black-and-white cat", "don't make it black and white", "no black and white look", "black and white grade but keep my yellow accent", "a clean look", "white text on black", "bold and bright", "", null]) expect(asksMonochrome(p), String(p)).toBe(false);
  });
  it("white, black and greys are neutral; yellow, the old purple and a non-colour are not", () => {
    expect([neutral("#ffffff"), neutral("#000"), neutral("#8a8a8a"), neutral("#f2c25b"), neutral("#5b4bd6"), neutral("yellow")]).toEqual([true, true, true, false, false, false]);
  });
  it("the founder rerun's look: a yellow accent and highlight on the cut's own style, set white; the theme stays", () => {
    const e = cut({ theme: { id: "mograph" } as Edl["theme"], style: style("#ffd400", "#ffd400"), scenes: [{ id: "g1", kind: "line", key: "", atSec: 3, dur: 2, text: "SOCIA" }] as Edl["scenes"], endCard: { location: "", cta: "Comment SOCIA", site: "sociaos.com" } });
    expect(colourParts(e)).toEqual(["accent", "highlight"]);
    expect(ids(e)).toContain("look-colour");
    const r = repairCut(e, review);
    expect(resolveTheme(r.edl)?.id).toBe("mograph");
    expect(r.edl.style).toMatchObject({ accent: "#ffffff", captions: { highlight: "#ffffff" } });
    expect(colourParts(r.edl)).toEqual([]);
    expect(ids(r.edl)).not.toContain("look-colour");
    expect(r.fixed.join(" ")).toContain("the graphics, the ending and the highlighted words are white");
  });
  it("a theme's own colours: its accent and highlight by override, a coloured caption box black (sentinel: energetic's green box)", () => {
    const e = cut({ theme: { id: "energetic" } as Edl["theme"], style: style("#ffffff", "#ffffff") });
    expect(colourParts(e)).toContain("box");
    const r = monochrome(e);
    expect(resolveTheme(r)?.color.captionBg).toBe("#000000");
    expect(colourParts(r)).toEqual([]);
  });
  it("the note says only what the video has: no graphics, no ending, captions off (sentinel, 2026-12-14)", () => {
    expect(monochromeNote(cut({ captions: null, style: style("#5b4bd6", "#ffffff") }), ["accent"])).toBe("the accent colour is white, for the black and white look you asked for");
    expect(monochromeNote(cut({ captions: null }), ["highlight"])).toBe("its colour settings are black and white, for the black and white look you asked for");
    expect(monochromeNote(cut(), ["highlight", "box"])).toBe("the highlighted words are white and the caption box is black, for the black and white look you asked for");
    // The finding names no colour code.
    expect(technicalFindings(cut({ style: style("#5b4bd6", "#ffffff") }), review).find((f) => f.id === "look-colour")?.text).not.toMatch(/#/);
  });
  it("already black and white, or not asked: nothing", () => {
    expect(ids(cut({ style: style("#ffffff", "#ffffff") }))).not.toContain("look-colour");
    expect(ids(cut({ style: style("#f2c25b", "#f2c25b"), brief: { asked: "a clean modern look" } as never }))).not.toContain("look-colour");
    expect(ids(cut({ style: style("#f2c25b", "#f2c25b"), brief: { asked: "Show our black and white cookies" } as never }))).not.toContain("look-colour");
  });
});

describe("a black and white look turns the footage grey too (founder ad, 2026-12-15: the footage stayed warm)", () => {
  it.each([
    ASKED, "Black and white look please", "make it black and white", "Make the video black and white", "B&W", "Fast cuts, black and white, bold captions",
    "the whole reel in black and white", "greyscale footage with yellow captions", "bold captions and a black and white look", "A 30 second ad with a clean black and white look", "Make a 20s video with a clean black and white look",
    "I want it black and white", "I want this in black and white", "Make a reel with captions. Make it black and white", "a strong hook and a black and white look",
    "black and white look and end on the 25% off offer", "Give it a black and white feel", "black and white from start to finish",
    "a black and white, minimal look", "monochrome style", "turn everything black & white", "Video in black and white, text in white", "I want a cinematic black and white film look",
    "black and white footage, keep my yellow accent", "turn the footage from colour to black and white",
  ])("asks for it: %s", (p) => expect(asksGreyFootage(p)).toBe(true));
  it.each([
    "black and white captions", "Captions in black and white", "black and white text and graphics", "make the text black and white", "monochrome motion graphics",
    "captions with a black and white look", "a black and white look for the captions", "Add black and white text to my video", "black and white colour scheme", "black and white titles over my video",
    "black and white look but keep the footage in colour", "Black and white graphics. Keep the video in full color", "black and white captions, leave the footage as it is", "a black and white look, keep my colours",
    "black and white with only the product in colour", "don't make it black and white", "no black and white look", "our black and white cookies", "the black & white floor tiles",
    "a man dressed in black and white", "cookies in black and white packaging", "the intro in black and white", "first 3 seconds black and white", "a warm look", "", null,
  ])("leaves the footage alone: %s", (p) => expect(asksGreyFootage(p)).toBe(false));

  it("the review's phrase lists, both ways (palette.phrases.json)", () => {
    expect(phrases.grey.filter((p) => !asksGreyFootage(p))).toEqual([]);
    expect(phrases.leave.filter((p) => asksGreyFootage(p))).toEqual([]);
  });

  const warm = (prompt: string, extra: Partial<Edl> = {}) => setThemeOverride(cut({ theme: { id: "mograph" } as Edl["theme"], notes: [], brief: { prompt, reference: null, referenceName: null } as Edl["brief"], ...extra }), { color: { grade: { warmth: 0.4, chroma: 2 } } });
  const grade = (e: Edl) => resolveTheme(e)!.color.grade;
  const make = (e: Edl, asked?: string) => repairCut(e, review, { grey: true, ...(asked ? { asked } : {}) });

  it("the cut as it is made: grey in the export and the preview, and the notes say so and how to undo it", () => {
    const r = make(warm(ASKED));
    expect(r.fixed).toContain(GREY_NOTE);
    const plan = lookPlan(grade(r.edl), 0, 1080, 0.3);
    const colour = plan.find((s) => s.kind === "color") as Extract<(typeof plan)[number], { kind: "color" }>;
    const [red, green, blue] = gradePixel(0.8, 0.5, 0.2, colour.params);
    expect(Math.max(red, green, blue) - Math.min(red, green, blue)).toBeLessThan(0.01);
    expect(plan.some((s) => s.kind === "chroma")).toBe(false);
    expect(lookCssFilter(grade(r.edl))).toContain("saturate(0.00)");
    expect(lookCssFilter(grade(r.edl))).not.toMatch(/sepia|hue-rotate/);
  });
  it("only the text or the graphics asked for, or the footage kept in colour: the footage keeps its grade", () => {
    for (const p of ["black and white captions", "black and white look but keep the footage in colour"]) {
      const e = warm(p), r = make(e);
      expect(grade(r.edl)).toEqual(grade(e));
      expect(r.fixed).not.toContain(GREY_NOTE);
    }
  });
  it("the words sent with the make are read when the cut carries none", () => {
    expect(grade(make(warm("", { brief: undefined }), ASKED).edl).saturation).toBe(0);
  });
  it("made again with the prompt cleared: the old request is not read; with no words sent, the brief's are", () => {
    expect(grade(repairCut(warm(ASKED), review, { grey: true, asked: "" }).edl).saturation).not.toBe(0);
    expect(grade(repairCut(warm(ASKED), review, { grey: true, asked: "bright look" }).edl).saturation).not.toBe(0);
    expect(grade(repairCut(warm(ASKED), review, { grey: true }).edl).saturation).toBe(0);
  });
  it("the prompt helper's text in the box: what the person typed before it is what is read (sentinel)", () => {
    const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
    expect(src("../../components/studio/QuickEdit.tsx")).toContain('asked: choice.helper ? "" : ask, typed: choice.helper ? choice.helper.before : ask');
    expect(src("../../app/api/studio/builds/[id]/check/route.ts")).toContain("{ asked: typed }");
    expect(grade(repairCut(warm("an older request"), review, { grey: true, asked: ASKED }).edl).saturation).toBe(0);
  });
  it("the Colour slider undoes it, and no later check takes the colour away again or calls it a problem", () => {
    const back = setThemeOverride(make(warm(ASKED)).edl, { color: { grade: { saturation: 1 } } });
    expect(grade(back).saturation).toBe(1);
    expect(grade(repairCut(back, review).edl).saturation).toBe(1);
    expect(ids(back).filter((x) => /grey|colour/.test(x))).toEqual([]);
  });
  it("the caption style the cut has stays; a model note that it can't be done goes, the rest of that note stays", () => {
    const e = { ...warm(ASKED, { style: style("#ffffff", "#ffffff") }), notes: ["Lift brightness. Enhance has no desaturate option, so this is the editor's grade.", "The fan stays."] } as Edl;
    const g = greyFootage(e)!;
    expect(g.style).toEqual(e.style);
    expect(g.notes).toEqual(["Lift brightness.", "The fan stays."]);
    expect(greyFootage(g)).toBeNull();
    expect(greyFootage(cut({ theme: undefined }))).toBeNull();
  });
});
