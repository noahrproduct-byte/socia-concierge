// The customer's answer to a pattern, found among the brand's preferences.
// Pure.
//
// A pattern is not stored (./patterns.ts), so "the customer confirmed this" or
// "the customer said no to this" is not a mark on it. It is a preference that
// was MADE by answering that pattern: its source says so (DECISION_SOURCE
// confirmed or rejected), it is the customer's own, active, for the whole
// brand (no format, no platform, no single project), and it speaks to exactly
// the style path the pattern is about and to nothing else.
//
// A preference the customer added by hand, or whose value they changed by
// hand, is theirs and is NOT an answer to a pattern, whatever path it speaks
// to. So answering a pattern never replaces it, and it is never shown as "you
// confirmed what SOCIA found".
//
// For one of the brand's own kinds of video (slice "kinds"), an answer is the
// same with one difference: its `formats` hold exactly that kind's entry
// (lib/editingKnowledge/kindScope.ts). Every function below that finds answers
// takes the kind's key as `scope`; with none (the default) it finds the
// brand-wide answer only, as it always did, so a kind's answer is never taken for
// the brand's, nor one kind's for another's.
//
// An answer was given about the value the pattern had then. A brand's videos
// change, so the answer and the pattern as it stands now can differ: the view
// says whether they still match (answerTo) and never shows an old answer as
// an answer to a new value.

import { hasRejected, leaves, same } from "@/lib/editingKnowledge/conflicts";
import { KIND_PREFIX } from "@/lib/editingKnowledge/kindScope";
import { FOUND_LEAVES, MEASURED_LEAVES, type StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";

/**
 * Where a preference made in My Editing Style says it came from: one of four fixed sentences, written by
 * ./decisions.ts and by nothing else. A cut made before the customer has confirmed the profile leaves the
 * preferences that carry one of them unread (./cutAuthority.ts HELD_UNTIL_CONFIRMED).
 */
export const DECISION_SOURCE = {
  confirmed: "Confirmed in My Editing Style",
  rejected: "Rejected in My Editing Style",
  added: "Added in My Editing Style",
  changed: "Changed in My Editing Style",
} as const;
/** How the sentence that names the customer's own colliding preference begins (./decisions.ts DECISION_NOTES.alreadyYours). */
export const ALREADY_YOURS = "You already have a preference of your own about this";
const ANSWER_SOURCES: readonly string[] = [DECISION_SOURCE.confirmed, DECISION_SOURCE.rejected];

export type PatternAnswer = {
  preferenceId: string;
  standing: "stated" | "rejected";
  /** The answer is about the value the pattern has now. False: it was given when the pattern's value was different. */
  matches: boolean;
  /**
   * For a finding from what a look saw: the parts a "that is my style" holds, as the finding's property keys in the
   * finding's order, where it matches and holds only some of the parts the finding keeps (./seenFindings.ts
   * seenChoice). Absent for an answer to all of them, for a "no" (always to the whole finding) and for every other
   * finding.
   */
  parts?: string[];
};

type Row = Pick<Preference, "id" | "kind" | "status" | "value" | "formats" | "platforms" | "projectId" | "updatedAt" | "source">;

/** The customer's own preference for the whole brand: stated or rejected by them, active, for no one format, platform or project. */
export function ownBrandWide(p: Omit<Row, "source" | "id" | "updatedAt" | "value">): boolean {
  return p.status === "active" && (p.kind === "explicit" || p.kind === "rejected") && !p.formats.length && !p.platforms.length && p.projectId == null;
}

/**
 * The customer's own preference for exactly this scope: stated or rejected by them, active, for no platform and no
 * project, and for the whole brand (`scope` null) or for exactly one kind of video, the one whose key is `scope`.
 */
export function ownFor(p: Omit<Row, "source" | "id" | "updatedAt" | "value">, scope: string | null = null): boolean {
  if (scope === null) return ownBrandWide(p);
  return p.status === "active" && (p.kind === "explicit" || p.kind === "rejected") && p.formats.length === 1 && p.formats[0] === `${KIND_PREFIX}${scope}` && !p.platforms.length && p.projectId == null;
}

/** Whether this preference is an answer the customer gave to the pattern at exactly this path, for the whole brand or (`scope`, a kind's key) for that kind. */
export function answers(p: Row, path: string, scope: string | null = null): boolean {
  if (!ownFor(p, scope) || !ANSWER_SOURCES.includes(p.source)) return false;
  const paths = Array.from(leaves(p.value).keys());
  return paths.length === 1 && paths[0] === path;
}

const newest = <T extends Row>(rows: T[]): T => rows.reduce((a, b) => (b.updatedAt > a.updatedAt || (b.updatedAt === a.updatedAt && b.id > a.id) ? b : a));

/** Every answer the customer has given to the pattern at this path. More than one only when two answers arrived together. */
export const answersAt = <T extends Row>(path: string, preferences: T[], scope: string | null = null): T[] => preferences.filter((p) => answers(p, path, scope));

/** The answer a new answer replaces: the one changed last. */
export function answerFor<T extends Row>(path: string, preferences: T[], scope: string | null = null): T | null {
  const mine = answersAt(path, preferences, scope);
  return mine.length ? newest(mine) : null;
}

/**
 * The customer's answer to this pattern as it stands now, for the view. Where a brand holds both a stated and a
 * rejected answer for the pattern's present value (two answers that arrived together), the rejection is the one
 * shown: it is the one a cut obeys (lib/editingKnowledge/conflicts.ts).
 *
 * `stillGives`: where a "that is my style" can hold some of a finding's parts (a finding from what a look saw), whether
 * a stated answer's value is still what its parts give, chosen again from the finding as it stands
 * (./seenFindings.ts seenStillGives). Without it, and for a "no" always, an answer matches only the whole value.
 * `scope`: a kind's key, for the answer for that kind of video; null for the brand's.
 */
export function answerTo(pattern: { path: string; value: StyleSpec | null }, preferences: Row[], stillGives?: (value: StyleSpec) => boolean, scope: string | null = null): PatternAnswer | null {
  const mine = answersAt(pattern.path, preferences, scope);
  if (!mine.length) return null;
  const view = (p: Row, matches: boolean): PatternAnswer => ({ preferenceId: p.id, standing: p.kind === "rejected" ? "rejected" : "stated", matches });
  const about = (p: Row) => (stillGives && p.kind !== "rejected" ? stillGives(p.value) : same(p.value, pattern.value));
  const matching = pattern.value ? mine.filter(about) : [];
  if (!matching.length) return view(newest(mine), false);
  const rejected = matching.filter((p) => p.kind === "rejected");
  return view(newest(rejected.length ? rejected : matching), true);
}

/**
 * The brand's active preferences that speak about the same property as a measured finding in another way (a look
 * in words, an adjustment): lib/editingKnowledge/style.ts MEASURED_LEAVES. Whoever holds them (the customer's own,
 * or something SOCIA noticed) and whatever videos they are for; not one project's instruction, and not a rejection
 * (which says what is not wanted, and does not sit beside a range as a second wish).
 *
 * This is not a collision (collidesWith): no rule can say whether "bright, punchy colour" and a strength of colour
 * of 10 to 15 disagree, so an answer is never refused for it. It is what the screen tells the person before they
 * answer, so that the two are not kept side by side without a word. Only stored preferences are seen: a look saved
 * in the brand's video style is read when a cut is made (lib/editingKnowledge/existingStyle.ts) and is not here.
 */
export function besideMeasured<T extends Pick<Row, "id" | "kind" | "status" | "value" | "projectId">>(path: string, preferences: T[]): T[] {
  const beside = MEASURED_LEAVES[path]?.beside ?? [];
  if (!beside.length) return [];
  return preferences.filter((p) => p.status === "active" && p.kind !== "rejected" && p.kind !== "temporary" && p.projectId == null && beside.some((b) => leaves(p.value).has(b)));
}

/**
 * The same for a place that holds what was SEEN or HEARD in the brand's videos (style.ts FOUND_LEAVES): the brand's active
 * preferences that speak about the same kind of text or the same side of the picture another way, at another place
 * of the schema (a hex colour, a slot, a font, a grade, a look for one kind of text, a measured range; not all of
 * them places the editor has a setting for). Nothing compares the two, so the person is told they hold both.
 */
export function besideSeen<T extends Pick<Row, "id" | "kind" | "status" | "value" | "projectId">>(path: string, preferences: T[]): T[] {
  const beside = FOUND_LEAVES[path]?.beside ?? [];
  if (!beside.length) return [];
  return preferences.filter((p) => p.status === "active" && p.kind !== "rejected" && p.kind !== "temporary" && p.projectId == null && beside.some((b) => leaves(p.value).has(b)));
}

/** The customer's own preference, whatever it is for: stated or rejected by them, active, not one project's instruction. */
export function own(p: Pick<Row, "status" | "kind" | "projectId">): boolean {
  return p.status === "active" && (p.kind === "explicit" || p.kind === "rejected") && p.projectId == null;
}

type Scope = Pick<Row, "formats" | "platforms">;
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** The two are for exactly the same videos. */
const sameScope = (a: Scope, b: Scope) => sameSet(a.formats, b.formats) && sameSet(a.platforms, b.platforms);
/**
 * Some video is covered by both: on each of format and platform, one of them covers all or they name one in common.
 * A kind entry and a fixed format never name one in common, so a kind-scoped preference and one for a fixed format
 * are taken never to meet, although one video could be both: nothing in the product writes a preference for a fixed
 * format, and a brand's own kinds and the ten fixed formats are tied by nothing (decided in slice "kinds").
 */
const overlap = (a: readonly string[], b: readonly string[]) => !a.length || !b.length || a.some((x) => b.includes(x));
const meets = (a: Scope, b: Scope) => overlap(a.formats, b.formats) && overlap(a.platforms, b.platforms);

/**
 * A preference of the customer's own that a new or changed one would collide with. The test is what Phase 2's
 * resolver would do with the two on a cut (lib/editingKnowledge/conflicts.ts), so nothing is let through that a cut
 * would then quietly not use:
 *   - wanted and not wanted: a stated value that HAS a rejected value (hasRejected: every key the rejection names, so
 *     a stated "20 to 30 cuts a minute, fast" has a rejected "20 to 30 cuts a minute"), wherever the two can meet on
 *     one video. The resolver strikes the stated one there.
 *   - two stated values for one thing, for exactly the same videos. (A value for one format beside a value for the
 *     whole brand is not a collision: the one for the format comes first on that format, by design.)
 *   - the same rejection said twice, for exactly the same videos.
 * A rejection of one value beside a stated other value is not a collision: they say different things.
 * `except`: the preference being replaced or changed. Project instructions are never part of this.
 */
export function collidesWith<T extends Row>(candidate: { kind: "explicit" | "rejected"; value: StyleSpec } & Partial<Scope>, preferences: T[], except?: string | null): T | null {
  const scope: Scope = { formats: candidate.formats ?? [], platforms: candidate.platforms ?? [] };
  const mine = Array.from(leaves(candidate.value));
  for (const p of preferences) {
    if (p.id === except || !own(p)) continue;
    const theirs = leaves(p.value);
    for (const [path, value] of mine) {
      if (!theirs.has(path)) continue;
      const other = theirs.get(path);
      if (candidate.kind !== p.kind) {
        const [stated, rejected] = candidate.kind === "explicit" ? [value, other] : [other, value];
        if (meets(scope, p) && hasRejected(stated, rejected)) return p;
      } else if (sameScope(scope, p) && (candidate.kind === "explicit" || same(value, other))) return p;
    }
  }
  return null;
}
