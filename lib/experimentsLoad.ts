// Server side of experiments (lib/experiments.ts): the test posts the recent plans tagged for each of the strategy's
// experiments, with what became of each (lib/planOutcomesLoad.ts), and the verdict. An experiment with versions is read
// version against version (lib/experimentVersions.ts). Read-only. Server only.

import { scopeToWorkspace } from "./workspaces";
import { loadPlanOutcomes } from "./planOutcomesLoad";
import type { PlanOutcome } from "./planOutcomes";
import type { Deliverable } from "./schema";
import type { GrowthStrategy } from "./strategy";
import { evaluateExperiment, onOnePlatform, type ExperimentRow, type ExperimentTest, type PlatformResult } from "./experiments";
import { evaluateVersions, type WeekNumber } from "./experimentVersions";
import { AGE_TO, weekReadings } from "./growthEngine/state";
import { weekNumbers, type TestPostRead } from "./growthEngine/store";
import { isMissing } from "./autopilot/server";
import { WATCH_COLUMNS, watchColumnsMissing } from "./reelHistory";
import { trialReelsByMedia } from "./publishing/db";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** Plans looked back over for test posts: about two months of weekly plans. */
const PLANS_BACK = 10;
const DAY = 86_400_000;

export type { ExperimentRow };

type Read = { test: ExperimentTest; results: (PlatformResult & { externalId?: string; publishedAt?: string | null; value?: number; account?: string | null; readAt?: string | null })[]; scheduledPostId: string | null };

export async function experimentResults(supabase: Supa, ownerId: string, workspaceId: string | null, strategy: GrowthStrategy | null | undefined, now = new Date()): Promise<ExperimentRow[]> {
  return (await loadExperiments(supabase, ownerId, workspaceId, strategy, now)).rows;
}

/** The results, and each test post as its platform reported it, for the lasting record (lib/growthEngine/store.ts). */
export async function loadExperiments(supabase: Supa, ownerId: string, workspaceId: string | null, strategy: GrowthStrategy | null | undefined, now = new Date()): Promise<{ rows: ExperimentRow[]; posts: TestPostRead[] }> {
  const exps = (strategy?.experiments ?? []).filter((e) => e.id);
  if (!exps.length) return { rows: [], posts: [] };
  // A failed read is an error, never "no post has tested it": the caller decides what to say.
  const { data, error } = await scopeToWorkspace(supabase.from("plans").select("id, data, created_at").eq("user_id", ownerId), workspaceId)
    .order("created_at", { ascending: false }).limit(PLANS_BACK);
  if (error) throw error;
  const plans = (data ?? []) as { id: string; data: Deliverable; created_at: string }[];
  const tagged = plans.filter((p) => (p.data?.weeklyPlan ?? []).some((it) => it.experiment));
  const outcomes = tagged.length ? await loadPlanOutcomes(supabase, ownerId, workspaceId, tagged, now, { strict: true }) : new Map<string, PlanOutcome>();
  const testsFor = new Map<string, Read[]>();
  for (const p of tagged) {
    const o = outcomes.get(p.id);
    (p.data.weeklyPlan ?? []).forEach((it, i) => {
      if (!it.experiment || it.decision?.status === "rejected") return;
      const io = o?.items[i];
      const test: ExperimentTest = {
        planId: p.id, planCreatedAt: p.created_at, day: it.day, title: it.title || it.concept.slice(0, 80),
        state: io?.state ?? "unscheduled", platform: null, permalink: io?.permalink ?? null,
        multiplier: null, early: false, publishedAt: io?.publishedAt ?? null, ...(it.version ? { version: it.version } : {}),
      };
      testsFor.set(it.experiment, [...(testsFor.get(it.experiment) ?? []), { test, results: io?.results ?? [], scheduledPostId: io?.postId ?? null }]);
    });
  }
  const readsOf = (id: string) => testsFor.get(id) ?? [];
  const idsIn = (reads: Read[], platform?: string) => [...new Set(reads.flatMap((r) => r.results.flatMap((x) => (x.externalId && (!platform || x.platform === platform) ? [x.externalId] : []))))];
  const all = exps.flatMap((e) => readsOf(e.id!)), versioned = exps.filter((e) => e.versions?.length).flatMap((e) => readsOf(e.id!));
  const [trials, reels, kept] = await Promise.all([
    trialReelsByMedia(supabase, ownerId, idsIn(all, "instagram"), { strict: true }),
    reelWeeks(supabase, ownerId, idsIn(versioned, "instagram")),
    weekNumbers(supabase, ownerId, idsIn(versioned)),
  ]);
  const weeksOf = (r: Read): WeekNumber[] => r.results.flatMap((x) => {
    if (!x.externalId) return [];
    const reel = x.platform === "instagram" ? reels.get(x.externalId) : undefined;
    const out = x.publishedAt ?? r.test.publishedAt, value = reel?.value ?? kept.get(`${x.platform}:${x.externalId}`) ?? null;
    return [{ platform: x.platform, trial: x.platform === "instagram" && trials.has(x.externalId), value, ...(reel ? { watchMs: reel.watchMs, skipRate: reel.skipRate } : {}), waiting: value == null && out != null && now.getTime() - Date.parse(out) < AGE_TO * DAY, ...(x.apart === "collab" ? { collab: true as const } : {}) }];
  });
  const rows = exps.map((e) => ({
    id: e.id!, hypothesis: e.hypothesis, status: e.status ?? "running",
    result: e.versions?.length ? evaluateVersions(readsOf(e.id!).map((r) => ({ test: r.test, weeks: weeksOf(r) })), e.versions, (e.status ?? "running") !== "running") : evaluateExperiment(onOnePlatform(readsOf(e.id!)), now),
  }));
  const posts = exps.flatMap((e) => readsOf(e.id!).flatMap((r) => r.results.flatMap((x): TestPostRead[] => (x.externalId && x.apart !== "collab" ? [{
    experimentId: e.id!, version: e.versions?.find((v) => v.key === r.test.version)?.key ?? null, scheduledPostId: r.scheduledPostId, platform: x.platform, externalId: x.externalId,
    publishedAt: x.publishedAt ?? r.test.publishedAt ?? null, trial: x.platform === "instagram" && trials.has(x.externalId), value: x.value ?? null, account: x.account ?? null, readAt: x.readAt ?? null,
  }] : []))));
  return { rows, posts };
}

type ReelRow = { media_id: string; posted_at: string; retrieved_at: string; likes: number | null; comments: number | null; saved: number | null; shares: number | null; avg_watch_time_ms?: number | null; skip_rate?: number | null };
/** A Reel's week: interactions, and beside them watch time and skip rate when Instagram gave them that day. */
type ReelWeek = { value: number; watchMs: number | null; skipRate: number | null };
/** A Reel has at most 31 daily rows, so this many at a time stay under the 1,000 rows a request returns. */
const REELS_AT_ONCE = 30;

/** Each Reel's interactions a week after posting, from SOCIA's daily readings. Counted only when Instagram reported every part of it that day. */
export async function reelWeeks(supabase: Supa, ownerId: string, ids: string[]): Promise<Map<string, ReelWeek>> {
  const rows: ReelRow[] = [];
  const base = "media_id, posted_at, retrieved_at, likes, comments, saved, shares";
  let cols = `${base}, ${WATCH_COLUMNS.join(", ")}`;
  for (let i = 0; i < ids.length; i += REELS_AT_ONCE) {
    const read = () => supabase.from("reel_history").select(cols).eq("user_id", ownerId).in("media_id", ids.slice(i, i + REELS_AT_ONCE)).limit(1000);
    let { data, error } = await read();
    // Before supabase/reel-watch-time.sql has run: read the rest as before (isMissing would also match a missing column).
    if (error && watchColumnsMissing(error)) { cols = base; ({ data, error } = await read()); }
    if (error) { if (isMissing(error)) return new Map(); throw error; }
    rows.push(...((data ?? []) as ReelRow[]));
  }
  const whole = rows.filter((r) => [r.likes, r.comments, r.saved, r.shares].every((x) => x != null));
  return new Map([...weekReadings(whole)].map(([id, r]) => [id, { value: r.likes! + r.comments! + r.saved! + r.shares!, watchMs: r.avg_watch_time_ms ?? null, skipRate: r.skip_rate ?? null }]));
}
