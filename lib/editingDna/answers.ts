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
// An answer was given about the value the pattern had then. A brand's videos
// change, so the answer and the pattern as it stands now can differ: the view
// says whether they still match (answerTo) and never shows an old answer as
// an answer to a new value.

import { leaves, same } from "@/lib/editingKnowledge/conflicts";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";

/** Where a preference made in My Editing Style says it came from. A cut made before the profile is confirmed leaves these unread (./cutAuthority.ts). */
export const DECISION_SOURCE = {
  confirmed: "Confirmed in My Editing Style",
  rejected: "Rejected in My Editing Style",
  added: "Added in My Editing Style",
  changed: "Changed in My Editing Style",
} as const;
const ANSWER_SOURCES: readonly string[] = [DECISION_SOURCE.confirmed, DECISION_SOURCE.rejected];

export type PatternAnswer = {
  preferenceId: string;
  standing: "stated" | "rejected";
  /** The answer is about the value the pattern has now. False: it was given when the pattern's value was different. */
  matches: boolean;
};

type Row = Pick<Preference, "id" | "kind" | "status" | "value" | "formats" | "platforms" | "projectId" | "updatedAt" | "source">;

/** The customer's own preference for the whole brand: stated or rejected by them, active, for no one format, platform or project. */
export function ownBrandWide(p: Omit<Row, "source" | "id" | "updatedAt" | "value">): boolean {
  return p.status === "active" && (p.kind === "explicit" || p.kind === "rejected") && !p.formats.length && !p.platforms.length && p.projectId == null;
}

/** Whether this preference is an answer the customer gave to the pattern at exactly this path. */
export function answers(p: Row, path: string): boolean {
  if (!ownBrandWide(p) || !ANSWER_SOURCES.includes(p.source)) return false;
  const paths = Array.from(leaves(p.value).keys());
  return paths.length === 1 && paths[0] === path;
}

const newest = <T extends Row>(rows: T[]): T => rows.reduce((a, b) => (b.updatedAt > a.updatedAt || (b.updatedAt === a.updatedAt && b.id > a.id) ? b : a));

/** Every answer the customer has given to the pattern at this path. More than one only when two answers arrived together. */
export const answersAt = <T extends Row>(path: string, preferences: T[]): T[] => preferences.filter((p) => answers(p, path));

/** The answer a new answer replaces: the one changed last. */
export function answerFor<T extends Row>(path: string, preferences: T[]): T | null {
  const mine = answersAt(path, preferences);
  return mine.length ? newest(mine) : null;
}

/**
 * The customer's answer to this pattern as it stands now, for the view. Where a brand holds both a stated and a
 * rejected answer for the pattern's present value (two answers that arrived together), the rejection is the one
 * shown: it is the one a cut obeys (lib/editingKnowledge/conflicts.ts).
 */
export function answerTo(pattern: { path: string; value: StyleSpec | null }, preferences: Row[]): PatternAnswer | null {
  const mine = answersAt(pattern.path, preferences);
  if (!mine.length) return null;
  const view = (p: Row, matches: boolean): PatternAnswer => ({ preferenceId: p.id, standing: p.kind === "rejected" ? "rejected" : "stated", matches });
  const matching = pattern.value ? mine.filter((p) => same(p.value, pattern.value)) : [];
  if (!matching.length) return view(newest(mine), false);
  const rejected = matching.filter((p) => p.kind === "rejected");
  return view(newest(rejected.length ? rejected : matching), true);
}

/**
 * A preference of the customer's own, for the whole brand, that a new one would collide with: a second stated value
 * for the same thing, the same value both wanted and not wanted, or the same rejection said twice. A rejection of one
 * value beside a stated other value is not a collision: they say different things. `except`: the preference being
 * replaced or changed.
 */
export function collidesWith<T extends Row>(candidate: { kind: "explicit" | "rejected"; value: StyleSpec }, preferences: T[], except?: string | null): T | null {
  const mine = Array.from(leaves(candidate.value));
  for (const p of preferences) {
    if (p.id === except || !ownBrandWide(p)) continue;
    const theirs = leaves(p.value);
    for (const [path, value] of mine) {
      if (!theirs.has(path)) continue;
      if (candidate.kind === "explicit" && p.kind === "explicit") return p;
      if (same(value, theirs.get(path))) return p;
    }
  }
  return null;
}
