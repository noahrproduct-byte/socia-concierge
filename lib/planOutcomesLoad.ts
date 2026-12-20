// Server-side loaders for post results and plan outcomes. They gather the rows
// SOCIA already stores (scheduled posts, their destinations, the Instagram and
// Facebook snapshots, the owner's YouTube uploads) and hand them to the pure
// functions in lib/postResults.ts and lib/planOutcomes.ts. Live YouTube reads
// go through the short-lived cache.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Deliverable } from "./schema";
import type { ScheduledPost } from "./scheduling";
import type { Platform } from "./publishing/types";
import { loadDestinationRows, rowToDestination, trialReelsByMedia, type DestinationRow } from "./publishing/db";
import { deletedResultFromJson } from "./platformDelete/frozen";
import { getIgSnapshot } from "./instagramSync";
import { getFbSnapshot } from "./facebookSync";
import { youtubeRecentUploads, youtubeVideoStats } from "./youtubeData";
import { storedTikTok } from "./tiktokData";
import { cachedLive } from "./liveCache";
import { EMPTY_SOURCES, destinationLine, type MeasureSources, type ResultLine } from "./postResults";
import { buildPlanOutcome, type DestinationLite, type PlanOutcome } from "./planOutcomes";
import { timed } from "./timing";
import { scopeToWorkspace } from "./workspaces";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

const toLite = (r: DestinationRow): DestinationLite => ({
  postId: r.post_id,
  platform: r.platform as Platform,
  accountId: r.account_id,
  status: r.status,
  externalPostId: r.external_post_id,
  publishedAt: r.published_at,
  permalink: r.permalink,
  deletedAt: r.deleted_at ?? null,
  deletedResult: rowToDestination(r).deletedResult ?? null,
});

/** strict: a read that fails throws, for a caller that would otherwise report "nothing posted". */
export type ReadOptions = { strict?: boolean };

/** Destination rows for these posts; none when the table is missing or unreadable. */
export async function loadDestinationsLite(supabase: Supa, postIds: string[]): Promise<DestinationLite[]> {
  if (!postIds.length) return [];
  try {
    return (await loadDestinationRows(supabase, postIds)).map(toLite);
  } catch {
    return [];
  }
}

/** Which platforms have a published post among these destinations / legacy rows, and the YouTube ids. */
function needsOf(posts: ScheduledPost[], dests: DestinationLite[]): { platforms: Set<Platform>; youtubeIds: string[] } {
  const platforms = new Set<Platform>();
  const youtubeIds: string[] = [];
  for (const d of dests) {
    // A post deleted from its platform keeps its frozen result; nothing is read for it.
    if (d.status !== "published" || !d.externalPostId || d.deletedAt) continue;
    platforms.add(d.platform);
    if (d.platform === "youtube") youtubeIds.push(d.externalPostId);
  }
  if (posts.some((p) => p.status === "published" && p.published_media_id && !p.deleted_at)) platforms.add("instagram");
  return { platforms, youtubeIds };
}

/**
 * The platform data needed to measure these posts. Only platforms with a
 * published post are read; Instagram and Facebook come from the stored
 * snapshots, YouTube from the owner's channel (cached briefly).
 */
export async function loadMeasureSources(supabase: Supa, ownerId: string, workspaceId: string | null, posts: ScheduledPost[], dests: DestinationLite[], opts: ReadOptions = {}): Promise<MeasureSources> {
  const { platforms, youtubeIds } = needsOf(posts, dests);
  if (!platforms.size) return EMPTY_SOURCES;
  const [ig, fb, yt, tt] = await Promise.all([
    platforms.has("instagram") ? timed("results.instagram", () => getIgSnapshot(supabase, ownerId, workspaceId)).catch(() => null) : Promise.resolve(null),
    platforms.has("facebook") ? timed("results.facebook", () => getFbSnapshot(supabase, ownerId, workspaceId ?? undefined)).catch(() => null) : Promise.resolve(null),
    platforms.has("youtube")
      ? cachedLive(ownerId, ["yt-results", workspaceId, [...youtubeIds].sort().join(",")], async () => {
          const [videos, recent] = await Promise.all([youtubeVideoStats(supabase, ownerId, youtubeIds, workspaceId ?? undefined), youtubeRecentUploads(supabase, ownerId, 25, workspaceId ?? undefined)]);
          return { videos, recent };
        }, (v) => Object.keys(v.videos).length > 0 && v.recent.length > 0).catch(() => null)
      : Promise.resolve(null),
    platforms.has("tiktok") ? storedTikTok(supabase, ownerId, workspaceId).catch(() => null) : Promise.resolve(null),
  ]);
  const trials = ig ? new Set((await trialReelsByMedia(supabase, ownerId, ig.media.flatMap((m) => (m.id ? [m.id] : [])), opts)).keys()) : undefined;
  return {
    trials,
    from: {
      ...(ig ? { instagram: { account: ig.ig_user_id, at: ig.media_read_at ?? null } } : {}),
      ...(fb ? { facebook: { account: fb.page_id, at: fb.last_synced_at } } : {}),
      ...(yt ? { youtube: { account: null, at: yt.fetchedAt } } : {}),
      ...(tt ? { tiktok: { account: tt.account, at: tt.at } } : {}),
    },
    tiktok: tt?.videos ?? null,
    instagram: ig ? ig.media : null,
    facebook: fb?.status === "connected" ? fb.posts : null,
    youtube: yt?.value.videos ?? null,
    youtubeRecent: yt?.value.recent ?? null,
  };
}

export type PostResult = ResultLine & { platform: Platform };

/** Headline result per published post (best measured multiplier, else first), for the Calendar. */
export function resultsForPosts(posts: ScheduledPost[], dests: DestinationLite[], sources: MeasureSources, now: Date = new Date()): Map<string, PostResult> {
  const byPost = new Map<string, DestinationLite[]>();
  for (const d of dests) byPost.set(d.postId, [...(byPost.get(d.postId) ?? []), d]);
  const out = new Map<string, PostResult>();
  for (const p of posts) {
    const published = (byPost.get(p.id) ?? []).filter((d) => d.status === "published" && d.externalPostId);
    if (!published.length && p.status === "published" && p.published_media_id) {
      published.push({ postId: p.id, platform: "instagram", status: "published", externalPostId: p.published_media_id, publishedAt: p.updated_at, permalink: p.permalink, deletedAt: p.deleted_at ?? null, deletedResult: deletedResultFromJson(p.deleted_result) });
    }
    if (!published.length) continue;
    const lines = published.map((d) => ({ platform: d.platform, ...destinationLine({ ...d, externalPostId: d.externalPostId! }, sources, now) }));
    const measured = lines.filter((l) => l.measured);
    const best = measured.filter((l) => l.multiplier != null).sort((a, b) => (b.multiplier ?? 0) - (a.multiplier ?? 0))[0] ?? measured[0] ?? lines[0];
    out.set(p.id, best);
  }
  return out;
}

type PlanRow = { id: string; data: Deliverable; created_at: string };

/** Outcomes for several plans at once (the history list, the dashboard). */
export async function loadPlanOutcomes(supabase: Supa, ownerId: string, workspaceId: string | null, plans: PlanRow[], now: Date = new Date(), opts: ReadOptions = {}): Promise<Map<string, PlanOutcome>> {
  const out = new Map<string, PlanOutcome>();
  if (!plans.length) return out;
  let posts: ScheduledPost[] = [];
  try {
    // Only this brand's posts count toward its plans, whatever plan id a post carries.
    const { data, error } = await scopeToWorkspace(supabase
      .from("scheduled_posts")
      .select("*")
      .eq("user_id", ownerId)
      .in("plan_id", plans.map((p) => p.id))
      .neq("status", "cancelled"), workspaceId)
      .limit(500);
    if (error) throw error;
    posts = (data ?? []) as ScheduledPost[];
  } catch (e) {
    if (opts.strict) throw e;
    posts = [];
  }
  const ids = posts.map((p) => p.id);
  const dests = opts.strict && ids.length ? (await loadDestinationRows(supabase, ids)).map(toLite) : await loadDestinationsLite(supabase, ids);
  // Posts the person linked from their own account (Already posted) are measured like SOCIA's own.
  const linked: DestinationLite[] = plans.flatMap((pl) => (pl.data.weeklyPlan ?? []).flatMap((it) => (it.posted?.source === "platform" && it.posted.mediaId
    ? [{ postId: `posted:${pl.id}`, platform: it.posted.platform ?? ("instagram" as const), status: "published", externalPostId: it.posted.mediaId, publishedAt: it.posted.publishedAt ?? it.posted.at, permalink: it.posted.url ?? null }]
    : [])));
  const sources = await loadMeasureSources(supabase, ownerId, workspaceId, posts, [...dests, ...linked], opts);
  // Oldest first, sharing what was learned: a post linked from two plans counts for the first one only.
  const learned = new Set<string>();
  for (const plan of [...plans].sort((a, b) => a.created_at.localeCompare(b.created_at))) out.set(plan.id, buildPlanOutcome(plan, posts, dests, sources, now, learned));
  return out;
}

export async function loadPlanOutcome(supabase: Supa, ownerId: string, workspaceId: string | null, plan: PlanRow, now: Date = new Date()): Promise<PlanOutcome> {
  return (await loadPlanOutcomes(supabase, ownerId, workspaceId, [plan], now)).get(plan.id)!;
}


/** The owner's most recent plans in this workspace with their outcomes, newest first. */
export async function recentPlanOutcomes(supabase: Supa, ownerId: string, workspaceId: string | null, limit = 2, now: Date = new Date()): Promise<PlanOutcome[]> {
  let plans: PlanRow[] = [];
  try {
    let q = supabase.from("plans").select("id, data, created_at").eq("user_id", ownerId);
    if (workspaceId) q = q.eq("workspace_id", workspaceId);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(limit);
    if (error) throw error;
    plans = (data ?? []) as PlanRow[];
  } catch {
    // plans table or workspace_id column may be missing: no outcomes to learn from
    return [];
  }
  const map = await loadPlanOutcomes(supabase, ownerId, workspaceId, plans, now);
  return plans.map((p) => map.get(p.id)!).filter(Boolean);
}
