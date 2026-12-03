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
//   - A second answer about the same thing changes the first; the brand does
//     not end up holding two (./answers.ts).
//   - Every decision is a person's, and names them.
//
// What happens to a cut is not decided here. A stated preference is used by
// Phase 2's rules, for accounts the knowledge system is switched on for.

import {
  createPreference, getPreference, listPreferences, removePreference, updatePreference, type BrandCtx, type StoreResult,
} from "@/lib/editingKnowledge/store";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";
import { answerFor } from "./answers";
import { patternsOf } from "./patterns";
import { listVideos } from "./store";

export const DECISION_SOURCE = {
  confirmed: "Confirmed in My Editing Style",
  rejected: "Rejected in My Editing Style",
  added: "Added in My Editing Style",
  changed: "Changed in My Editing Style",
} as const;
export const DECISION_NOTES = {
  noPerson: "A decision about a brand's editing style is made by a person; no one was named.",
  noPattern: "There is no pattern for that in this brand's videos right now.",
  noUsual: "This brand's videos do not agree on that, so there is nothing to confirm or reject.",
  oneProject: "This preference belongs to one project and is changed there.",
  nothingToChange: "Say what to change: the name, the value, or both.",
} as const;
const EVIDENCE_SOURCE = "Personal Editing DNA: the brand's own videos";

const fail = <T>(code: "invalid" | "not_found", error: string): StoreResult<T> => ({ ok: false, code, error });
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The customer confirms or rejects what SOCIA found in the brand's own videos
 * for one style path. The pattern is worked out again here, from the rows as
 * they stand, and its value and count are what is kept.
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
  const before = answerFor(path, held.data);
  if (before) return updatePreference(ctx, before.id, decided, { reason: decided.source, change: "update" });
  return createPreference(ctx, { category, ...decided }, decided.source);
}

/** The customer adds a preference of their own for the whole brand. The value is checked by the style schema and must speak to its category only. */
export async function addPreference(ctx: BrandCtx, input: { category: StyleCategory; name: string; value: StyleSpec }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  return createPreference(ctx, {
    category: input.category, name: input.name, value: input.value, kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.added,
    evidence: [], observations: 0, confirmedAt: now.toISOString(),
  }, DECISION_SOURCE.added);
}

/**
 * The customer changes a preference's name or value. Whatever it was before
 * (something SOCIA observed or inferred), once the customer has set it, it is
 * theirs: stated, and confirmed now, and it says it was made theirs here. A
 * preference that was already the customer's keeps where it came from: it
 * was not made in My Editing Style by being changed there. A rejection stays
 * a rejection.
 */
export async function changePreference(ctx: BrandCtx, id: string, patch: { name?: string; value?: StyleSpec }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  if (patch.name === undefined && patch.value === undefined) return fail("invalid", DECISION_NOTES.nothingToChange);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  if (cur.data.kind === "temporary") return fail("invalid", DECISION_NOTES.oneProject);
  const mine = cur.data.kind === "explicit" || cur.data.kind === "rejected";
  return updatePreference(ctx, id, {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.value !== undefined ? { value: patch.value } : {}),
    ...(mine ? {} : { kind: "explicit" as const, confidence: "confirmed" as const, source: DECISION_SOURCE.changed }),
    confirmedAt: now.toISOString(),
  }, { reason: DECISION_SOURCE.changed, change: mine ? "update" : "override" });
}

/** The customer resets a preference: it is no longer used. Its history stays. */
export async function resetPreference(ctx: BrandCtx, id: string): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  return removePreference(ctx, id, "Reset in My Editing Style");
}
