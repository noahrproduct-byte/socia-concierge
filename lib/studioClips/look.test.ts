import { describe, expect, it } from "vitest";
import { holdLevel, letterboxPx, lookCssFilter, lookPlan } from "./look";
import { gradePixel, NEUTRAL } from "./grade";
import { THEMES } from "./themes";

describe("lookPlan", () => {
  it("a neutral grade adds nothing", () => {
    expect(lookPlan({ contrast: 1, saturation: 1, warmth: 0, vignette: 0, grain: 0, chroma: 0, scanlines: 0, letterbox: 0 }, 0, 1080)).toEqual([]);
    expect(lookPlan(null, 0, 1080)).toEqual([]);
  });
  it("the Retro theme grades, grains, splits the chroma and scanlines; grain re-rolls every other frame", () => {
    const g = THEMES.find((t) => t.id === "retro")!.color.grade;
    const kinds = lookPlan(g, 0, 1080).map((s) => s.kind);
    expect(kinds).toEqual(["color", "vignette", "grain", "chroma", "scanlines"]);
    const a = lookPlan(g, 0, 1080).find((s) => s.kind === "grain"), b = lookPlan(g, 1, 1080).find((s) => s.kind === "grain"), c = lookPlan(g, 2, 1080).find((s) => s.kind === "grain");
    expect(a).toEqual(b); expect(a).not.toEqual(c);
    // Chroma scales with the frame width.
    expect((lookPlan(g, 0, 540).find((s) => s.kind === "chroma") as { amount: number }).amount).toBeCloseTo(2, 5);
  });
  it("the Cinematic theme has letterbox bars and a warm colour pass", () => {
    const g = THEMES.find((t) => t.id === "cinematic")!.color.grade;
    expect(letterboxPx(g, 1920)).toBe(173);
    const color = lookPlan(g, 0, 1080).find((s) => s.kind === "color") as { params: { temperature: number } };
    expect(color.params.temperature).toBeGreaterThan(0);
    expect(lookCssFilter(g)).toContain("sepia");
  });
});

describe("a theme's contrast never darkens the footage (founder ad, 2026-12-13: mean luma 53 against 58 raw)", () => {
  const level = (m: number, p: { contrast: number; exposure: number }) => gradePixel(m, m, m, { ...NEUTRAL, ...p })[1];
  it("on dark footage the measured level stays where it was and only the spread grows", () => {
    const p = holdLevel(1.08, 0.22);
    expect(p.contrast).toBe(1.08);
    expect(p.exposure).toBeGreaterThan(0);
    expect(Math.abs(level(0.22, p) - 0.22)).toBeLessThan(0.003);
    // Without the hold, the same boost pulls it down.
    expect(level(0.22, { contrast: 1.08, exposure: 0 })).toBeLessThan(0.21);
  });
  it("unmeasured footage keeps the theme's contrast as before (shots and B-roll still match); bright footage and a softening too", () => {
    expect(holdLevel(1.08, null)).toEqual({ contrast: 1.08, exposure: 0 });
    expect(holdLevel(1.08, 0.6)).toEqual({ contrast: 1.08, exposure: 0 });
    expect(holdLevel(0.95, null)).toEqual({ contrast: 0.95, exposure: 0 });
  });
  it("the plan carries the hold", () => {
    const step = lookPlan({ contrast: 1.08, saturation: 1, warmth: 0, vignette: 0, grain: 0, chroma: 0, scanlines: 0, letterbox: 0 }, 0, 1080, 0.22)[0];
    expect(step.kind === "color" && step.params.exposure).toBeGreaterThan(0);
  });
});

describe("the lift is capped and the Player shows the same hold (sentinel, 2026-12-13)", () => {
  it("on very dark footage the Player lands where the capped render does", () => {
    const g = { contrast: 1.12, saturation: 1, warmth: 0, vignette: 0, grain: 0, chroma: 0, scanlines: 0, letterbox: 0 };
    const held = holdLevel(1.12, 0.08);
    const render = gradePixel(0.08, 0.08, 0.08, { ...NEUTRAL, ...held })[1];
    const b = Number(/brightness\(([\d.]+)\)/.exec(lookCssFilter(g, 0.08)!)![1]);
    expect(Math.abs((0.08 * b - 0.5) * 1.12 + 0.5 - render)).toBeLessThan(0.003);
  });
  it("at most 0.6 stops, so highlights aren't blown out", () => {
    expect(holdLevel(1.3, 0.03).exposure).toBeLessThanOrEqual(0.6);
  });
  it("the Player's filter lifts a dark measured clip before the contrast, and is unchanged unmeasured", () => {
    const g = { contrast: 1.08, saturation: 1, warmth: 0, vignette: 0, grain: 0, chroma: 0, scanlines: 0, letterbox: 0 };
    expect(lookCssFilter(g, 0.22)).toMatch(/^brightness\(1\.\d+\) contrast\(1\.08\)$/);
    expect(lookCssFilter(g)).toBe("contrast(1.08)");
    // brightness then contrast keeps 0.22 where it is.
    const b = Number(/brightness\(([\d.]+)\)/.exec(lookCssFilter(g, 0.22)!)![1]);
    expect(Math.abs((0.22 * b - 0.5) * 1.08 + 0.5 - 0.22)).toBeLessThan(0.005);
  });
});
