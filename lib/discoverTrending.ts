// Two pools from the public accounts SOCIA has already read on Instagram for every brand (ig_competitor_snapshots:
// other accounts' public Reels and the numbers Meta published), so neither costs a new Instagram read or the AI.
//   trendingPool  viral Reels (past VIRAL_MIN_VIEWS), used by Recommended's related top-up, the video workspace
//                 and the reference route;
//   recentPool    every Reel of the last 30 days with each reading of its numbers, for the niche Trending
//                 (lib/trendNiche.ts, P28).
// Which brand read an account is never shown or used. Each pool is kept for half an hour per server. Server only.
import { createServiceClient } from "@/lib/supabase/service";
import { igPosts } from "@/lib/trendSignalsLoad";
import { isViralFor, provenReels, rankTrendingReels, type TrendAccount } from "@/lib/trendSignals";
import { POSTS_READ, type IgCompetitor, type IgCompetitorPost } from "@/lib/igCompetitorData";
import { feedScore, type FeedReel } from "@/lib/discoverFeed";
import { isOwnAccount, type OwnAccounts } from "@/lib/ownAccounts";
import { reelKey } from "@/lib/discoverStyle";
import { recentObservations } from "@/lib/reelObservations";
import type { Observation } from "@/lib/trendMomentum";

const TTL_MS = 30 * 60_000;
/** Accounts read in the last three weeks count; older reads are stale. */
const READ_WITHIN_MS = 21 * 86_400_000;
const ROWS = 800;
const POOL_MAX = 400;

let cached: { at: number; reels: FeedReel[] } | null = null;
let cachedRecent: { at: number; pool: RecentPool } | null = null;
/** Reels the niche Trending looks at (lib/trendNiche.ts): posted in the last 30 days. */
const RECENT_DAYS = 30;
/** The most Reels the recent pool holds. */
const RECENT_MAX = 6000;

type SnapRow = { handle: string; display_name: string | null; profile_picture: string | null; followers: number | null; media: IgCompetitorPost[] | null; fetched_at: string };

// Every brand's saved reads feed both pools, and each brand's own session can write its own snapshot rows
// (supabase/schema.sql policies on ig_competitor_snapshots; docs/security/intelligence-jobs-2026-12-07.md). Until
// those rows are server-written only, a row is taken only in the shape Instagram's own answer has: a past read time,
// an Instagram handle, links to a Reel on instagram.com and files on Instagram's own servers, counts that are counts.
// The values themselves (which handle, which numbers, which caption) can still be made up by the brand that wrote
// the row: that is not fixed here.

/** Hosts a picture or video in a read may come from: Instagram's own servers (as lib/nicheScan/frames.ts VIDEO_HOSTS). */
const IG_CDN = [/(^|\.)cdninstagram\.com$/, /(^|\.)fbcdn\.net$/];
const igCdn = (u: unknown): string | null => {
  if (typeof u !== "string" || u.length > 4096) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" && IG_CDN.some((re) => re.test(url.hostname)) ? url.toString() : null;
  } catch {
    return null;
  }
};
const REEL_LINK = /^https:\/\/(www\.)?instagram\.com\/(reels?|p|tv)\/[A-Za-z0-9_-]{4,40}\/?(\?[^\s]*)?$/;
const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e13 ? v : null);
const text = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null);

/** A saved row in the shape Instagram's answer has, or null: read time not in the future, links and counts checked. Pure. */
export function cleanSnapRow(r: SnapRow, now: Date): SnapRow | null {
  const at = Date.parse(r?.fetched_at ?? "");
  if (!Number.isFinite(at) || at > now.getTime() + 60_000) return null;
  const handle = typeof r.handle === "string" ? r.handle.toLowerCase() : "";
  if (!/^[a-z0-9._]{1,30}$/.test(handle)) return null;
  const media: IgCompetitorPost[] = (Array.isArray(r.media) ? r.media : []).slice(0, 60).flatMap((m) => {
    if (!m || typeof m.permalink !== "string" || !REEL_LINK.test(m.permalink)) return [];
    const ts = typeof m.timestamp === "string" && Number.isFinite(Date.parse(m.timestamp)) && Date.parse(m.timestamp) <= at + 60_000 ? m.timestamp : null;
    return [{
      permalink: m.permalink, caption: text(m.caption, 2200), thumbnail: igCdn(m.thumbnail), likes: count(m.likes), comments: count(m.comments),
      timestamp: ts, mediaType: m.mediaType === "VIDEO" || m.mediaType === "IMAGE" || m.mediaType === "CAROUSEL_ALBUM" ? m.mediaType : null,
      views: count(m.views), video: igCdn(m.video),
    }];
  });
  return { handle, display_name: text(r.display_name, 100), profile_picture: igCdn(r.profile_picture), followers: count(r.followers), media, fetched_at: r.fetched_at };
}
const cleanRows = (rows: SnapRow[], now: Date): SnapRow[] => rows.map((r) => cleanSnapRow(r, now)).filter((r): r is SnapRow => r !== null);

/** The pool from saved rows: the latest read of each account, its viral Reels ranked, two per account at most. Pure. */
export function poolFromRows(rows: SnapRow[], now: Date): FeedReel[] {
  const latest = new Map<string, SnapRow>();
  for (const r of cleanRows(rows, now)) {
    const k = r.handle.toLowerCase();
    const had = latest.get(k);
    if (!had || Date.parse(r.fetched_at) > Date.parse(had.fetched_at)) latest.set(k, r);
  }
  const accounts: TrendAccount[] = [...latest.values()].map((r) => ({
    platform: "instagram", name: r.display_name || `@${r.handle}`, handle: r.handle, avatar: r.profile_picture,
    posts: igPosts({ handle: r.handle, found: true, media: Array.isArray(r.media) ? r.media : [] } as IgCompetitor),
  }));
  const viral = rankTrendingReels(accounts, [], now).filter((r) => isViralFor(false, r));
  return provenReels(viral, { max: POOL_MAX, perAccount: 2 })
    .map((r): FeedReel => ({ ...r, source: "trending" }))
    .sort((a, b) => feedScore(b, now) - feedScore(a, now))
    .map((r, i) => ({ ...r, id: `T${i + 1}` }));
}

/** The niche Trending's pool: every recent Reel SOCIA holds, and every reading of each one. */
/**
 * `covered`: for each account, the time from which SOCIA's latest read holds every post it made (0 when the read
 * holds all of its posts). Hook counts compare weeks only across accounts read that far back (lib/trendNiche.ts).
 */
export type RecentPool = { reels: FeedReel[]; obs: Map<string, Observation[]>; covered: Map<string, number> };

/**
 * The recent pool from saved rows: each account's latest read gives its Reels of the last RECENT_DAYS with their
 * numbers; every read of the account (by any brand, at different times) is also a reading of its Reels' views,
 * merged with the kept observations (lib/reelObservations.ts). Which brand read an account is never kept. Pure.
 */
export function recentFromRows(rows: SnapRow[], kept: Map<string, Observation[]>, now: Date): RecentPool {
  const latest = new Map<string, SnapRow>();
  const obs = new Map<string, Observation[]>();
  for (const [k, list] of kept) obs.set(k, [...list]);
  for (const r of cleanRows(rows, now)) {
    const k = r.handle.toLowerCase();
    const had = latest.get(k);
    if (!had || Date.parse(r.fetched_at) > Date.parse(had.fetched_at)) latest.set(k, r);
    for (const m of Array.isArray(r.media) ? r.media : []) {
      const rk = m?.mediaType === "VIDEO" ? reelKey(m.permalink) : null;
      if (!rk || (m.views == null && m.likes == null && m.comments == null)) continue;
      const list = obs.get(rk) ?? [];
      if (!list.some((o) => Math.abs(Date.parse(o.at) - Date.parse(r.fetched_at)) < 60_000)) list.push({ at: r.fetched_at, views: m.views ?? null, likes: m.likes, comments: m.comments });
      obs.set(rk, list);
    }
  }
  for (const list of obs.values()) list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const covered = new Map<string, number>();
  for (const [k, r] of latest) {
    const media = Array.isArray(r.media) ? r.media : [];
    const times = media.map((m) => (m?.timestamp ? Date.parse(m.timestamp) : NaN)).filter(Number.isFinite);
    covered.set(k, media.length < POSTS_READ ? 0 : times.length ? Math.min(...times) : Number.POSITIVE_INFINITY);
  }
  const cutoff = now.getTime() - RECENT_DAYS * 86_400_000;
  const accounts: TrendAccount[] = [...latest.values()].map((r) => ({
    platform: "instagram", name: r.display_name || `@${r.handle}`, handle: r.handle, avatar: r.profile_picture,
    posts: igPosts({ handle: r.handle, found: true, media: Array.isArray(r.media) ? r.media : [] } as IgCompetitor),
  }));
  const recent = rankTrendingReels(accounts, [], now).filter((r) => r.publishedAt && Date.parse(r.publishedAt) >= cutoff);
  const reels = provenReels(recent, { max: RECENT_MAX, perAccount: 30, fill: true })
    .map((r, i): FeedReel => ({ ...r, source: "trending", id: `N${i + 1}` }));
  return { reels, obs, covered };
}

let rowsInFlight: { at: number; rows: Promise<SnapRow[]> } | null = null;

/** The saved reads both pools are built from: one query per server per TTL, shared by both (and by callers at once). */
function snapshotRows(svc: NonNullable<ReturnType<typeof createServiceClient>>, now: Date): Promise<SnapRow[]> {
  if (rowsInFlight && now.getTime() - rowsInFlight.at < TTL_MS) return rowsInFlight.rows;
  const rows = readSnapshotRows(svc, now);
  rowsInFlight = { at: now.getTime(), rows };
  rows.catch(() => { if (rowsInFlight?.rows === rows) rowsInFlight = null; });
  return rows;
}

async function readSnapshotRows(svc: NonNullable<ReturnType<typeof createServiceClient>>, now: Date): Promise<SnapRow[]> {
  const { data, error } = await svc
    .from("ig_competitor_snapshots")
    .select("handle, display_name, profile_picture, followers, media, fetched_at")
    .gte("fetched_at", new Date(now.getTime() - READ_WITHIN_MS).toISOString())
    // A read time in the future (a row an owner's session wrote) would sit at the top of every brand's pool.
    .lte("fetched_at", new Date(now.getTime() + 60_000).toISOString())
    .order("fetched_at", { ascending: false })
    .limit(ROWS);
  if (error) throw error;
  return (data ?? []) as SnapRow[];
}

/** The niche Trending's pool, kept half an hour per server (`fresh`: read again now, after new reads). Empty when the store can't be read. */
export async function recentPool(now = new Date(), opts: { fresh?: boolean } = {}): Promise<RecentPool> {
  if (!opts.fresh && cachedRecent && now.getTime() - cachedRecent.at < TTL_MS) return cachedRecent.pool;
  if (opts.fresh) rowsInFlight = null;
  const svc = createServiceClient();
  if (!svc) return { reels: [], obs: new Map(), covered: new Map() };
  try {
    const [rows, kept] = await Promise.all([snapshotRows(svc, now), recentObservations(now)]);
    const pool = recentFromRows(rows, kept, now);
    cachedRecent = { at: now.getTime(), pool };
    return pool;
  } catch (e) {
    console.error("[discover/trending] recent pool unreadable:", (e as Error)?.message ?? e);
    return cachedRecent?.pool ?? { reels: [], obs: new Map(), covered: new Map() };
  }
}

/** Every trending Reel SOCIA holds, best first. Empty when the store can't be read. */
export async function trendingPool(now = new Date()): Promise<FeedReel[]> {
  if (cached && now.getTime() - cached.at < TTL_MS) return cached.reels;
  const svc = createServiceClient();
  if (!svc) return [];
  try {
    const reels = poolFromRows(await snapshotRows(svc, now), now);
    cached = { at: now.getTime(), reels };
    return reels;
  } catch (e) {
    console.error("[discover/trending] pool unreadable:", (e as Error)?.message ?? e);
    return cached?.reels ?? [];
  }
}

/** The trending Reels for one brand: never its own accounts' or the ones already in its recommended feed. Pure. */
export function trendingFor<T extends FeedReel>(pool: T[], opts: { mine?: OwnAccounts | null; skip?: Set<string> }): T[] {
  return pool.filter((r) => {
    const k = reelKey(r.url) ?? r.url;
    if (opts.skip?.has(k) || opts.skip?.has(r.url)) return false;
    return !(opts.mine && isOwnAccount(opts.mine, { handle: r.accountHandle, name: r.accountName }));
  });
}
