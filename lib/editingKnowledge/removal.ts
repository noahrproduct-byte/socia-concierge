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
//   - no kept unit ranks below a removed unit (supporting text ranks below
//     every rank), whatever its kind, value or not, winner or loser;
//   - no mandatory unit was removed;
//   - no style path is won by a kept unit whose value ranks below the value a
//     removed unit had for that path;
//   - no kept unit carries a value that lost a path whose winning unit was
//     removed (Noah: a lower-priority value must not replace a higher-priority
//     one simply because of context size).
//
// A unit's rank for removal can be above the rank its value has in the
// conflicts (a reference the person chose ranks as an instruction for this
// video, its characteristics as a competitive pattern). So before removal,
// liftWinners moves every winning unit up to the place of the highest unit
// whose value it beat (and so on, until nothing moves): a winner always comes
// before the units it beat, so the budget reaches the loser first.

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
  /** Its style value as a decision candidate: the value's rank and the paths it speaks to (paths a rejection struck are left out). */
  value: { rank: ConflictRank; paths: readonly string[] } | null;
  /** For error messages. */
  label: string;
  /** Set by liftWinners: the rank it is lifted to for removal because it beat a unit there (null or absent: not lifted). Its own rank stays what it is. */
  liftedTo?: ConflictRank | null;
};

export type Removal<U> = { unit: U; stage: "cap" | "budget" };

/** Where the unit stands for removal: its rank, or the rank it was lifted to when that is higher. */
export const levelOf = (u: Pick<RemovalUnit, "rank" | "liftedTo">): number =>
  Math.min(u.rank ? rankIndex(u.rank) : SUPPORT_LEVEL, u.liftedTo ? rankIndex(u.liftedTo) : SUPPORT_LEVEL);

/** For each decided style path, the units whose values lost it (a decision's losers). */
export type Losers<U> = ReadonlyMap<string, readonly U[]>;

/**
 * The units that lost `path` to its winner `w` with a value that still speaks to it. A loser whose value a rejection
 * struck for the path (left out of its value's paths) lost to the rejection, not to `w`: the rejection is a mandatory
 * "avoid" constraint, so that value can never replace anything, and counting it could make two units each beat the
 * other. Without it the relation follows the conflicts' own order (the value's rank, then the place), so it has no cycle.
 */
const beatenBy = <U extends RemovalUnit>(path: string, w: U, losers: Losers<U>): U[] =>
  (losers.get(path) ?? []).filter((l) => l !== w && !!l.value?.paths.includes(path));

/**
 * The removal order: `order` (strongest first, the one total order) with every winning unit moved up to the place of
 * the highest unit whose value it beat on any path, repeated until nothing moves. Units that are not moved keep their
 * places relative to each other (the pinned tie term holds). Units that share a place come strongest value first (the
 * value's rank, then the place it had: the tie term the conflicts used), so a winner comes before the units it beat.
 * Sets `liftedTo` on every unit (null when its level did not change). Deterministic.
 */
export function liftWinners<U extends RemovalUnit>(order: readonly U[], winners: ReadonlyMap<string, U | null>, losers: Losers<U>): U[] {
  const index = new Map(order.map((u, i) => [u, i] as const));
  const beat: [U, U][] = [];
  for (const [path, w] of winners) {
    if (!w || !index.has(w)) continue;
    for (const l of beatenBy(path, w, losers)) if (index.has(l)) beat.push([w, l]);
  }
  const at = new Map(index);
  for (let moved = true; moved;) {
    moved = false;
    for (const [w, l] of beat) if (at.get(l)! < at.get(w)!) { at.set(w, at.get(l)!); moved = true; }
  }
  for (const u of order) {
    const to = order[at.get(u)!];
    // Cleared first, so its own level is compared. `to` comes earlier in `order` and is never moved itself.
    u.liftedTo = null;
    u.liftedTo = levelOf(to) < levelOf(u) ? to.rank : null;
  }
  const strength = (u: U) => (u.value ? rankIndex(u.value.rank) : Infinity);
  return [...order].sort((a, b) => at.get(a)! - at.get(b)! || strength(a) - strength(b) || index.get(a)! - index.get(b)!);
}

export type RemovalResult<U> = { kept: U[]; removed: Removal<U>[]; mandatoryChars: number; overBudget: boolean };

/**
 * Removes from the bottom of `order` (strongest first) for the count caps, then for the character budget, and
 * checks the hierarchy. `winners` maps each decided style path to the unit whose value won it (null when no unit
 * won it: a capability limit or a rejection).
 */
export function removeFromBottom<U extends RemovalUnit>(
  order: readonly U[],
  limits: { caps: Readonly<Record<string, number>>; maxChars: number },
  winners: ReadonlyMap<string, U | null>,
  losers: Losers<U> = new Map(),
): RemovalResult<U> {
  // The order is one total order: levels never rise back, and the mandatory units come first.
  for (let i = 1; i < order.length; i++) {
    if (levelOf(order[i]) < levelOf(order[i - 1])) throw new Error(`Removal order broken: ${order[i].label} ranks above ${order[i - 1].label} but comes after it.`);
    if (order[i].mandatory && !order[i - 1].mandatory) throw new Error(`Removal order broken: mandatory ${order[i].label} comes after ${order[i - 1].label}.`);
  }
  // A winner comes before every unit whose value it beat (liftWinners), so the budget reaches the loser first.
  const pos = new Map(order.map((u, i) => [u, i] as const));
  for (const [path, w] of winners) {
    if (!w || !pos.has(w)) continue;
    for (const l of beatenBy(path, w, losers)) {
      if (pos.has(l) && pos.get(l)! < pos.get(w)!) throw new Error(`Removal order broken: ${l.label} lost ${path} to ${w.label} but comes before it.`);
    }
  }
  for (const u of order) if (u.capKey && (u.rank || u.mandatory)) throw new Error(`A count cap applies to supporting text only, not to ${u.label}.`);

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
  let used = order.filter((u) => !gone.has(u)).reduce((n, u) => n + u.chars, 0);
  for (let i = order.length - 1; i >= 0 && used > limits.maxChars; i--) {
    const u = order[i];
    if (u.mandatory) break;
    if (gone.has(u)) continue;
    gone.add(u);
    removed.push({ unit: u, stage: "budget" });
    used -= u.chars;
  }

  const kept = order.filter((u) => !gone.has(u));
  // Recorded in the order, strongest first.
  removed.sort((a, b) => order.indexOf(a.unit) - order.indexOf(b.unit));
  checkHierarchy(kept, removed, winners, losers);
  return { kept, removed, mandatoryChars, overBudget: mandatoryChars > limits.maxChars };
}

/**
 * Throws when a kept unit ranks below a removed one, a mandatory unit was removed, a path is won below a removed value,
 * or a kept unit carries a value that lost a path whose winner was removed.
 */
export function checkHierarchy<U extends RemovalUnit>(kept: readonly U[], removed: readonly Removal<U>[], winners: ReadonlyMap<string, U | null>, losers: Losers<U> = new Map()): void {
  if (!removed.length) return;
  const lowestRemoved = removed.reduce((a, b) => (levelOf(b.unit) < levelOf(a.unit) ? b : a)).unit;
  for (const k of kept) {
    if (levelOf(k) > levelOf(lowestRemoved)) throw new Error(`Hierarchy broken: ${k.label} (${k.rank ?? "supporting"}) was kept while ${lowestRemoved.label} (${lowestRemoved.rank ?? "supporting"}) was removed.`);
  }
  const keptSet = new Set(kept);
  for (const { unit: r } of removed) {
    if (r.mandatory) throw new Error(`Hierarchy broken: mandatory ${r.label} was removed.`);
    for (const path of r.value?.paths ?? []) {
      const w = winners.get(path);
      if (w && keptSet.has(w) && w.value && rankIndex(w.value.rank) > rankIndex(r.value!.rank)) {
        throw new Error(`Hierarchy broken: ${path} is won by ${w.label} (${w.value.rank}) while ${r.label} (${r.value!.rank}) was removed.`);
      }
    }
  }
  const removedSet = new Set(removed.map((x) => x.unit));
  for (const [path, w] of winners) {
    if (!w || !removedSet.has(w)) continue;
    for (const l of beatenBy(path, w, losers)) {
      if (keptSet.has(l)) throw new Error(`Hierarchy broken: ${l.label} was kept with the value that lost ${path} while the winner ${w.label} was removed.`);
    }
  }
}
