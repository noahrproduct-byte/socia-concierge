// Server side of the growth engine, stage 1 (lib/growthEngine/state.ts, tests.ts): the numbers the caller already read,
// the Reel readings SOCIA kept, the strategy's experiments with their results, and the open opportunities. Read-only
// and no model. Its one platform call is the YouTube channel's recent uploads, cached briefly: the caller reads only
// six. A read that fails throws, so the Manager says it couldn't be read instead of "nothing". Server only.
import type { Ctx } from "../context";
import { cachedLive } from "../liveCache";
import { maxHistoryDays, type Entitlements } from "../entitlements";
import type { Sources } from "../api/sources";
import { experimentResults } from "../experimentsLoad";
import type { MainGoalId } from "../growth";
import { opportunitiesFor } from "../intel/opportunitiesLoad";
import { trustedTtVideos } from "../metrics/tiktok";
import { trialReelsByMedia } from "../publishing/db";
import type { GrowthStrategy } from "../strategy";
import { youtubeRecentUploads } from "../youtubeData";
import { FB_POST_LIMIT } from "../facebookSync";
import { TT_VIDEOS_KEPT } from "../tiktokAuth";
import { PERIOD_DAYS, cutShort, followerChange, growthState, postNumbers, type GrowthState, type ReelReading } from "./state";
import { loadLessons, pastQuestions } from "./store";
import { testsView, type TestsView } from "./tests";

const DAY = 86_400_000;
/** PostgREST returns at most this many rows a request. */
const PAGE = 1_000, MAX_PAGES = 4;
/** The most posts SOCIA can read at once on each platform (lib/instagramSync.ts, youtube.ts, tiktokAuth.ts). */
const READS = { instagram: 50, youtube: 50, tiktok: TT_VIDEOS_KEPT, facebook: FB_POST_LIMIT };

export type GrowthView = GrowthState & TestsView;

/** The Reel readings for the two compared periods (SOCIA writes none for collab posts). */
async function readings(ctx: Ctx, igUserId: string | null, now: Date): Promise<ReelReading[]> {
  if (!igUserId) return [];
  const since = new Date(now.getTime() - (2 * PERIOD_DAYS + 10) * DAY).toISOString();
  const out: ReelReading[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await ctx.client.from("reel_history").select("media_id, posted_at, retrieved_at, views, reach, comments, saved, shares")
      .eq("user_id", ctx.ownerId).eq("ig_user_id", igUserId).gte("posted_at", since)
      .order("media_id", { ascending: true }).order("day", { ascending: true }).range(i * PAGE, (i + 1) * PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as ReelReading[]));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}

export async function loadGrowth(ctx: Ctx, ent: Entitlements, src: Sources, brand: { goal: MainGoalId | null; strategy: GrowthStrategy | null }): Promise<GrowthView> {
  const now = src.now, media = src.ig?.media ?? [], wsId = ctx.workspace?.id ?? null;
  const [rows, exps, opps, uploads, past, lessons] = await Promise.all([
    readings(ctx, src.ig?.snap.ig_user_id ?? null, now),
    experimentResults(ctx.client, ctx.ownerId, wsId, brand.strategy, now),
    opportunitiesFor(ctx, now).catch(() => []),
    src.yt ? cachedLive(ctx.ownerId, ["growth-yt", wsId], () => youtubeRecentUploads(ctx.client, ctx.ownerId, READS.youtube, wsId ?? undefined), (v) => v.length > 0).then((c) => c?.value ?? [], () => []) : Promise.resolve([]),
    pastQuestions(ctx.client, ctx.ownerId, wsId).catch(() => []),
    // Null when they couldn't be read, which the page says.
    loadLessons(ctx.client, ctx.ownerId, wsId, brand.strategy, now, undefined, 50),
  ]);
  // Every Instagram post this reads, checked against SOCIA's own record of trials.
  const trials = new Set((await trialReelsByMedia(ctx.client, ctx.ownerId, [...new Set([...media.flatMap((m) => (m.id ? [m.id] : [])), ...rows.map((r) => r.media_id)])], { strict: true })).keys());
  // Uploads that couldn't be read are left out: the caller's six newest can't stand for the channel.
  const yt = uploads, fb = src.fb?.snap.posts ?? [];
  const tt = src.tt ? trustedTtVideos(src.tt as Parameters<typeof trustedTtVideos>[0]).videos : [];
  const readable = {
    instagram: cutShort(media.filter((m) => !m.collab_owner).map((m) => m.timestamp), READS.instagram, now) ?? undefined,
    youtube: cutShort(yt.map((v) => v.publishedAt), READS.youtube, now) ?? undefined,
    tiktok: cutShort(tt.map((v) => v.createdAt), READS.tiktok, now) ?? undefined,
    facebook: cutShort(fb.map((p) => p.created_time), READS.facebook, now) ?? undefined,
  };
  const since = new Date(now.getTime() - PERIOD_DAYS * DAY).toISOString().slice(0, 10);
  const state = growthState({
    goal: brand.goal, readings: rows.filter((r) => !trials.has(r.media_id)), now, readable, historyDays: maxHistoryDays(ent),
    posts: postNumbers({ ig: media, fb, yt, tt }, trials),
    followers: followerChange("instagram", (src.ig?.daily ?? []).filter((d) => d.day >= since)),
  });
  return { ...state, ...testsView(exps, brand.strategy?.experiments ?? [], opps, now, past, lessons) };
}

