// Server-side readers for the signed-in user's own TikTok connection: a valid
// access token (refreshed when near expiry) and a profile + videos sync that
// writes the public counts onto the connection row. Never sends tokens down.

import type { SupabaseClient } from "@supabase/supabase-js";
import { TT_VIDEOS_KEPT, fetchMyProfile, fetchMyVideos, refreshAccessToken, type TtTokenResult, type TtProfile, type TtVideo } from "./tiktokAuth";
import { activeWorkspaceId, workspacesEnabled } from "./workspaces";
import { ttCountsWithheld, trustedTtVideos } from "./metrics/tiktok";
import { carryBases, observeDay, type ObservedDay, type TtVideoWithBase } from "./tiktokDaily";

export type TikTokAccess = {
  token: string;
  openId: string | null;
  scopes: string[] | null;
  /** TikTok refused to renew this connection: the token is dead until the person connects again. */
  refused?: boolean;
};

type ConnRow = {
  open_id: string | null;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
  refresh_expires_at?: string | null;
  scopes?: string[] | null;
  plan_suspended_at?: string | null;
};

/** Renewals under way in this process, by renewal token: TikTok gives each token one answer, so two callers share it. */
const renewing = new Map<string, Promise<TtTokenResult>>();
function renew(refreshToken: string): Promise<TtTokenResult> {
  const going = renewing.get(refreshToken);
  if (going) return going;
  const p = refreshAccessToken(refreshToken).finally(() => { setTimeout(() => renewing.delete(refreshToken), 5000).unref?.(); });
  renewing.set(refreshToken, p);
  return p;
}
/** How long a refused caller waits for another server's renewal to be saved before calling the connection dead. */
const SETTLE_WAITS = [0, 600, 1400];

async function readConnRow(supabase: SupabaseClient, userId: string, workspaceId?: string | null): Promise<ConnRow | null> {
  // Workspace scoping when Brand Workspaces are enabled (one TikTok account
  // per workspace): the workspace asked for, else the owner's active one;
  // otherwise the one row per user.
  const wsId = workspaceId !== undefined ? workspaceId : (await workspacesEnabled(supabase)) ? await activeWorkspaceId(supabase, userId) : null;
  const full = "open_id, access_token, refresh_token, token_expires_at, refresh_expires_at, scopes, plan_suspended_at";
  let q = supabase.from("tiktok_connections").select(full).eq("user_id", userId);
  if (wsId) q = q.eq("workspace_id", wsId);
  const { data, error } = await q.limit(1);
  if (!error) return ((data as ConnRow[] | null) ?? [])[0] ?? null;
  // Pre-migration schema (no plan_suspended_at / scopes): read what exists.
  let lq = supabase.from("tiktok_connections").select("open_id, access_token, refresh_token, token_expires_at").eq("user_id", userId);
  if (wsId) lq = lq.eq("workspace_id", wsId);
  const { data: legacy } = await lq.limit(1);
  return ((legacy as ConnRow[] | null) ?? [])[0] ?? null;
}

/**
 * A usable access token for the user's TikTok account, or null when there is
 * no connection or it is paused by the plan. Refreshes when under 2 minutes
 * remain; TikTok rotates the refresh token on every refresh, so the new one is
 * always stored, and a write that fails is tried again and then logged: losing
 * it would end the connection. When TikTok refuses the renewal, another run may
 * have renewed it a moment earlier, so the row is read again over two seconds
 * before the connection is called dead (`refused`). That is then recorded on the
 * row (refresh_expires_at), so every page says the same (lib/tiktokFreshness.ts).
 */
export async function tiktokAccessToken(supabase: SupabaseClient, userId: string, workspaceId?: string | null): Promise<TikTokAccess | null> {
  const row = await readConnRow(supabase, userId, workspaceId);
  if (!row?.access_token) return null;
  if (row.plan_suspended_at != null) return null;
  const scopes = Array.isArray(row.scopes) ? row.scopes : null;
  const current = { token: row.access_token, openId: row.open_id, scopes };

  const expMs = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  if (expMs - Date.now() > 120_000) return current;
  // Expired with nothing to renew it: as ended as a refusal.
  if (!row.refresh_token) { await markEnded(supabase, userId, row); return { ...current, refused: true }; }

  const res = await renew(row.refresh_token);
  if (!res.tokens) {
    if (!res.refused) return current;
    for (const wait of SETTLE_WAITS) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const again = await readConnRow(supabase, userId, workspaceId).catch(() => null);
      if (again?.access_token && again.refresh_token !== row.refresh_token) {
        return { token: again.access_token, openId: again.open_id, scopes: Array.isArray(again.scopes) ? again.scopes : scopes };
      }
    }
    await markEnded(supabase, userId, row);
    return { ...current, refused: true };
  }
  const tok = res.tokens;
  // Scope the token write to THIS account's row (open_id), so refreshing one
  // workspace's TikTok never overwrites another workspace's token.
  const save = async (): Promise<boolean> => {
    let uq = supabase
    .from("tiktok_connections")
    .update({
      access_token: tok.access_token,
      token_expires_at: new Date(Date.now() + tok.expiresIn * 1000).toISOString(),
      ...(tok.refresh_token ? { refresh_token: tok.refresh_token } : {}),
      // Always written: it also clears a recorded refusal.
      refresh_expires_at: tok.refreshExpiresIn != null ? new Date(Date.now() + tok.refreshExpiresIn * 1000).toISOString() : null,
      ...(tok.scopes.length ? { scopes: tok.scopes } : {}),
    })
    .eq("user_id", userId);
    if (row.open_id) uq = uq.eq("open_id", row.open_id);
    // Only over the token this renewal started from: a reconnect made meanwhile is newer.
    if (row.refresh_token) uq = uq.eq("refresh_token", row.refresh_token);
    return uq.then((r) => !r.error, () => false);
  };
  if (!(await save()) && !(await save())) console.error("TikTok token renewed but not saved: this connection may need reconnecting");
  return { token: tok.access_token, openId: row.open_id ?? tok.open_id, scopes: tok.scopes.length ? tok.scopes : scopes };
}

/** Records that TikTok ended this connection, on the row holding the refused token only. Best effort: the next try records it again. */
async function markEnded(supabase: SupabaseClient, userId: string, row: ConnRow): Promise<void> {
  if (row.refresh_expires_at && Date.parse(row.refresh_expires_at) <= Date.now()) return; // already recorded, with its first time
  let uq = supabase.from("tiktok_connections").update({ refresh_expires_at: new Date().toISOString() }).eq("user_id", userId);
  if (row.open_id) uq = uq.eq("open_id", row.open_id);
  if (row.refresh_token) uq = uq.eq("refresh_token", row.refresh_token);
  await uq.then(() => undefined, () => undefined);
}

/** Column patch for a fetched profile (shared by the callback and the sync). */
export function profileColumns(p: TtProfile): Record<string, unknown> {
  return {
    open_id: p.openId,
    union_id: p.unionId,
    display_name: p.displayName,
    username: p.username,
    avatar_url: p.avatar,
    profile_url: p.profileUrl,
    bio: p.bio,
    is_verified: p.isVerified,
    follower_count: p.followers,
    following_count: p.following,
    likes_count: p.likes,
    video_count: p.videos,
  };
}

/**
 * Refresh the stored profile counts and the latest videos. Best effort: a
 * failed read leaves the previous snapshot in place. Returns what was written.
 */
export async function syncTikTok(
  supabase: SupabaseClient,
  userId: string,
  workspaceId?: string | null,
  /** The stored list before this sync (with each video's day base), for the observed daily change. */
  previous?: TtVideoWithBase[] | null,
  now = new Date(),
): Promise<{ profile: TtProfile | null; videos: TtVideo[] | null; observed: ObservedDay | null; refused?: boolean }> {
  const auth = await tiktokAccessToken(supabase, userId, workspaceId);
  if (!auth) return { profile: null, videos: null, observed: null };
  // A dead connection: the reads below could only fail.
  if (auth.refused) return { profile: null, videos: null, observed: null, refused: true };
  const [profile, videos] = await Promise.all([fetchMyProfile(auth.token), fetchMyVideos(auth.token, TT_VIDEOS_KEPT)]);
  const patch: Record<string, unknown> = { last_synced_at: new Date().toISOString() };
  if (profile) Object.assign(patch, profileColumns(profile));
  // Each video keeps today's first-sync counts as its base (lib/tiktokDaily.ts).
  const observed = videos && previous !== undefined ? observeDay(previous, videos, profile?.likes, now) : null;
  // Each also carries when it was read: last_synced_at moves on a profile read alone.
  if (videos) patch.videos = (previous !== undefined ? carryBases(previous, videos, now, profile?.likes) : videos).map((v) => ({ ...v, readAt: patch.last_synced_at }));
  // Stored as TikTok sent them; readers treat this pattern as "not reported".
  // Logged (no tokens, no ids) so the cause can be checked in the server logs.
  if (videos && ttCountsWithheld(profile?.likes, videos)) {
    console.warn("TikTok video.list: every settled video reports 0 views while lifetime likes > 0", { videos: videos.length, scopes: auth.scopes?.join(",") ?? "unknown" });
  }
  if (profile || videos) {
    // Only the account we synced (open_id), never every TikTok row of the user.
    let uq = supabase.from("tiktok_connections").update(patch).eq("user_id", userId);
    if (auth.openId) uq = uq.eq("open_id", auth.openId);
    await uq.then(() => undefined, () => undefined);
  }
  return { profile, videos, observed };
}

/**
 * The TikTok videos SOCIA's daily sync stored for this account (no call to TikTok), newest first. Counts are dropped
 * when every video reports 0 views: that is TikTok withholding them, not real zeros (see ttCountsWithheld).
 */
export async function storedTikTokVideos(supabase: SupabaseClient, userId: string, workspaceId?: string | null): Promise<TtVideo[]> {
  return (await storedTikTok(supabase, userId, workspaceId)).videos;
}

/** The same videos with the account they belong to and when TikTok reported them (null when the sync didn't note it). */
export async function storedTikTok(supabase: SupabaseClient, userId: string, workspaceId?: string | null): Promise<{ videos: TtVideo[]; account: string | null; at: string | null }> {
  const none = { videos: [], account: null, at: null };
  try {
    const wsId = workspaceId !== undefined ? workspaceId : (await workspacesEnabled(supabase)) ? await activeWorkspaceId(supabase, userId) : null;
    let q = supabase.from("tiktok_connections").select("videos, likes_count, open_id").eq("user_id", userId);
    if (wsId) q = q.eq("workspace_id", wsId);
    const { data } = await q.limit(1);
    const row = ((data as { videos?: unknown; likes_count?: number | null; open_id?: string | null }[] | null) ?? [])[0];
    if (!row || !Array.isArray(row.videos)) return none;
    // Withheld counts (lib/metrics/tiktok.ts ttCountsWithheld) come back as not reported, never as zeros.
    return { videos: trustedTtVideos(row).videos.filter((v) => v && typeof v.id === "string"), account: row.open_id ?? null, at: (row.videos[0] as { readAt?: string } | undefined)?.readAt ?? null };
  } catch {
    return none;
  }
}
