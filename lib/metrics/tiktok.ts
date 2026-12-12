// TikTok analytics, built only from what TikTok's developer API legitimately
// gives us: point-in-time profile counts and per-video totals (no daily series,
// no demographics via the Login Kit scopes we hold). So this shows real
// per-video performance and states plainly that a daily trend isn't available —
// it never fabricates a time series. Pure: the page reads the row, this shapes.

import { DAY_MS, fmtNum, relTime, type Series, type SeriesPoint } from "../overview";
import type { TtVideo } from "../tiktokAuth";
import { followerPoints as toFollowerPoints, type FollowerPoint } from "../followers";

export type TtConnRow = {
  display_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  is_verified?: boolean | null;
  follower_count?: number | null;
  likes_count?: number | null;
  video_count?: number | null;
  videos?: unknown;
  last_synced_at?: string | null;
};

/** Likes + comments + shares on a video, or null unless TikTok returned all three (never a partial sum). */
export function ttVideoEngagement(v: TtVideo): number | null {
  if (v.likes == null || v.comments == null || v.shares == null) return null;
  return v.likes + v.comments + v.shares;
}

const SETTLE_MS = 2 * DAY_MS;

/**
 * True when TikTok's per-video counts can't be real: the account has lifetime
 * likes, yet every listed video older than two days reports 0 views. A public
 * video that has been up for days does not have 0 views, so these zeros mean
 * TikTok withheld the counts for this connection (seen in production: every
 * video "0 views, 0 likes" beside a large lifetime like count). They are shown
 * as not reported, never as zeros, and nothing is ranked or averaged on them.
 */
export function ttCountsWithheld(lifetimeLikes: number | null | undefined, videos: TtVideo[], now = new Date()): boolean {
  if (!lifetimeLikes || lifetimeLikes <= 0) return false;
  const settled = videos.filter((v) => v.createdAt && now.getTime() - new Date(v.createdAt).getTime() >= SETTLE_MS);
  return settled.length > 0 && settled.every((v) => v.views === 0);
}

/** The row's videos with withheld counts turned into "not reported" (null). */
export function trustedTtVideos(row: TtConnRow, now = new Date()): { videos: TtVideo[]; withheld: boolean } {
  const raw: TtVideo[] = Array.isArray(row.videos) ? (row.videos as TtVideo[]) : [];
  const withheld = ttCountsWithheld(row.likes_count, raw, now);
  if (!withheld) return { videos: raw, withheld };
  // Views are withheld by definition. Likes, comments and shares are withheld
  // only when every settled video reports 0 for that count too: in production
  // TikTok sent real comment counts (1, 7, 4) beside 0 views and 0 likes, so a
  // count that is non-zero anywhere is real and kept.
  const settled = raw.filter((v) => v.createdAt && now.getTime() - new Date(v.createdAt).getTime() >= SETTLE_MS);
  const allZero = (k: "likes" | "comments" | "shares") => settled.every((v) => v[k] === 0);
  const drop = { likes: allZero("likes"), comments: allZero("comments"), shares: allZero("shares") };
  return {
    videos: raw.map((v) => ({
      ...v,
      views: null,
      likes: drop.likes ? null : v.likes,
      comments: drop.comments ? null : v.comments,
      shares: drop.shares ? null : v.shares,
    })),
    withheld,
  };
}

export type TtStat = { key: string; label: string; value: string; note: string; status: "ok" | "unavailable" | "collecting" };
export type TtTopVideo = {
  id: string;
  title: string;
  cover: string | null;
  url: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  engagement: number | null;
  published: string | null;
};

export type TikTokAnalyticsData = {
  profile: { name: string | null; username: string | null; avatar: string | null; verified: boolean };
  rangeLabel: string;
  stats: TtStat[];
  topVideos: TtTopVideo[];
  videosInRange: number;
  /** Every listed video (TikTok's 20 most recent), newest first, for the content table. */
  videos: TtTopVideo[];
  /** What the top list is ordered by; "recent" when no count is reported for every video. */
  rankBasis: "views" | "engagement" | "recent";
  /** Set when TikTok's per-video counts were withheld (see ttCountsWithheld). */
  countsNote: string | null;
  /** SOCIA's own daily follower snapshots (TikTok gives no history), and their summary inside the range. */
  followerPoints: FollowerPoint[];
  followerStats: { now: number | null; net: number | null; days: number; firstDay: string | null };
  /** Honest note about the missing daily trend (no fake chart is drawn). */
  historyNote: string;
  /** Views SOCIA measured once a day (lib/tiktokDaily.ts), or null before the first measured day. Not TikTok-reported. */
  viewsSeries: Series | null;
  /** Likes + comments + shares the listed videos gained per day, measured by SOCIA; a day counts only when all three were measured. Null when no day was. */
  engagementSeries: Series | null;
  engagementComplete: boolean;
  /** Totals of the measured days, each over the days that measured it. */
  engagementTotals: { likes: number | null; comments: number | null; shares: number | null; days: number };
  /** Every day of the range was measured, so weekly and monthly sums are complete. */
  viewsComplete: boolean;
  /** When SOCIA last read these counts from TikTok, and that age in words. */
  syncedAt: string | null;
  syncedLabel: string;
  unavailable: { label: string; why: string }[];
};

export function buildTikTokAnalytics(input: { row: TtConnRow; days: number; rangeLabel: string; now?: Date; snapshots?: { day: string; followers: number | null; views?: number | null; likes?: number | null; comments?: number | null; shares?: number | null; source?: string | null }[] }): TikTokAnalyticsData {
  const { row, days, rangeLabel } = input;
  const now = input.now ?? new Date();
  const { videos, withheld } = trustedTtVideos(row, now);
  const since = now.getTime() - days * DAY_MS;
  const inRange = videos.filter((v) => v.createdAt && new Date(v.createdAt).getTime() >= since);

  const engVideos = videos.filter((v) => ttVideoEngagement(v) != null);
  const engTotal = engVideos.reduce((a, v) => a + (ttVideoEngagement(v) ?? 0), 0);
  const avgEng = engVideos.length ? Math.round(engTotal / engVideos.length) : null;

  // Every count below is as of the last read, not live: say how old it is.
  const syncedAt = row.last_synced_at ?? null;
  const syncedLabel = syncedAt ? `updated ${relTime(syncedAt, now.getTime())}` : "last update time unknown";

  const stats: TtStat[] = [
    {
      key: "followers",
      label: "Followers",
      value: row.follower_count != null ? row.follower_count.toLocaleString("en-US") : "—",
      note: row.follower_count != null ? `from TikTok, ${syncedLabel}` : "not provided by TikTok",
      status: row.follower_count != null ? "ok" : "unavailable",
    },
    {
      key: "likes",
      label: "Total likes",
      value: row.likes_count != null ? fmtNum(row.likes_count) : "—",
      note: row.likes_count != null ? "across all videos (lifetime)" : "not provided by TikTok",
      status: row.likes_count != null ? "ok" : "unavailable",
    },
    {
      key: "videos",
      label: "Videos",
      value: row.video_count != null ? row.video_count.toLocaleString("en-US") : String(videos.length || "—"),
      note: "published (lifetime)",
      status: row.video_count != null || videos.length ? "ok" : "unavailable",
    },
    {
      key: "avg",
      label: "Avg engagement / video",
      value: avgEng != null ? fmtNum(avgEng) : "—",
      note: avgEng != null ? `likes + comments + shares · last ${engVideos.length} videos` : videos.length ? "not reported by TikTok" : "no videos synced yet",
      status: avgEng != null ? "ok" : "unavailable",
    },
  ];

  // Rank only on a count every video has: never on missing views.
  const rankBasis: TikTokAnalyticsData["rankBasis"] = videos.length && videos.every((v) => v.views != null)
    ? "views"
    : videos.length && videos.every((v) => ttVideoEngagement(v) != null) ? "engagement" : "recent";
  const toRow = (v: TtVideo): TtTopVideo => ({
    id: v.id,
    title: (v.caption ?? "").split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 80) || "(no caption)",
    cover: v.cover,
    url: v.url,
    views: v.views,
    likes: v.likes,
    comments: v.comments,
    shares: v.shares,
    engagement: ttVideoEngagement(v),
    published: v.createdAt,
  });
  const newest = [...videos].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const ranked = rankBasis === "recent" ? newest : [...videos].sort((a, b) => (rankBasis === "views" ? b.views! - a.views! : ttVideoEngagement(b)! - ttVideoEngagement(a)!));
  const topVideos = ranked.slice(0, 6).map(toRow);

  const followerPoints = toFollowerPoints(input.snapshots ?? []);
  const sinceDay = new Date(since).toISOString().slice(0, 10);
  const rangePts = followerPoints.filter((p) => p.day >= sinceDay);
  const followerStats = {
    now: row.follower_count ?? null,
    net: rangePts.length >= 2 ? rangePts[rangePts.length - 1].followers - rangePts[0].followers : null,
    days: followerPoints.length,
    firstDay: followerPoints[0]?.day ?? null,
  };

  // Observed daily counts: only points the daily sync measured ("tiktok_observed"); every other day stays empty.
  const obsRows = (input.snapshots ?? []).filter((r) => r.source === "tiktok_observed");
  const endMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const buildSeries = (pick: (r: (typeof obsRows)[number]) => number | null, metric: "views" | "engagement", label: string, note: (curDays: number) => string) => {
    const observed = new Map(obsRows.map((r) => [r.day, pick(r)] as const).filter((e): e is [string, number] => e[1] != null));
    const axis = (offset: number): SeriesPoint[] => Array.from({ length: days }, (_, i) => {
      const day = new Date(endMs - (offset + days - 1 - i) * DAY_MS).toISOString().slice(0, 10);
      return { day, value: observed.get(day) ?? null, postIds: [] };
    });
    const cur = axis(0), prev = axis(days);
    const curDays = cur.filter((p) => p.value != null).length;
    const prevDays = prev.filter((p) => p.value != null).length;
    const sum = (pts: SeriesPoint[]) => pts.reduce((a, p) => a + (p.value ?? 0), 0);
    const complete = curDays === days;
    const series: Series | null = curDays
      ? { metric, label, provenance: "snapshot", note: note(curDays), current: cur, previous: prev, total: sum(cur),
          // A comparison only when both periods were measured on every day.
          prevTotal: complete && prevDays === days ? sum(prev) : null }
      : null;
    return { series, complete };
  };
  const coverage = (curDays: number) => `${curDays} of ${days} days measured; other days are blank, never zero.`;
  const { series: viewsSeries, complete: viewsComplete } = buildSeries(
    (r) => r.views ?? null, "views", "Views",
    (n) => `Measured by SOCIA, not reported by TikTok: views your ${videos.length || 20} most recent videos gained in about the 24 hours to each day's first sync, from TikTok's lifetime totals. ${coverage(n)}`,
  );
  const { series: engagementSeries, complete: engagementComplete } = buildSeries(
    (r) => (r.likes != null && r.comments != null && r.shares != null ? r.likes + r.comments + r.shares : null), "engagement", "Likes, comments and shares",
    (n) => `Measured by SOCIA, not reported by TikTok: likes, comments and shares your ${videos.length || 20} most recent videos gained in about the 24 hours to each day's first sync. A day counts only when all three were measured. A count that dropped (TikTok recounted) is left out, not subtracted. ${coverage(n)}`,
  );
  const inWindow = obsRows.filter((r) => r.day >= new Date(endMs - (days - 1) * DAY_MS).toISOString().slice(0, 10));
  const tot = (k: "likes" | "comments" | "shares") => { const v = inWindow.map((r) => r[k]).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const engagementTotals = { likes: tot("likes"), comments: tot("comments"), shares: tot("shares"), days: engagementSeries ? engagementSeries.current.filter((p) => p.value != null).length : 0 };

  return {
    viewsSeries,
    viewsComplete,
    engagementSeries,
    engagementComplete,
    engagementTotals,
    profile: {
      name: row.display_name ?? null,
      username: row.username ?? null,
      avatar: row.avatar_url ?? null,
      verified: Boolean(row.is_verified),
    },
    rangeLabel,
    stats,
    topVideos,
    videosInRange: inRange.length,
    videos: newest.map(toRow),
    followerPoints: rangePts,
    followerStats,
    rankBasis,
    countsNote: withheld
      ? "TikTok sent 0 views for every recent video while your account has lifetime likes, so those counts can't be right. SOCIA shows them as not reported instead of zero, keeps the counts that look real, and asks TikTok again on every daily sync."
      : null,
    syncedAt,
    syncedLabel,
    historyNote:
      "TikTok's developer API gives lifetime totals per video, not views per day. SOCIA measures the daily change itself from its once-a-day sync: the first point appears after two days of syncs.",
    unavailable: [
      { label: "Daily performance trend", why: "TikTok's current API returns per-video totals, not a per-day time series, for this connection type." },
      { label: "Audience demographics", why: "Not available through TikTok's current developer API for connected accounts." },
    ],
  };
}
