import { describe, expect, it } from "vitest";
import { asksMonochrome, colourParts, monochrome, monochromeNote, neutral } from "./palette";
import { technicalFindings, repairCut } from "./finishedReview";
import { resolveTheme } from "./themes/apply";
import type { Edl } from "./types";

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
