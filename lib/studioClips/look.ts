// A theme's look on the picture as a plan of effects: colour (contrast,
// saturation, warmth on @remotion/effects' colorCorrection scales), a
// vignette, film grain, a chroma split and scanlines, plus letterbox bars.
// The composition turns the plan into WebGL effects on the video, so the
// Player and the browser render agree. Pure (no @remotion/effects import
// here), unit-tested.
import type { ThemeGrade } from "./themes/schema";
import type { BuildSource, EdlFinish, GradeParams } from "./types";
import { gradePixel, NEUTRAL } from "./grade";

export type LookStep =
  | { kind: "color"; params: GradeParams }
  | { kind: "vignette"; amount: number; radius: number; feather: number }
  | { kind: "grain"; amount: number; seed: number }
  | { kind: "chroma"; amount: number }
  | { kind: "scanlines"; amount: number; spacing: number };

/** Grain re-rolls this often (frames), so it lives without flickering every frame. */
const GRAIN_STEP = 2;

/** The effects for a grade at a frame of a frame `width` px wide. Neutral values add nothing. */
export function lookPlan(g: ThemeGrade | null | undefined, frame: number, width: number, baseLuma?: number | null): LookStep[] {
  if (!g) return [];
  const out: LookStep[] = [];
  const params: GradeParams = { ...NEUTRAL, ...holdLevel(g.contrast, baseLuma), saturation: g.saturation, temperature: g.warmth * 0.75 };
  if (params.contrast !== 1 || params.saturation !== 1 || params.temperature !== 0) out.push({ kind: "color", params });
  if (g.vignette > 0) out.push({ kind: "vignette", amount: Math.min(1, g.vignette * 0.9), radius: 0.7 - g.vignette * 0.15, feather: 0.45 });
  if (g.grain > 0) out.push({ kind: "grain", amount: Math.min(1, g.grain * 0.35), seed: Math.floor(frame / GRAIN_STEP) });
  if (g.chroma > 0) out.push({ kind: "chroma", amount: (g.chroma * width) / 1080 });
  if (g.scanlines > 0) out.push({ kind: "scanlines", amount: Math.min(1, g.scanlines * 0.6), spacing: Math.max(2, Math.round((4 * width) / 1080)) });
  return out;
}

/**
 * A theme's contrast without darkening the footage. The renderer's contrast turns about mid grey (0.5), so on footage
 * darker than that a boost pulls the whole picture down (founder ad, 2026-12-13: mean luma 53 against 58 raw). With
 * the clip's measured level, exposure is added so that level stays where it was and only the spread grows (0.6 stops at
 * most, so a lamp or a window isn't blown out); an unmeasured clip keeps the theme's contrast as it always had, so shots
 * and B-roll in one cut still match. A softening (contrast under 1) is kept as it is.
 */
export function holdLevel(contrast: number, baseLuma?: number | null): Pick<GradeParams, "contrast" | "exposure"> {
  if (!(contrast > 1) || baseLuma == null || !Number.isFinite(baseLuma)) return { contrast, exposure: 0 };
  const m = Math.min(0.95, Math.max(0.02, baseLuma));
  if (m >= 0.5) return { contrast, exposure: 0 };
  const at = (e: number) => gradePixel(m, m, m, { ...NEUTRAL, contrast, exposure: e })[1];
  let lo = 0, hi = 0.6;
  if (at(hi) < m) return { contrast, exposure: hi };
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (at(mid) < m) lo = mid; else hi = mid; }
  return { contrast, exposure: Math.round(hi * 1000) / 1000 };
}

/**
 * The level a clip's picture sits at before the theme's contrast (0..1): after its own correction when Auto enhance
 * graded it, else as measured at upload. Without either the theme's contrast turned about mid grey and darkened dark
 * footage (founder ad rerun, 2026-12-14: Auto enhance on with no grade for the clip, so the level was unknown and the
 * footage came out darker than the raw clip). Undefined only for a clip never measured.
 */
export function clipLevel(finish: Pick<EdlFinish, "look" | "grades"> | undefined, source: Pick<BuildSource, "level"> | undefined, clipId: string): number | undefined {
  const graded = finish && finish.look !== "off" ? finish.grades?.[clipId]?.after.luma : undefined;
  return graded ?? source?.level;
}

/** Letterbox bar height in px for a frame, 0 when the grade has none. */
export const letterboxPx = (g: ThemeGrade | null | undefined, height: number): number => (g && g.letterbox > 0 ? Math.round(g.letterbox * height) : 0);

/** A CSS filter that approximates the grade for thumbnails (never for the render, which uses the effects). */
export function lookCssFilter(g: ThemeGrade | null | undefined, baseLuma?: number | null): string | undefined {
  if (!g) return undefined;
  const parts: string[] = [];
  // The same hold as the render (holdLevel): a dark measured clip is lifted first, so the boost keeps its level.
  const held = holdLevel(g.contrast, baseLuma);
  const m = baseLuma ?? 0.5;
  if (held.exposure > 0 && m > 0) {
    // brightness() then contrast() lands on the level the render reaches (the lift capped as there).
    const target = gradePixel(m, m, m, { ...NEUTRAL, ...held })[1];
    parts.push(`brightness(${(((target - 0.5) / g.contrast + 0.5) / m).toFixed(3)})`);
  }
  if (g.contrast !== 1) parts.push(`contrast(${g.contrast.toFixed(2)})`);
  if (g.saturation !== 1) parts.push(`saturate(${g.saturation.toFixed(2)})`);
  if (g.warmth > 0) parts.push(`sepia(${(g.warmth * 0.25).toFixed(2)})`);
  if (g.warmth < 0) parts.push(`hue-rotate(${Math.round(g.warmth * -12)}deg)`);
  return parts.length ? parts.join(" ") : undefined;
}
