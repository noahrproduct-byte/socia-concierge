// The customer's answer to a pattern, found among the brand's preferences.
// Pure.
//
// A pattern is not stored (./patterns.ts), so "the customer confirmed this" or
// "the customer said no to this" is not a mark on it. It is a preference the
// customer holds for the same thing: an active one, stated or rejected by
// them, for the whole brand (no format, no platform, no single project), that
// speaks to exactly the style path the pattern is about and to nothing else.
// The same rule finds it again when the customer answers a second time, so a
// brand never holds two answers of its own to one pattern.

import { leaves } from "@/lib/editingKnowledge/conflicts";
import type { Preference } from "@/lib/editingKnowledge/types";

export type PatternAnswer = { preferenceId: string; standing: "stated" | "rejected" };

type Row = Pick<Preference, "id" | "kind" | "status" | "value" | "formats" | "platforms" | "projectId" | "updatedAt">;

/** Whether this preference is the customer's own answer about exactly this path, for the whole brand. */
export function answers(p: Row, path: string): boolean {
  if (p.status !== "active" || (p.kind !== "explicit" && p.kind !== "rejected")) return false;
  if (p.formats.length || p.platforms.length || p.projectId != null) return false;
  const paths = Array.from(leaves(p.value).keys());
  return paths.length === 1 && paths[0] === path;
}

/** The customer's answer about a path: the one changed last, if a brand somehow holds more than one. */
export function answerFor<T extends Row>(path: string, preferences: T[]): T | null {
  const mine = preferences.filter((p) => answers(p, path));
  if (!mine.length) return null;
  return mine.reduce((a, b) => (b.updatedAt > a.updatedAt || (b.updatedAt === a.updatedAt && b.id > a.id) ? b : a));
}

export const answerView = (p: Pick<Preference, "id" | "kind"> | null): PatternAnswer | null =>
  (p ? { preferenceId: p.id, standing: p.kind === "rejected" ? "rejected" : "stated" } : null);
