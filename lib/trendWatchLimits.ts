// How much Trending may spend watching Reels (P28.2, Noah 2026-12-03). Every number is a ceiling, not a target,
// and each can be changed without new code through its environment variable (counts are whole numbers, rounded
// down; dollar amounts may have cents; an invalid or missing value keeps the default). Pure and browser-safe (the page shows the cooldown).

function num(name: string, fallback: number, whole = true): number {
  const raw = typeof process !== "undefined" ? process.env?.[name] : undefined;
  const v = raw == null || raw === "" ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 ? (whole ? Math.floor(v) : v) : fallback;
}

export const TREND_LIMITS = {
  /** New Reels watched per day for one brand with automatic trend discovery on. */
  autoPerBrandDay: num("TREND_AUTO_PER_BRAND_DAY", 5),
  /** New Reels watched per day across all of one account's brands, automatically. */
  autoPerAccountDay: num("TREND_AUTO_PER_ACCOUNT_DAY", 10),
  /** New Reels watched by one manual refresh. */
  manualPerRefresh: num("TREND_MANUAL_PER_REFRESH", 5),
  /** New Reels watched per day across one account's manual refreshes. */
  manualPerAccountDay: num("TREND_MANUAL_PER_ACCOUNT_DAY", 15),
  /** Minutes between manual refreshes of one brand. */
  manualCooldownMinutes: num("TREND_MANUAL_COOLDOWN_MINUTES", 30),
  /** Niche accounts a manual refresh reads afresh from Instagram (the rest reuse reads younger than six hours). */
  manualFreshReads: num("TREND_MANUAL_FRESH_READS", 10),
  /** Manual refreshes per day across one account. */
  manualRefreshesPerAccountDay: num("TREND_MANUAL_REFRESHES_PER_DAY", 12),
  /** New Reels watched per day across all of SOCIA. */
  globalWatchesDay: num("TREND_GLOBAL_WATCHES_DAY", 600),
  /** What all of SOCIA may spend watching Reels in a day, in US dollars (counted from recorded actual costs). */
  globalUsdDay: num("TREND_GLOBAL_USD_DAY", 15, false),
  /** What one watch is counted at, in dollars, while it is still running (its real cost replaces this when done). */
  watchUsdEstimate: num("TREND_WATCH_USD_ESTIMATE", 0.03, false),
  /** Tries per Reel in all, the first included. */
  maxAttempts: num("TREND_WATCH_MAX_ATTEMPTS", 2),
  /** Hours before a failed watch is tried again. */
  retryAfterHours: num("TREND_WATCH_RETRY_HOURS", 6),
  /** Minutes after which a claim that never finished may be taken over. */
  staleClaimMinutes: num("TREND_WATCH_STALE_MINUTES", 15),
} as const;
