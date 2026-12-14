import { describe, expect, it } from "vitest";
import { boxUnreadable, luminance, readableBox } from "./captionContrast";
import { DEFAULT_STYLE } from "./style";
import type { Edl } from "./types";

const cut = (highlight: string, preset = "boxed", overrides?: Edl["captionOverrides"]) =>
  ({ captions: { source: "transcript" }, style: { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, preset, highlight, box: true, uppercase: true } }, ...(overrides ? { captionOverrides: overrides } : {}) }) as unknown as Edl;

describe("a boxed caption never shows the spoken word as a blank box (founder re-run, 2026-12-13)", () => {
  it("measures colours", () => {
    expect(luminance("#ffffff")).toBeCloseTo(1);
    expect(luminance("#000")).toBe(0);
    expect(luminance("gold")).toBeNull();
  });
  it("a white highlight on the box is found; a dark one is fine; other styles are fine", () => {
    expect(boxUnreadable(cut("#ffffff"))).toBe(true);
    expect(boxUnreadable(cut("#5b4bd6"))).toBe(false);
    expect(boxUnreadable(cut("#ffffff", "classic"))).toBe(false);
    expect(boxUnreadable({ ...cut("#ffffff"), captions: null })).toBe(false);
    expect(boxUnreadable(cut("#ffffff", "classic", { k1: { preset: "boxed" } }))).toBe(true);
  });
  it("white or grey: the spoken word brightens; a light colour: the word is set in it; colour, case and the rest kept", () => {
    const w = readableBox(cut("#ffffff"))!;
    expect(w.style!.captions.preset).toBe("classic");
    expect(w.style!.captions.highlight).toBe("#ffffff");
    expect(w.style!.captions.uppercase).toBe(true);
    expect(boxUnreadable(w)).toBe(false);
    expect(readableBox(cut("#ffe94d"))!.style!.captions.preset).toBe("highlight");
    const o = readableBox(cut("#ffffff", "classic", { k1: { preset: "boxed" }, k2: { emphasis: null } }))!;
    expect(o.captionOverrides).toEqual({ k1: { preset: "classic" }, k2: { emphasis: null } });
    expect(readableBox(cut("#5b4bd6"))).toBeNull();
  });
});
