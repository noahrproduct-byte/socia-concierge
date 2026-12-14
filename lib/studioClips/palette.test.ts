import { describe, expect, it } from "vitest";
import { asksMonochrome, colourAccents, monochrome, neutral } from "./palette";
import { technicalFindings, repairCut } from "./finishedReview";
import { resolveTheme } from "./themes/apply";
import type { Edl } from "./types";

// The founder ad's request (rerun 2026-12-14: yellow cards, counter, highlights and ending against it).
const ASKED = "Clean black and white look, bold captions, modern motion graphics like a tech ad.";
const style = (accent: string, highlight: string) => ({ font: "montserrat", accent, textBox: "none", captions: { position: "lower", size: "l", box: false, uppercase: true, preset: "pop", highlight } }) as Edl["style"];
const cut = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 30, max: 60 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 20, role: "body", note: "" }], text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], brief: { asked: ASKED } as never, ...extra }) as Edl;
const review = [{ id: "c1", position: 0, durationSec: 20, words: [] }];

describe("a black and white request is drawn without a colour (founder ad rerun, 2026-12-14)", () => {
  it("reads the ask, and only the ask", () => {
    for (const p of [ASKED, "black & white please", "make it B&W", "monochrome look", "greyscale", "Black-and-white captions"]) expect(asksMonochrome(p), p).toBe(true);
    for (const p of ["a clean look", "white text on black", "bold and bright", "", null]) expect(asksMonochrome(p), String(p)).toBe(false);
  });
  it("white, black and greys are neutral; yellow, the old purple and a non-colour are not", () => {
    expect([neutral("#ffffff"), neutral("#000"), neutral("#8a8a8a"), neutral("#f2c25b"), neutral("#5b4bd6"), neutral("yellow")]).toEqual([true, true, true, false, false, false]);
  });
  it("a yellow theme accent and highlight are found, and the repair sets them white (the theme stays)", () => {
    const e = cut({ theme: { id: "mograph", overrides: { color: { accent: "#f2c25b" }, typography: { highlight: "#f2c25b" } } } as Edl["theme"], style: style("#f2c25b", "#f2c25b") });
    expect(colourAccents(e)).toEqual(["#f2c25b"]);
    expect(technicalFindings(e, review).map((f) => f.id)).toContain("look-colour");
    const r = repairCut(e, review);
    expect(resolveTheme(r.edl)?.id).toBe("mograph");
    expect(resolveTheme(r.edl)?.color.accent).toBe("#ffffff");
    expect(r.edl.style?.accent).toBe("#ffffff");
    expect(r.edl.style?.captions.highlight).toBe("#ffffff");
    expect(colourAccents(r.edl)).toEqual([]);
    expect(technicalFindings(r.edl, review).map((f) => f.id)).not.toContain("look-colour");
  });
  it("no theme: the cut's own accent and highlight; already white, or not asked: nothing", () => {
    expect(monochrome(cut({ style: style("#5b4bd6", "#ffd400") })).style).toMatchObject({ accent: "#ffffff", captions: { highlight: "#ffffff" } });
    expect(technicalFindings(cut({ style: style("#ffffff", "#ffffff") }), review).map((f) => f.id)).not.toContain("look-colour");
    expect(technicalFindings(cut({ style: style("#f2c25b", "#f2c25b"), brief: { asked: "a clean modern look" } as never }), review).map((f) => f.id)).not.toContain("look-colour");
  });
});
