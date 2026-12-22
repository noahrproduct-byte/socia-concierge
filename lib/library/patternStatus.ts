// When a pattern counts as knowledge (research plan R1.6, section 7.3). Pure, no model call.
//
// A pattern is a format with a technique, seen in public Reels that did better than their creator's usual. One
// Reel counts once and one account counts once, so ten Reels from one creator are one account. Nothing becomes
// "established" from one Reel, one account, likes alone, a single week, or a technique a model only inferred.

/** How a Reel's technique is known: seen in its frames, measured from its file, or only inferred (cover, caption, a model's opinion). */
export type TechniqueBasis = "seen" | "measured" | "inferred";

export type PatternReel = {
  /** ig:<code> / yt:<id>, or the link when there is no key. */
  videoKey: string;
  /** platform:handle, lower case. */
  account: string;
  /** Views against the creator's usual; null when it couldn't be worked out. */
  multiplier: number | null;
  /** Whether the multiplier rests on views (strong) or on likes and comments (weak). */
  onViews: boolean;
  publishedAt: string | null;
  basis: TechniqueBasis;
};

export type PatternStatus = "none" | "candidate" | "established" | "fading" | "retired";

export type PatternObserved = {
  reels: number;
  accounts: number;
  measuredOnViews: number;
  spanDays: number | null;
  medianMultiplier: number | null;
  /** The share of all Reels with this pattern that did clearly worse than their creator's usual. */
  weakShare: number | null;
  /** How many of the Reels show the technique as seen or measured, not only inferred. */
  grounded: number;
};

/** At or under this multiple of the creator's usual, a Reel did worse than usual (lib/trendSignals.ts WEAK_AT). */
export const WEAK_AT = 0.6;

export const CANDIDATE = { reels: 2, accounts: 2 } as const;
export const ESTABLISHED = { reels: 6, accounts: 4, onViews: 4, spanDays: 14, medianMultiplier: 1.5, weakShare: 0.3, grounded: 4 } as const;
export const FADING = { days: 30, reels: 4, medianMultiplier: 1.0 } as const;

const DAY = 86_400_000;
const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/** One Reel once: the first row of each video key wins. Pure. */
export function uniqueReels(reels: PatternReel[]): PatternReel[] {
  const seen = new Set<string>();
  return reels.filter((r) => (seen.has(r.videoKey) ? false : (seen.add(r.videoKey), true)));
}

/**
 * What was observed for a pattern. `good`: the Reels that did better than their creator's usual. `weak`: Reels with
 * the same pattern that did clearly worse (the negatives). Pure.
 */
export function observe(good: PatternReel[], weak: PatternReel[] = []): PatternObserved {
  const g = uniqueReels(good);
  const goodKeys = new Set(g.map((r) => r.videoKey));
  const w = uniqueReels(weak).filter((r) => !goodKeys.has(r.videoKey));
  const times = g.map((r) => (r.publishedAt ? Date.parse(r.publishedAt) : NaN)).filter(Number.isFinite);
  const mults = g.map((r) => r.multiplier).filter((m): m is number => m != null);
  const med = median(mults);
  return {
    reels: g.length,
    accounts: new Set(g.map((r) => r.account)).size,
    measuredOnViews: g.filter((r) => r.onViews && r.multiplier != null).length,
    spanDays: times.length >= 2 ? Math.round((Math.max(...times) - Math.min(...times)) / DAY) : null,
    medianMultiplier: med == null ? null : r2(med),
    weakShare: g.length + w.length ? r2(w.length / (g.length + w.length)) : null,
    grounded: g.filter((r) => r.basis !== "inferred").length,
  };
}

/** Every rule of "established" the evidence doesn't meet yet, in plain words. Empty when it meets them all. Pure. */
export function missingForEstablished(o: PatternObserved): string[] {
  const out: string[] = [];
  if (o.reels < ESTABLISHED.reels) out.push(`${o.reels} of ${ESTABLISHED.reels} Reels`);
  if (o.accounts < ESTABLISHED.accounts) out.push(`${o.accounts} of ${ESTABLISHED.accounts} accounts`);
  if (o.measuredOnViews < ESTABLISHED.onViews) out.push(`${o.measuredOnViews} of ${ESTABLISHED.onViews} measured on views`);
  if (o.spanDays == null || o.spanDays < ESTABLISHED.spanDays) out.push(`seen over ${o.spanDays ?? 0} of ${ESTABLISHED.spanDays} days`);
  if (o.medianMultiplier == null || o.medianMultiplier < ESTABLISHED.medianMultiplier) out.push(`${o.medianMultiplier ?? "no"} times the usual, needs ${ESTABLISHED.medianMultiplier}`);
  if (o.weakShare != null && o.weakShare > ESTABLISHED.weakShare) out.push(`${Math.round(o.weakShare * 100)}% of its Reels did worse than usual`);
  if (o.grounded < ESTABLISHED.grounded) out.push(`seen in the video in ${o.grounded} of ${ESTABLISHED.grounded} Reels`);
  return out;
}

/**
 * A pattern's status in one industry. `prior`: what it was before this evidence, so an established pattern whose
 * recent Reels are weak becomes "fading" and a retired one stays retired until a person brings it back. Pure.
 */
export function industryStatus(good: PatternReel[], weak: PatternReel[], opts: { now: Date; prior?: PatternStatus } = { now: new Date() }): { status: PatternStatus; observed: PatternObserved; missing: string[] } {
  const observed = observe(good, weak);
  const missing = missingForEstablished(observed);
  if (opts.prior === "retired") return { status: "retired", observed, missing };
  const wasEstablished = opts.prior === "established" || opts.prior === "fading";
  if (wasEstablished || !missing.length) {
    const recent = uniqueReels([...good, ...weak]).filter((r) => r.publishedAt && opts.now.getTime() - Date.parse(r.publishedAt) <= FADING.days * DAY && r.multiplier != null);
    const recentMedian = median(recent.map((r) => r.multiplier!));
    if (recent.length >= FADING.reels && recentMedian != null && recentMedian <= FADING.medianMultiplier) return { status: "fading", observed, missing };
    if (!missing.length || opts.prior === "established") return { status: "established", observed, missing };
  }
  const status: PatternStatus = observed.reels >= CANDIDATE.reels && observed.accounts >= CANDIDATE.accounts ? "candidate" : "none";
  return { status, observed, missing };
}

/**
 * A pattern's status across industries (the `general` scope): a candidate when it is at least a candidate in two
 * industries, established when it is established in two. Established in two or more is also "transferable": it may
 * be offered to a third industry as inspiration, labelled as not yet seen there. Pure.
 */
export function generalStatus(byIndustry: Record<string, PatternStatus>): { status: PatternStatus; transferable: boolean; establishedIn: string[] } {
  const establishedIn = Object.keys(byIndustry).filter((k) => byIndustry[k] === "established").sort();
  const atLeastCandidate = Object.values(byIndustry).filter((s) => s === "candidate" || s === "established" || s === "fading").length;
  const status: PatternStatus = establishedIn.length >= 2 ? "established" : atLeastCandidate >= 2 ? "candidate" : "none";
  return { status, transferable: establishedIn.length >= 2, establishedIn };
}
