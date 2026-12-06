// The words, the reading of two typed numbers and the two request bodies for
// a range the customer sets by hand (./ownRange.ts). Pure, and free of the
// style schema, so the screen can use it: the screen says the same sentence
// the server would, and the server (./ownRange.ts) still checks everything
// again.

export const RANGE_NOTES = {
  unknown: "That is not something a range can be set for.",
  numbers: "Give both numbers.",
  plain: "Write each number plainly, like 1200 or 1.5.",
  order: "The first number cannot be higher than the second.",
  outside: (name: string, l: { min: number; max: number }, unit: string) => `${name} can be from ${l.min} to ${l.max}${unit ? ` ${unit}` : ""}.`,
  notRange: "This preference is not a single range of numbers, so it cannot be changed here.",
  unchanged: "Those are the numbers it already has.",
  nothing: (name: string) => `${name} cannot be 0 to 0 seconds. Give a second number above 0.`,
} as const;

/**
 * A range that describes nothing: a length in seconds that ends at 0. The style schema keeps 0 (a measured value
 * is never refused for being small), so this is a rule about what a person may type, said by the form and checked
 * again by the server (./ownRange.ts rangeValue) through this one test.
 */
export const describesNothing = (unit: string, max: number): boolean => unit === "seconds" && max <= 0;

/**
 * One thing a range can be set for, as the screen's form is handed it: its name as the form lists it, its unit, a
 * sentence about its scale where the numbers do not explain themselves ("" otherwise), what the editor does with a
 * range for it, and the numbers it can hold.
 */
export type RangeThing = { path: string; name: string; unit: string; note: string; /** What SOCIA's editor does with a range for it today (./ownRange.ts rangeEffect). */ effect: string;
  /** The level of SOCIA's editor's support a range for it has (./supportLevel.ts): its label, and what is said once it is added. */
  level: { label: string; added: { confirmed: string; notConfirmed: string } };
  min: number; max: number };

/** "0 to 3600 seconds": the numbers a thing can hold, with its unit where it has one. */
export const rangeHint = (t: Pick<RangeThing, "min" | "max" | "unit">): string => `${t.min} to ${t.max}${t.unit ? ` ${t.unit}` : ""}`;

/**
 * A typed number: digits with an optional sign and decimals after a point. A comma is read as the decimal point
 * only where it cannot be a thousands separator (one or two digits after it: "1,5"); "1,200" is not read at all,
 * because it could mean either. "": nothing was typed. null: something was, and it is not a number.
 */
function typed(text: string): number | "" | null {
  const t = text.trim();
  if (!t) return "";
  const plain = /^-?\d+,\d{1,2}$/.test(t) ? t.replace(",", ".") : t;
  if (!/^-?\d+(\.\d+)?$/.test(plain)) return null;
  const n = Number(plain);
  return Number.isFinite(n) ? n : null;
}

export type RangeField = "from" | "to";
export type ReadRange = { ok: true; min: number; max: number } | { ok: false; error: string; /** The fields the sentence is about, so it can be tied to them. */ fields: RangeField[] };

/**
 * The two numbers a person typed, for one thing: kept to two places, or the sentence that says what is wrong and
 * which field it is about. Where the server would refuse the same numbers it answers with the same sentence
 * (./ownRange.ts rangeValue). `held`: the numbers the preference has now, when it is being changed.
 */
export function readRange(from: string, to: string, thing: Pick<RangeThing, "name" | "unit" | "min" | "max">, held?: { min: number; max: number } | null): ReadRange {
  const [lo, hi] = [typed(from), typed(to)];
  const which = (test: (v: number | "" | null) => boolean): RangeField[] => [...(test(lo) ? (["from"] as const) : []), ...(test(hi) ? (["to"] as const) : [])];
  if (lo === "" || hi === "") return { ok: false, error: RANGE_NOTES.numbers, fields: which((v) => v === "") };
  if (lo === null || hi === null) return { ok: false, error: RANGE_NOTES.plain, fields: which((v) => v === null) };
  const r2 = (n: number) => Math.round(n * 100) / 100 + 0;
  const [min, max] = [r2(lo), r2(hi)];
  if (min > max) return { ok: false, error: RANGE_NOTES.order, fields: ["from", "to"] };
  const out: RangeField[] = [...(min < thing.min || min > thing.max ? (["from"] as const) : []), ...(max < thing.min || max > thing.max ? (["to"] as const) : [])];
  if (out.length) return { ok: false, error: RANGE_NOTES.outside(thing.name, thing, thing.unit), fields: out };
  if (describesNothing(thing.unit, max)) return { ok: false, error: RANGE_NOTES.nothing(thing.name), fields: ["to"] };
  if (held && held.min === min && held.max === max) return { ok: false, error: RANGE_NOTES.unchanged, fields: ["from", "to"] };
  return { ok: true, min, max };
}

/** What the screen sends to add a range (POST /api/editing-dna/preferences) and to change one's numbers (PATCH .../<id>). */
export const addRangeBody = (path: string, min: number, max: number) => ({ addRange: { path, min, max } });
export const changeRangeBody = (min: number, max: number, now = false) => ({ range: { min, max }, ...(now ? { now: true } : {}) });
/**
 * What the screen sends for the three choices where a finding conflicts with the customer's own preference
 * (POST /api/editing-dna/preferences; lib/editingDna/decisions.ts). Each names that preference by its id: the
 * approval is for the one the person was shown.
 */
/** What the person was looking at when they chose (lib/editingDna/decisions.ts Shown): sent with each of the three. */
export type ShownBody = { found: { min: number; max: number } | null; version: number };
export const shownOf = (f: { found: { min: number; max: number } | null; own: { version: number } }): ShownBody => ({ found: f.found ? { min: f.found.min, max: f.found.max } : null, version: f.own.version });
export const keepMineBody = (path: string, preference: string, shown: ShownBody) => ({ keepMine: { path, preference, shown } });
export const adoptDiscoveredBody = (path: string, replacing: string, shown: ShownBody) => ({ confirm: path, replacing, shown });
export const customizeBody = (path: string, replacing: string, min: number, max: number, shown: ShownBody) => ({ customize: { path, replacing, min, max, shown } });
/** What the screen sends with a removal to do it now (DELETE .../<id>), and to keep a preference it had set aside (PATCH .../<id>). */
export const removeNowBody = () => ({ now: true });
export const keepBody = () => ({ keep: true });
