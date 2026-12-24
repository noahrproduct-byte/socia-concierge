// The lasting record of experiments and their test posts (supabase/growth-experiments.sql). Written with the service
// role from SOCIA's daily refresh, after the caller resolved the brand; every row carries the owner, and every query
// here is filtered by them. Until the SQL has run nothing is kept and nothing fails. Server only.
import { isMissing } from "../autopilot/server";
import type { Ctx } from "../context";
import type { ExperimentRow } from "../experiments";
import { MIN_PER_VERSION, numberOn } from "../experimentVersions";
import type { Platform } from "../publishing/types";
import { isExperimentId, type GrowthStrategy, type StrategyExperiment, type VersionKey } from "../strategy";
import { createServiceClient } from "../supabase/service";
import { lessonsFrom, type Lesson, type LessonRow } from "./lessons";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

const DAY = 86_400_000;
/** A test post on one platform, as the platform reported it. */
export type TestPostRead = {
  experimentId: string; version: VersionKey | null; scheduledPostId: string | null; platform: Platform; externalId: string;
  publishedAt: string | null; trial: boolean;
  value: number | null;
  /** Whose numbers they are, and when SOCIA read them. */
  account: string | null; readAt: string | null;
};
/** One kept reading. */
export type Reading = { number: "interactions" | "views"; value: number; at: string };

/** The four days a post is read on, each with the ages (in days) that still count as that day. The refresh runs about once a day. */
export const READING_DAYS = [
  { col: "day1", day: 1, from: 0.5, to: 1.75 }, { col: "day3", day: 3, from: 2.5, to: 4 },
  { col: "day7", day: 7, from: 6, to: 8.5 }, { col: "day14", day: 14, from: 13, to: 15.5 },
] as const;
type Readings = Partial<Record<(typeof READING_DAYS)[number]["col"], Reading | null>>;

/** The reading this post is due, where it's the first for that day or closer to it than the one kept. Pure. */
export function dueReading(p: Pick<TestPostRead, "platform" | "publishedAt" | "value" | "readAt">, kept: Readings = {}): Readings {
  if (p.value == null || !p.readAt || !p.publishedAt) return {};
  const ageAt = (iso: string) => (Date.parse(iso) - Date.parse(p.publishedAt!)) / DAY, age = ageAt(p.readAt);
  const d = READING_DAYS.find((x) => age >= x.from && age <= x.to), had = d && kept[d.col];
  if (!d || (had && Math.abs(ageAt(had.at) - d.day) <= Math.abs(age - d.day))) return {};
  return { [d.col]: { number: numberOn(p.platform), value: p.value, at: new Date(p.readAt).toISOString() } };
}

/** The exact brand: the default brand's rows have no workspace. */
export const exactBrand = (q: Supa, wsId: string | null): Supa => (wsId ? q.eq("workspace_id", wsId) : q.is("workspace_id", null));

/** Each post's kept number from a week after it went out, by platform and id. Empty until the SQL has run; any other failed read throws. */
export async function weekNumbers(client: Supa, ownerId: string, externalIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!externalIds.length) return out;
  const { data, error } = await client.from("growth_experiment_posts").select("platform, external_post_id, day7").eq("user_id", ownerId).in("external_post_id", externalIds.slice(0, 300));
  if (error) { if (isMissing(error)) return out; throw error; }
  for (const r of (data ?? []) as { platform: string; external_post_id: string; day7: Reading | null }[]) {
    if (typeof r.day7?.value === "number") out.set(`${r.platform}:${r.external_post_id}`, r.day7.value);
  }
  return out;
}

/**
 * What this brand's finished experiments taught (lib/growthEngine/lessons.ts), minus the ones its strategy still holds,
 * which are read live. `ownerId` and `wsId` must come from the server's context (lib/context.ts): the rows are read with
 * the service role, so a Member of the workspace gets the owner's lessons (their own client can't see those rows), and
 * `client` is used only where there is no service role. null when the read failed, so no caller takes it for "none".
 */
export async function loadLessons(client: Supa, ownerId: string, wsId: string | null, strategy: GrowthStrategy | null | undefined, now = new Date(), svc: Supa = createServiceClient(), keep?: number): Promise<Lesson[] | null> {
  try {
    const { data, error } = await exactBrand((svc ?? client).from("growth_experiments").select("id, experiment_id, hypothesis, status, versions, result, closed_at, updated_at").eq("user_id", ownerId), wsId)
      .not("result", "is", null).order("updated_at", { ascending: false }).limit(50);
    // Any error, a missing table or a schema cache being reloaded included, is "unknown": never "none".
    if (error) return null;
    // Only a running experiment is read live (lib/experimentsLoad.ts); one the strategy still lists as done or stopped
    // is a lesson too, or it would be lost once its plans roll off.
    const running = new Set((strategy?.experiments ?? []).flatMap((e) => (e.id && (e.status ?? "running") === "running" ? [e.id] : [])));
    return lessonsFrom((data ?? []) as LessonRow[], running, now, keep);
  } catch {
    return null;
  }
}

/** Questions this brand has tested before, including ones its strategy no longer holds. One no post ever tried isn't among them. */
export async function pastQuestions(client: Supa, ownerId: string, wsId: string | null): Promise<string[]> {
  const { data, error } = await exactBrand(client.from("growth_experiments").select("id, hypothesis, result").eq("user_id", ownerId), wsId).order("created_at", { ascending: false }).limit(50);
  if (error) return [];
  const rows = (data ?? []) as { id: string; hypothesis: string; result: unknown }[], open = rows.filter((r) => !r.result).map((r) => r.id);
  const posts = open.length ? await client.from("growth_experiment_posts").select("experiment").eq("user_id", ownerId).in("experiment", open).limit(1000) : { data: [] };
  const tried = new Set(((posts.data ?? []) as { experiment: string }[]).map((p) => p.experiment));
  return rows.filter((r) => r.result || tried.has(r.id)).map((r) => r.hypothesis);
}

/** What is kept of an answer: the verdict and how much is behind it, no platform numbers. */
export const resultOf = (r: ExperimentRow["result"]) => (r.verdict === "too_early" ? null : { verdict: r.verdict, measured: r.measured, ahead: r.versions?.ahead ?? null, posts: r.versions ? Object.fromEntries(r.versions.results.map((v) => [v.key, v.measured])) : null });

/** A fresh copy of the same verdict keeps what its regular posts showed since (lib/growthEngine/since.ts). */
const withSince = (fresh: ReturnType<typeof resultOf> | undefined, had: unknown, ended: boolean) => {
  const old = had as LessonRow["result"] | undefined;
  // A finished test gets no new posts, so a reading with fewer behind it only means its plans have rolled off.
  if (ended && fresh && old && fresh.measured < old.measured) return old;
  return fresh && old?.since && old.verdict === fresh.verdict && old.ahead === fresh.ahead ? { ...fresh, since: old.since } : fresh;
};

/**
 * Keep the strategy's experiments and today's reading of their posts. An experiment the strategy no longer has is
 * closed, never deleted. Returns false when there was nowhere to write (no service role, or the SQL hasn't run).
 */
export async function recordExperiments(ctx: Pick<Ctx, "ownerId" | "workspace">, strategy: GrowthStrategy | null | undefined, rows: ExperimentRow[], posts: TestPostRead[], now = new Date(), svc: Supa = createServiceClient()): Promise<boolean> {
  // No strategy read is not an empty strategy: nothing is closed on a failed read.
  if (!svc || !strategy) return false;
  const owner = ctx.ownerId, wsId = ctx.workspace?.id ?? null, at = now.toISOString();
  const { data, error } = await exactBrand(svc.from("growth_experiments").select("id, experiment_id, status, closed_at, result, platform").eq("user_id", owner), wsId).limit(500);
  if (error) { if (isMissing(error)) return false; throw error; }
  const kept = new Map(((data ?? []) as { id: string; experiment_id: string; status: string; closed_at: string | null; result: unknown; platform: string | null }[]).map((r) => [r.experiment_id, r]));
  const ids = new Map<string, string>();
  for (const e of strategy.experiments) {
    if (!isExperimentId(e.id)) continue;
    const had = kept.get(e.id), row = rows.find((r) => r.id === e.id), status = e.status ?? "running";
    const values = {
      objective: strategy.primary_objective, hypothesis: e.hypothesis, variable: e.dimension ?? null, stays_same: e.same ?? null, versions: e.versions ?? [],
      status, platform: row?.result.versions?.platform ?? row?.result.tests.find((t) => t.multiplier != null)?.platform ?? had?.platform ?? null,
      // A result or platform that can't be read today doesn't erase the one kept.
      result: withSince(row && resultOf(row.result), had?.result, status !== "running") ?? had?.result ?? null,
      started_at: e.started_at ?? null, closed_at: status === "running" ? null : had?.closed_at ?? at, updated_at: at,
    };
    const w = had
      ? await svc.from("growth_experiments").update(values).eq("id", had.id).eq("user_id", owner).select("id").single()
      : await svc.from("growth_experiments").insert({ user_id: owner, workspace_id: wsId, experiment_id: e.id, posts_per_version: MIN_PER_VERSION, ...values }).select("id").single();
    // Another run made the row first: this one's posts are kept on the next run.
    if (w.error) { if ((w.error as { code?: string }).code === "23505") continue; throw w.error; }
    ids.set(e.id, w.data.id);
  }
  const gone = [...kept.values()].filter((r) => r.status === "running" && !strategy.experiments.some((e) => e.id === r.experiment_id)).map((r) => r.id);
  if (gone.length) await write(svc.from("growth_experiments").update({ status: "replaced", closed_at: at, updated_at: at }).eq("user_id", owner).in("id", gone));

  const mine = posts.filter((p) => ids.has(p.experimentId) && p.publishedAt && p.readAt && p.value != null);
  if (!mine.length) return true;
  const channel = mine.some((p) => p.platform === "youtube") ? await youtubeAccount(svc, owner, wsId) : null;
  const read = await svc.from("growth_experiment_posts").select("id, experiment, platform, external_post_id, day1, day3, day7, day14").eq("user_id", owner).in("experiment", [...ids.values()]).limit(1000);
  if (read.error) throw read.error;
  const had = new Map(((read.data ?? []) as ({ id: string; experiment: string; platform: string; external_post_id: string } & Readings)[]).map((r) => [`${r.experiment}:${r.platform}:${r.external_post_id}`, r]));
  for (const p of mine) {
    const experiment = ids.get(p.experimentId)!, row = had.get(`${experiment}:${p.platform}:${p.externalId}`);
    // A row is kept under the account connected now, so that disconnecting it finds the row. A YouTube video from a channel connected before is left out.
    const account = p.platform !== "youtube" ? p.account : !p.account || p.account === channel ? channel : null, reading = dueReading(p, row);
    if (!account) continue;
    if (row) { if (Object.keys(reading).length) await write(svc.from("growth_experiment_posts").update({ ...reading, updated_at: at }).eq("id", row.id).eq("user_id", owner)); continue; }
    await write(svc.from("growth_experiment_posts").insert({
      user_id: owner, workspace_id: wsId, experiment, version: p.version, scheduled_post_id: p.scheduledPostId, platform: p.platform,
      account_id: account, external_post_id: p.externalId, trial: p.trial, published_at: p.publishedAt, ...reading,
    }));
  }
  return true;
}

/**
 * Add what writing an experiment's versions cost to its record, made here when the daily refresh hasn't yet. The
 * credits themselves are in the ledger: this only says which experiment they went to, so it never fails the request.
 */
export async function addExperimentCredits(ctx: Pick<Ctx, "ownerId" | "workspace">, e: StrategyExperiment & { id: string }, credits: number, svc: Supa = createServiceClient()): Promise<boolean> {
  if (!svc || !(credits > 0)) return false;
  const owner = ctx.ownerId, wsId = ctx.workspace?.id ?? null;
  for (let tries = 0; tries < 3; tries++) {
    const { data: row, error } = await exactBrand(svc.from("growth_experiments").select("id, credits_used").eq("user_id", owner).eq("experiment_id", e.id), wsId).maybeSingle();
    if (error) return false;
    if (!row) {
      const made = await svc.from("growth_experiments").insert({ user_id: owner, workspace_id: wsId, experiment_id: e.id, hypothesis: e.hypothesis, variable: e.dimension ?? null, stays_same: e.same ?? null, versions: e.versions ?? [], posts_per_version: MIN_PER_VERSION, status: "running", started_at: e.started_at ?? null, credits_used: credits });
      if (!made.error) return true;
      if ((made.error as { code?: string }).code !== "23505") return false;
      continue;
    }
    // Only over the number just read: two requests at once each count.
    const set = await svc.from("growth_experiments").update({ credits_used: row.credits_used + credits }).eq("id", row.id).eq("user_id", owner).eq("credits_used", row.credits_used).select("id");
    if (set.error) return false;
    if (set.data?.length) return true;
  }
  return false;
}

async function write(q: PromiseLike<{ error: { code?: string } | null }>): Promise<void> {
  const { error } = await q;
  if (error && error.code !== "23505") throw error;
}

async function youtubeAccount(svc: Supa, ownerId: string, wsId: string | null): Promise<string | null> {
  const { data } = await exactBrand(svc.from("youtube_connections").select("channel_id").eq("user_id", ownerId), wsId).limit(2);
  return data?.length === 1 ? data[0].channel_id ?? null : null;
}

/**
 * A disconnected account's test-post readings go with it. Returns rows removed, 0 until the SQL has run. Any other
 * failure throws: call it before the connection itself is deleted, and stop there, so the person can try again while
 * the account that finds these rows is still known.
 */
export async function dropExperimentPosts(ownerId: string | null, platform: string, accountIds: (string | null | undefined)[], svc: Supa = createServiceClient()): Promise<number> {
  const ids = accountIds.filter((x): x is string => Boolean(x));
  if (!svc || !ids.length) return 0;
  let q = svc.from("growth_experiment_posts").delete({ count: "exact" }).eq("platform", platform).in("account_id", ids);
  if (ownerId) q = q.eq("user_id", ownerId);
  const { count, error } = await q;
  if (error) { if (isMissing(error)) return 0; throw error; }
  return count ?? 0;
}
