// A brand's CONFIRMED look, applied to a new cut (owner decision 2026-12-08, roadmap item 7). Pure.
//
// The rule: correct first, then the look. Correction is `finish` (lib/studioClips/grade.ts, autoLook.ts): it fixes
// exposure, white balance and flat footage and never stylises (editor rule `grade-only-to-fix`). The look is the
// theme's grade on top (lib/studioClips/look.ts lookPlan reads `edl.theme` color.grade), so the look is drawn over
// the corrected picture. This function writes only that look, as the person-visible theme override.
//
// Which preference counts: one the person stated and confirmed (kind "explicit", confidence "confirmed", active) in
// the colour category. A look SOCIA only observed or inferred is never applied; a temporary one belongs to one
// project; a rejected one is not a look. A brand with no such preference gets nothing: `grade-only-to-fix` stays.
//
// It never overrides the person: a project instruction about the look (`projectSetsLook`, which the caller reads
// from the model's existing answer or the person's chosen look, never from words here) or a look already set on the
// cut's theme wins. It only applies to the kinds of video the preference is scoped to (a kind of video, or a fixed
// content format, from its `formats`); a cut that names none is not given a scoped preference. And it is for NEW
// cuts: one that already carries `brandLook` or a correction the person made is returned as it is.
//
// What can be applied: the preference's contrast and saturation (signed -1 to 1), as a gentle step on the theme's own
// grade (0.2 of contrast, 0.3 of saturation per 1, within the theme's limits). Its brightness and its named grade
// ("warm, low contrast") have no leaf on the theme's grade and are not applied; the result says so.
import type { Edl } from "./types";
import { resolveTheme } from "./themes/apply";
import { KIND_PREFIX, kindOfScope } from "@/lib/editingKnowledge/kindScope";

export type LookPref = {
  id: string;
  category: string;
  kind: string;
  confidence: string;
  status: string;
  /** Absent or empty: every kind of video, every platform (a stored preference may carry neither). */
  formats?: readonly string[] | null;
  platforms?: readonly string[] | null;
  value: { color?: { contrast?: number; saturation?: number; brightness?: number; grade?: string } };
};

export type BrandLookScope = {
  /** The brand's own kind of video this cut is made as (the key, lib/editingKnowledge/kindScope.ts), if the person chose one. */
  kindKey?: string | null;
  /** The fixed content format of the cut, if known. */
  format?: string | null;
  platform?: string | null;
};

export type BrandLookResult = { edl: Edl; applied: boolean; reason: string; notApplied?: string[] };

const CONTRAST_STEP = 0.2, SATURATION_STEP = 0.3;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r2 = (n: number) => Math.round(n * 100) / 100;

/** A confirmed look preference that applies to this scope, or null. The person's own stated and confirmed one only. */
/** A preference as retrieval loads it, as this file reads it: its own fields, missing lists as none. Pure. */
export function lookPrefOf(p: { id: string; category: string; kind: string; confidence: string; status?: string | null; formats?: readonly string[] | null; platforms?: readonly string[] | null; value?: unknown }): LookPref {
  const v = p.value && typeof p.value === "object" ? (p.value as LookPref["value"]) : {};
  return { id: p.id, category: p.category, kind: p.kind, confidence: p.confidence, status: p.status ?? "active", formats: p.formats ?? [], platforms: p.platforms ?? [], value: v };
}

export function confirmedLookFor(prefs: LookPref[], scope: BrandLookScope): LookPref | null {
  const fits = (p: LookPref): boolean => {
    if (p.category !== "color" || p.kind !== "explicit" || p.confidence !== "confirmed" || p.status !== "active") return false;
    const c = p.value?.color;
    if (!c || (c.contrast == null && c.saturation == null && c.brightness == null && !c.grade)) return false;
    const platforms = p.platforms ?? [], formats = p.formats ?? [];
    if (platforms.length && (!scope.platform || !platforms.includes(scope.platform))) return false;
    if (!formats.length) return true;
    return formats.some((f) => (f.startsWith(KIND_PREFIX) ? scope.kindKey != null && kindOfScope(f) === scope.kindKey : scope.format != null && f === scope.format));
  };
  return prefs.filter(fits)[0] ?? null;
}

export function withBrandLook(edl: Edl, a: { preferences: LookPref[]; scope?: BrandLookScope; projectSetsLook?: boolean }): BrandLookResult {
  const same = (reason: string, notApplied?: string[]): BrandLookResult => ({ edl, applied: false, reason, ...(notApplied ? { notApplied } : {}) });
  if (edl.brandLook) return same("This cut already has its look decided.");
  if (a.projectSetsLook) return same("The project's own instruction about the look wins.");
  const set = (edl.theme?.overrides as { color?: { grade?: unknown } } | undefined)?.color?.grade;
  if (set) return same("A look was already chosen for this cut.");
  const pref = confirmedLookFor(a.preferences, a.scope ?? {});
  if (!pref) return same("No confirmed look for this kind of video; colour is corrected only.");
  const c = pref.value.color!;
  const left = [c.brightness != null ? "brightness" : null, c.grade ? "named grade" : null].filter((x): x is string => !!x);
  if (c.contrast == null && c.saturation == null) return same("The confirmed look has no contrast or saturation to apply.", left);
  const theme = resolveTheme(edl);
  if (!theme) return same("The cut has no theme to carry a look.", left);
  const g = theme.color.grade;
  const grade: { contrast?: number; saturation?: number } = {};
  if (c.contrast != null) grade.contrast = r2(clamp(g.contrast + CONTRAST_STEP * c.contrast, 0.8, 1.4));
  if (c.saturation != null) grade.saturation = r2(clamp(g.saturation + SATURATION_STEP * c.saturation, 0, 1.5));
  const prev = (edl.theme!.overrides ?? {}) as { color?: Record<string, unknown> };
  const overrides = { ...prev, color: { ...prev.color, grade } };
  return { edl: { ...edl, theme: { ...edl.theme!, overrides }, brandLook: { id: pref.id, at: new Date().toISOString() } }, applied: true, reason: "Applied the brand's confirmed look after colour correction.", ...(left.length ? { notApplied: left } : {}) };
}
