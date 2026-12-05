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
import type { Preference } from "@/lib/editingKnowledge/types";
import { DECISION_SOURCE } from "./answers";
import { MEASURES } from "./patterns";
import { RANGE_NOTES, type RangeThing } from "./rangeWords";
import { patternName, rangeNote, unitOf } from "./words";

export { RANGE_NOTES };
export type OwnRange = { path: string; min: number; max: number };

const r2 = (n: number) => Math.round(n * 100) / 100 + 0;
const measureAt = (path: string) => MEASURES.find((m) => m.path === path) ?? null;
const fits = (path: string, min: number, max: number): boolean => { const m = measureAt(path); return Boolean(m) && styleSpec.safeParse(m!.value({ min, max })).success; };

/** How far an end is looked for. A measure whose numbers have no end within this is not one a range is set for by hand. */
const FAR = 1e7;
const limits = new Map<string, { min: number; max: number } | null>();
/**
 * The lowest and the highest number, to two places, that `ok` accepts, where what it accepts is one unbroken run
 * of numbers: a number it accepts is found first, then each end is walked out by doubling and closed in on by
 * halving. Each end stated is a number that was itself tried and accepted. Null when no number tried is accepted
 * or an end is not found within FAR: a limit that was not found is never stated as one.
 */
export function endsBy(ok: (x: number) => boolean): { min: number; max: number } | null {
  const start = [0, 1, -1, 10, -10, 100, -100, 1000].find(ok);
  if (start === undefined) return null;
  const end = (dir: 1 | -1): number | null => {
    let good = start, step = 1;
    while (step <= FAR && ok(start + dir * step)) { good = start + dir * step; step *= 2; }
    if (step > FAR) return null;
    let bad = start + dir * step;
    while (Math.abs(bad - good) > 0.001) { const mid = (good + bad) / 2; if (ok(mid)) good = mid; else bad = mid; }
    // The nearest two-place number, or the one inside it where the nearest is past the end.
    const near = r2(good);
    return ok(near) ? near : r2(near - dir * 0.01);
  };
  const [min, max] = [end(-1), end(1)];
  return min === null || max === null ? null : { min, max };
}

/**
 * The lowest and the highest number the style schema keeps for a measure (endsBy, tried against the schema
 * itself, so they cannot drift from it). Null when the measure is not one of SOCIA's or has no limits that were
 * found; a range is then not set for it by hand.
 */
export function limitsOf(path: string): { min: number; max: number } | null {
  if (!measureAt(path)) return null;
  if (limits.has(path)) return limits.get(path)!;
  const found = endsBy((x) => fits(path, x, x));
  limits.set(path, found);
  return found;
}

export type RangeValue = { ok: true; path: string; category: StyleCategory; name: string; range: { min: number; max: number }; value: StyleSpec } | { ok: false; error: string };

/**
 * The style value for a range at one measure, from two numbers, named as the form lists the measure ("Video
 * length"). The numbers are kept to two places, as a finding's are. Refused, with a sentence a person can act on,
 * when the measure is not one a range can be set for, a number is missing, the first is higher than the second,
 * or the schema has no room for them.
 */
export function rangeValue(path: string, min: unknown, max: unknown): RangeValue {
  const m = measureAt(path);
  const l = m ? limitsOf(path) : null;
  if (!m || !l) return { ok: false, error: RANGE_NOTES.unknown };
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max)) return { ok: false, error: RANGE_NOTES.numbers };
  const range = { min: r2(min), max: r2(max) };
  if (range.min > range.max) return { ok: false, error: RANGE_NOTES.order };
  const parsed = styleSpec.safeParse(m.value(range));
  if (!parsed.success) return { ok: false, error: RANGE_NOTES.outside(patternName(m), l, unitOf(path)) };
  return { ok: true, path, category: path.split(".")[0] as StyleCategory, name: patternName(m).slice(0, 120), range, value: parsed.data };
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

const MADE_HERE: readonly string[] = Object.values(DECISION_SOURCE);
/**
 * The range of a preference whose numbers can be changed on the screen, or null. One test for the rule that changes
 * it (./decisions.ts changeRange), the view that offers the control (./profileView.ts) and the sentence that sends
 * a person to it: the preference is the customer's own (stated or rejected), was made in My Editing Style, holds
 * exactly one range at one measure's place, and that measure has limits to check new numbers against.
 */
export function changeableRange(p: Pick<Preference, "kind" | "source" | "value">): OwnRange | null {
  if (p.kind !== "explicit" && p.kind !== "rejected") return null;
  if (!MADE_HERE.includes(p.source)) return null;
  const held = rangeIn(p.value);
  return held && limitsOf(held.path) ? held : null;
}

/** What a range can be set for, as the screen's form is handed it: every measure that has limits, in the order findings are shown. */
export function rangeThings(): RangeThing[] {
  return MEASURES.flatMap((m) => { const l = limitsOf(m.path); return l ? [{ path: m.path, name: patternName(m), unit: unitOf(m.path), note: rangeNote(m.path), ...l }] : []; });
}
