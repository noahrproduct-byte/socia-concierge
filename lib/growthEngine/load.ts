// Server side of the growth engine, stage 1 (lib/growthEngine/state.ts, tests.ts): the numbers the caller already read,
// the Reel readings SOCIA kept, the strategy's experiments with their results, and the open opportunities. Read-only:
// no platform call of its own, no model, nothing stored. Server only.
import type { Ctx } from "../context";
import { maxHistoryDays, type Entitlements } from "../entitlements";
import type { Sources } from "../api/sources";
import { experimentResults } from "../experimentsLoad";
import type { MainGoalId } from "../growth";
import { opportunitiesFor } from "../intel/opportunitiesLoad";
import { trustedTtVideos } from "../metrics/tiktok";
import { trialReelsByMedia } from "../publishing/db";
import type { GrowthStrategy } from "../strategy";
import { PERIOD_DAYS, followerChange, growthState, postNumbers, type GrowthState, type ReelReading } from "./state";
import { testsView, type TestsView } from "./tests";

const DAY = 86_400_000;
/** PostgREST returns at most this many rows a request. */
const PAGE = 1_000, MAX_PAGES = 4;

export type GrowthView = GrowthState & TestsView;

/** The Reel readings for the two compared periods; none when the table can't be read. */
async function readings(ctx: Ctx, igUserId: string | null, now: Date): Promise<ReelReading[]> {
  if (!igUserId) return [];
  const since = new Date(now.getTime() - (2 * PERIOD_DAYS + 10) * DAY).toISOString();
  const out: ReelReading[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await ctx.client.from("reel_history").select("media_id, posted_at, retrieved_at, views, reach, comments, saved, shares")
      .eq("user_id", ctx.ownerId).eq("ig_user_id", igUserId).gte("posted_at", since)
      .order("media_id", { ascending: true }).order("day", { ascending: true }).range(i * PAGE, (i + 1) * PAGE - 1);
    if (error) return [];
    out.push(...((data ?? []) as ReelReading[]));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}

export async function loadGrowth(ctx: Ctx, ent: Entitlements, src: Sources, brand: { goal: MainGoalId | null; strategy: GrowthStrategy | null }): Promise<GrowthView> {
  const now = src.now, media = src.ig?.media ?? [];
  const [trials, rows, exps, opps] = await Promise.all([
    trialReelsByMedia(ctx.client, ctx.ownerId, media.flatMap((m) => (m.id ? [m.id] : []))),
    readings(ctx, src.ig?.snap.ig_user_id ?? null, now).catch(() => [] as ReelReading[]),
    experimentResults(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, brand.strategy, now).catch(() => []),
    opportunitiesFor(ctx, now).catch(() => []),
  ]);
  const since = new Date(now.getTime() - PERIOD_DAYS * DAY).toISOString().slice(0, 10);
  const state = growthState({
    goal: brand.goal, readings: rows, now, historyDays: maxHistoryDays(ent),
    posts: postNumbers({ ig: media, fb: src.fb?.snap.posts ?? null, yt: src.yt?.topVideos ?? null, tt: src.tt ? trustedTtVideos(src.tt as Parameters<typeof trustedTtVideos>[0]).videos : null }, new Set(trials.keys())),
    followers: followerChange("instagram", (src.ig?.daily ?? []).filter((d) => d.day >= since)),
  });
  return { ...state, ...testsView(exps, brand.strategy?.experiments ?? [], opps) };
}

