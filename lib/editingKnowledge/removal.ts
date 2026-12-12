// The one place retrieval removes an item it retrieved (Noah, 2026-11-30). Pure.
//
// retrieve.ts retrieves everything the structured filters let in, resolves the
// conflicts over all of it, puts every unit (an item with the notes that travel
// with it) in one total order, strongest first, and hands that order here. This
// function removes strictly from the bottom, in two stages:
//   1. "cap": count caps on supporting text only (a unit with no rank). Within
//      one cap key, the last units in the order go first.
//   2. "budget": the character budget. Units go one at a time from the bottom
//      of the order until the rest fits. Mandatory units (this video's
//      instructions, temporary preferences for this project, the request's
//      requirements) sit at the top and are never removed; when they alone are
//      over the budget everything else goes and overBudget is true.
// It then checks the hierarchy and throws if it is broken:
//   - no kept unit has a real rank below a removed unit's (supporting text ranks
//     below every rank), whatever its kind, value or not, winner or loser;
//   - no mandatory unit was removed;
//   - no style path is won by a kept unit whose value ranks below the value a
//     removed unit had for that path.
//
// Protected units (only where retrieval is told to protect them: a cut the decision step makes whose request was
// filled, cut.ts requestFor; docs/editor/CREATIVE_DECISIONS.md section 20 is the rule): the brand's requirements and
// confirmed preferences, and the cut's own supporting text (the footage analysis, the brand line with the account's
// lessons, SOCIA's fuller version and guidance). The budget removes every unprotected unit first, from the bottom. Then,
// only if still over, it sheds protected supporting sections whole, by `shed` (lowest first: SOCIA's guidance, then the
// lessons, then the footage analysis); a protected unit with no `shed` (a confirmed preference, a brand requirement,
// the industry line) is never removed. A protected unit keeps its place in the order, so the hierarchy check skips it
// while kept (it is kept whatever was removed above it). Without them nothing here changes.
//
// One rank per item: a unit's value competes in the conflicts at the unit's own
// rank, and the conflicts break ties by the unit's place in the same order. So a
// winner always stands before every unit whose value it beat, and removing from
// the bottom never keeps a losing value while the value that beat it goes
// (Noah: a lower-priority value must not replace a higher-priority one simply
// because of context size). Nothing is lifted or moved: removal is strictly by
// real rank, then the pinned tie term, then the id.

import { rankIndex } from "./conflicts";
import { CONFLICT_PRIORITY, type ConflictRank } from "./types";

/** The level of supporting text: below every rank on the ladder. */
export const SUPPORT_LEVEL = CONFLICT_PRIORITY.length;

export type RemovalUnit = {
  /** Where the unit stands when something must go (null: supporting text, the bottom level). */
  rank: ConflictRank | null;
  /** Never removed: this video's instructions and the request's requirements. */
  mandatory: boolean;
  /** Characters the unit takes, with everything that travels with it. */
  chars: number;
  /** The count cap it falls under, for supporting text only. */
  capKey: string | null;
  /** Its style value as a decision candidate: the value's rank (always the unit's own rank) and the paths it speaks to (paths a rejection struck are left out). */
  value: { rank: ConflictRank; paths: readonly string[] } | null;
  /** For error messages. */
  label: string;
  /** Protected (see the header): removed only by shedding, and only with a `shed` order. Absent: as before. */
  protected?: boolean;
  /** A protected supporting section's place in shedding, lowest first; absent: never shed. Units of one value go together. */
  shed?: number;
};

export type Removal<U> = { unit: U; stage: "cap" | "budget" };

/** Where the unit stands for removal: its real rank's place on the ladder (supporting text below every rank). */
export const levelOf = (u: Pick<RemovalUnit, "rank">): number => (u.rank ? rankIndex(u.rank) : SUPPORT_LEVEL);

/**
 * `protectedChars`: the characters of the protected units that are never removed (no `shed`; 0 when none).
 * `overBudget`: what is never removed (mandatory units and those) alone is over the budget.
 */
export type RemovalResult<U> = { kept: U[]; removed: Removal<U>[]; mandatoryChars: number; protectedChars: number; overBudget: boolean };

/**
 * Removes from the bottom of `order` (strongest first) for the count caps, then for the character budget, and
 * checks the hierarchy. `winners` maps each decided style path to the unit whose value won it (null when no unit
 * won it: a capability limit or a rejection).
 */
export function removeFromBottom<U extends RemovalUnit>(
  order: readonly U[],
  limits: { caps: Readonly<Record<string, number>>; maxChars: number },
  winners: ReadonlyMap<string, U | null>,
): RemovalResult<U> {
  // One rank per item: a value competes at its unit's rank, so the conflicts and removal see the same ladder.
  for (const u of order) if (u.value && u.value.rank !== u.rank) throw new Error(`One rank per item: ${u.label} ranks ${u.rank ?? "supporting"} but its value competes as ${u.value.rank}.`);
  // The order is one total order: ranks never rise back, and the mandatory units come first.
  for (let i = 1; i < order.length; i++) {
    if (levelOf(order[i]) < levelOf(order[i - 1])) throw new Error(`Removal order broken: ${order[i].label} ranks above ${order[i - 1].label} but comes after it.`);
    if (order[i].mandatory && !order[i - 1].mandatory) throw new Error(`Removal order broken: mandatory ${order[i].label} comes after ${order[i - 1].label}.`);
  }
  for (const u of order) if (u.capKey && (u.rank || u.mandatory)) throw new Error(`A count cap applies to supporting text only, not to ${u.label}.`);
  for (const u of order) if (u.protected && (u.mandatory || u.capKey || (u.rank && u.shed !== undefined))) throw new Error(`A protected unit is neither mandatory nor capped, and only supporting text is shed, not ${u.label}.`);
  for (const u of order) if (u.shed !== undefined && !u.protected) throw new Error(`Only a protected unit has a shed order, not ${u.label}.`);

  const removed: Removal<U>[] = [];
  const gone = new Set<U>();

  // 1. Count caps, from the bottom: the last units of a cap key go while there are more than the cap.
  const count = new Map<string, number>();
  for (const u of order) if (u.capKey) count.set(u.capKey, (count.get(u.capKey) ?? 0) + 1);
  for (let i = order.length - 1; i >= 0; i--) {
    const u = order[i];
    if (!u.capKey) continue;
    const max = limits.caps[u.capKey];
    if (max === undefined || count.get(u.capKey)! <= max) continue;
    gone.add(u);
    removed.push({ unit: u, stage: "cap" });
    count.set(u.capKey, count.get(u.capKey)! - 1);
  }

  // 2. The character budget, from the bottom, one unit at a time, until the rest fits.
  const mandatoryChars = order.filter((u) => u.mandatory).reduce((n, u) => n + u.chars, 0);
  const protectedChars = order.filter((u) => u.protected && u.shed === undefined).reduce((n, u) => n + u.chars, 0);
  let used = order.filter((u) => !gone.has(u)).reduce((n, u) => n + u.chars, 0);
  for (let i = order.length - 1; i >= 0 && used > limits.maxChars; i--) {
    const u = order[i];
    if (u.mandatory) break;
    if (gone.has(u) || u.protected) continue;
    gone.add(u);
    removed.push({ unit: u, stage: "budget" });
    used -= u.chars;
  }
  // Still over: protected supporting sections, whole, lowest shed order first.
  const sheds = Array.from(new Set(order.filter((u) => u.shed !== undefined).map((u) => u.shed!))).sort((a, b) => a - b);
  for (const n of sheds) {
    if (used <= limits.maxChars) break;
    for (const u of order) if (u.shed === n && !gone.has(u)) { gone.add(u); removed.push({ unit: u, stage: "budget" }); used -= u.chars; }
  }

  const kept = order.filter((u) => !gone.has(u));
  // Recorded in the order, strongest first.
  removed.sort((a, b) => order.indexOf(a.unit) - order.indexOf(b.unit));
  checkHierarchy(kept, removed, winners);
  return { kept, removed, mandatoryChars, protectedChars, overBudget: mandatoryChars + protectedChars > limits.maxChars };
}

/**
 * Throws when a kept unit's real rank is below a removed unit's, a mandatory unit was removed, or a path is won by a
 * kept value that ranks below a removed value for that path.
 */
export function checkHierarchy<U extends RemovalUnit>(kept: readonly U[], removed: readonly Removal<U>[], winners: ReadonlyMap<string, U | null>): void {
  if (!removed.length) return;
  const highestRemoved = removed.reduce((a, b) => (levelOf(b.unit) < levelOf(a.unit) ? b : a)).unit;
  for (const k of kept) {
    if (k.protected) continue;
    if (levelOf(k) > levelOf(highestRemoved)) throw new Error(`Hierarchy broken: ${k.label} (${k.rank ?? "supporting"}) was kept while ${highestRemoved.label} (${highestRemoved.rank ?? "supporting"}) was removed.`);
  }
  const keptSet = new Set(kept);
  for (const { unit: r } of removed) {
    if (r.mandatory) throw new Error(`Hierarchy broken: mandatory ${r.label} was removed.`);
    if (r.protected && r.shed === undefined) throw new Error(`Hierarchy broken: protected ${r.label} was removed.`);
    for (const path of r.value?.paths ?? []) {
      const w = winners.get(path);
      if (w && keptSet.has(w) && w.value && rankIndex(w.value.rank) > rankIndex(r.value!.rank)) {
        throw new Error(`Hierarchy broken: ${path} is won by ${w.label} (${w.value.rank}) while ${r.label} (${r.value!.rank}) was removed.`);
      }
    }
  }
}
