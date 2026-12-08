// "Remember this" (roadmap 7c): a person asks for a change they made to a cut in the editor to be remembered, and it
// is saved as their own stated preference, for the brand or for this project only, as they choose. Server only.
//
// The value is never taken from the request: it is read from the cut as stored now (the editor saves before it
// asks), for the brand the gate resolved, and translated into the shared style schema by ./editValues.ts. The
// request says which value the person was shown; where the stored value is no longer that one, nothing is saved
// (REMEMBER_NOTES.changed). A thing the schema has no place for, or a value it has no way to keep, is refused with a
// sentence, and nothing is saved.
//
// The same rules as every preference made on My editing style:
//   - the brand's owner and Admins only (the route's gate, lib/editingDna/routeGate.ts; a Member is refused);
//   - its source is one of lib/editingDna/answers.ts DECISION_SOURCE, so no cut reads it until the customer has
//     confirmed the profile (lib/editingDna/cutAuthority.ts HELD_UNTIL_CONFIRMED), like every other answer;
//   - for the brand: lib/editingDna/decisions.ts addPreference itself, refused where it would contradict or repeat a
//     preference of the customer's own, naming it;
//   - for this project only: a project's instruction (kind "temporary", its project named), made under the brand's
//     one decision lock, refused where an instruction of the customer's own for the same project already says
//     something about the same thing, naming it. A project's instruction outranks the brand's preferences on that
//     project's cuts by design (lib/editingKnowledge/retrieve.ts), so it is not checked against them.
//   - the store keeps the history of every change (lib/editingKnowledge/store.ts).
// What it is saved as says what the editor does with it, at its true level (lib/editingDna/supportLevel.ts), never
// "will be applied" for something the editor cannot set from a preference.

import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { createPreference, listPreferences } from "@/lib/editingKnowledge/store";
import type { Preference } from "@/lib/editingKnowledge/types";
import { leaves } from "@/lib/editingKnowledge/conflicts";
import { DECISION_SOURCE } from "@/lib/editingDna/answers";
import { addPreference } from "@/lib/editingDna/decisions";
import { FEEDBACK_THINGS, sameValue, type FeedbackKind, type FeedbackValue } from "@/lib/editingDna/feedback";
import { getProfile, releaseDecisionLock, takeDecisionLock } from "@/lib/editingDna/store";
import { overallLevel, pathLevel, savedLevelWords } from "@/lib/editingDna/supportLevel";
import type { StyleCategory } from "@/lib/editingKnowledge/style";
import type { Edl } from "@/lib/studioClips/types";
import { editValueWords, styleValueOf } from "./editValues";
import { REMEMBER_NOTES, rememberedName } from "./words";

/** `value`: what the person was shown, as the cut stores it. Only compared with the stored value; never saved from. */
export type RememberInput = { kind: FeedbackKind; buildId: string; scope: "brand" | "project"; value: FeedbackValue };
export type Remembered = {
  preference: Preference;
  /** What the editor does with it, at its level: the weakest of its paths'. */
  level: { level: string; label: string; says: string };
  /** One sentence for the editor to show once it is saved. */
  said: string;
};

const fail = <T>(code: "invalid" | "not_found" | "no_brand" | "db", error: string): StoreResult<T> => ({ ok: false, code, error });

export async function rememberEdit(ctx: BrandCtx, input: RememberInput, now = new Date()): Promise<StoreResult<Remembered>> {
  const wsId = ctx.workspace?.id;
  if (!wsId || !ctx.ownerId) return fail("no_brand", "No brand is active.");
  const thing = FEEDBACK_THINGS[input.kind];
  if (!thing.path) return fail("invalid", REMEMBER_NOTES.noPlace(thing.what));
  const { data, error } = await ctx.client.from("studio_builds").select("id, project_id, edl").eq("id", input.buildId).eq("user_id", ctx.ownerId).eq("workspace_id", wsId).maybeSingle();
  if (error) return fail("db", error.message);
  if (!data) return fail("not_found", REMEMBER_NOTES.noCut);
  const build = data as { id: string; project_id: string; edl: Edl | null };
  let current: ReturnType<typeof thing.read> = null;
  try { current = build.edl && Array.isArray(build.edl.segments) ? thing.read(build.edl) : null; } catch { current = null; }
  const words = current === null ? null : editValueWords(input.kind, current);
  if (current === null || !words) return fail("invalid", REMEMBER_NOTES.noValue(thing.what));
  // The cut was saved again after the person was asked (another value, SOCIA's own step, undo): what they were shown
  // is not what would be saved, so nothing is. Read once: what is saved below is this value, the one shown.
  if (!sameValue(current, input.value)) return fail("invalid", REMEMBER_NOTES.changed(thing.what));
  const value = styleValueOf(input.kind, current);
  if (!value) return fail("invalid", REMEMBER_NOTES.cannotKeep(thing.what, words));
  const category = Object.keys(value)[0] as StyleCategory;
  const name = rememberedName(thing.what, words);

  const saved = input.scope === "brand"
    ? await addPreference(ctx, { category, name, value }, now)
    : await forProject(ctx, { category, name, value, projectId: build.project_id }, now);
  if (!saved.ok) return saved;

  const profile = await getProfile(ctx);
  const confirmed = profile.ok && Boolean(profile.data?.confirmedAt);
  const holder = input.scope === "brand" ? "stated" : "this_project_only";
  const level = overallLevel(Array.from(leaves(value).keys()).map((path) => pathLevel(path, holder, false, value)))!;
  const lead = input.scope === "brand" ? REMEMBER_NOTES.savedBrand : REMEMBER_NOTES.savedProject;
  const said = `${savedLevelWords(level.level, lead, false, level.says)[confirmed ? "confirmed" : "notConfirmed"]}${input.scope === "project" ? ` ${REMEMBER_NOTES.projectOnly}` : ""}`;
  return { ok: true, data: { preference: saved.data, level: { level: level.level, label: level.label, says: level.says }, said } };
}

/** One project's instruction, under the brand's decision lock. */
async function forProject(ctx: BrandCtx, p: { category: StyleCategory; name: string; value: Preference["value"]; projectId: string }, now: Date): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", "A decision about a brand's editing style is made by a person; no one was named.");
  const lock = await takeDecisionLock(ctx);
  if (!lock.ok) return lock;
  try {
    const all = await listPreferences(ctx);
    if (!all.ok) return all;
    const mine = Array.from(leaves(p.value).keys());
    const theirs = all.data.find((x) => x.status === "active" && x.kind === "temporary" && x.projectId === p.projectId && mine.some((path) => leaves(x.value).has(path)));
    if (theirs) return fail("invalid", REMEMBER_NOTES.projectHas(theirs.name));
    return await createPreference(ctx, {
      category: p.category, name: p.name, value: p.value, kind: "temporary", confidence: "confirmed", source: DECISION_SOURCE.added,
      evidence: [], observations: 0, projectId: p.projectId, confirmedAt: now.toISOString(),
    }, DECISION_SOURCE.added);
  } finally {
    await releaseDecisionLock(ctx, lock.data.token).catch(() => undefined);
  }
}
