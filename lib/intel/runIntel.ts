// One intelligence run for the brand in ctx: load the connected accounts the
// way Analytics does, run the producers, store the findings, and record the
// run in intelligence_jobs. No AI call: every finding here comes from
// deterministic detectors over the account's own data.
//
// Server only.

import type { Ctx } from "../context";
import { getEntitlements } from "../entitlements";
import { loadSources } from "../api/sources";
import { buildInsights, displayTitle } from "../overview";
import { median } from "../metrics";
import { interactionsTotal } from "../engagement";
import { fromOverviewInsights, zeroViewDiagnostics, type RecentPost } from "./producers";
import { storeInsights, startJob, finishJob } from "./insightStore";
import type { InsightDraft, InsightPost } from "./insight";
import { readStrategy } from "../strategyLoad";
import { loadExperiments } from "../experimentsLoad";
import { recordExperiments } from "../growthEngine/store";
import { EXPERIMENTS_PRODUCER, experimentInsights } from "../experiments";
import { loadLessons } from "../growthEngine/store";
import { recordSince } from "../growthEngine/since";
import { LESSONS_PRODUCER, lessonInsights, withoutLessons } from "../growthEngine/lessons";
import { INSIGHT_PLATFORMS } from "./platforms";

export const PRODUCERS = ["overview", "diagnostics"];

export type IntelRun = { tableReady: boolean; found: number; added: number; updated: number; superseded: number; platforms: string[] };

/** What started a run, kept on its job row: "welcome" is the welcome after the first payment (lib/welcomeSetupLoad.ts). */
export type IntelTrigger = "onboarding" | "manual" | "cron" | "welcome";

/** `jobId`: a job row the caller already made for this run (so its start is seen at once); otherwise one is made here. */
export async function runInsights(ctx: Ctx, trigger: IntelTrigger, opts: { jobId?: string } = {}): Promise<IntelRun> {
  const job = opts.jobId ?? (await startJob(ctx, "refresh_insights", trigger).catch(() => null));
  try {
    const ent = await getEntitlements(ctx.client, ctx.ownerId);
    const src = await loadSources(ctx, ent, { days: 30, platforms: [...INSIGHT_PLATFORMS] });
    const drafts: InsightDraft[] = [];
    const platforms: string[] = [];

    if (src.ig) {
      platforms.push("instagram");
      const media = src.ig.media.filter((m) => m.timestamp);
      const postsById = new Map<string, InsightPost>(
        media.filter((m) => m.id).map((m) => [m.id!, { platform: "instagram", id: m.id!, title: displayTitle(m.caption ?? "") || "Untitled post", permalink: m.permalink ?? null }]),
      );
      const baseline = median(media.map(interactionsTotal));
      const found = buildInsights({ media, baseline, location: src.profile?.brand_detail?.location ?? null, handle: src.ig.snap.username });
      drafts.push(...fromOverviewInsights(found, { handle: src.ig.snap.username, syncedAt: src.ig.snap.last_synced_at, postsById }));
      const recent: RecentPost[] = media.map((m) => ({
        platform: "instagram",
        id: m.id ?? "",
        title: displayTitle(m.caption ?? ""),
        permalink: m.permalink ?? null,
        publishedAt: m.timestamp ?? null,
        // Only a reported count: a missing views metric is not a zero.
        views: m.insights?.views ?? null,
        format: m.media_product_type === "REELS" || m.media_type === "VIDEO" ? "Reel" : "Post",
      }));
      drafts.push(...zeroViewDiagnostics(recent.filter((p) => p.id), src.ig.snap.last_synced_at, src.now));
    }
    if (src.yt) {
      platforms.push("youtube");
      const recent: RecentPost[] = (src.yt.topVideos ?? []).map((v) => ({
        platform: "youtube",
        id: v.videoId,
        title: v.title,
        permalink: `https://youtu.be/${v.videoId}`,
        publishedAt: v.publishedAt,
        views: v.views,
        format: v.durationSec != null && v.durationSec <= 60 ? "Short" : "Video",
      }));
      drafts.push(...zeroViewDiagnostics(recent, src.now.toISOString(), src.now));
    }

    const stored = await storeInsights(ctx, PRODUCERS, drafts, src.now);
    // What the strategy's experiments have shown, under their own producer so
    // a verdict that changes reads as new learning (lib/experiments.ts).
    const strategy = await readStrategy(ctx).catch(() => null);
    const read = await loadExperiments(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, strategy, src.now).catch(() => null);
    // The lasting record and the day's numbers for each test post (supabase/growth-experiments.sql); never fails the run.
    if (read) await recordExperiments(ctx, strategy, read.rows, read.posts, src.now).catch((e) => console.error("[growth] record", (e as Error)?.message ?? e));
    // Whether each lesson still holds in the regular posts built on it, kept before the lessons are read; never fails the run.
    await recordSince(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, strategy, src.now).catch((e) => console.error("[growth] since", (e as Error)?.message ?? e));
    // What ended experiments taught, kept as findings while the record lasts. Only when the strategy was read: without
    // it a running experiment would look ended (running ones are the experiments producer's).
    // A failed read (null) stores nothing, so the lessons already kept aren't marked as no longer showing.
    const learned = strategy ? await loadLessons(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, strategy, src.now, undefined, 50) : null;
    const lessons = learned ? lessonInsights(learned, src.now) : null;
    // One finding for each experiment: the lesson once it has ended, so the two never advise opposite things.
    // When the test posts or the lessons couldn't be read, nothing is stored: what was kept stays as it was.
    const exp = read && (learned || !strategy) ? experimentInsights(withoutLessons(read.rows, learned), src.now) : null;
    const expStored = exp ? await storeInsights(ctx, [EXPERIMENTS_PRODUCER], exp, src.now).catch(() => ({ added: 0, updated: 0, superseded: 0 })) : { added: 0, updated: 0, superseded: 0 };
    const lessonsStored = lessons ? await storeInsights(ctx, [LESSONS_PRODUCER], lessons, src.now).catch(() => ({ added: 0, updated: 0, superseded: 0 })) : { added: 0, updated: 0, superseded: 0 };
    const run: IntelRun = {
      ...stored,
      added: stored.added + expStored.added + lessonsStored.added, updated: stored.updated + expStored.updated + lessonsStored.updated, superseded: stored.superseded + expStored.superseded + lessonsStored.superseded,
      found: drafts.length + (exp?.length ?? 0) + (lessons?.length ?? 0), platforms,
    };
    await finishJob(ctx, job, { ok: true, result: run }).catch(() => undefined);
    return run;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await finishJob(ctx, job, { ok: false, error: msg }).catch(() => undefined);
    throw e;
  }
}
