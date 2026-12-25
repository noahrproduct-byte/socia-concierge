// One row per public video (research plan R1.1, section 4.2; supabase/public-reels.sql).
//
// Every Business Discovery read already knows a Reel's link, numbers and its creator's other posts. Five features
// each kept their own partial copy. This writes the one shared record: who posted it, when, its numbers, how it did
// against that creator's usual and on what basis, and whether it is bait. Public data only: no owner, no brand.
// The signed video link is never stored (it expires); a number the platform didn't give is null, never 0.
//
// Written only when LIBRARY_WRITE is "1" (off until the table exists). Nothing reads it yet. Server only.
import { createServiceClient } from "@/lib/supabase/service";
import { igShortCode, videoKeyOf } from "@/lib/videoObservations/keys";
import { BAIT_KINDS, baitKind } from "@/lib/trendSignals";
import type { IgCompetitorPost } from "@/lib/igCompetitorData";

/** LIBRARY_WRITE is "1". Off by default: the table (supabase/public-reels.sql) has to exist first. */
export const libraryWriteOn = (): boolean => process.env.LIBRARY_WRITE?.trim() === "1";

export const AVAILABILITY = ["ok", "no_file", "link_expired", "gone", "private"] as const;
export type Availability = (typeof AVAILABILITY)[number];

export type Baseline = { metric: "views" | "likes_comments"; median: number; sample: number; read_at: string };

export type PublicReelRow = {
  video_key: string;
  platform: "instagram" | "youtube";
  url: string;
  account_id: string | null;
  account_handle: string | null;
  published_at: string | null;
  last_seen_at: string;
  media_type: "reel" | "video" | "short";
  availability: Availability;
  views: number | null;
  likes: number | null;
  comments: number | null;
  metrics_at: string;
  baseline: Baseline | null;
  multiplier: number | null;
  perf_basis: "views" | "likes_comments" | null;
  perf_confidence: "high" | "low" | null;
  flags: string[];
};

/**
 * A creator's usual needs at least this many measured videos; under it there is no multiplier. This is stricter than
 * lib/trendSignals.ts rankTrendingReels, which takes three posts of any kind, so the same Reel can carry a different
 * "times its usual" here than on Discover or in a plan. Not yet made one rule (research evaluation plan, E3 notes).
 */
export const MIN_BASELINE = 5;

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const num = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The creator's usual from the videos just read: the median of views when at least five have views, else the
 * median of likes plus comments when at least five have those (weaker), else none. Pure.
 */
export function baselineOf(videos: IgCompetitorPost[], readAt: Date): Baseline | null {
  const views = videos.map((v) => num(v.views)).filter((v): v is number => v != null && v > 0);
  const viewMedian = median(views);
  if (views.length >= MIN_BASELINE && viewMedian) return { metric: "views", median: viewMedian, sample: views.length, read_at: readAt.toISOString() };
  const eng = videos.map((v) => (num(v.likes) == null && num(v.comments) == null ? null : (num(v.likes) ?? 0) + (num(v.comments) ?? 0))).filter((v): v is number => v != null && v > 0);
  const engMedian = median(eng);
  if (eng.length >= MIN_BASELINE && engMedian) return { metric: "likes_comments", median: engMedian, sample: eng.length, read_at: readAt.toISOString() };
  return null;
}

/**
 * The shared rows for one account's read: one per video with a readable Instagram link. Photos and carousels are
 * left out. A video Meta gave no file for is kept, marked no_file (its numbers and caption are still real). Pure.
 */
export function publicReelRows(account: { handle: string; id?: string | null }, media: IgCompetitorPost[], readAt: Date): PublicReelRow[] {
  const videos = media.filter((m) => m.mediaType === "VIDEO");
  const baseline = baselineOf(videos, readAt);
  const at = readAt.toISOString();
  const seen = new Set<string>();
  const out: PublicReelRow[] = [];
  for (const m of videos) {
    const code = igShortCode(m.permalink);
    if (!code || !m.permalink || seen.has(code)) continue;
    seen.add(code);
    const views = num(m.views), likes = num(m.likes), comments = num(m.comments);
    const value = baseline?.metric === "views" ? views : baseline?.metric === "likes_comments" && (likes != null || comments != null) ? (likes ?? 0) + (comments ?? 0) : null;
    const multiplier = baseline && value != null ? r2(value / baseline.median) : null;
    const flag = baitKind(m.caption);
    out.push({
      video_key: `ig:${code}`,
      platform: "instagram",
      url: `https://www.instagram.com/reel/${code}/`,
      account_id: account.id ?? null,
      account_handle: account.handle.toLowerCase().replace(/^@/, ""),
      published_at: m.timestamp && Number.isFinite(Date.parse(m.timestamp)) ? new Date(m.timestamp).toISOString() : null,
      last_seen_at: at,
      media_type: "reel",
      availability: m.video ? "ok" : "no_file",
      views, likes, comments,
      metrics_at: at,
      baseline,
      multiplier,
      perf_basis: multiplier == null ? null : baseline!.metric,
      perf_confidence: multiplier == null ? null : baseline!.metric === "views" ? "high" : "low",
      flags: flag && (BAIT_KINDS as readonly string[]).includes(flag) ? [flag] : [],
    });
  }
  return out;
}

const BACKOFF_MS = 10 * 60_000;
let offUntil = 0;

/**
 * Keeps one account's read in the shared record. Best effort: off unless LIBRARY_WRITE is "1", and quiet for ten
 * minutes after a failure (the table missing, say). first_seen_at is set by the table on insert and never
 * overwritten, because it isn't sent. Returns how many rows were kept.
 */
export async function recordPublicReels(account: { handle: string; id?: string | null }, media: IgCompetitorPost[], readAt = new Date()): Promise<number> {
  if (!libraryWriteOn() || Date.now() < offUntil) return 0;
  const rows = publicReelRows(account, media, readAt);
  if (!rows.length) return 0;
  const svc = createServiceClient();
  if (!svc) return 0;
  try {
    const { error } = await svc.from("public_reels").upsert(rows, { onConflict: "video_key" });
    if (error) throw error;
    return rows.length;
  } catch (e) {
    offUntil = Date.now() + BACKOFF_MS;
    console.warn("[public-reels] not kept:", (e as Error)?.message ?? e);
    return 0;
  }
}

/**
 * What a failed frame read says about the Reel itself, for the shared record: an expired link, or a video that is
 * gone. A timeout, a file SOCIA couldn't decode or a missing tool says nothing about the Reel, so nothing is kept
 * for those; "no file" is already kept when the account is read. Pure.
 */
export function availabilityFromFailure(failure: string | null | undefined): Availability | null {
  if (failure === "link_expired") return "link_expired";
  if (failure === "not_found") return "gone";
  return null;
}

/**
 * Notes on the shared record that a Reel's file could not be fetched, and why. Only `availability` changes, only on
 * rows that exist, and the next read of the account sets it again from the fresh link. Best effort, off unless
 * LIBRARY_WRITE is "1". Returns how many Reels were marked.
 */
export async function recordFetchFailures(reels: { url: string; frameFailure?: string | null }[]): Promise<number> {
  if (!libraryWriteOn() || Date.now() < offUntil) return 0;
  const by = new Map<Availability, string[]>();
  for (const r of reels) {
    const a = availabilityFromFailure(r.frameFailure);
    const key = a ? videoKeyOf(r.url) : null;
    if (a && key) by.set(a, [...(by.get(a) ?? []), key]);
  }
  if (!by.size) return 0;
  const svc = createServiceClient();
  if (!svc) return 0;
  let marked = 0;
  try {
    for (const [availability, keys] of by) {
      const { error } = await svc.from("public_reels").update({ availability }).in("video_key", [...new Set(keys)]);
      if (error) throw error;
      marked += new Set(keys).size;
    }
  } catch (e) {
    offUntil = Date.now() + BACKOFF_MS;
    console.warn("[public-reels] fetch failures not kept:", (e as Error)?.message ?? e);
  }
  return marked;
}
