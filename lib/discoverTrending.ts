// Two pools from the public accounts SOCIA has already read on Instagram for every brand (ig_competitor_snapshots:
// other accounts' public Reels and the numbers Meta published), so neither costs a new Instagram read or the AI.
//   trendingPool  viral Reels (past VIRAL_MIN_VIEWS), used by Recommended's related top-up, the video workspace
//                 and the reference route;
//   recentPool    every Reel of the last 30 days with each reading of its numbers, for the niche Trending
//                 (lib/trendNiche.ts, P28).
// Which brand read an account is never shown; the owner id is used only to cap how many reads one customer adds
// (trustedSnapshotRows). Each pool is kept for half an hour per server. Server only.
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
let cachedRecent: { at: number; pool: RecentPool; rows: SnapRow[]; kept: Map<string, Observation[]> } | null = null;
/** Reels the niche Trending looks at (lib/trendNiche.ts): posted in the last 30 days. */
const RECENT_DAYS = 30;
/** The most Reels the recent pool holds. */
const RECENT_MAX = 6000;

type SnapRow = { user_id?: string | null; handle: string; display_name: string | null; profile_picture: string | null; followers: number | null; media: IgCompetitorPost[] | null; fetched_at: string };

/** A read stamped this far ahead of the server's clock is not a read SOCIA made (clock drift allowance). */
const FUTURE_SKEW_MS = 5 * 60_000;
/**
 * The most saved reads one account owner's rows add to the pools. Rows are one per (owner, account), so this is the
 * accounts one customer read in three weeks. The largest plan (Pro and Scale: 15 brands, 30 tracked competitors
 * pooled) reads at most, per brand, 20 accounts in a full niche scan (lib/nicheScan/plan.ts SCAN_SIZES.full) and 12
 * suggestion checks (lib/competitorAutoPick.ts SUGGESTION_CHECKS): 15 x 32 + 30 = 510, rounded up to 600
 * (lib/discoverTrending.trust.test.ts recomputes it from those constants). Beyond the cap, fairShare keeps any one
 * owner to its turn: every owner's newest read comes before anyone's second, so one customer can't crowd others out.
 */
export const PER_OWNER_MAX = 600;

/**
 * The saved reads the pools may use, as a second line behind the database (supabase/competitor-snapshots-server-only.sql
 * makes the table writable by SOCIA's server only; this does not replace that). Drops a read stamped in the future or
 * older than three weeks, drops posts dated after the read that returned them, and keeps at most PER_OWNER_MAX reads per
 * owner (the newest). Rows arrive newest first. Pure.
 */
export function trustedSnapshotRows(rows: SnapRow[], now: Date): SnapRow[] {
  const latest = now.getTime() + FUTURE_SKEW_MS;
  const oldest = now.getTime() - READ_WITHIN_MS;
  const perOwner = new Map<string, number>();
  const out: SnapRow[] = [];
  for (const r of [...rows].sort((a, b) => Date.parse(b.fetched_at) - Date.parse(a.fetched_at))) {
    const at = Date.parse(r?.fetched_at);
    if (!r || typeof r.handle !== "string" || !Number.isFinite(at) || at > latest || at < oldest) continue;
    const owner = r.user_id ?? "";
    const n = perOwner.get(owner) ?? 0;
    if (n >= PER_OWNER_MAX) continue;
    perOwner.set(owner, n + 1);
    const media = Array.isArray(r.media) ? r.media.filter((m) => !m?.timestamp || !(Date.parse(m.timestamp) > at + FUTURE_SKEW_MS)) : r.media;
    out.push({ ...r, media });
  }
  return out;
}

export type SnapKey = { user_id: string | null; handle: string; fetched_at: string };

/**
 * Which saved reads fill the pool's ROWS places, from the light index of every recent read (newest first): reads in
 * the trusted time window only, at most PER_OWNER_MAX per owner, and in turns, every owner's newest read first, then
 * every owner's second, and so on (newest first within a turn). An owner with many reads fills places only others
 * leave free. Pure.
 */
export function fairShare(index: SnapKey[], now: Date, rows = ROWS, perOwner = PER_OWNER_MAX): SnapKey[] {
  const latest = now.getTime() + FUTURE_SKEW_MS;
  const oldest = now.getTime() - READ_WITHIN_MS;
  const turn = new Map<string, number>();
  const ranked: { k: SnapKey; turn: number; at: number }[] = [];
  for (const k of [...index].sort((a, b) => Date.parse(b.fetched_at) - Date.parse(a.fetched_at))) {
    const at = Date.parse(k?.fetched_at);
    if (!k || typeof k.handle !== "string" || !Number.isFinite(at) || at > latest || at < oldest) continue;
    const owner = k.user_id ?? "";
    const n = turn.get(owner) ?? 0;
    if (n >= perOwner) continue;
    turn.set(owner, n + 1);
    ranked.push({ k, turn: n, at });
  }
  return ranked.sort((a, b) => a.turn - b.turn || b.at - a.at).slice(0, rows).map((r) => r.k);
}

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

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;
const FULL_COLS = "user_id, handle, display_name, profile_picture, followers, media, fetched_at";
/** The light index is read a page at a time, up to INDEX_MAX reads (user, account and time only). */
const INDEX_PAGE = 1000;
const INDEX_MAX = 20_000;
/** Reads asked for in one query when the chosen reads are fetched in full (any mix of owners). */
const KEYS_AT_ONCE = 100;
/** How long one owner's own reads are kept, and for how many owners at most. */
const OWN_TTL_MS = 5 * 60_000;
const OWN_MAX = 500;
/** An Instagram username as SOCIA saves it: safe to put in a filter as it is. */
const HANDLE = /^[a-z0-9._]{1,30}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The trusted window as a query: a row stamped in the future would otherwise sort first. */
const inWindow = <Q extends { gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q }>(q: Q, now: Date): Q =>
  q.gte("fetched_at", new Date(now.getTime() - READ_WITHIN_MS).toISOString()).lte("fetched_at", new Date(now.getTime() + FUTURE_SKEW_MS).toISOString());

/**
 * The full rows of chosen reads: KEYS_AT_ONCE reads per query whatever their owners, so the 800 places take at most
 * 8 queries. Each query is one filter of (owner and accounts) pairs.
 */
async function fullRows(svc: Svc, keys: SnapKey[]): Promise<SnapRow[]> {
  const ok = keys.filter((k) => k.user_id && UUID.test(k.user_id) && HANDLE.test(k.handle));
  const out: SnapRow[] = [];
  for (let i = 0; i < ok.length; i += KEYS_AT_ONCE) {
    const byOwner = new Map<string, string[]>();
    for (const k of ok.slice(i, i + KEYS_AT_ONCE)) byOwner.set(k.user_id!, [...(byOwner.get(k.user_id!) ?? []), k.handle]);
    const filter = [...byOwner].map(([owner, handles]) => `and(user_id.eq.${owner},handle.in.(${handles.map((h) => `"${h}"`).join(",")}))`).join(",");
    const { data, error } = await svc.from("ig_competitor_snapshots").select(FULL_COLS).or(filter);
    if (error) throw error;
    out.push(...((data ?? []) as SnapRow[]));
  }
  return out;
}

/**
 * Every owner's saved reads (service role, across customers on purpose). The places are shared in the query step
 * (fairShare over a light index), not cut after a row limit, so no one owner's rows decide who else is in the pool;
 * the full rows are then checked again by trustedSnapshotRows.
 */
async function readSnapshotRows(svc: Svc, now: Date): Promise<SnapRow[]> {
  const index: SnapKey[] = [];
  for (let from = 0; from < INDEX_MAX; from += INDEX_PAGE) {
    const { data, error } = await inWindow(svc.from("ig_competitor_snapshots").select("user_id, handle, fetched_at"), now)
      .order("fetched_at", { ascending: false }).range(from, from + INDEX_PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as SnapKey[];
    index.push(...page);
    if (page.length < INDEX_PAGE) break;
    if (from + INDEX_PAGE >= INDEX_MAX) console.error(`[discover/trending] the pool's index stopped at ${INDEX_MAX} reads; older reads in the window were not considered`);
  }
  return trustedSnapshotRows(await fullRows(svc, fairShare(index, now)), now);
}

const ownCache = new Map<string, { at: number; rows: SnapRow[] }>();

/** One owner's own recent reads, every one (an owner's own pool never loses them to the shared limit). Kept five minutes per owner. */
async function ownRows(svc: Svc, ownerId: string, now: Date): Promise<SnapRow[]> {
  const hit = ownCache.get(ownerId);
  if (hit && now.getTime() - hit.at < OWN_TTL_MS) return hit.rows;
  const { data, error } = await inWindow(svc.from("ig_competitor_snapshots").select(FULL_COLS).eq("user_id", ownerId), now)
    .order("fetched_at", { ascending: false }).limit(PER_OWNER_MAX);
  if (error) throw error;
  const rows = trustedSnapshotRows((data ?? []) as SnapRow[], now);
  ownCache.delete(ownerId);
  ownCache.set(ownerId, { at: now.getTime(), rows });
  if (ownCache.size > OWN_MAX) ownCache.delete(ownCache.keys().next().value!);
  return rows;
}

/**
 * The niche Trending's pool, kept half an hour per server (`fresh`: read again now, after new reads). With `ownerId`,
 * every account that owner read is in it even when the shared places went to others (the shared pool is extended for
 * that call, not changed). Empty when the store can't be read.
 */
export async function recentPool(now = new Date(), opts: { fresh?: boolean; ownerId?: string | null } = {}): Promise<RecentPool> {
  const svc = createServiceClient();
  if (!svc) return { reels: [], obs: new Map(), covered: new Map() };
  try {
    if (opts.fresh || !cachedRecent || now.getTime() - cachedRecent.at >= TTL_MS) {
      if (opts.fresh) rowsInFlight = null;
      const [rows, kept] = await Promise.all([snapshotRows(svc, now), recentObservations(now)]);
      cachedRecent = { at: now.getTime(), pool: recentFromRows(rows, kept, now), rows, kept };
    }
    const shared = cachedRecent;
    if (!opts.ownerId) return shared.pool;
    const own = await ownRows(svc, opts.ownerId, now).catch(() => [] as SnapRow[]);
    const have = new Set(shared.rows.map((r) => r.handle.toLowerCase()));
    const missing = own.filter((r) => !have.has(r.handle.toLowerCase()));
    return missing.length ? recentFromRows([...shared.rows, ...missing], shared.kept, now) : shared.pool;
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
