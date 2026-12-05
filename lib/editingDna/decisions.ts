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
import { leaves } from "@/lib/editingKnowledge/conflicts";
import { marksInForce } from "./staging";
import { listSetAside, listVideos, markReplaced, putBackPreference, releaseDecisionLock, setAsidePreference, takeDecisionLock, type SetAsideMark } from "./store";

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
/**
 * What staging says back (./staging.ts; Noah, 2026-12-05: "Changes made while preparing an unconfirmed Personal
 * Editing DNA profile must remain staged until the customer confirms the profile").
 */
export const STAGING_NOTES = {
  replaced: (by: string) => `This preference has been replaced by another ("${by}"). Change that one, or remove it and this one is used again.`,
  leaving: "This preference is set to be taken out. Keep it first if you want to change it.",
  notInPlace: "Something SOCIA noticed is not changed in place. Save your own version: it is used once your editing style is confirmed, and SOCIA's stays until then.",
  sociaName: "Something SOCIA noticed keeps the name SOCIA gave it. To make it yours, save it with a value of your own.",
  removeReplacement: (by: string) => `This was replaced by "${by}". Remove that one and this is used again.`,
  keepCollides: (other: string) => `Since this was set aside you have made another preference about the same thing ("${other}"). Remove that one first if you want to keep this one.`,
  bringsBack: (original: string, other: string) => `Removing this would bring back the preference it replaced ("${original}"), which is about the same thing as "${other}". Remove that one first.`,
  sameThing: "This takes the place of another preference, so it stays about the same thing. Add a new preference for anything else.",
  sociaNotNow: "Something SOCIA noticed is not removed now. Take it out, and it stops being used when you confirm your editing style.",
  notLinked: "SOCIA couldn't save the change, so nothing was changed.",
  halfDone: "Only part of the change was saved. Load the page again to see how this preference stands.",
  leftAside: "The change was not saved, and the preference is now set to be taken out, which you did not ask for. Use Keep it to put it back.",
} as const;
const EVIDENCE_SOURCE = "Personal Editing DNA: the brand's own videos";
export const SETTLED = "Replaced by a newer answer in My Editing Style";

const fail = <T>(code: "invalid" | "not_found", error: string): StoreResult<T> => ({ ok: false, code, error });
/** Made in My Editing Style: its source is one of the four sentences this file writes. */
export const madeHere = (source: string): boolean => (Object.values(DECISION_SOURCE) as string[]).includes(source);
/**
 * A preference that stands outside the profile being prepared: it was not made in My Editing Style, so a cut made
 * under the existing behaviour reads it today. Taking it out or changing it on the screen is staged (a mark, or a
 * copy that takes its place), never done to it, unless the customer says in so many words to do it now. One
 * project's instruction is not part of the brand's style and is changed in its project.
 */
export const outsideProfile = (p: Pick<Preference, "source" | "kind">): boolean => !madeHere(p.source) && p.kind !== "temporary";

/**
 * The brand's preferences in use and its marks, read together: `inForce` are the marks that hold (./staging.ts),
 * and `standing` are the preferences no such mark names. A preference that is set aside is on its way out, so no
 * new decision is checked against it; it is checked against what takes its place.
 */
async function standingPreferences(ctx: BrandCtx): Promise<StoreResult<{ all: Preference[]; standing: Preference[]; inForce: SetAsideMark[]; stale: Map<string, SetAsideMark> }>> {
  const [all, marks] = await Promise.all([listPreferences(ctx), listSetAside(ctx)]);
  if (!all.ok) return all;
  if (!marks.ok) return marks;
  const inForce = marksInForce(marks.data, all.data);
  const aside = new Set(inForce.map((m) => m.preferenceId));
  // Marks that hold nothing any more (their replacement was removed): the preference they name stands again.
  const stale = new Map(marks.data.filter((m) => !aside.has(m.preferenceId)).map((m) => [m.preferenceId, m] as const));
  return { ok: true, data: { all: all.data, standing: all.data.filter((p) => !aside.has(p.id)), inForce, stale } };
}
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
async function decidePatternHeld(ctx: BrandCtx, path: string, answer: "confirm" | "reject", now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const rows = await listVideos(ctx);
  if (!rows.ok) return rows;
  const pattern = patternsOf(rows.data).patterns.find((p) => p.path === path);
  if (!pattern) return fail("not_found", DECISION_NOTES.noPattern);
  if (!pattern.usual || !pattern.value) return fail("invalid", DECISION_NOTES.noUsual);
  const category = path.split(".")[0] as StyleCategory;
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const held = { data: stand.data.standing.filter((p) => p.category === category) };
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
async function addPreferenceHeld(ctx: BrandCtx, input: { category: StyleCategory; name: string; value: StyleSpec }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const theirs = collidesWith({ kind: "explicit", value: input.value }, stand.data.standing.filter((p) => p.category === input.category));
  if (theirs) return fail("invalid", DECISION_NOTES.alreadyYours(theirs.name));
  return createPreference(ctx, {
    category: input.category, name: input.name, value: input.value, kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.added,
    evidence: [], observations: 0, confirmedAt: now.toISOString(),
  }, DECISION_SOURCE.added);
}

/**
 * The customer changes a preference's name or value.
 *
 * A preference made in My Editing Style is changed where it is: no cut reads it before the profile is confirmed,
 * and after that changing it is the customer's explicit save, used from the next cut on.
 *   - Setting the value of an answer they gave to a pattern makes it a preference they wrote by hand: it stops
 *     being an answer to that pattern, so a later answer does not replace it.
 *   - A rejection stays a rejection.
 *
 * A preference that stands outside the profile (./outsideProfile: a cut reads it today) is not touched. The change
 * is staged: a copy with the new name or value is made in My Editing Style, and the original is marked as replaced
 * by it (./staging.ts). Before the profile is confirmed a cut still reads the original and not the copy; once it
 * is confirmed a cut reads the copy and not the original; and removing the copy brings the original back.
 *   - Something SOCIA observed or inferred is only ever changed this way, and only by giving it a value: the copy
 *     is the customer's own, and SOCIA's stays as it was. A new name alone is refused for it.
 *   - `applyNow`: the customer said to change their own preference where it is, now. That changes what the next
 *     cut reads whether or not the profile is confirmed, and the screen says so before it is sent.
 *
 * A preference for one project is not changed here. Refused where the new value would contradict or repeat
 * another preference of the customer's own that is still standing.
 */
async function changePreferenceHeld(ctx: BrandCtx, id: string, patch: { name?: string; value?: StyleSpec }, now = new Date(), opts: { applyNow?: boolean } = {}): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  if (patch.name === undefined && patch.value === undefined) return fail("invalid", DECISION_NOTES.nothingToChange);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  if (cur.data.kind === "temporary") return fail("invalid", DECISION_NOTES.oneProject);
  const mine = cur.data.kind === "explicit" || cur.data.kind === "rejected";
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const mark = stand.data.inForce.find((m) => m.preferenceId === id);
  if (mark) return fail("invalid", mark.reason === "replaced" ? STAGING_NOTES.replaced(stand.data.all.find((p) => p.id === mark.replacedBy)?.name ?? "") : STAGING_NOTES.leaving);
  const kind = cur.data.kind === "rejected" ? ("rejected" as const) : ("explicit" as const);
  const value = patch.value ?? cur.data.value;
  const category = (patch.value !== undefined ? categoryOf(patch.value) : null) ?? cur.data.category;
  const others = stand.data.standing.filter((p) => p.category === category);

  if (outsideProfile(cur.data) && !(opts.applyNow && mine)) {
    if (opts.applyNow) return fail("invalid", STAGING_NOTES.notInPlace);
    // A name is not a decision about a value: a new name alone does not make something SOCIA noticed the customer's.
    if (!mine && patch.value === undefined) return fail("invalid", STAGING_NOTES.sociaName);
    // Staged: the original is not touched. Its copy is checked against everything standing but the original itself.
    const theirs = collidesWith({ kind, value, formats: cur.data.formats, platforms: cur.data.platforms }, others, id);
    if (theirs) return fail("invalid", DECISION_NOTES.alreadyYours(theirs.name));
    // No other decision for this brand runs meanwhile (oneAtATime, below). The order of the three writes and the
    // condition on each is a second line behind that, so that a half-finished change, or two that did meet, never
    // leaves two values for one thing for a cut to read:
    //   1. the original is set aside (an insert: a second request for the same preference is refused here);
    //   2. the copy is made;
    //   3. the mark is told which copy took the original's place.
    // If 2 fails the mark is taken back and nothing changed. If 3 fails the copy is removed and then the mark taken
    // back, in that order, so at every moment at most one of the two is in use. A step back that fails too leaves
    // the original set aside, and the answer says the change was only partly saved.
    // A mark left from a copy that has since been removed holds nothing. It is cleared first, and only that very
    // mark: one another request has made since is not cleared with it.
    const old = stand.data.stale.get(id);
    if (old) { const cleared = await putBackPreference(ctx, id, old.replacedBy ? { reason: "replaced", replacedBy: old.replacedBy } : { reason: "removed" }); if (!cleared.ok) return cleared; }
    const locked = await setAsidePreference(ctx, id);
    if (!locked.ok) return locked;
    const unmark = () => putBackPreference(ctx, id, { reason: "removed" }).then((r) => r.ok, () => false);
    // A copy that could not be made, whether the store said so or the call itself failed, takes the mark back with it.
    let copy: Awaited<ReturnType<typeof createPreference>>;
    try {
      copy = await createPreference(ctx, {
        category, name: patch.name ?? cur.data.name, value, kind, confidence: "confirmed", source: DECISION_SOURCE.changed,
        formats: cur.data.formats, platforms: cur.data.platforms, evidence: [], observations: 0, confirmedAt: now.toISOString(),
      }, DECISION_SOURCE.changed);
    } catch (e) {
      await unmark();
      throw e;
    }
    if (!copy.ok) return (await unmark()) ? copy : { ...copy, error: `${copy.error} ${STAGING_NOTES.leftAside}` };
    const made = copy.data;
    const linked = await markReplaced(ctx, id, made.id).then((r) => r.ok, () => false);
    if (linked) return copy;
    const gone = await removePreference(ctx, made.id, "Change not saved in My Editing Style").then((r) => r.ok, () => false);
    return { ok: false, code: "db", error: gone && (await unmark()) ? STAGING_NOTES.notLinked : STAGING_NOTES.halfDone };
  }

  // A copy that took another preference's place keeps speaking to the same thing: otherwise the original would stay
  // set aside for something its replacement no longer says, and a new preference could be made in the gap.
  if (patch.value !== undefined && stand.data.inForce.some((m) => m.replacedBy === id)) {
    const [was, next] = [Array.from(leaves(cur.data.value).keys()).sort(), Array.from(leaves(patch.value).keys()).sort()];
    if (was.length !== next.length || was.some((x, i) => x !== next[i])) return fail("invalid", STAGING_NOTES.sameThing);
  }
  const name = patch.name !== undefined ? { name: patch.name } : {};
  if (patch.value === undefined) {
    return updatePreference(ctx, id, mine ? { ...name, confirmedAt: now.toISOString() } : name, { reason: DECISION_SOURCE.changed, change: "update" });
  }
  const theirs = collidesWith({ kind, value: patch.value, formats: cur.data.formats, platforms: cur.data.platforms }, others, id);
  if (theirs) return fail("invalid", DECISION_NOTES.alreadyYours(theirs.name));
  const wasAnswer = cur.data.source === DECISION_SOURCE.confirmed || cur.data.source === DECISION_SOURCE.rejected;
  return updatePreference(ctx, id, {
    ...name, value: patch.value,
    ...(wasAnswer ? { source: DECISION_SOURCE.changed } : {}),
    confirmedAt: now.toISOString(),
  }, { reason: DECISION_SOURCE.changed, change: "update" });
}

/**
 * The customer adds a range of their own for one of the things SOCIA measures (./ownRange.ts). The value and the
 * name are built here from the measure and the two numbers; a request supplies no style value. Then it is a
 * preference they added by hand like any other: not read by a cut until the profile is confirmed, and refused
 * where they already hold one of their own about the same thing. That refusal says what will work: change theirs,
 * where it is a stated range the screen can change (./ownRange.ts changeableRange), or else remove it.
 */
async function addRangeHeld(ctx: BrandCtx, input: { path: string; min?: unknown; max?: unknown }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const r = rangeValue(input.path, input.min, input.max);
  if (!r.ok) return fail("invalid", r.error);
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const theirs = collidesWith({ kind: "explicit", value: r.value }, stand.data.standing.filter((p) => p.category === r.category));
  if (theirs) return fail("invalid", theirs.kind === "explicit" && changeableRange(theirs) ? DECISION_NOTES.changeYoursInstead(theirs.name) : DECISION_NOTES.removeYoursFirst(theirs.name));
  return addPreferenceHeld(ctx, { category: r.category, name: r.name, value: r.value }, now);
}

/**
 * The customer changes the two numbers of a preference that holds exactly one range at one measure's place
 * (./ownRange.ts changeableRange). What it is about cannot be changed here, only its numbers. Everything
 * changePreference says holds: one made in My Editing Style is changed where it is; one that stands outside the
 * profile (the customer's from somewhere else, or something SOCIA noticed) gets a copy with the new numbers that
 * takes its place when the profile is confirmed, unless the customer says to change their own now.
 */
async function changeRangeHeld(ctx: BrandCtx, id: string, input: { min?: unknown; max?: unknown }, now = new Date(), opts: { applyNow?: boolean } = {}): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  if (cur.data.kind === "temporary") return fail("invalid", DECISION_NOTES.oneProject);
  const held = changeableRange(cur.data);
  if (!held) return fail("invalid", RANGE_NOTES.notRange);
  const r = rangeValue(held.path, input.min, input.max);
  if (!r.ok) return fail("invalid", r.error);
  if (r.range.min === held.min && r.range.max === held.max) return fail("invalid", RANGE_NOTES.unchanged);
  return changePreferenceHeld(ctx, id, { value: r.value }, now, opts);
}

/** What taking a preference out did: removed for good, or set aside (./staging.ts). */
export type TakenOut = { preference: Preference; setAside: boolean };

/**
 * The customer takes a preference out.
 *   - One made in My Editing Style is removed: no cut reads it before the profile is confirmed, and after that
 *     removing it is the customer's explicit act. Its history stays. Whatever it had replaced is used again.
 *   - One that stands outside the profile is not removed. It is marked as set aside: a cut made under the
 *     existing behaviour reads it as before, and a cut governed by the confirmed profile leaves it unread. The mark
 *     can be taken back at any time (keepPreference).
 *   - `applyNow`: the customer said to remove it now. It is removed whether or not the profile is confirmed, which
 *     changes what the next cut reads, and the screen says so before it is sent.
 */
async function resetPreferenceHeld(ctx: BrandCtx, id: string, opts: { applyNow?: boolean } = {}): Promise<StoreResult<TakenOut>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  // One project's instruction is that project's: it is removed there, never from the brand's editing style. A cut
  // for that project reads it today, so removing it here would change that project.
  if (cur.data.kind === "temporary") return fail("invalid", DECISION_NOTES.oneProject);
  const mine = cur.data.kind === "explicit" || cur.data.kind === "rejected";
  if (outsideProfile(cur.data)) {
    // "Now" is the customer's word about their own preference. Something SOCIA noticed is only ever set aside.
    if (opts.applyNow && !mine) return fail("invalid", STAGING_NOTES.sociaNotNow);
    if (!opts.applyNow) {
      const stand = await standingPreferences(ctx);
      if (!stand.ok) return stand;
      const old = stand.data.stale.get(id);
      if (old) { const cleared = await putBackPreference(ctx, id, old.replacedBy ? { reason: "replaced", replacedBy: old.replacedBy } : { reason: "removed" }); if (!cleared.ok) return cleared; }
      const mark = stand.data.inForce.find((m) => m.preferenceId === id);
      // Already set aside: taking it out again changes nothing and says so by answering as before.
      if (mark?.reason === "removed") return { ok: true, data: { preference: cur.data, setAside: true } };
      if (mark) return fail("invalid", STAGING_NOTES.replaced(stand.data.all.find((p) => p.id === mark.replacedBy)?.name ?? ""));
      const marked = await setAsidePreference(ctx, id);
      return marked.ok ? { ok: true, data: { preference: cur.data, setAside: true } } : marked;
    }
  } else {
    // A copy that took another preference's place: removing it brings that one back by itself. Not if it would
    // then stand beside another of the customer's own about the same thing, which a cut would quietly not use.
    const stand = await standingPreferences(ctx);
    if (!stand.ok) return stand;
    const replaced = stand.data.inForce.find((m) => m.replacedBy === id);
    const original = replaced ? stand.data.all.find((p) => p.id === replaced.preferenceId) : undefined;
    if (original && (original.kind === "explicit" || original.kind === "rejected")) {
      const others = stand.data.standing.filter((p) => p.id !== id && p.category === original.category);
      const clash = collidesWith({ kind: original.kind, value: original.value, formats: original.formats, platforms: original.platforms }, others, original.id);
      if (clash) return fail("invalid", STAGING_NOTES.bringsBack(original.name, clash.name));
    }
  }
  const gone = await removePreference(ctx, id, opts.applyNow ? "Removed now in My Editing Style" : "Reset in My Editing Style");
  if (!gone.ok) return gone;
  // A mark for a preference that no longer exists says nothing; it is cleared so it cannot come back with it.
  await putBackPreference(ctx, id);
  return { ok: true, data: { preference: gone.data, setAside: false } };
}

/**
 * The customer keeps a preference they had set aside: the mark is taken back and the preference is as it was.
 *   - One that was replaced is not kept this way, because its replacement would then stand beside it as a second
 *     value for one thing: the replacement is removed instead, and the original is used again by itself.
 *   - Not while another of the customer's own preferences, made since, says something about the same thing that
 *     the two could not both hold (the test every decision uses, ./answers.ts collidesWith): that one is removed
 *     first. Nothing is put back beside something a cut would then quietly not use.
 */
async function keepPreferenceHeld(ctx: BrandCtx, id: string): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const mark = stand.data.inForce.find((m) => m.preferenceId === id);
  if (mark?.reason === "replaced") return fail("invalid", STAGING_NOTES.removeReplacement(stand.data.all.find((p) => p.id === mark.replacedBy)?.name ?? ""));
  if (mark && (cur.data.kind === "explicit" || cur.data.kind === "rejected")) {
    const clash = collidesWith({ kind: cur.data.kind, value: cur.data.value, formats: cur.data.formats, platforms: cur.data.platforms }, stand.data.standing.filter((p) => p.category === cur.data.category), id);
    if (clash) return fail("invalid", STAGING_NOTES.keepCollides(clash.name));
  }
  // Only a plain mark is taken back: one that names a replacement was refused above, and is not taken here either.
  const back = await putBackPreference(ctx, id, { reason: "removed" });
  return back.ok ? { ok: true, data: cur.data } : back;
}

// --- One decision at a time for a brand ---------------------------------------------------------------------------
// Each decision above reads how the brand's preferences and marks stand and then writes on what it read. Run two at
// the same moment and each can write on a reading the other has already changed: the second review of part 13a made
// two copies of one preference that way, and kept a preference while its replacement was being made. So every
// decision the screen can make is one of these, and holds the brand's one lock (./store.ts takeDecisionLock) from
// its first read to its last write. A decision that arrives meanwhile is refused with a sentence and changes
// nothing. The lock is given back whatever happened; one a dead request left is taken over after a short while.

async function oneAtATime<T>(ctx: BrandCtx, decide: () => Promise<StoreResult<T>>): Promise<StoreResult<T>> {
  const lock = await takeDecisionLock(ctx);
  if (!lock.ok) return lock;
  try {
    return await decide();
  } finally {
    await releaseDecisionLock(ctx, lock.data.token).catch(() => undefined);
  }
}

/** The customer confirms or rejects what SOCIA found for one style path (decidePatternHeld). */
export const decidePattern = (ctx: BrandCtx, path: string, answer: "confirm" | "reject", now = new Date()): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => decidePatternHeld(ctx, path, answer, now));
/** The customer adds a preference of their own for the whole brand (addPreferenceHeld). */
export const addPreference = (ctx: BrandCtx, input: { category: StyleCategory; name: string; value: StyleSpec }, now = new Date()): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => addPreferenceHeld(ctx, input, now));
/** The customer changes a preference's name or value (changePreferenceHeld). */
export const changePreference = (ctx: BrandCtx, id: string, patch: { name?: string; value?: StyleSpec }, now = new Date(), opts: { applyNow?: boolean } = {}): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => changePreferenceHeld(ctx, id, patch, now, opts));
/** The customer adds a range of their own for one of the things SOCIA measures (addRangeHeld). */
export const addRange = (ctx: BrandCtx, input: { path: string; min?: unknown; max?: unknown }, now = new Date()): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => addRangeHeld(ctx, input, now));
/** The customer changes the two numbers of a preference that holds one range (changeRangeHeld). */
export const changeRange = (ctx: BrandCtx, id: string, input: { min?: unknown; max?: unknown }, now = new Date(), opts: { applyNow?: boolean } = {}): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => changeRangeHeld(ctx, id, input, now, opts));
/** The customer takes a preference out (resetPreferenceHeld). */
export const resetPreference = (ctx: BrandCtx, id: string, opts: { applyNow?: boolean } = {}): Promise<StoreResult<TakenOut>> => oneAtATime(ctx, () => resetPreferenceHeld(ctx, id, opts));
/** The customer keeps a preference they had set aside (keepPreferenceHeld). */
export const keepPreference = (ctx: BrandCtx, id: string): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => keepPreferenceHeld(ctx, id));
