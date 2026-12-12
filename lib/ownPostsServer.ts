// The brand's own recent published posts on every connected platform, for "Already posted" and the Planner's
// "It looks like you've already posted this video". Read from what SOCIA already keeps: the Instagram and Facebook
// snapshots, the TikTok videos the daily sync stored, and YouTube's recent uploads through the same short cache the
// results use (one read every 15 minutes at most). No new connection, no AI. Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getIgSnapshot } from "./instagramSync";
import { getFbSnapshot } from "./facebookSync";
import { youtubeRecentUploads } from "./youtubeData";
import { storedTikTokVideos } from "./tiktokData";
import { cachedLive } from "./liveCache";
import { scopeToWorkspace } from "./workspaces";
import { loadDestinationsLite } from "./planOutcomesLoad";
import { postKey, type OwnPost, type PostPlatform } from "./planPosted";

type Supa = SupabaseClient;
const clip = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 200);

export async function ownRecentPosts(supabase: Supa, ownerId: string, workspaceId: string | null): Promise<{ posts: OwnPost[]; connected: PostPlatform[]; taken: string[] }> {
  const [ig, fb, yt, tt, published] = await Promise.all([
    getIgSnapshot(supabase, ownerId, workspaceId).catch(() => null),
    getFbSnapshot(supabase, ownerId, workspaceId ?? undefined).catch(() => null),
    cachedLive(ownerId, ["own-yt-recent", workspaceId], () => youtubeRecentUploads(supabase, ownerId, 15, workspaceId ?? undefined), (v) => v.length > 0).catch(() => null),
    storedTikTokVideos(supabase, ownerId, workspaceId).catch(() => []),
    socialPublished(supabase, ownerId, workspaceId).catch(() => []),
  ]);
  const posts: OwnPost[] = [
    ...(ig?.media ?? []).filter((m) => m.id && !m.collab_owner).slice(0, 20).map((m): OwnPost => ({
      id: String(m.id), platform: "instagram", caption: clip(m.caption), timestamp: m.timestamp ?? null, permalink: m.permalink ?? null,
      thumb: m.thumbnail_url ?? (m.media_type === "IMAGE" ? m.media_url ?? null : null), type: m.media_type ?? null,
    })),
    ...(fb?.status === "connected" ? fb.posts : []).filter((p) => p.id).slice(0, 15).map((p): OwnPost => ({
      id: String(p.id), platform: "facebook", caption: clip(p.message), timestamp: p.created_time ?? null, permalink: p.permalink_url ?? null, thumb: p.full_picture ?? null, type: p.status_type ?? null,
    })),
    ...(yt?.value ?? []).slice(0, 15).map((v): OwnPost => ({
      id: v.videoId, platform: "youtube", caption: clip(v.title), timestamp: v.publishedAt, permalink: `https://www.youtube.com/watch?v=${v.videoId}`, thumb: v.thumb, type: "VIDEO",
    })),
    ...tt.slice(0, 15).map((v): OwnPost => ({ id: v.id, platform: "tiktok", caption: clip(v.caption), timestamp: v.createdAt, permalink: v.url, thumb: v.cover, type: "VIDEO" })),
  ].sort((a, b) => Date.parse(b.timestamp ?? "") - Date.parse(a.timestamp ?? ""));
  const connected: PostPlatform[] = [
    ...(ig ? ["instagram" as const] : []), ...(fb?.status === "connected" ? ["facebook" as const] : []),
    ...(yt?.value?.length ? ["youtube" as const] : []), ...(tt.length ? ["tiktok" as const] : []),
  ];
  return { posts, connected, taken: published };
}

/** Posts SOCIA itself published in the last 90 days: already tied to their Calendar entry, never offered again. */
async function socialPublished(supabase: Supa, ownerId: string, workspaceId: string | null): Promise<string[]> {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data } = await scopeToWorkspace(supabase.from("scheduled_posts").select("id, published_media_id").eq("user_id", ownerId).eq("status", "published").gte("scheduled_at", since), workspaceId).limit(300);
  const rows = (data ?? []) as { id: string; published_media_id: string | null }[];
  const dests = await loadDestinationsLite(supabase, rows.map((r) => r.id));
  return [
    ...rows.filter((r) => r.published_media_id).map((r) => postKey({ platform: "instagram", id: r.published_media_id! })),
    ...dests.filter((d) => d.externalPostId).map((d) => postKey({ platform: d.platform, id: d.externalPostId! })),
  ];
}
