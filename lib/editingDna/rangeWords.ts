// The words and the reading of two typed numbers for a range the customer
// sets by hand (./ownRange.ts). Pure, and free of the style schema, so the
// screen can use it: the screen says the same sentence the server would, and
// the server (./ownRange.ts) still checks everything again.

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const RANGE_NOTES = {
  unknown: "That is not something a range can be set for.",
  numbers: "Give both numbers.",
  order: "The first number cannot be higher than the second.",
  outside: (what: string, l: { min: number; max: number }) => `${sentence(what)} can be from ${l.min} to ${l.max}.`,
  notRange: "This preference is not a single range of numbers, so it cannot be changed here.",
  notYours: "Only a preference of your own can be changed here.",
  notMadeHere: "Only a preference made on this page can be changed here.",
  unchanged: "Those are the numbers it already has.",
} as const;

/** One thing a range can be set for, as the screen's form is handed it: its short name, what is measured, its unit and the numbers it can hold. */
export type RangeThing = { path: string; name: string; what: string; unit: string; min: number; max: number };

/** "0 to 3600 seconds": the numbers a thing can hold, with its unit where it has one. */
export const rangeHint = (t: Pick<RangeThing, "min" | "max" | "unit">): string => `${t.min} to ${t.max}${t.unit ? ` ${t.unit}` : ""}`;

/** A typed number: digits with an optional sign and decimals (a comma is read as the decimal point). Anything else is not one. */
function typed(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * The two numbers a person typed, for one thing: kept to two places, or the sentence that says what is wrong
 * (the same ones the server answers with). `held`: the numbers the preference has now, when it is being changed.
 */
export function readRange(from: string, to: string, thing: Pick<RangeThing, "what" | "min" | "max">, held?: { min: number; max: number } | null): { ok: true; min: number; max: number } | { ok: false; error: string } {
  const [lo, hi] = [typed(from), typed(to)];
  if (lo == null || hi == null) return { ok: false, error: RANGE_NOTES.numbers };
  const r2 = (n: number) => Math.round(n * 100) / 100 + 0;
  const [min, max] = [r2(lo), r2(hi)];
  if (min > max) return { ok: false, error: RANGE_NOTES.order };
  if (min < thing.min || max > thing.max) return { ok: false, error: RANGE_NOTES.outside(thing.what, thing) };
  if (held && held.min === min && held.max === max) return { ok: false, error: RANGE_NOTES.unchanged };
  return { ok: true, min, max };
}
