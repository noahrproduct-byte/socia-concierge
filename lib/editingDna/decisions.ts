// What the customer decides about their brand's editing style (brief section
// 21: confirm, reject, modify, add, reset). Server only. Each decision becomes
// a Phase 2 preference of the brand (lib/editingKnowledge/store.ts), because
// that is the one place a brand's preferences live: nothing here keeps a
// second copy, and the history of every change is Phase 2's own.
//
// What a decision is, and is not:
//   - Confirming a pattern makes it the customer's stated preference, with the
//     count it had when they confirmed it kept as evidence. Rejecting it keeps
//     the same value as something the customer does not want.
//   - Only a pattern with a usual value can be answered: where the brand's
//     videos do not agree there is nothing to confirm or reject.
//   - Only the brand as a whole. A pattern of one kind of video cannot be
//     confirmed yet: a brand's own kinds and the style schema's formats are
//     two different lists, and nothing ties one to the other.
//   - The value is always the one worked out now from the brand's rows, never
//     one a request supplies.
//   - A second answer to the same pattern changes the first (./answers.ts).
//     Nothing else of the customer's is ever replaced by an answer: where a
//     decision would contradict or repeat a preference they wrote themselves,
//     it is refused and they are told which one.
//   - Every decision is a person's, and names them.
//
// What happens to a cut is not decided here. A stated preference is used by
// Phase 2's rules, for accounts the knowledge system is switched on for.

import {
  createPreference, getPreference, listPreferences, removePreference, updatePreference, type BrandCtx, type StoreResult,
} from "@/lib/editingKnowledge/store";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";
import { ALREADY_YOURS, DECISION_SOURCE, answerFor, answersAt, collidesWith } from "./answers";
import { RANGE_NOTES, changeableRange, rangeValue } from "./ownRange";
import { patternsOf } from "./patterns";
import { listVideos } from "./store";

export { DECISION_SOURCE };
export const DECISION_NOTES = {
  noPerson: "A decision about a brand's editing style is made by a person; no one was named.",
  noPattern: "There is no pattern for that in this brand's videos right now.",
  noUsual: "This brand's videos do not agree on that, so there is nothing to confirm or reject.",
  oneProject: "This preference belongs to one project and is changed there.",
  nothingToChange: "Say what to change: the name, the value, or both.",
  /** The customer already holds a preference of their own that the new one would contradict or repeat. Their own words are named back to them. */
  alreadyYours: (name: string) => `${ALREADY_YOURS} ("${name}"). Change or remove that one first.`,
  /**
   * Said when "that is my style" is refused for a preference of the customer's own about the same thing. Where
   * theirs is a stated value, changing it would not help (two stated values for one thing are refused whatever
   * their numbers); where theirs is a rejection of this very value, changing or removing it would. Removing works
   * in both cases, so that is what is named.
   */
  yoursBlocksYes: (name: string) => `${ALREADY_YOURS} ("${name}"). Remove that one first if you want to answer this instead.`,
  /** Said when a range added by hand is refused for a stated one the customer already has, whose numbers the screen can change. */
  changeYoursInstead: (name: string) => `${ALREADY_YOURS} ("${name}"). Change that one's numbers instead.`,
  /** The same, where theirs is not one the screen can change, or is a rejection (whose numbers, changed, would still be a rejection and not the range they asked to add). */
  removeYoursFirst: (name: string) => `${ALREADY_YOURS} ("${name}"). Remove that one first.`,
} as const;
/** How the sentence that names the customer's own colliding preference begins; what follows holds their own words. */
export { ALREADY_YOURS };
const EVIDENCE_SOURCE = "Personal Editing DNA: the brand's own videos";
export const SETTLED = "Replaced by a newer answer in My Editing Style";

const fail = <T>(code: "invalid" | "not_found", error: string): StoreResult<T> => ({ ok: false, code, error });
/** Made in My Editing Style: its source is one of the four sentences this file writes. */
export const madeHere = (source: string): boolean => (Object.values(DECISION_SOURCE) as string[]).includes(source);
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const categoryOf = (value: StyleSpec): StyleCategory | null => (Object.keys(value)[0] as StyleCategory | undefined) ?? null;

/**
 * The customer confirms or rejects what SOCIA found in the brand's own videos
 * for one style path. The pattern is worked out again here, from the rows as
 * they stand, and its value and count are what is kept.
 *
 * What it may replace is only an earlier answer to the same pattern
 * (./answers.ts). A preference the customer added or changed by hand is never
 * touched: where the new answer would contradict or repeat one, it is refused
 * and the customer is told which.
 */
export async function decidePattern(ctx: BrandCtx, path: string, answer: "confirm" | "reject", now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const rows = await listVideos(ctx);
  if (!rows.ok) return rows;
  const pattern = patternsOf(rows.data).patterns.find((p) => p.path === path);
  if (!pattern) return fail("not_found", DECISION_NOTES.noPattern);
  if (!pattern.usual || !pattern.value) return fail("invalid", DECISION_NOTES.noUsual);
  const category = path.split(".")[0] as StyleCategory;
  const held = await listPreferences(ctx, { category });
  if (!held.ok) return held;
  const at = now.toISOString();
  const decided = {
    name: sentence(pattern.what).slice(0, 120),
    value: pattern.value,
    kind: answer === "confirm" ? ("explicit" as const) : ("rejected" as const),
    confidence: "confirmed" as const,
    source: answer === "confirm" ? DECISION_SOURCE.confirmed : DECISION_SOURCE.rejected,
    evidence: [{ kind: "measured" as const, source: EVIDENCE_SOURCE, note: `${pattern.says} That was the count when this was ${answer === "confirm" ? "confirmed" : "rejected"}.`.slice(0, 500), observedAt: at }],
    observations: pattern.of,
    confirmedAt: at,
  };
  const earlier = answersAt(path, held.data);
  const before = answerFor(path, held.data);
  // Anything of the customer's own that is not an earlier answer to this pattern stays as it is.
  const theirs = collidesWith(decided, held.data.filter((p) => !earlier.includes(p)));
  if (theirs) return fail("invalid", answer === "confirm" ? DECISION_NOTES.yoursBlocksYes(theirs.name) : DECISION_NOTES.alreadyYours(theirs.name));
  const saved = before
    ? await updatePreference(ctx, before.id, decided, { reason: decided.source, change: "update" })
    : await createPreference(ctx, { category, ...decided }, decided.source);
  if (!saved.ok) return saved;
  return settle(ctx, path, category, saved.data);
}

/**
 * One answer to one pattern. Two answers that arrive together can each be kept as a row; whichever was written last
 * stays and the others are no longer used (their history stays). Run after every answer, so a brand that ends up with
 * two is back to one at the next answer at the latest.
 */
async function settle(ctx: BrandCtx, path: string, category: StyleCategory, written: Preference): Promise<StoreResult<Preference>> {
  const held = await listPreferences(ctx, { category });
  if (!held.ok) return { ok: true, data: written };
  const mine = answersAt(path, held.data);
  if (mine.length < 2) return { ok: true, data: written };
  const keep = answerFor(path, held.data)!;
  for (const p of mine) if (p.id !== keep.id) await removePreference(ctx, p.id, SETTLED);
  return { ok: true, data: keep };
}

/**
 * The customer adds a preference of their own for the whole brand. The value is checked by the style schema and must
 * speak to its category only. Refused where the customer already holds a preference of their own that it would
 * contradict or repeat: they change that one instead.
 */
export async function addPreference(ctx: BrandCtx, input: { category: StyleCategory; name: string; value: StyleSpec }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const held = await listPreferences(ctx, { category: input.category });
  if (!held.ok) return held;
  const theirs = collidesWith({ kind: "explicit", value: input.value }, held.data);
  if (theirs) return fail("invalid", DECISION_NOTES.alreadyYours(theirs.name));
  return createPreference(ctx, {
    category: input.category, name: input.name, value: input.value, kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.added,
    evidence: [], observations: 0, confirmedAt: now.toISOString(),
  }, DECISION_SOURCE.added);
}

/**
 * The customer changes a preference's name or value.
 *   - Setting the VALUE of something SOCIA observed or inferred makes it theirs: stated, confirmed now, and it says it
 *     was made theirs here. A new name alone renames it and leaves it SOCIA's: a name is not a decision about a value.
 *   - Setting the value of an answer they gave to a pattern makes it a preference they wrote by hand: it stops being
 *     an answer to that pattern, so a later answer does not replace it.
 *   - Any other preference that was already the customer's keeps where it came from.
 *   - A rejection stays a rejection. A preference for one project is not changed here.
 *   - Refused where the new value would contradict or repeat another preference of the customer's own.
 */
export async function changePreference(ctx: BrandCtx, id: string, patch: { name?: string; value?: StyleSpec }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  if (patch.name === undefined && patch.value === undefined) return fail("invalid", DECISION_NOTES.nothingToChange);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  if (cur.data.kind === "temporary") return fail("invalid", DECISION_NOTES.oneProject);
  const mine = cur.data.kind === "explicit" || cur.data.kind === "rejected";
  const name = patch.name !== undefined ? { name: patch.name } : {};
  if (patch.value === undefined) {
    return updatePreference(ctx, id, mine ? { ...name, confirmedAt: now.toISOString() } : name, { reason: DECISION_SOURCE.changed, change: "update" });
  }
  const kind = cur.data.kind === "rejected" ? ("rejected" as const) : ("explicit" as const);
  const category = categoryOf(patch.value) ?? cur.data.category;
  const held = await listPreferences(ctx, { category });
  if (!held.ok) return held;
  const theirs = collidesWith({ kind, value: patch.value, formats: cur.data.formats, platforms: cur.data.platforms }, held.data, id);
  if (theirs) return fail("invalid", DECISION_NOTES.alreadyYours(theirs.name));
  const wasAnswer = cur.data.source === DECISION_SOURCE.confirmed || cur.data.source === DECISION_SOURCE.rejected;
  return updatePreference(ctx, id, {
    ...name, value: patch.value,
    ...(mine ? (wasAnswer ? { source: DECISION_SOURCE.changed } : {}) : { kind: "explicit" as const, confidence: "confirmed" as const, source: DECISION_SOURCE.changed }),
    confirmedAt: now.toISOString(),
  }, { reason: DECISION_SOURCE.changed, change: mine ? "update" : "override" });
}

/**
 * The customer adds a range of their own for one of the things SOCIA measures (./ownRange.ts). The value and the
 * name are built here from the measure and the two numbers; a request supplies no style value. Then it is a
 * preference they added by hand like any other: not read by a cut until the profile is confirmed, and refused
 * where they already hold one of their own about the same thing. That refusal says what will work: change theirs,
 * where it is a stated range the screen can change (./ownRange.ts changeableRange), or else remove it.
 */
export async function addRange(ctx: BrandCtx, input: { path: string; min?: unknown; max?: unknown }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const r = rangeValue(input.path, input.min, input.max);
  if (!r.ok) return fail("invalid", r.error);
  const held = await listPreferences(ctx, { category: r.category });
  if (!held.ok) return held;
  const theirs = collidesWith({ kind: "explicit", value: r.value }, held.data);
  if (theirs) return fail("invalid", theirs.kind === "explicit" && changeableRange(theirs) ? DECISION_NOTES.changeYoursInstead(theirs.name) : DECISION_NOTES.removeYoursFirst(theirs.name));
  return addPreference(ctx, { category: r.category, name: r.name, value: r.value }, now);
}

/**
 * The customer changes the two numbers of a range that is theirs and was made in My Editing Style: an answer to
 * a finding, or a range they added or changed there, holding exactly one range at one measure's place. What it is
 * about cannot be changed here, only its numbers, and everything changePreference says about a changed value
 * holds (an answer becomes a preference written by hand; a rejection stays a rejection).
 *
 * Two kinds of preference are not changed through here, because changing either changes what a cut reads before
 * the profile is confirmed, and whether that should wait for confirmation is the owner's open question
 * (docs/editing-knowledge/PHASE-3-REPORT.md, "Questions for Noah"): something SOCIA noticed (making it the
 * customer's own takes it away from the cut until confirmation), and a preference the customer already had from
 * somewhere else (a cut reads it today, so new numbers would reach the next cut at once). What was made in My
 * Editing Style is read by no cut until the profile is confirmed (./cutAuthority.ts HELD_UNTIL_CONFIRMED), so
 * changing it changes nothing before then.
 */
export async function changeRange(ctx: BrandCtx, id: string, input: { min?: unknown; max?: unknown }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  if (cur.data.kind === "temporary") return fail("invalid", DECISION_NOTES.oneProject);
  if (cur.data.kind !== "explicit" && cur.data.kind !== "rejected") return fail("invalid", RANGE_NOTES.notYours);
  if (!madeHere(cur.data.source)) return fail("invalid", RANGE_NOTES.notMadeHere);
  // The same test the view offers the control by (./ownRange.ts): what is left to refuse here is a value that is not one range.
  const held = changeableRange(cur.data);
  if (!held) return fail("invalid", RANGE_NOTES.notRange);
  const r = rangeValue(held.path, input.min, input.max);
  if (!r.ok) return fail("invalid", r.error);
  if (r.range.min === held.min && r.range.max === held.max) return fail("invalid", RANGE_NOTES.unchanged);
  return changePreference(ctx, id, { value: r.value }, now);
}

/** The customer resets a preference: it is no longer used. Its history stays. */
export async function resetPreference(ctx: BrandCtx, id: string): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  return removePreference(ctx, id, "Reset in My Editing Style");
}
