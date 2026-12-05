// A range the customer sets by hand for one of the things SOCIA measures
// (brief section 21: "Modify a preference", "Add a preference manually").
// Pure.
//
// What can be set this way is exactly what a finding can be about: the
// measures of ./patterns.ts, each a range of numbers kept at that measure's
// own place in the style schema. Nothing else is offered here. Text, captions
// and looks are chosen where they already are (the brand's video style and the
// editor), and a second set of controls for them is not made.
//
// The value is always built here from the measure and two numbers. A request
// never supplies a style value for this, so it cannot put a range at a place
// no measure owns, or a value of another shape at a measure's place.

import { leaves, same } from "@/lib/editingKnowledge/conflicts";
import { styleSpec, type StyleCategory, type StyleSpec } from "@/lib/editingKnowledge/style";
import { MEASURES } from "./patterns";
import { RANGE_NOTES } from "./rangeWords";

export { RANGE_NOTES };

export type OwnRange = { path: string; min: number; max: number };

const r2 = (n: number) => Math.round(n * 100) / 100 + 0;
const measureAt = (path: string) => MEASURES.find((m) => m.path === path) ?? null;
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fits = (path: string, min: number, max: number): boolean => { const m = measureAt(path); return Boolean(m) && styleSpec.safeParse(m!.value({ min, max })).success; };

const limits = new Map<string, { min: number; max: number }>();
/**
 * The lowest and the highest number the style schema keeps for a measure, to two places. They are read from the
 * schema itself by trying numbers against it, so they cannot drift from it: zero is tried first (every measure
 * keeps it), then the end is walked out by doubling and closed in on by halving.
 */
export function limitsOf(path: string): { min: number; max: number } | null {
  if (!measureAt(path)) return null;
  const known = limits.get(path);
  if (known) return known;
  const ok = (x: number) => fits(path, x, x);
  if (!ok(0)) return null;
  const end = (dir: 1 | -1): number => {
    let good = 0, step = 1;
    while (step <= 1e7 && ok(dir * step)) { good = dir * step; step *= 2; }
    if (step > 1e7) return good;
    let bad = dir * step;
    while (Math.abs(bad - good) > 0.005) { const mid = (good + bad) / 2; if (ok(mid)) good = mid; else bad = mid; }
    return r2(good);
  };
  const found = { min: end(-1), max: end(1) };
  limits.set(path, found);
  return found;
}

export type RangeValue = { ok: true; path: string; category: StyleCategory; name: string; range: { min: number; max: number }; value: StyleSpec } | { ok: false; error: string };

/**
 * The style value for a range at one measure, from two numbers. The numbers are kept to two places, as a finding's
 * are. Refused, with a sentence a person can act on, when the measure is not one of SOCIA's, a number is missing,
 * the first is higher than the second, or the schema has no room for them.
 */
export function rangeValue(path: string, min: unknown, max: unknown): RangeValue {
  const m = measureAt(path);
  if (!m) return { ok: false, error: RANGE_NOTES.unknown };
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max)) return { ok: false, error: RANGE_NOTES.numbers };
  const range = { min: r2(min), max: r2(max) };
  if (range.min > range.max) return { ok: false, error: RANGE_NOTES.order };
  const parsed = styleSpec.safeParse(m.value(range));
  if (!parsed.success) {
    const l = limitsOf(path);
    return { ok: false, error: l ? RANGE_NOTES.outside(m.what, l) : RANGE_NOTES.unknown };
  }
  return { ok: true, path, category: path.split(".")[0] as StyleCategory, name: sentence(m.what).slice(0, 120), range, value: parsed.data };
}

/**
 * The range a stored value holds, when it is exactly one range at one measure's place and nothing more: the value a
 * finding's answer or rangeValue makes. Anything else (two things at once, a value of another shape at a measure's
 * place, a range at a place no measure owns) is not one, and is not changed through here.
 */
export function rangeIn(value: StyleSpec | null | undefined): OwnRange | null {
  const all = Array.from(leaves(value));
  if (all.length !== 1) return null;
  const [path, held] = all[0];
  const m = measureAt(path);
  if (!m) return null;
  const candidates = [held, typeof held === "object" && held ? (held as Record<string, unknown>).cutsPerMin : undefined];
  for (const c of candidates) {
    if (!c || typeof c !== "object") continue;
    const { min, max } = c as { min?: unknown; max?: unknown };
    if (typeof min !== "number" || typeof max !== "number") continue;
    if (same(m.value({ min, max }), value)) return { path, min, max };
  }
  return null;
}

/** What a range can be set for, with the numbers each can hold: the list the screen's form offers. */
export function rangeThings(): { path: string; what: string; min: number; max: number }[] {
  return MEASURES.flatMap((m) => { const l = limitsOf(m.path); return l ? [{ path: m.path, what: m.what, ...l }] : []; });
}
