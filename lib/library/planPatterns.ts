// Which patterns a planned post was built on (research plan R2.1, section 8.2). Pure.
//
// A plan post that cites a niche Reel (its `ref`) already records that Reel. This adds the pattern in the library's
// words, so the post's later result can be counted for that pattern (lib/library/brandResults.ts): the hook
// structure of the Reel's opening line as a technique, and how that Reel's account makes its videos as a format.
// It is worked out by SOCIA from the evidence the plan was given, never taken from the model's answer.
import { patternKey, techniqueId, toLibraryFormat } from "./taxonomy";

export const MAX_ITEM_PATTERNS = 3;

/**
 * The pattern keys for one plan post: "<format>|<technique>" when both are known, the technique alone when only
 * the hook structure is, nothing when the post cites no Reel or the Reel has no structure SOCIA recognises.
 */
export function patternsOf(ref: { structure?: string | null } | null | undefined, style: string | null | undefined): string[] {
  const technique = ref?.structure ? techniqueId("hooks", ref.structure) : null;
  if (!technique) return [];
  const format = toLibraryFormat("discover_styles", style).format;
  const key = format ? patternKey(format, technique) : null;
  return [key ?? technique].slice(0, MAX_ITEM_PATTERNS);
}

/** Stored pattern keys, checked: strings of the two shapes above, no repeats, at most MAX_ITEM_PATTERNS. */
export function cleanPatterns(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const ok = (s: unknown): s is string => typeof s === "string" && /^([a-z_]+\|)?[a-z]+\.[a-z][a-z0-9_]{1,40}$/.test(s);
  return [...new Set(v.filter(ok))].slice(0, MAX_ITEM_PATTERNS);
}
