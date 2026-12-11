// The one place SOCIA writes its competitor caches: ig_competitor_snapshots (the six-hour Business Discovery cache,
// lib/igCompetitorData.ts), discovered_accounts and discovered_content (the research run, lib/discoveryRun.ts).
// docs/security/competitor-caches-2026-12-07.md is the one explanation. Server only.
//
// Until supabase/competitor-caches-server-only.sql runs, the owner's own session can still write those tables
// directly (supabase/schema.sql gave it the policies), and Discover's Trending reads every brand's snapshot rows
// with the service role (lib/discoverTrending.ts). So:
//   - every app write goes through here, with the service role, after an explicit check of who is asking
//     (cacheWriter): the brand's owner, or a person the owner invited into that very workspace (Admin or Member,
//     the roles every caller already lets trigger a read). The rows are built here from what the server itself
//     fetched in that call (Meta's Business Discovery answer, the research run's own results); owner and
//     workspace come from the server's context, never from a request;
//   - every snapshot row the server writes carries a mark only the server can make: an HMAC-SHA256, under the key
//     the server already signs with (lib/nicheScan/state.ts), over the owner, the handle, the read time and a
//     digest of everything other brands are shown from the row. Other brands' Trending takes only rows whose mark
//     verifies (lib/discoverTrending.ts); a row the owner's session wrote has none it could make.
//
// The mark is kept inside the row's existing JSON (media[0].sig; for an account with no posts, media is [{ sig }]):
// no column, so it works before any SQL runs. A row with no posts is never taken by another brand (no Reels to show).

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "./supabase/service";
import type { IgDiscoveryAccount } from "./igBusinessDiscovery";
import type { IgCompetitorPost } from "./igCompetitorData";
import type { ScoredAccount, ScoredContent } from "./discovery";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** Who may have the server write a brand's caches: as the table's own policy allowed, plus the people the owner invited. */
export type WriterRole = "owner" | "admin" | "member" | "server";

/** Permission to write one owner's caches, checked by cacheWriter. Only this module makes one. */
export type CacheWriter = { readonly ownerId: string; readonly workspaceId: string | null; readonly role: WriterRole };

const issued = new WeakSet<CacheWriter>();
const issue = (ownerId: string, workspaceId: string | null, role: WriterRole): CacheWriter => {
  const w = Object.freeze({ ownerId, workspaceId, role });
  issued.add(w);
  return w;
};

/** A request's context (lib/context.ts Ctx): the signed-in person, the owner they act for, the active workspace. */
export type AskingCtx = { viewerId: string; ownerId: string; workspace: { id: string } | null };
/** A caller with no context: the client it reads with, and the owner it reads for. */
export type AskingClient = { client: unknown; ownerId: string };

/** The roles an invited person may have to make the server write (every caller today lets both trigger a read). */
const INVITED: readonly ("admin" | "member")[] = ["admin", "member"];

const SERVICE_CLIENT = Symbol.for("socia.service-role-client");
/** Whether a client is one lib/supabase/service.ts made in this process (the server's own). */
export const isServiceClient = (c: unknown): boolean => Boolean(c && typeof c === "object" && (c as Record<symbol, unknown>)[SERVICE_CLIENT] === true);

/**
 * Whether the server may write this owner's caches for whoever is asking, checked now. Null when not.
 *
 *  - A context (a request, or a job that built one): the workspace, when there is one, must belong to the owner; the
 *    person must be the owner, or an Admin or Member the owner invited into that very workspace (read in the
 *    database through the service role, as lib/intel/insightStore.ts mayRecordRun does). Another workspace's
 *    people, or a person whose invitation was removed, get nothing.
 *  - A client with no context: a person's own session may write only for itself (the policy's auth.uid() =
 *    user_id, checked against the session's verified user); the server's own client (a scheduled job, or an
 *    invited person whose context lib/context.ts already resolved) writes for the owner it names, as it always did.
 */
export async function cacheWriter(who: AskingCtx | AskingClient): Promise<CacheWriter | null> {
  try {
    if (!who || typeof who.ownerId !== "string" || !who.ownerId) return null;
    const svc = createServiceClient();
    if (!svc) return null;
    if ("viewerId" in who) {
      const wsId = who.workspace?.id ?? null;
      if (wsId) {
        const { data, error } = await svc.from("workspaces").select("id").eq("id", wsId).eq("owner_id", who.ownerId).maybeSingle();
        if (error || !data) return null;
      }
      if (who.viewerId === who.ownerId) return issue(who.ownerId, wsId, "owner");
      if (!wsId) return null;
      const { data, error } = await svc.from("workspace_members").select("role").eq("workspace_id", wsId).eq("user_id", who.viewerId).maybeSingle();
      const role = (data as { role?: string } | null)?.role;
      return !error && INVITED.find((x) => x === role) ? issue(who.ownerId, wsId, role as "admin" | "member") : null;
    }
    if (isServiceClient(who.client)) return issue(who.ownerId, null, "server");
    const auth = (who.client as { auth?: { getUser?: () => Promise<{ data?: { user?: { id?: string } | null } }> } } | null)?.auth;
    if (typeof auth?.getUser !== "function") return null;
    const { data } = await auth.getUser();
    return data?.user?.id && data.user.id === who.ownerId ? issue(who.ownerId, null, "owner") : null;
  } catch {
    return null;
  }
}

const valid = (w: CacheWriter | null | undefined): w is CacheWriter => Boolean(w && issued.has(w));

// ------------------------------------------------------------------------------------------- the mark ----

function key(): string | null {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (k) return k;
  // Tests and local development only; a production server without its key marks nothing and trusts nothing.
  return process.env.NODE_ENV === "production" ? null : "socia-dev-competitor-cache-key";
}

/** JSON with every object's keys in order: the database gives a stored object's keys back in its own order. */
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));

/** The fields of a snapshot row the mark covers: everything another brand is shown from it, and whose read it was. */
export type MarkedFields = {
  user_id: string; handle: string; display_name: string | null; profile_picture: string | null; followers: number | null;
  media: unknown; fetched_at: string;
};

/**
 * Where the mark lives: on the first post, or, for an account with no posts, as the only entry of media, an object
 * with the mark alone ({ sig }). Every reader of media goes through unmarked() or keeps only entries with a post's
 * fields (a link, a time, counts), so the lone mark is never taken for a post (lib/competitorCaches.test.ts).
 */
const isMarkOnly = (m: unknown): boolean => Boolean(m && typeof m === "object" && !Array.isArray(m) && Object.keys(m).length === 1 && "sig" in (m as object));

/** The posts without the mark, as the database holds them (through JSON: no undefined). */
const postsOf = (media: unknown): unknown[] => {
  if (!Array.isArray(media)) return [];
  return (JSON.parse(JSON.stringify(media)) as unknown[]).filter((m) => !isMarkOnly(m)).map((m, i) => {
    if (i !== 0 || !m || typeof m !== "object" || Array.isArray(m)) return m;
    const { sig: _sig, ...rest } = m as Record<string, unknown>;
    return rest;
  });
};

/** The most posts a marked row holds (Business Discovery is asked for 30): a row with more is never hashed. */
export const MAX_MARKED_POSTS = 40;
const MAX_TEXT = 4096;
const shortText = (v: unknown) => v == null || typeof v === "number" || typeof v === "boolean" || (typeof v === "string" && v.length <= MAX_TEXT);

/**
 * Whether a stored row is the size the server writes, checked before any hashing: at most MAX_MARKED_POSTS posts,
 * each a flat object of a dozen fields whose texts fit, and a mark that looks like one. Cheap; a row an owner's
 * session padded to cost the pool a large hash is refused here.
 */
function markable(r: Partial<MarkedFields>): string | null {
  if (!Array.isArray(r.media) || !r.media.length || r.media.length > MAX_MARKED_POSTS) return null;
  if (!shortText(r.handle) || !shortText(r.display_name) || !shortText(r.profile_picture) || !shortText(r.user_id)) return null;
  for (const m of r.media) {
    if (!m || typeof m !== "object" || Array.isArray(m)) return null;
    const vals = Object.values(m as Record<string, unknown>);
    if (vals.length > 12 || !vals.every(shortText)) return null;
  }
  const sig = (r.media[0] as { sig?: unknown }).sig;
  return typeof sig === "string" && /^[0-9a-f]{64}$/.test(sig) ? sig : null;
}

function mac(k: string, r: MarkedFields): string | null {
  // To the millisecond, whether the read time comes back as text (PostgREST) or as a Date (a direct Postgres client).
  const at = new Date(r.fetched_at as string | Date).getTime();
  if (!Number.isFinite(at) || typeof r.user_id !== "string" || typeof r.handle !== "string") return null;
  const shown = createHash("sha256").update(stable({
    display_name: r.display_name ?? null, profile_picture: r.profile_picture ?? null,
    followers: typeof r.followers === "number" ? r.followers : r.followers == null ? null : Number(r.followers), media: postsOf(r.media),
  })).digest("hex");
  // The read time as a number: the database gives a timestamp back in its own format.
  return createHmac("sha256", k).update(`competitor-snapshot:v1:${r.user_id}:-:${r.handle}:${at}:${shown}`).digest("hex");
}

/**
 * The posts as the server stores them: the mark on the first one, or alone ([{ sig }]) for an account with no posts,
 * so its read is reused for six hours like any other. Null without a key (nothing is marked).
 */
export function markedMedia(r: Omit<MarkedFields, "media"> & { media: IgCompetitorPost[] }): (IgCompetitorPost & { sig?: string })[] | null {
  const k = key();
  if (!k) return null;
  const plain = postsOf(r.media) as IgCompetitorPost[];
  const sig = mac(k, { ...r, media: plain });
  if (!sig) return null;
  return plain.length ? [{ ...plain[0], sig }, ...plain.slice(1)] : [{ sig } as unknown as IgCompetitorPost & { sig: string }];
}

/** Whether a stored snapshot row carries the server's mark for exactly these fields. Constant-time; never logged. */
export function snapshotMarked(r: Partial<MarkedFields> | null | undefined): boolean {
  try {
    if (!r) return false;
    const sig = markable(r);
    if (!sig) return false;
    const k = key();
    if (!k) return false;
    const want = mac(k, r as MarkedFields);
    if (!want) return false;
    const a = Buffer.from(want), b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** The posts without the server's mark, for everything that shows or uses them. */
export function unmarked<T>(media: T[] | null | undefined): T[] {
  return Array.isArray(media) ? (postsOf(media) as T[]) : [];
}

// ------------------------------------------------------------------------------------------- the writes ----

/** What Business Discovery answered for one account, as lib/igCompetitorData.ts reads it, and when. */
export type SnapshotRead = {
  account: Pick<IgDiscoveryAccount, "username" | "name" | "biography" | "profilePicture" | "followers" | "mediaCount">;
  media: IgCompetitorPost[];
  stats: { postsPerWeek: number | null; medianEngagement: number | null; engagementRate: number | null };
  fetchedAt: string;
};

/**
 * Save one account's Business Discovery read for the writer's owner, with the server's mark. Built only from the
 * answer the server got (lib/igCompetitorData.ts passes Meta's account as it came). False when not written.
 */
export async function saveSnapshot(w: CacheWriter, read: SnapshotRead): Promise<boolean> {
  if (!valid(w)) return false;
  const svc = createServiceClient();
  if (!svc) return false;
  const handle = String(read.account.username ?? "").toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(handle)) return false;
  const fields = {
    user_id: w.ownerId, handle, display_name: read.account.name ?? null, profile_picture: read.account.profilePicture ?? null,
    followers: read.account.followers ?? null, fetched_at: read.fetchedAt,
  };
  const media = markedMedia({ ...fields, media: read.media }) ?? postsOf(read.media);
  try {
    const { error } = await svc.from("ig_competitor_snapshots").upsert(
      {
        ...fields, biography: read.account.biography ?? null, media_count: read.account.mediaCount ?? null,
        posts_per_week: read.stats.postsPerWeek, median_engagement: read.stats.medianEngagement, engagement_rate: read.stats.engagementRate, media,
      },
      { onConflict: "user_id,handle" },
    );
    return !error;
  } catch {
    return false;
  }
}

/**
 * The workspace a research run's rows go to: given by the run (lib/discoveryRun.ts wsId), owned by the writer's
 * owner, and the writer's own workspace when the writer has one. Null to write without a workspace (only before the
 * competitors migration, when the run passes none: with the migration the column is required); false when refused.
 */
async function runWorkspace(svc: Supa, w: CacheWriter, wsId: string | null): Promise<string | null | false> {
  if (!wsId) return null;
  if (w.workspaceId && w.workspaceId !== wsId) return false;
  const { data, error } = await svc.from("workspaces").select("id").eq("id", wsId).eq("owner_id", w.ownerId).maybeSingle();
  return error || !data ? false : wsId;
}

/**
 * Save a research run's accounts and content for the writer's owner and workspace (upsert, never replace: web
 * research returns a different slice of the market on every run, so deleting first could lose the best finds), then
 * prune what is older than 30 days (accounts) and 14 days (content). Every field comes from the run's own results.
 * False when refused or a write failed (best effort for the caller).
 */
export async function saveDiscovery(w: CacheWriter, run: { wsId: string | null; accounts: ScoredAccount[]; content: ScoredContent[]; ranAt: string }, now = new Date()): Promise<boolean> {
  if (!valid(w)) return false;
  const svc = createServiceClient();
  if (!svc) return false;
  try {
    const ws = await runWorkspace(svc, w, run.wsId);
    if (ws === false) return false;
    // onConflict targets match the primary key in force (competitors-workspaces.sql widens it with workspace_id).
    const wsCol: Record<string, unknown> = ws ? { workspace_id: ws } : {};
    let ok = true;
    if (run.accounts.length) {
      const { error } = await svc.from("discovered_accounts").upsert(
        run.accounts.map((a) => ({
          user_id: w.ownerId, ...wsCol, platform: a.platform, platform_account_id: a.platformAccountId,
          handle: a.handle, display_name: a.displayName, profile_image: a.profileImage,
          profile_url: a.profileUrl, followers: a.followers, location: a.location,
          category: a.category, classification: a.classification,
          relevance_score: a.relevanceScore, relevance_reasons: a.relevanceReasons,
          data_source: a.dataSource, last_checked: run.ranAt,
        })),
        { onConflict: ws ? "user_id,workspace_id,platform,platform_account_id" : "user_id,platform,platform_account_id" },
      );
      ok = ok && !error;
    }
    if (run.content.length) {
      const { error } = await svc.from("discovered_content").upsert(
        run.content.map((c) => ({
          user_id: w.ownerId, ...wsCol, content_url: c.contentUrl, platform: c.platform,
          account_handle: c.accountHandle, account_name: c.accountName,
          account_image: c.accountImage, thumbnail_url: c.thumbnailUrl, title: c.title,
          published_at: c.publishedAt, content_type: c.contentType, views: c.views,
          likes: c.likes, comments: c.comments, multiplier: c.multiplier,
          relevance_score: c.relevanceScore, relevance_reasons: c.relevanceReasons,
          trend_tags: c.trendTags, why_recommended: c.why, data_source: c.dataSource,
          last_checked: run.ranAt,
        })),
        { onConflict: ws ? "user_id,workspace_id,content_url" : "user_id,content_url" },
      );
      ok = ok && !error;
    }
    // Prune by age so the list stays current without a single unlucky run wiping good accounts.
    const accountCutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const contentCutoff = new Date(now.getTime() - 14 * 86_400_000).toISOString();
    let pruneAcc = svc.from("discovered_accounts").delete().eq("user_id", w.ownerId).lt("last_checked", accountCutoff);
    let pruneCon = svc.from("discovered_content").delete().eq("user_id", w.ownerId).lt("last_checked", contentCutoff);
    if (ws) { pruneAcc = pruneAcc.eq("workspace_id", ws); pruneCon = pruneCon.eq("workspace_id", ws); }
    await pruneAcc;
    await pruneCon;
    return ok;
  } catch {
    return false;
  }
}
