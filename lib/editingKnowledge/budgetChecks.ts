// The removal invariants of a budgeted package, shared by the tests that check them (test-only; nothing in the app
// imports it): retrieveBudget.test.ts (generated packages at random budgets) and productionLimits.test.ts (generated
// libraries at the cut's production limits). Moved here unchanged from retrieveBudget.test.ts.

import { expect } from "vitest";
import { leaves, rankIndex } from "./conflicts";
import { PACKAGE_PARTS, type ConflictRank, type EditingContextPackage } from "./types";

export const everyItem = (pkg: EditingContextPackage) => PACKAGE_PARTS.flatMap((p) => pkg.parts[p]);
export const key = (x: { part: string; provenance?: { entryId?: string; source: string }; entryId?: string; source?: string }, chars: number) =>
  `${x.part}|${x.provenance?.entryId ?? x.entryId ?? ""}|${x.provenance?.source ?? x.source}|${chars}`;
export const MANDATORY_PARTS = ["customer_instructions", "business_objectives", "platform_requirements"];

/** Never cut: the parts that are mandatory whole, and this project's temporary preferences (rank project_instruction). */
export const isMandatory = (i: { part: string; text: string }) => MANDATORY_PARTS.includes(i.part) || (i.part === "personal_dna" && i.text.startsWith("For this project only: "));
/** Every source that took part in a decision, as winner or loser. */
export const pkgCandidates = (pkg: EditingContextPackage) => new Set(pkg.decisions.flatMap((d) => [d.winner, ...d.losers]).map((x) => `${x.provenance.library}|${x.provenance.entryId}`));
/** An omission's level in the removal order: its rank, supporting text (no rank) below every rank. */
export const levelOfRank = (rank: ConflictRank | null) => (rank ? rankIndex(rank) : 99);

/**
 * The invariants every truncated package must keep against the same request with no budget (`full`), using the
 * record of a zero budget (`none`) for each item's rank and role: the same decisions; the budget's omission record is
 * exactly what is missing, and the count caps removed the same supporting items as with no budget; no item is kept
 * that ranks below an item that went, value or not, winner or loser; mandatory items (with this project's temporary
 * preferences) are whole.
 */
export function expectHierarchyKept(full: EditingContextPackage, none: EditingContextPackage, cut: EditingContextPackage, label: string) {
  // Values are decided before the budget: no winner is replaced.
  expect(cut.decisions, `${label}: decisions`).toEqual(full.decisions);
  // The omission record lists exactly what the budget removed.
  const fullKeys = everyItem(full).map((i) => key(i, i.text.length)).sort();
  const cutKeys = everyItem(cut).map((i) => key(i, i.text.length));
  const missingKeys = [...fullKeys];
  for (const k of cutKeys) {
    const at = missingKeys.indexOf(k);
    expect(at, `${label}: kept item not in the unbudgeted package: ${k}`).toBeGreaterThanOrEqual(0);
    missingKeys.splice(at, 1);
  }
  expect(cut.budget.omitted.filter((o) => o.stage === "budget").map((o) => key(o, o.chars)).sort(), `${label}: omitted`).toEqual(missingKeys);
  // The count caps act on supporting text only, the same way whatever the budget.
  const capped = (p: EditingContextPackage) => p.budget.omitted.filter((o) => o.stage === "cap");
  expect(capped(cut), `${label}: capped`).toEqual(capped(full));
  expect(capped(cut).every((o) => o.rank === null || o.role === "attached"), `${label}: a ranked item capped`).toBe(true);
  expect(cut.budget.omitted.every((o) => o.stage === "budget" || o.stage === "cap")).toBe(true);
  // Mandatory items are never left out, this project's temporary preferences among them.
  const temporary = (o: { part: string; rank: ConflictRank | null }) => o.part === "personal_dna" && o.rank === "project_instruction";
  expect(cut.budget.omitted.some((o) => MANDATORY_PARTS.includes(o.part) || temporary(o)), `${label}: mandatory omitted`).toBe(false);
  expect(none.budget.omitted.some(temporary), `${label}: project_instruction omitted at a zero budget`).toBe(false);
  for (const p of MANDATORY_PARTS as (keyof EditingContextPackage["parts"])[]) expect(cut.parts[p], `${label}: ${p}`).toEqual(full.parts[p]);
  expect(cut.parts.personal_dna.filter(isMandatory), `${label}: temporary preferences`).toEqual(full.parts.personal_dna.filter(isMandatory));
  // Within the budget unless what is never removed (the mandatory items, and protected supporting text where the request
  // protected it) alone is over it.
  expect(cut.budget.overBudget).toBe(cut.budget.mandatoryChars + (cut.budget.protectedChars ?? 0) > cut.budget.maxChars);
  if (!cut.budget.overBudget) expect(cut.stats.chars, `${label}: chars`).toBeLessThanOrEqual(cut.budget.maxChars);

  // Each item's rank and role, from the zero-budget record; the winners there are exactly the decisions' winners.
  const roleOf = new Map(none.budget.omitted.map((o) => [key(o, o.chars), o]));
  const winnerIds = new Set(full.decisions.filter((d) => d.winner.provenance.entryId).map((d) => `${d.winner.provenance.library}|${d.winner.provenance.entryId}`));
  for (const i of everyItem(full).filter((x) => !isMandatory(x))) {
    const o = roleOf.get(key(i, i.text.length));
    expect(o, `${label}: no role for ${key(i, i.text.length)}`).toBeDefined();
    expect(o!.role === "winning_value", `${label}: winner role of ${o!.entryId}`).toBe(winnerIds.has(`${i.provenance.library}|${i.provenance.entryId}`));
    // A ranked note has a rank and lends no value to the decisions (a selected technique the editor cannot carry out
    // shows its style but lends nothing); every preference with no value the person stated or confirmed is one.
    if (o!.role === "ranked_note") expect(o!.rank !== null && o!.wins.length === 0 && !pkgCandidates(full).has(`${i.provenance.library}|${i.provenance.entryId}`), `${label}: ranked note ${o!.entryId}`).toBe(true);
    if (i.part === "personal_dna" && !i.style && i.provenance.confidence === "confirmed") expect(o!.role, `${label}: confirmed preference without a value`).toBe("ranked_note");
  }
  const keptNonMandatory = everyItem(cut).filter((i) => !isMandatory(i)).map((i) => roleOf.get(key(i, i.text.length))!);
  const omitted = cut.budget.omitted;
  // One order by rank, value or not, winner or loser: no item is kept that ranks below an item that went (by the cap or the budget).
  if (omitted.length && keptNonMandatory.length) {
    const highestWent = Math.min(...omitted.map((o) => levelOfRank(o.rank)));
    // Attached notes travel with the item before them and are checked through it (two techniques' notes for one
    // capability can share this helper's key, so their own record could be the other technique's).
    const lowest = keptNonMandatory.filter((o) => o.role !== "attached" && levelOfRank(o.rank) > highestWent).map((o) => `${o.entryId ?? o.part} (${o.rank ?? "supporting"})`);
    expect(lowest, `${label}: kept below a removed item`).toEqual([]);
  }
  // No path shows another source's value of the winner's rank or lower without the winner's.
  for (const d of cut.decisions) {
    if (d.winner.rank === "capability_or_security" || d.winner.provenance.library === "request" || (d.winner.value && typeof d.winner.value === "object" && "avoid" in (d.winner.value as object))) continue;
    const winnerKept = everyItem(cut).some((i) => i.provenance.entryId === d.winner.provenance.entryId && i.provenance.library === d.winner.provenance.library);
    // Another value for the path, from the winner's rank or lower (a stronger source can only have lost to a rejection).
    // A value the customer rejected lost to the rejection, not to the winner: the order is pinned before conflicts, so
    // at the winner's rank it may come first and stay; the avoid constraint and the decision still say it lost.
    const rejectedHere = (v: unknown) => cut.constraints.some((c) => c.kind === "avoid" && c.text.includes(`${d.path} ${JSON.stringify(v)}`));
    const lower = everyItem(cut).filter((i) => {
      const o = roleOf.get(key(i, i.text.length));
      return i.style && o && o.role !== "supporting" && leaves(i.style).has(d.path) && !(i.provenance.entryId === d.winner.provenance.entryId && i.provenance.library === d.winner.provenance.library)
        && rankIndex(o.rank!) >= rankIndex(d.winner.rank) && JSON.stringify(leaves(i.style).get(d.path)) !== JSON.stringify(d.winner.value) && !rejectedHere(leaves(i.style).get(d.path));
    });
    if (lower.length) expect(winnerKept, `${label}: ${d.path} shows ${lower.map((i) => i.provenance.entryId).join(", ")} without its winner`).toBe(true);
  }
}

