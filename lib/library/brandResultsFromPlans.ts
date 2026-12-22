// The brand's own results per pattern, from the plan outcomes SOCIA already loads for the plan writer (research plan
// R2.2, section 8.2 step 4). No job and no table: the outcomes of one brand's plans go in, that brand's results come
// out, so nothing here can mix two businesses. Pure.
import type { PlanOutcome } from "@/lib/planOutcomes";
import { brandResults, type BrandPost, type PatternResult } from "./brandResults";
import { parsePatternKey, parseTechniqueId } from "./taxonomy";

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * One post per planned video that went out. A video sent to several platforms counts once, at the median of its
 * settled results (each is already against that platform's own usual): never its best one, which would flatter it.
 * A result that is early, a trial, a collab or deleted is carried as such, so it is never counted.
 */
export function brandPostsFromOutcomes(outcomes: PlanOutcome[]): BrandPost[] {
  const posts: BrandPost[] = [];
  const seen = new Set<string>();
  for (const o of outcomes) {
    for (const it of o.items) {
      if (it.duplicate || !it.publishedAt) continue;
      const postId = it.postId ?? `${o.planId}:${it.index}`;
      if (seen.has(postId)) continue;
      seen.add(postId);
      const lines = it.results.filter((r) => r.measured);
      const settled = lines.filter((r) => !r.early && !r.apart && !r.deletedAt && r.multiplier != null);
      const first = lines[0] ?? null;
      posts.push({
        postId, patterns: it.patterns ?? [], publishedAt: it.publishedAt, format: it.format || null,
        ...(settled.length
          ? { multiplier: median(settled.map((r) => r.multiplier!)), final: true, platform: settled.length === 1 ? settled[0].platform : "several platforms" }
          : { multiplier: first?.multiplier ?? null, final: Boolean(first && !first.early), apart: first?.apart ?? null, deleted: Boolean(first?.deletedAt), platform: first?.platform ?? "unknown" }),
      });
    }
  }
  return posts;
}

const words = (s: string) => s.replace(/_/g, " ");
/** A pattern key in plain words: "talking videos that open with a question". */
export function patternLabel(key: string): string {
  const full = parsePatternKey(key);
  const t = parseTechniqueId(full ? full.technique : key);
  if (!t) return words(key);
  const technique = t.category === "hooks" ? `open with a ${words(t.slug)} hook` : `use ${words(t.slug)} (${t.category})`;
  return full ? `${words(full.format)} videos that ${technique}` : `videos that ${technique}`;
}

export const MAX_BLOCK_PATTERNS = 6;

/** What the plan writer is told about the brand's own results per pattern; "" when no planned post carried one. */
export function brandResultsBlock(outcomes: PlanOutcome[], now: Date): string {
  const results: PatternResult[] = brandResults(brandPostsFromOutcomes(outcomes), now).filter((r) => r.tries > 0).slice(0, MAX_BLOCK_PATTERNS);
  if (!results.length) return "";
  return [
    "What this account's own posts say about patterns it has already tried (its posts only, each against its own usual and compared with its other planned posts from the same weeks):",
    ...results.map((r) => `- ${patternLabel(r.pattern)}: ${r.wording}`),
    'These are links seen in results, not proof of cause. Lean toward a pattern only when it reads "associated with better results"; "too early" means untested, not bad. Never tell the customer a pattern works for them.',
  ].join("\n");
}
