// Observed daily TikTok views, derived from SOCIA's own syncs. TikTok's Display
// API (the one SOCIA is approved for) gives only lifetime totals per video, so
// a day's views are measured, not reported: at the first sync of each UTC day
// every listed video keeps that moment's counts as its `base`, and the next
// day's first sync subtracts it. Pure.
//
// Accuracy rules:
// - Only consecutive days compare: a base older than yesterday (missed syncs)
//   gives no figure for that day, never a multi-day lump on one day.
// - A count that went down (TikTok recounted) is left out, not subtracted.
// - A video that left the list (deleted, or older than the newest ones SOCIA lists)
//   is left out; a video posted after yesterday's base counts from zero.
// - Withheld counts (all zeros, lib/metrics/tiktok.ts) give no figure.
// - Coverage is the listed videos only, and the result says so.

import type { TtVideo } from "./tiktokAuth";
import { trustedTtVideos, ttCountsWithheld } from "./metrics/tiktok";

/** A video's counts at the day's first sync. Likes, comments and shares are absent on bases kept before they were measured. */
export type TtBase = { day: string; at: string; views: number | null; likes?: number | null; comments?: number | null; shares?: number | null };
export type TtVideoWithBase = TtVideo & { base?: TtBase };

const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const prevDay = (day: string) => new Date(Date.parse(day + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);

/** The fresh list, each video carrying today's base (kept from earlier today, else set now). */
export function carryBases(prev: TtVideoWithBase[] | null, next: TtVideo[], now = new Date(), lifetimeLikes?: number | null): TtVideoWithBase[] {
  const today = dayOf(now);
  const byId = new Map((prev ?? []).map((v) => [v.id, v]));
  // A base never holds a count TikTok withheld: those are "not reported" (null), so no later day subtracts from a fake 0.
  const trusted = new Map(trustedTtVideos({ videos: next, likes_count: lifetimeLikes ?? null }, now).videos.map((v) => [v.id, v]));
  return next.map((v) => {
    const old = byId.get(v.id)?.base;
    const t = trusted.get(v.id) ?? v;
    const base: TtBase = old && old.day === today && old.likes !== undefined ? old : { day: today, at: now.toISOString(), views: t.views, likes: t.likes, comments: t.comments, shares: t.shares };
    return { ...v, base };
  });
}

export type ObservedDay = {
  /** Views gained by the listed videos in about the 24 hours up to this sync, or null when it can't be measured. */
  views: number | null;
  /** Videos compared, posted inside the window, left out for a lower count, and no longer listed. */
  compared: number;
  newVideos: number;
  corrected: number;
  dropped: number;
  /** When the window started (yesterday's first sync), if there was one. */
  since: string | null;
  /**
   * Likes, comments and shares gained by the same videos over the same window, each measured the same way as views and
   * each null when it can't be (no base for it, withheld, nothing comparable). Never a zero for "unknown".
   */
  likes: number | null;
  comments: number | null;
  shares: number | null;
};

type Count = "views" | "likes" | "comments" | "shares";

/**
 * The observed change at the first sync of a day. Null views when this isn't
 * the day's first sync, yesterday had no base, or counts were withheld.
 */
export function observeDay(prev: TtVideoWithBase[] | null, next: TtVideo[], lifetimeLikes: number | null | undefined, now = new Date()): ObservedDay {
  const empty: ObservedDay = { views: null, compared: 0, newVideos: 0, corrected: 0, dropped: 0, since: null, likes: null, comments: null, shares: null };
  const today = dayOf(now);
  const old = prev ?? [];
  if (old.some((v) => v.base?.day === today)) return empty; // not today's first sync
  const yesterday = prevDay(today);
  const based = old.filter((v) => v.base?.day === yesterday && v.base.views != null);
  if (!based.length) return empty; // missed day(s) or first sync ever
  if (ttCountsWithheld(lifetimeLikes, next, now) || ttCountsWithheld(lifetimeLikes, old, now)) return empty;

  const since = based.map((v) => v.base!.at).sort()[0];
  const nextIds = new Set(next.map((v) => v.id));
  // Today's counts with anything TikTok withheld turned into "not reported", so a withheld field never subtracts.
  const trusted = trustedTtVideos({ videos: next, likes_count: lifetimeLikes ?? null }, now).videos;

  const change = (f: Count) => {
    const baseById = new Map(based.filter((v) => v.base![f] != null).map((v) => [v.id, v.base![f] as number]));
    let sum = 0, compared = 0, newVideos = 0, corrected = 0;
    for (const v of trusted) {
      const now_ = v[f];
      if (now_ == null) continue;
      const b = baseById.get(v.id);
      if (b != null) {
        if (now_ < b) { corrected++; continue; } // recounted down: left out, never subtracted
        sum += now_ - b;
        compared++;
      } else if (!based.some((o) => o.id === v.id) && v.createdAt && v.createdAt >= since) {
        sum += now_; // posted inside the window: every count is new
        newVideos++;
      }
    }
    return { value: compared + newVideos > 0 ? sum : null, compared, newVideos, corrected };
  };
  const v = change("views");
  const dropped = based.filter((o) => !nextIds.has(o.id)).length;
  return { views: v.value, compared: v.compared, newVideos: v.newVideos, corrected: v.corrected, dropped, since, likes: change("likes").value, comments: change("comments").value, shares: change("shares").value };
}
