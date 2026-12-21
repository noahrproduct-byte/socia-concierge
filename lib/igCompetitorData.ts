// Instagram competitor rows via Business Discovery, shared by the API route
// and the server-rendered Competitors page.
//
// Meta serves another account's public numbers only through a Facebook Page
// linked to an Instagram Professional account: the user's own, or else SOCIA's
// research account (lib/igResearch.ts). With neither, the result says so
// (enabled: false) and nothing is estimated. Fresh rows are cached per user in
// ig_competitor_snapshots because Discovery is rate limited, and SOCIA's
// research account is shared by every customer who has no Page. The cache is
// written only by lib/competitorCaches.ts (the service role, after a check of
// who is asking, with the server's mark).

import { timedFn } from "@/lib/timing";
import type { SupabaseClient } from "@supabase/supabase-js";
import { activeWorkspaceId, workspacesEnabled } from "@/lib/workspaces";
import { businessDiscovery, discoveryStats, IG_DISCOVERY_REASON, type IgDiscoveryReason } from "@/lib/igBusinessDiscovery";
import { researchConnection } from "@/lib/igResearch";
import { recordObservations } from "@/lib/reelObservations";
import { recordPublicReels } from "./library/publicReels";
import { cacheWriter, saveSnapshot, snapshotMarked, unmarked, type AskingCtx, type CacheWriter } from "@/lib/competitorCaches";

const FRESH_MS = 6 * 60 * 60 * 1000;

/** Rows cached before views were read carry no views key on their posts:
 *  read those again rather than show likes for up to six more hours. A fresh
 *  read always writes the key (a number, or null when Meta returned none). */
export function hasViewsField(media: unknown): boolean {
  if (!Array.isArray(media) || media.length === 0) return true;
  return media.every((m) => m && typeof m === "object" && "views" in m);
}

/** Rows read before Reels kept their video link are read again once, so the niche scan can study frames inside them. */
export function hasVideoField(media: unknown): boolean {
  if (!Array.isArray(media)) return true;
  return media.every((m) => !m || typeof m !== "object" || (m as { mediaType?: unknown }).mediaType !== "VIDEO" || "video" in m);
}

/**
 * Posts read per account (Noah, 2026-11-17: big creators mix slides and Reels, and Iman Gadzhi's last 12 were
 * all slides, so Discover saw none of his Reels). Was 12.
 */
export const POSTS_READ = 30;
/** A row read when only 12 posts were asked for, from an account that has more: read again once. */
export function shortRead(media: unknown, mediaCount: number | null | undefined): boolean {
  return Array.isArray(media) && media.length === 12 && (mediaCount ?? 0) > 12;
}

export type IgCompetitorPost = {
  permalink: string | null; caption: string | null; thumbnail: string | null;
  likes: number | null; comments: number | null; timestamp: string | null; mediaType: string | null;
  /** The video file Meta's Business Discovery returns for a Reel (a signed CDN link that expires); absent on older rows. */
  video?: string | null;
  /** Views as Meta reports them; null when not returned (and on rows cached before views were read). */
  views?: number | null;
};

export type IgCompetitor = {
  handle: string;
  found: boolean;
  reason?: string;
  reasonKind?: IgDiscoveryReason;
  displayName?: string | null;
  biography?: string | null;
  profilePicture?: string | null;
  followers?: number | null;
  mediaCount?: number | null;
  postsPerWeek?: number | null;
  medianEngagement?: number | null;
  engagementRate?: number | null;
  /** Recent media Meta returned (up to POSTS_READ), newest first. */
  media?: IgCompetitorPost[];
  fetchedAt?: string;
};

export type IgCompetitorResult = { enabled: boolean; reason?: string; competitors: IgCompetitor[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/**
 * The Instagram account that asks Business Discovery about OTHER accounts: the
 * customer's own linked Page when they have one, else SOCIA's research account.
 * Null only when neither exists.
 */
export async function igConnection(supabase: Supa, userId: string): Promise<IgDiscoveryConnection | null> {
  const own = await ownPageConnection(supabase, userId);
  if (own) return { ...own, source: "own" };
  // No Page of their own: ask with SOCIA's research account (lib/igResearch.ts).
  const socia = await researchConnection();
  return socia ? { ...socia, source: "socia" } : null;
}

/** Who asks Instagram: the customer's own linked Page, or SOCIA's research account. */
export type IgDiscoveryConnection = { igUserId: string; pageToken: string; source: "own" | "socia" };

/**
 * A connected Facebook Page with a linked Instagram business account. Since
 * Brand Workspaces an owner can have one Page per workspace (a single-row read
 * errored and competitor data silently disappeared): prefer the active
 * workspace's Page, else any of the owner's connected Pages — Business
 * Discovery reads public data about the competitor, so whichever of the
 * owner's Pages asks, the answer is the same.
 */
async function ownPageConnection(supabase: Supa, userId: string): Promise<{ igUserId: string; pageToken: string } | null> {
  type Row = { ig_business_id?: string | null; access_token?: string | null; connection_status?: string | null; workspace_id?: string | null };
  const read = async (cols: string): Promise<Row[] | null> => {
    const { data, error } = await supabase.from("facebook_connections").select(cols).eq("user_id", userId).limit(20);
    return error ? null : ((data ?? []) as unknown as Row[]);
  };
  try {
    // workspace_id may not exist before the workspaces migration
    const rows = (await read("ig_business_id, access_token, connection_status, workspace_id")) ?? (await read("ig_business_id, access_token, connection_status")) ?? [];
    const usable = rows.filter((r) => r.connection_status === "connected" && r.ig_business_id && r.access_token);
    if (!usable.length) return null;
    const wsId = usable.length > 1 && (await workspacesEnabled(supabase)) ? await activeWorkspaceId(supabase, userId) : null;
    const pick = usable.find((r) => wsId && r.workspace_id === wsId) ?? usable[0];
    return { igUserId: pick.ig_business_id!, pageToken: pick.access_token! };
  } catch {
    return null; // treated as not connected
  }
}

/**
 * Whether a saved read is recent enough to reuse: read within FRESH_MS, and never a time in the future. The owner's
 * session can write its own snapshot rows (supabase/schema.sql), so a future fetched_at would otherwise stay "fresh"
 * for ever; it is read again through the normal path instead.
 */
export function savedFresh(fetchedAt: string | null | undefined, now: Date = new Date()): boolean {
  const at = fetchedAt ? Date.parse(fetchedAt) : NaN;
  return Number.isFinite(at) && at <= now.getTime() + 60_000 && now.getTime() - at < FRESH_MS;
}

/** Accounts read at once: Meta is asked a few at a time, not thirty in a burst. */
const AT_ONCE = 6;

export type IgReadOptions = {
  /** Most accounts read in one call (10 unless a caller reads a whole roster). */
  max?: number;
  /** Only what is saved, however old, and nothing asked of Meta: for a page that must load fast. */
  cacheOnly?: boolean;
  /**
   * The request's context, when the caller has one: a fresh read is saved only after lib/competitorCaches.ts checks
   * this person may have it saved for the owner (owner, or an Admin or Member of that workspace). Without it, the
   * check is made on the client the caller passed.
   */
  by?: AskingCtx;
};

async function igCompetitorRowsImpl(supabase: Supa, userId: string, handles: string[], refresh = false, opts: IgReadOptions = {}): Promise<IgCompetitorResult> {
  const conn = await igConnection(supabase, userId);
  if (!conn) return { enabled: false, reason: IG_DISCOVERY_REASON.not_connected, competitors: [] };
  const wanted = [...new Set(handles.map((h) => h.replace(/^@/, "").toLowerCase()))].slice(0, opts.max ?? 10);
  if (!wanted.length) return { enabled: true, competitors: [] };

  const cached = new Map<string, IgCompetitor>();
  if (!refresh) {
    try {
      const { data } = await supabase.from("ig_competitor_snapshots").select("*").eq("user_id", userId).in("handle", wanted);
      for (const r of data ?? []) {
        // A row without the server's mark (written before it existed, or by the owner's own session) is the brand's
        // own to read, but it is read again from Meta at the next live read rather than reused as fresh, so the
        // server's marked copy replaces it (docs/security/competitor-caches-2026-12-07.md).
        // The posts without the server's mark (and without the lone mark of an account with no posts).
        const media: IgCompetitorPost[] = unmarked<IgCompetitorPost>(r.media);
        if (opts.cacheOnly || (savedFresh(r.fetched_at) && hasViewsField(media) && hasVideoField(media) && !shortRead(media, r.media_count) && snapshotMarked(r))) {
          // Worked out again from the saved posts, so a change to the maths shows without a new read.
          const stats = media.length ? discoveryStats({ followers: r.followers ?? null, media }) : null;
          cached.set(r.handle, {
            handle: r.handle, found: true, displayName: r.display_name, biography: r.biography, profilePicture: r.profile_picture,
            followers: r.followers, mediaCount: r.media_count,
            postsPerWeek: stats ? stats.postsPerWeek : r.posts_per_week != null ? Number(r.posts_per_week) : null,
            medianEngagement: stats ? stats.medianEngagement : r.median_engagement != null ? Number(r.median_engagement) : null,
            engagementRate: stats ? stats.engagementRate : r.engagement_rate != null ? Number(r.engagement_rate) : null,
            media, fetchedAt: r.fetched_at,
          });
        }
      }
    } catch {
      /* cache table may not exist yet */
    }
  }

  if (opts.cacheOnly) {
    return { enabled: true, competitors: wanted.map((h) => cached.get(h) ?? { handle: h, found: false }) };
  }

  // Who may have a fresh read saved: checked once, when the first read comes back (lib/competitorCaches.ts).
  let writer: Promise<CacheWriter | null> | null = null;
  const saver = () => (writer ??= opts.by && opts.by.ownerId !== userId ? Promise.resolve(null) : cacheWriter(opts.by ?? { client: supabase, ownerId: userId }));

  const readOne = async (h: string): Promise<IgCompetitor> => {
      const hit = cached.get(h);
      if (hit) return hit;
      const res = await businessDiscovery(conn.igUserId, conn.pageToken, h, POSTS_READ);
      if (!res.ok) {
        // A permission problem on SOCIA's research account is SOCIA's to fix;
        // telling the customer to reconnect Facebook would be wrong.
        const kind: IgDiscoveryReason = conn.source === "socia" && res.reason === "no_permission" ? "failed" : res.reason;
        return { handle: h, found: false, reason: IG_DISCOVERY_REASON[kind], reasonKind: kind };
      }
      const a = res.account;
      const stats = discoveryStats(a);
      const media: IgCompetitorPost[] = a.media.map((m) => ({
        permalink: m.permalink, caption: m.caption, thumbnail: m.thumbnailUrl ?? m.mediaUrl,
        likes: m.likes, comments: m.comments, timestamp: m.timestamp, mediaType: m.mediaType, views: m.views,
        video: m.mediaType === "VIDEO" ? m.mediaUrl ?? null : null,
      }));
      const fetchedAt = new Date().toISOString();
      // Saved by the server only, from Meta's answer just read, for the owner the check allowed. Best effort.
      const w = await saver().catch(() => null);
      if (w) await saveSnapshot(w, { account: a, media, stats, fetchedAt }).catch(() => false);
      // The Reels' numbers at this moment, kept for Trending's growth (lib/reelObservations.ts). Best effort.
      await recordObservations(a.username, media, new Date(fetchedAt)).catch(() => 0);
      // The shared record of each public Reel (lib/library/publicReels.ts, R1.1). Only with LIBRARY_WRITE on. Best effort.
      await recordPublicReels({ handle: a.username }, media, new Date(fetchedAt)).catch(() => 0);
      return {
        handle: a.username.toLowerCase(), found: true, displayName: a.name, biography: a.biography,
        profilePicture: a.profilePicture, followers: a.followers, mediaCount: a.mediaCount,
        postsPerWeek: stats.postsPerWeek, medianEngagement: stats.medianEngagement,
        engagementRate: stats.engagementRate, media, fetchedAt,
      };
  };
  const competitors: IgCompetitor[] = [];
  for (let i = 0; i < wanted.length; i += AT_ONCE) competitors.push(...(await Promise.all(wanted.slice(i, i + AT_ONCE).map(readOne))));
  return { enabled: true, competitors };
}

/** Whether a saved row is due to be read again. */
export const igRowStale = (c: Pick<IgCompetitor, "found" | "fetchedAt"> & Partial<Pick<IgCompetitor, "media" | "mediaCount">>, now: Date = new Date()): boolean =>
  !c.found || !c.fetchedAt || !savedFresh(c.fetchedAt, now) || shortRead(c.media, c.mediaCount);

/** igCompetitorRows, logged when slow (lib/timing.ts). */
export const igCompetitorRows = timedFn("igCompetitorRows", igCompetitorRowsImpl);
