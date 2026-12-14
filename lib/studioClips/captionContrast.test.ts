import { describe, expect, it } from "vitest";
import { boxUnreadable, luminance, readableBox, whiteish } from "./captionContrast";
import { DEFAULT_HIGHLIGHT, DEFAULT_STYLE } from "./style";
import type { Edl } from "./types";

const cut = (highlight: string, preset = "boxed", extra: Partial<Edl> = {}) =>
  ({ captions: { source: "transcript" }, style: { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, preset, highlight, box: true, uppercase: true } }, ...extra }) as unknown as Edl;

describe("a boxed caption never shows the spoken word as a blank white box (founder re-run, 2026-12-13)", () => {
  it("measures colours: only white and light greys are blank under white text", () => {
    expect(luminance("#ffffff")).toBeCloseTo(1);
    expect(luminance("gold")).toBeNull();
    expect(whiteish("#ffffff")).toBe(true);
    expect(whiteish("#e6e6e6")).toBe(true);
    expect(whiteish("#cccccc")).toBe(true);
    expect(whiteish("#808080")).toBe(false);
    expect(whiteish(DEFAULT_HIGHLIGHT)).toBe(false);
    expect(whiteish("#22c55e")).toBe(false);
    expect(whiteish("#ffe0e0")).toBe(false);
  });
  it("the stock yellow Boxed look and a brand colour are the person's look: never flagged", () => {
    expect(boxUnreadable(cut(DEFAULT_HIGHLIGHT))).toBe(false);
    expect(boxUnreadable(cut("#ff3d7f"))).toBe(false);
    expect(boxUnreadable(cut("#ffffff"))).toBe(true);
    expect(boxUnreadable(cut("#ffffff", "classic"))).toBe(false);
    expect(boxUnreadable({ ...cut("#ffffff"), captions: null })).toBe(false);
    expect(boxUnreadable(cut("#ffffff", "classic", { captionOverrides: { k1: { preset: "boxed" } } }))).toBe(true);
  });
  it("the box turns black and the preset stays, so pages, single-caption changes and caption places still line up", () => {
    const places = { from: "lower", at: { "c1@4200": "top" } } as Edl["captionPlaces"];
    const e = readableBox(cut("#ffffff", "boxed", { emphasis: ["free"], captionPlaces: places, captionOverrides: { "c1@4200": { emphasis: "free", beatMs: 200 }, "c1@900": { anchor: { x: 0.5, y: 0.5 } } } }))!;
    expect(e.style!.captions.preset).toBe("boxed");
    expect(e.style!.captions.highlight).toBe("#000000");
    expect(e.style!.captions.uppercase).toBe(true);
    expect(e.captionPlaces).toEqual(places);
    // The emphasised word was white like the rest; in black it would vanish on dark footage, so it is plain.
    expect(e.emphasis).toEqual([]);
    expect(e.captionOverrides).toEqual({ "c1@4200": { emphasis: null, beatMs: 200 }, "c1@900": { anchor: { x: 0.5, y: 0.5 } } });
    expect(boxUnreadable(e)).toBe(false);
  });
  it("a caption in another style keeps its colour: then nothing is changed (the finding stays)", () => {
    expect(readableBox(cut("#ffffff", "boxed", { captionOverrides: { k1: { preset: "highlight" } } }))).toBeNull();
    expect(readableBox(cut("#ffffff", "classic", { captionOverrides: { k1: { preset: "boxed" } } }))).toBeNull();
    expect(readableBox(cut(DEFAULT_HIGHLIGHT))).toBeNull();
  });
});
