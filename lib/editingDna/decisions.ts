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
//   - The brand as a whole, or one of the brand's own kinds of video (slice
//     "kinds"; only while EDITING_DNA_KINDS is on, lib/editingKnowledge/kindsFlag.ts). An answer
//     for a kind is an ordinary preference whose `formats` hold that kind's
//     entry (lib/editingKnowledge/kindScope.ts), made only for a kind the
//     brand's rows name at that moment, from that kind's own finding, with the
//     same two sources as any answer (so staging holds it). A request never
//     creates a kind. The kind's name is kept nowhere in the preference (its
//     scope holds the key): nothing a cut keeps or gives the editing model can
//     name it. The three-way choice for a conflict stays for the brand as a
//     whole (its record is kept by path only).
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
import { TOLD_LEAVES, type FoundFrom, type StyleCategory, type StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";
import { ALREADY_YOURS, DECISION_SOURCE, answerFor, answersAt, collidesWith } from "./answers";
import { RANGE_NOTES, changeableRange, rangeIn, rangeValue } from "./ownRange";
import { patternsByKind, whoseWord } from "./kindPatterns";
import { KINDS_OFF, kindsOn } from "@/lib/editingKnowledge/kindsFlag";
import { patternsOf } from "./patterns";
import { isSeenPath, seenChoice, type SeenFinding } from "./seenFindings";
import { brandSeenByKind, brandSeenFindings } from "./seenFindingsLoad";
import { hasKindScope, isKindKey, kindKey, kindScope } from "@/lib/editingKnowledge/kindScope";
import type { createServiceClient } from "@/lib/supabase/service";
import { leaves } from "@/lib/editingKnowledge/conflicts";
import { marksInForce } from "./staging";
import { clearKept, clearKeptFor, listSetAside, listVideos, markReplaced, putBackPreference, recordKept, releaseDecisionLock, repointReplaced, setAsidePreference, takeDecisionLock, type SetAsideMark } from "./store";

export { DECISION_SOURCE };
export const DECISION_NOTES = {
  noPerson: "A decision about a brand's editing style is made by a person; no one was named.",
  noPattern: "There is no pattern for that in this brand's videos right now.",
  noUsual: "This brand's videos do not agree on that, so there is nothing to confirm or reject.",
  oneProject: "This preference belongs to one project and is changed there.",
  /**
   * A place that holds what was SEEN in the brand's videos is written by answering what SOCIA found there, with the
   * value worked out from the looks on record. A value typed or sent for it was not seen by anyone, and would be
   * shown as if it had been.
   */
  seenByAnswer: "What was seen or heard in this brand's videos is saved by answering it under What SOCIA found, not written by hand.",
  /** A finding from what a look saw none of whose parts can be kept: there is nothing to say yes or no to. (Its videos may well agree on a part; `noUsual` would say they do not.) */
  seenNothingKept: "Nothing of this can be kept as a usual look right now, so there is nothing to confirm or reject.",
  /** The same for a finding from what was heard, which is not a look. */
  toldNothingKept: "Nothing of this can be kept as usual right now, so there is nothing to confirm or reject.",
  /** What was heard is counted for the brand as a whole only in this step (docs/editing-knowledge/PERSONAL-DNA.md, "Heard in a brand's videos"). */
  toldBrandOnly: "What was heard in this brand's videos is answered for the brand as a whole, not for one kind of video.",
  /** What was seen in the brand's videos is kept where no browser session can read it; without the server's own reader there is nothing to answer from. */
  seenNotRead: "SOCIA couldn't read what was seen or heard in this brand's videos just now, so nothing was changed.",
  /** Parts are chosen only of a finding from what a look saw; a measured finding is one value. */
  partsOnlySeen: "Only what was seen in this brand's videos can be answered part by part.",
  /** "Not my style" is said of the whole finding, never of some of its parts. */
  noIsWhole: "Saying it is not your style is about the whole finding, not some of its parts.",
  nothingToChange: "Say what to change: the name, the value, or both.",
  /** A kind named in a request that the brand's rows do not name now. A kind is never created by an answer. */
  noKind: "There is no kind of video by that name in this brand's videos right now.",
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
/**
 * What the three-way choice says back (Noah, 2026-12-05: "When SOCIA discovers a preference that conflicts with an
 * existing customer preference, allow the customer to resolve the conflict directly").
 */
export const CONFLICT_NOTES = {
  none: "Nothing of your own stands in the way of this any more. Load the page again.",
  moved: "Your preferences have changed since this was shown. Load the page again and choose again.",
  foundMoved: "What SOCIA found here has changed since this was shown. Load the page again and choose again.",
  /** The three-way choice is about two numbers a person was shown. What was seen has none, so it is answered with yes or no only. */
  seenNoChoice: "This is answered with yes or no.",
} as const;
export const REPLACED_BY_FOUND = "Replaced by what SOCIA found, in My Editing Style";
export const REPLACED_BY_OWN = "Replaced by your own numbers, in My Editing Style";
const EVIDENCE_SOURCE = "Personal Editing DNA: the brand's own videos";
/** Where an answer about what was SEEN says its evidence came from: a model's reading of still frames, which is not a measurement. */
export const SEEN_EVIDENCE_SOURCE = "Personal Editing DNA: a look at still frames of the brand's own videos";
/**
 * Where an answer about what was HEARD says its evidence came from, by what the finding was found in (style.ts
 * TOLD_LEAVES `from`): counted from the transcripts and a model's reading of them; for the openings and the calls to
 * action, also what a look saw in still frames, which is said only there. Kept as "inferred": none of it is a measurement.
 */
export const HEARD_EVIDENCE_SOURCE: Record<Exclude<FoundFrom, "look">, string> = {
  transcript: "Personal Editing DNA: the transcripts of the brand's own videos and a model's reading of them",
  both: "Personal Editing DNA: the transcripts of the brand's own videos, a model's reading of them and a look at still frames",
};

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;
/**
 * What a decision needs of a finding, whichever kind it is: one SOCIA measured from the files (./patterns.ts) or one
 * from what a look saw (./seenFindings.ts). `count`: how many videos stood behind it. `basis`: what kind of evidence
 * it is, kept with the answer.
 */
type Finding = {
  path: string; what: string; says: string; value: StyleSpec; count: number; basis: "measured" | "seen";
  /** For a finding from what was seen or heard: what it was found in (style.ts FOUND_LEAVES), which picks its evidence's source. */
  from?: FoundFrom;
  /** For one kind of video: its key, and on whose word its videos are in it (null where the customer put every one there). Never its name. */
  kind?: { key: string; whose: string | null };
};
/** Where an answer for one kind of video says on whose word the kind's videos are in it. No kind's name is kept in it. */
export const KIND_EVIDENCE_SOURCE = "Personal Editing DNA: the brand's own kinds of video";
/** Said in that evidence where the customer put every video of the kind there. */
export const KIND_ALL_YOURS = "You put every video of this kind there.";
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
/**
 * What SOCIA finds for one style path right now, worked out from the rows as they stand, where it can be answered.
 * A place that holds what was seen or heard (lib/editingKnowledge/style.ts FOUND_LEAVES, ./seenFindings.ts isSeenPath)
 * is answered from what is on record for the brand's files, read with the server's own reader (`svc`); every other
 * path from what the files measure. What was heard is for the brand as a whole and whole only.
 */
async function findingAt(ctx: BrandCtx, path: string, svc?: Svc | null, parts?: readonly string[], key?: string): Promise<StoreResult<Finding>> {
  if (isSeenPath(path)) {
    const told = Object.hasOwn(TOLD_LEAVES, path);
    // What was heard is counted for the brand as a whole only, and is answered whole (seenChoice says so too).
    if (told && key !== undefined) return fail("invalid", DECISION_NOTES.toldBrandOnly);
    if (told && parts) return fail("invalid", DECISION_NOTES.partsOnlySeen);
    if (!svc) return { ok: false, code: "db", error: DECISION_NOTES.seenNotRead };
    // For a kind: its own findings, counted from the same one reading as the brand's (./seenFindingsLoad.ts).
    let f: SeenFinding | undefined;
    let kind: Finding["kind"];
    if (key !== undefined) {
      const seen = await brandSeenByKind(ctx, svc, undefined, { heard: "optional" });
      if (!seen.ok) return seen;
      const k = seen.data.kinds.find((x) => x.key === key);
      if (!k) return fail("not_found", DECISION_NOTES.noKind);
      f = k.findings.find((x) => x.path === path);
      kind = { key, whose: k.whose };
    } else {
      // An answer to a look's finding does not need what was heard; an answer to a heard finding does.
      const seen = await brandSeenFindings(ctx, svc, undefined, told ? {} : { heard: "optional" });
      if (!seen.ok) return seen;
      f = seen.data.findings.find((x) => x.path === path);
    }
    if (!f) return fail("not_found", DECISION_NOTES.noPattern);
    if (!f.usual || !f.value) return fail("invalid", told ? DECISION_NOTES.toldNothingKept : DECISION_NOTES.seenNothingKept);
    if (!parts) return { ok: true, data: { path, what: f.what, says: f.says, value: f.value, count: f.count, basis: "seen", from: f.from, ...(kind ? { kind } : {}) } };
    // Some of the parts: chosen from the finding as it stands now, by the request's property keys only. The value,
    // the count and the line are worked out here, never taken from the request.
    const chosen = seenChoice(f, parts);
    if (!chosen.ok) return fail("invalid", chosen.error);
    return { ok: true, data: { path, what: f.what, says: chosen.says, value: chosen.value, count: chosen.count, basis: "seen", from: f.from, ...(kind ? { kind } : {}) } };
  }
  if (parts) return fail("invalid", DECISION_NOTES.partsOnlySeen);
  const rows = await listVideos(ctx);
  if (!rows.ok) return rows;
  if (key !== undefined) {
    // A kind's own measured pattern, from the same rows (./kindPatterns.ts): only a kind the rows name now.
    const k = patternsByKind(rows.data).kinds.find((x) => x.key === key);
    if (!k) return fail("not_found", DECISION_NOTES.noKind);
    const pattern = k.patterns.find((p) => p.path === path);
    if (!pattern) return fail("not_found", DECISION_NOTES.noPattern);
    if (!pattern.usual || !pattern.value) return fail("invalid", DECISION_NOTES.noUsual);
    return { ok: true, data: { path, what: pattern.what, says: pattern.says, value: pattern.value, count: pattern.of, basis: "measured", kind: { key, whose: whoseWord(k.byCustomer, k.videos) } } };
  }
  const pattern = patternsOf(rows.data).patterns.find((p) => p.path === path);
  if (!pattern) return fail("not_found", DECISION_NOTES.noPattern);
  if (!pattern.usual || !pattern.value) return fail("invalid", DECISION_NOTES.noUsual);
  return { ok: true, data: { path, what: pattern.what, says: pattern.says, value: pattern.value, count: pattern.of, basis: "measured" } };
}
/** The preference an answer to a finding makes: its value and count are the finding's own, never the request's. Exported for its tests. */
export function answerOf(pattern: Finding, answer: "confirm" | "reject", now: Date) {
  const at = now.toISOString();
  const seen = pattern.basis === "seen";
  // What a look saw, or what was heard: each says what it was found in, and neither is a measurement.
  const source = !seen ? EVIDENCE_SOURCE : pattern.from && pattern.from !== "look" ? HEARD_EVIDENCE_SOURCE[pattern.from] : SEEN_EVIDENCE_SOURCE;
  return {
    name: sentence(pattern.what).slice(0, 120),
    value: pattern.value,
    kind: answer === "confirm" ? ("explicit" as const) : ("rejected" as const),
    confidence: "confirmed" as const,
    source: answer === "confirm" ? DECISION_SOURCE.confirmed : DECISION_SOURCE.rejected,
    // What a look saw is a model's reading of stills, so it is never kept as a measurement.
    evidence: [
      { kind: seen ? ("inferred" as const) : ("measured" as const), source, note: `${pattern.says} That was the count when this was ${answer === "confirm" ? "confirmed" : "rejected"}.`.slice(0, 500), observedAt: at },
      // For one kind of video: on whose word its videos are in it, kept with the answer. Never the kind's name, which
      // must not reach anything a cut keeps or gives the editing model (the scope holds its key).
      ...(pattern.kind ? [{ kind: "inferred" as const, source: KIND_EVIDENCE_SOURCE, note: pattern.kind.whose ?? KIND_ALL_YOURS, observedAt: at }] : []),
    ],
    // For one kind of video: exactly that kind's entry.
    ...(pattern.kind ? { formats: [kindScope(pattern.kind.key)] as Preference["formats"] } : {}),
    observations: pattern.count,
    confirmedAt: at,
  };
}

async function decidePatternHeld(ctx: BrandCtx, path: string, answer: "confirm" | "reject", now = new Date(), svc?: Svc | null, opts: DecideOpts = {}): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  // A "no" is always to the whole finding.
  if (opts.parts && answer !== "confirm") return fail("invalid", DECISION_NOTES.noIsWhole);
  // For one kind of video: the key is worked out here from what was sent, and the kind must be one the rows name now.
  const key = opts.kind === undefined ? undefined : kindKey(opts.kind);
  if (key !== undefined && !isKindKey(key)) return fail("not_found", DECISION_NOTES.noKind);
  const scope = key ?? null;
  const found = await findingAt(ctx, path, svc, opts.parts, key);
  if (!found.ok) return found;
  const pattern = found.data;
  const category = path.split(".")[0] as StyleCategory;
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const held = { data: stand.data.standing.filter((p) => p.category === category) };
  const decided = answerOf(pattern, answer, now);
  // An earlier answer for the same scope only: the brand's for the brand, this kind's for this kind.
  const earlier = answersAt(path, held.data, scope);
  const before = answerFor(path, held.data, scope);
  // Anything of the customer's own that is not an earlier answer to this pattern stays as it is. Judged with the
  // answer's scope (answerOf: the kind's entry), so a brand-wide value of theirs does not refuse a kind's own.
  const theirs = collidesWith(decided, held.data.filter((p) => !earlier.includes(p)));
  if (theirs) return fail("invalid", answer === "confirm" ? DECISION_NOTES.yoursBlocksYes(theirs.name) : DECISION_NOTES.alreadyYours(theirs.name));
  const saved = before
    ? await updatePreference(ctx, before.id, decided, { reason: decided.source, change: "update" })
    : await createPreference(ctx, { category, ...decided }, decided.source);
  // The database has not been given the check that lets a kind entry in (supabase/editing-dna-kinds.sql): nothing was written.
  if (!saved.ok) return key !== undefined && refusedKind(saved.error) ? fail("invalid", KINDS_OFF) : saved;
  return settle(ctx, path, category, saved.data, scope);
}
/** The database refused a kind entry: the check on formats that supabase/editing-dna-kinds.sql replaces. */
const refusedKind = (error: string): boolean => /editing_preferences_formats_check/.test(error);

/**
 * One answer to one pattern. Two answers that arrive together can each be kept as a row; whichever was written last
 * stays and the others are no longer used (their history stays). Run after every answer, so a brand that ends up with
 * two is back to one at the next answer at the latest.
 */
async function settle(ctx: BrandCtx, path: string, category: StyleCategory, written: Preference, scope: string | null = null): Promise<StoreResult<Preference>> {
  const held = await listPreferences(ctx, { category });
  if (!held.ok) return { ok: true, data: written };
  // One answer for one scope: the brand's answers are settled among themselves, and each kind's among its own.
  const mine = answersAt(path, held.data, scope);
  if (mine.length < 2) return { ok: true, data: written };
  const keep = answerFor(path, held.data, scope)!;
  for (const p of mine) {
    if (p.id === keep.id) continue;
    // An earlier answer may itself stand in the place of a preference a cut reads (the customer chose "Use
    // discovered style" once before). That original stays set aside behind the answer that is kept: without this
    // its mark would name a removed preference, hold nothing, and the original would come back beside the new answer.
    // If the mark cannot be moved, the earlier answer is left where it is (so the mark still holds) and the two
    // answers are settled at the next answer, as two that arrived together are.
    const moved = await repointReplaced(ctx, p.id, keep.id);
    if (!moved.ok) continue;
    await removePreference(ctx, p.id, SETTLED);
  }
  return { ok: true, data: keep };
}

/**
 * Puts a new preference in the place of one the brand already has, without ever leaving both for a cut to read.
 * `make` writes the new one. What happens to the old one follows the staging rule (./staging.ts):
 *   - one that stands outside the profile (a cut reads it today) is not touched. It is marked as replaced by the
 *     new one: a cut under the existing behaviour still reads it and not the new one; a cut under the confirmed
 *     profile reads the new one and not it; and removing the new one brings it back by itself.
 *   - one made in My Editing Style is read by no cut before the profile is confirmed, so it is removed, with its
 *     history kept (`removedFor` is the reason written there).
 *
 * No other decision for this brand runs meanwhile (oneAtATime, below): that lock is what keeps two decisions from
 * meeting. The order of the writes and the condition on each is a second line behind it, and it covers less: a
 * half-finished step, and two requests about THIS SAME preference, never leave two values for one thing in use.
 * It does not cover a different decision that meets this one with the lock away (a range added for the same thing
 * between steps 1 and 2 sees nothing in its way and is made): only the lock stops that.
 *   1. the old one is set aside (an insert: a second request for the same preference is refused here);
 *   2. the new one is made;
 *   3. the mark is told which preference took the old one's place, or the old one is removed and its mark cleared.
 * If 2 fails the mark is taken back and nothing changed. If 3 fails for a preference outside the profile, the new
 * one is removed and then the mark taken back, in that order; a step back that fails too leaves the old one set
 * aside, and the answer says the change was only partly saved. A mark left from an earlier replacement that has
 * since been removed holds nothing; it is cleared first, and only that very mark.
 */
async function inPlaceOf(ctx: BrandCtx, old: Preference, stale: SetAsideMark | undefined, make: () => Promise<StoreResult<Preference>>, removedFor = "Replaced in My Editing Style"): Promise<StoreResult<Preference>> {
  if (stale) { const cleared = await putBackPreference(ctx, old.id, stale.replacedBy ? { reason: "replaced", replacedBy: stale.replacedBy } : { reason: "removed" }); if (!cleared.ok) return cleared; }
  const locked = await setAsidePreference(ctx, old.id);
  if (!locked.ok) return locked;
  const unmark = () => putBackPreference(ctx, old.id, { reason: "removed" }).then((r) => r.ok, () => false);
  // A new one that could not be made, whether the store said so or the call itself failed, takes the mark back with it.
  let made: StoreResult<Preference>;
  try {
    made = await make();
  } catch (e) {
    await unmark();
    throw e;
  }
  if (!made.ok) return (await unmark()) ? made : { ...made, error: `${made.error} ${STAGING_NOTES.leftAside}` };
  const next = made.data;
  if (outsideProfile(old)) {
    const linked = await markReplaced(ctx, old.id, next.id).then((r) => r.ok, () => false);
    if (linked) return made;
    const gone = await removePreference(ctx, next.id, "Change not saved in My Editing Style").then((r) => r.ok, () => false);
    return { ok: false, code: "db", error: gone && (await unmark()) ? STAGING_NOTES.notLinked : STAGING_NOTES.halfDone };
  }
  // Made in My Editing Style. Where it had itself taken the place of a preference a cut reads (a copy made by a
  // change of numbers), that original must not come back beside the new one when the copy goes: its mark is told
  // the new one stands in its place now. If that cannot be written, nothing is changed.
  const handed = await repointReplaced(ctx, old.id, next.id).then((r) => r.ok, () => false);
  if (!handed) {
    const undone = await removePreference(ctx, next.id, "Change not saved in My Editing Style").then((r) => r.ok, () => false);
    return { ok: false, code: "db", error: undone && (await unmark()) ? STAGING_NOTES.notLinked : STAGING_NOTES.halfDone };
  }
  // Then it is removed, and the mark that held it aside meanwhile goes with it. If it cannot be removed it stays
  // set aside in the new one's favour, which no cut reads differently: the new one is in its place.
  // A second request that read the brand before this one finished cannot set the removed preference aside again and
  // make another in its place: the database makes no mark for a preference that is no longer in use
  // (supabase/editing-dna-staging.sql; ./store.ts SET_ASIDE_GONE).
  const gone = await removePreference(ctx, old.id, removedFor).then((r) => r.ok, () => false);
  if (gone) await putBackPreference(ctx, old.id).catch(() => undefined);
  else await markReplaced(ctx, old.id, next.id).catch(() => undefined);
  return made;
}

/**
 * The customer adds a preference of their own for the whole brand. The value is checked by the style schema and must
 * speak to its category only. Refused where the customer already holds a preference of their own that it would
 * contradict or repeat: they change that one instead.
 */
async function addPreferenceHeld(ctx: BrandCtx, input: { category: StyleCategory; name: string; value: StyleSpec }, now = new Date()): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  if (Array.from(leaves(input.value).keys()).some(isSeenPath)) return fail("invalid", DECISION_NOTES.seenByAnswer);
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
  // A new value at a place for what was seen would be a value nobody saw (an answer's name can still be changed).
  if (patch.value !== undefined && Array.from(leaves(patch.value).keys()).some(isSeenPath)) return fail("invalid", DECISION_NOTES.seenByAnswer);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  if (cur.data.status !== "active") return fail("not_found", "That preference is not part of this brand.");
  if (cur.data.kind === "temporary") return fail("invalid", DECISION_NOTES.oneProject);
  const mine = cur.data.kind === "explicit" || cur.data.kind === "rejected";
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const mark = stand.data.inForce.find((m) => m.preferenceId === id);
  if (mark) return fail("invalid", mark.reason === "replaced" ? STAGING_NOTES.replaced(stand.data.all.find((p) => p.id === mark.replacedBy)?.name ?? "") : STAGING_NOTES.leaving);
  // A preference for one kind of video keeps its numbers while answers for a kind are not switched on (lib/editingKnowledge/kindsFlag.ts).
  if (patch.value !== undefined && hasKindScope(cur.data.formats) && !kindsOn()) return fail("invalid", KINDS_OFF);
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
    return inPlaceOf(ctx, cur.data, stand.data.stale.get(id), () => createPreference(ctx, {
      category, name: patch.name ?? cur.data.name, value, kind, confidence: "confirmed", source: DECISION_SOURCE.changed,
      formats: cur.data.formats, platforms: cur.data.platforms, evidence: [], observations: 0, confirmedAt: now.toISOString(),
    }, DECISION_SOURCE.changed));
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
  // The same for a finding settled by keeping it (part 13b): there is nothing left that was kept.
  await clearKeptFor(ctx, id).catch(() => undefined);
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

// --- A finding that conflicts with the customer's own preference: keep mine, use discovered, customize ------------
// Noah, 2026-12-05: "When SOCIA discovers a preference that conflicts with an existing customer preference, allow
// the customer to resolve the conflict directly. Show the existing preference and the discovered preference.
// Provide three options: Keep my preference. Use discovered style. Customize. The customer should not need to
// manually delete an existing preference before accepting a new one. Require explicit approval before replacing a
// customer-confirmed preference. Preserve preference history and use the existing resolver."
//
// "Conflicts" is the test every decision already uses (./answers.ts collidesWith, which is what Phase 2's resolver
// would do with the two on a cut): saying the finding is the customer's style would be refused for a preference of
// their own. Each of the three names that preference by its id, and is refused if it is no longer the one in the
// way: an approval is for the preference the customer was shown, not for whichever stands there now.

/**
 * What the customer was looking at when they chose: the finding's two numbers (null where it is not a range) and
 * the version of the preference of theirs that stood in the way. The screen sends it with each of the three
 * choices, and the route requires it.
 */
export type Shown = { found: { min: number; max: number } | null; version: number };

/**
 * The finding and the customer's own preference that stands in its way, read together for one of the three choices.
 * With `shown`, the choice is refused unless both are still what was shown: the same preference at the same
 * version, and the same numbers found. An approval is for what the customer saw, not for what stands there now.
 * (A caller that passes no `shown` is not passing on anybody's approval of something shown; the route always does.)
 */
async function conflictAt(ctx: BrandCtx, path: string, preferenceId: string, shown?: Shown) {
  // The choice is an approval of two numbers that were shown (`shown.found`). What was seen has no numbers to hold an
  // approval to, so none of the three choices is taken for it.
  if (isSeenPath(path)) return fail<never>("invalid", CONFLICT_NOTES.seenNoChoice);
  const found = await findingAt(ctx, path);
  if (!found.ok) return found;
  const stand = await standingPreferences(ctx);
  if (!stand.ok) return stand;
  const category = path.split(".")[0] as StyleCategory;
  const held = stand.data.standing.filter((p) => p.category === category);
  const earlier = answersAt(path, held);
  // Every preference of theirs in the way, not only the first met: the one named must be one of them.
  const inWay = held.filter((p) => !earlier.includes(p) && collidesWith({ kind: "explicit", value: found.data.value }, [p]));
  if (!inWay.length) return fail<never>("invalid", CONFLICT_NOTES.none);
  const theirs = inWay.find((p) => p.id === preferenceId);
  if (!theirs) return fail<never>("invalid", CONFLICT_NOTES.moved);
  if (shown) {
    if (theirs.version !== shown.version) return fail<never>("invalid", CONFLICT_NOTES.moved);
    const now = rangeIn(found.data.value);
    const sameFound = shown.found === null ? now === null : now !== null && now.min === shown.found.min && now.max === shown.found.max;
    if (!sameFound) return fail<never>("invalid", CONFLICT_NOTES.foundMoved);
  }
  return { ok: true as const, data: { pattern: found.data, theirs, held, earlier, category, stale: stand.data.stale.get(theirs.id) } };
}

/**
 * Keep my preference: nothing about the brand's preferences changes. What is written is that the customer chose
 * this, for this finding as it stands now, so the screen stops asking; if the finding later changes, it asks again.
 */
async function keepMineHeld(ctx: BrandCtx, path: string, preferenceId: string, shown?: Shown): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const c = await conflictAt(ctx, path, preferenceId, shown);
  if (!c.ok) return c;
  const kept = await recordKept(ctx, { path, preferenceId, found: c.data.pattern.value, how: "kept" });
  return kept.ok ? { ok: true, data: c.data.theirs } : kept;
}

/**
 * Use discovered style: what SOCIA found becomes the customer's answer, and it takes the place of the preference
 * of theirs that stood in the way (inPlaceOf: staged, where a cut reads theirs today; removed with its history,
 * where it was made on the screen). The customer approved replacing that very preference: the request names it.
 * Refused where another preference of theirs would still contradict the answer; that one is named.
 */
async function adoptDiscoveredHeld(ctx: BrandCtx, path: string, replacing: string, now = new Date(), shown?: Shown): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  const c = await conflictAt(ctx, path, replacing, shown);
  if (!c.ok) return c;
  const { pattern, theirs, held, earlier, category, stale } = c.data;
  const decided = answerOf(pattern, "confirm", now);
  const other = collidesWith(decided, held.filter((p) => !earlier.includes(p)), theirs.id);
  if (other) return fail("invalid", DECISION_NOTES.alreadyYours(other.name));
  const made = await inPlaceOf(ctx, theirs, stale, () => createPreference(ctx, { category, ...decided }, decided.source), REPLACED_BY_FOUND);
  if (!made.ok) return made;
  // The choice made for this finding before, if any, is over: it is answered now.
  await clearKept(ctx, path);
  // An earlier answer to the same finding (a "no" to a value it had before, say) gives way to this one.
  return settle(ctx, path, category, made.data);
}

/**
 * Customize: the customer sets their own two numbers for the thing the finding is about, and that range takes the
 * place of the preference of theirs that stood in the way (inPlaceOf). It is a preference they wrote by hand, not
 * an answer to the finding. The choice is recorded so the screen stops asking while the finding stays as it is.
 */
async function customizeOverHeld(ctx: BrandCtx, path: string, replacing: string, input: { min?: unknown; max?: unknown }, now = new Date(), shown?: Shown): Promise<StoreResult<Preference>> {
  if (!ctx.viewerId) return fail("invalid", DECISION_NOTES.noPerson);
  // Said before the numbers are checked: what was seen has no numbers, and the reason given should be that one.
  if (isSeenPath(path)) return fail("invalid", CONFLICT_NOTES.seenNoChoice);
  const r = rangeValue(path, input.min, input.max);
  if (!r.ok) return fail("invalid", r.error);
  const c = await conflictAt(ctx, path, replacing, shown);
  if (!c.ok) return c;
  const { pattern, theirs, held, stale } = c.data;
  const other = collidesWith({ kind: "explicit", value: r.value }, held, theirs.id);
  if (other) return fail("invalid", DECISION_NOTES.alreadyYours(other.name));
  const made = await inPlaceOf(ctx, theirs, stale, () => createPreference(ctx, {
    category: r.category, name: r.name, value: r.value, kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.changed,
    evidence: [], observations: 0, confirmedAt: now.toISOString(),
  }, DECISION_SOURCE.changed), REPLACED_BY_OWN);
  if (!made.ok) return made;
  // Best effort: if this cannot be written the range still stands, and the screen asks about the finding once more.
  await recordKept(ctx, { path, preferenceId: made.data.id, found: pattern.value, how: "customized" });
  return made;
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

/**
 * What else an answer can say. `parts`: for a finding from what a look saw, and "confirm" only, which of its kept
 * parts are the customer's style, by their property keys (./seenFindings.ts seenChoice). Absent: all of them.
 * `kind`: the answer is for that one of the brand's own kinds of video, named as the request named it (the key is
 * worked out here); only while EDITING_DNA_KINDS is on (lib/editingKnowledge/kindsFlag.ts), and only for a kind the rows name now.
 */
export type DecideOpts = { parts?: readonly string[]; kind?: string };
/** The customer confirms or rejects what SOCIA found for one style path (decidePatternHeld). */
/** `svc`: the server's own reader, needed only to answer what was seen in the brand's videos (./seenFindingsLoad.ts). */
export const decidePattern = (ctx: BrandCtx, path: string, answer: "confirm" | "reject", now = new Date(), svc?: Svc | null, opts: DecideOpts = {}): Promise<StoreResult<Preference>> =>
  // With answers for a kind switched off, nothing is read, locked or written for one (the setting is read now).
  opts.kind !== undefined && !kindsOn() ? Promise.resolve(fail("invalid", KINDS_OFF)) : oneAtATime(ctx, () => decidePatternHeld(ctx, path, answer, now, svc, opts));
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
/** Keep my preference, where a finding conflicts with it (keepMineHeld). */
export const keepMine = (ctx: BrandCtx, path: string, preferenceId: string, shown?: Shown): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => keepMineHeld(ctx, path, preferenceId, shown));
/** Use discovered style in the place of the customer's own preference, which the request names (adoptDiscoveredHeld). */
export const adoptDiscovered = (ctx: BrandCtx, path: string, replacing: string, now = new Date(), shown?: Shown): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => adoptDiscoveredHeld(ctx, path, replacing, now, shown));
/** Customize: the customer's own numbers in the place of their preference, which the request names (customizeOverHeld). */
export const customizeOver = (ctx: BrandCtx, path: string, replacing: string, input: { min?: unknown; max?: unknown }, now = new Date(), shown?: Shown): Promise<StoreResult<Preference>> => oneAtATime(ctx, () => customizeOverHeld(ctx, path, replacing, input, now, shown));
