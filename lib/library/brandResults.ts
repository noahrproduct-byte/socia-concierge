// What a brand's own published posts say about a pattern (research plan R2.2 and R2.3, section 8). Pure, no model call.
//
// "Works in the industry" and "works for this business" are different claims. This reads a brand's own posts that
// used a pattern, measured against the brand's own usual, and says only what the numbers support:
//   - under three measured tries it is "too early", whatever the numbers are;
//   - the result is compared with the brand's other posts in the same 60 days, not read as a raw number;
//   - trial Reels, collabs, boosted and deleted posts, and numbers that aren't final yet never count;
//   - it is "associated with", never "causes": a result another change in the same posts could explain says so.
// One brand's results never leave that brand: there is no cross-brand input here, and the caller keys by brand.
// The thresholds are the growth engine's (lib/experiments.ts), not a new scale.
import { FAILS_BELOW, MIN_TESTS, SUPPORTS_AT } from "@/lib/experiments";

export type Apart = "trial" | "collab" | "boosted" | null;

export type BrandPost = {
  postId: string;
  /** The pattern keys the plan item was offered (set by SOCIA, never by the model); empty for a post made without one. */
  patterns: string[];
  /** Against the brand's own median (needs at least five of its posts); null when it couldn't be worked out. */
  multiplier: number | null;
  publishedAt: string;
  /** Numbers at least seven days after publishing, not an early read. */
  final: boolean;
  apart?: Apart;
  deleted?: boolean;
  platform: string;
  /** morning | midday | evening | night, in the brand's time zone. */
  hourBand?: string | null;
  format?: string | null;
};

export type BrandVerdict = "too_early" | "associated_better" | "associated_worse" | "no_clear_difference";

export type PatternResult = {
  pattern: string;
  /** Posts that used it, whether or not they could be measured. */
  tries: number;
  /** Of those, the ones that count: final numbers, not a trial, collab, boosted or deleted post. */
  measured: number;
  medianMultiplier: number | null;
  beatsUsualShare: number | null;
  lastAt: string | null;
  posts: string[];
  /** The brand's other counted posts in the same window, for comparison; null with fewer than three. */
  comparison: { others: number; medianWithout: number; ratio: number } | null;
  verdict: BrandVerdict;
  /** Other things the posts with this pattern have in common, which could explain the result instead. */
  confounders: string[];
  wording: string;
};

export const COMPARE_DAYS = 60;
const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Whether a post's result may be counted. Pure. */
export const counts = (p: BrandPost): boolean => p.final && !p.apart && !p.deleted && p.multiplier != null && Number.isFinite(p.multiplier);

function sharedBy(posts: BrandPost[], others: BrandPost[], field: "platform" | "hourBand" | "format", label: string): string | null {
  const values = new Set(posts.map((p) => p[field] ?? null));
  if (values.size !== 1 || posts.length < 2) return null;
  const v = [...values][0];
  if (!v) return null;
  const elsewhere = others.filter((o) => (o[field] ?? null) === v).length;
  return others.length && elsewhere / others.length < 0.5 ? `every one of these posts was ${label} ${v}, and most of the others weren't` : null;
}

/** One pattern's result for one brand, from that brand's posts only. Pure. */
export function patternResult(pattern: string, brandPosts: BrandPost[], now: Date): PatternResult {
  const used = brandPosts.filter((p) => p.patterns.includes(pattern));
  const counted = used.filter(counts);
  const mults = counted.map((p) => p.multiplier!);
  const med = median(mults);
  const times = used.map((p) => Date.parse(p.publishedAt)).filter(Number.isFinite);
  const lastAt = times.length ? new Date(Math.max(...times)).toISOString() : null;

  const usedIds = new Set(used.map((p) => p.postId));
  const window = counted.length ? Math.min(...counted.map((p) => Date.parse(p.publishedAt))) - COMPARE_DAYS * DAY : now.getTime() - COMPARE_DAYS * DAY;
  const others = brandPosts.filter((p) => !usedIds.has(p.postId) && counts(p) && Date.parse(p.publishedAt) >= window);
  const without = median(others.map((p) => p.multiplier!));
  const comparison = others.length >= MIN_TESTS && without && med != null ? { others: others.length, medianWithout: r2(without), ratio: r2(med / without) } : null;

  let verdict: BrandVerdict = "too_early";
  if (counted.length >= MIN_TESTS && med != null) {
    // Against the brand's other posts when there are enough of them; otherwise against its usual (a multiplier of 1).
    const ratio = comparison ? comparison.ratio : med;
    verdict = ratio >= SUPPORTS_AT ? "associated_better" : ratio < FAILS_BELOW ? "associated_worse" : "no_clear_difference";
  }
  const confounders = counted.length >= 2
    ? [sharedBy(counted, others, "platform", "on"), sharedBy(counted, others, "hourBand", "posted in the"), sharedBy(counted, others, "format", "a")].filter((c): c is string => Boolean(c))
    : [];

  const n = counted.length;
  const base = `${n} of yours${med != null ? `, median ${r2(med)}x your usual` : ""}`;
  const wording =
    verdict === "too_early" ? `${n ? `${base}. ` : ""}Too early to say: it needs ${MIN_TESTS} measured posts${used.length > n ? ` (${used.length - n} not counted yet)` : ""}.`
    : verdict === "associated_better" ? `${base}. Associated with better results here; not tested.`
    : verdict === "associated_worse" ? `${base}. Associated with weaker results here; not tested.`
    : `${base}. No clear difference from your other posts.`;

  return {
    pattern, tries: used.length, measured: n, medianMultiplier: med == null ? null : r2(med),
    beatsUsualShare: n ? r2(mults.filter((m) => m > 1).length / n) : null,
    lastAt, posts: used.map((p) => p.postId), comparison, verdict, confounders,
    wording: confounders.length ? `${wording} Note: ${confounders[0]}.` : wording,
  };
}

/** Every pattern a brand's posts used, each with its result. Pure. */
export function brandResults(brandPosts: BrandPost[], now: Date): PatternResult[] {
  const keys = [...new Set(brandPosts.flatMap((p) => p.patterns))].sort();
  return keys.map((k) => patternResult(k, brandPosts, now)).sort((a, b) => b.measured - a.measured || a.pattern.localeCompare(b.pattern));
}

// ---- ranking: the brand's own results pull on the industry evidence, by how much of them there is (R2.3) -----------

/** A brand's result counts as much as this many industry-weighted tries: one lucky post moves little, ten move a lot. */
export const PRIOR_WEIGHT = 5;

export type RankInput = {
  pattern: string;
  /** The pattern's median multiplier in the industry when it is established there; null when it isn't. */
  industryMedian: number | null;
  brand: Pick<PatternResult, "measured" | "medianMultiplier"> | null;
  /** Turned down by this brand (a decision with a reason, a lesson, a Manager dislike) within the last four weeks. */
  turnedDownAt?: string | null;
};

export const TURNED_DOWN_DAYS = 28;

/**
 * The score a pattern is ranked by for one brand: the brand's own median pulled toward the industry's by
 * PRIOR_WEIGHT tries. A pattern with no industry standing starts from 1 (the brand's usual). Pure.
 */
export function rankScore(r: RankInput): number {
  const prior = r.industryMedian ?? 1;
  const n = r.brand?.measured ?? 0;
  const own = r.brand?.medianMultiplier;
  return r2(n && own != null ? (n * own + PRIOR_WEIGHT * prior) / (n + PRIOR_WEIGHT) : prior);
}

/** Patterns for one brand, best first. One turned down in the last four weeks is left out unless `asked` names it. Pure. */
export function rankForBrand(inputs: RankInput[], now: Date, asked: string[] = []): (RankInput & { score: number })[] {
  return inputs
    .filter((r) => asked.includes(r.pattern) || !r.turnedDownAt || now.getTime() - Date.parse(r.turnedDownAt) > TURNED_DOWN_DAYS * DAY)
    .map((r) => ({ ...r, score: rankScore(r) }))
    .sort((a, b) => b.score - a.score || a.pattern.localeCompare(b.pattern));
}
