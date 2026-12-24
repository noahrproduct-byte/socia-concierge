// Growth engine stage 6 (docs/plans/growth-engine-2026-12-18.md, section 7e): does a finished experiment's lesson still
// hold in the regular posts built on it? A plan post that cites an experiment it can build on carries its id
// (weeklyPlan[].builtOn, set in lib/planGenerate.ts). Those posts are read once their numbers settle by the one verdict rule there is
// (evaluateExperiment, against the account's own median), and the answer is kept inside growth_experiments.result, so
// every reader of lessons has it without measuring again. Runs in the daily refresh. Server only.
import { evaluateExperiment, experimentPlatform, onOnePlatform, type ExperimentTest, type PlatformResult } from "../experiments";
import type { PlanOutcome } from "../planOutcomes";
import { loadPlanOutcomes } from "../planOutcomesLoad";
import type { Deliverable } from "../schema";
import type { GrowthStrategy } from "../strategy";
import { createServiceClient } from "../supabase/service";
import { scopeToWorkspace } from "../workspaces";
import { isLead, type LessonRow, type Since } from "./lessons";
import { exactBrand } from "./store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;
type Plan = { id: string; data: Deliverable; created_at: string };

/** Plans looked back over, as for test posts (lib/experimentsLoad.ts). */
const PLANS_BACK = 10;

/**
 * What the regular posts built on `id` have shown in plans made after it ended, or null while there are too few. A
 * post that tests something else isn't a regular one, and one the person turned down was never made from it. Pure.
 */
export function sinceEnded(id: string, endedAt: string, plans: Plan[], outcomes: ReadonlyMap<string, PlanOutcome>, now: Date): Since | null {
  const rows: { test: ExperimentTest; results: PlatformResult[] }[] = [];
  for (const p of plans) {
    if (!(Date.parse(p.created_at) > Date.parse(endedAt))) continue;
    (p.data?.weeklyPlan ?? []).forEach((it, i) => {
      if (!it.builtOn?.includes(id) || it.experiment || it.decision?.status === "rejected") return;
      const o = outcomes.get(p.id)?.items[i];
      // Linked to a post another plan already counted: the same post isn't counted twice.
      if (!o || o.duplicate) return;
      rows.push({
        test: { planId: p.id, planCreatedAt: p.created_at, day: it.day, title: it.title ?? "", state: o.state, platform: null, permalink: null, multiplier: null, early: false, publishedAt: o.publishedAt },
        results: o.results,
      });
    });
  }
  // A platform that couldn't be read today must not hand the question to another one: if the posts would be read on it, there is no answer today.
  const usual = experimentPlatform(rows.map((x) => x.results.map((r) => (r.unread ? { ...r, measured: true, multiplier: r.multiplier ?? 1, early: false } : r))));
  if (rows.some((x) => x.results.some((r) => r.unread && r.platform === usual))) return null;
  const r = evaluateExperiment(onOnePlatform(rows), now);
  const lastAt = r.tests.flatMap((t) => (t.multiplier != null && !t.early && t.publishedAt ? [t.publishedAt] : [])).sort((a, b) => Date.parse(a) - Date.parse(b)).pop();
  return r.verdict === "too_early" || !lastAt ? null : { verdict: r.verdict, measured: r.measured, endedAt, lastAt, at: now.toISOString() };
}

const same = (a: Since | null | undefined, b: Since) => a?.verdict === b.verdict && a.measured === b.measured && a.endedAt === b.endedAt && a.lastAt === b.lastAt;

/**
 * Read the regular posts behind each lesson and keep what they show. `ownerId` and `wsId` must come from the server's
 * context. A read that fails throws and changes nothing, and too few posts leaves what was kept before. Returns how
 * many lessons had something new.
 */
export async function recordSince(client: Supa, ownerId: string, wsId: string | null, strategy: GrowthStrategy | null | undefined, now = new Date(), svc: Supa = createServiceClient()): Promise<number> {
  // Without the strategy a running experiment could look ended.
  if (!svc || !strategy) return 0;
  const { data, error } = await exactBrand(svc.from("growth_experiments").select("id, experiment_id, status, result, closed_at, updated_at").eq("user_id", ownerId), wsId)
    .not("result", "is", null).order("updated_at", { ascending: false }).limit(50);
  if (error) throw error;
  const live = new Set(strategy.experiments.flatMap((e) => (e.id && (e.status ?? "running") === "running" ? [e.id] : [])));
  const lessons = ((data ?? []) as Pick<LessonRow, "id" | "experiment_id" | "status" | "result" | "closed_at" | "updated_at">[])
    .filter((r) => r.status !== "running" && !live.has(r.experiment_id) && r.closed_at && r.result && isLead(r.result.verdict));
  if (!lessons.length) return 0;

  const read = await scopeToWorkspace(client.from("plans").select("id, data, created_at").eq("user_id", ownerId), wsId).order("created_at", { ascending: false }).limit(PLANS_BACK);
  if (read.error) throw read.error;
  const ids = new Set(lessons.map((l) => l.experiment_id));
  const plans = ((read.data ?? []) as Plan[]).filter((p) => (p.data?.weeklyPlan ?? []).some((it) => it.builtOn?.some((x) => ids.has(x))));
  if (!plans.length) return 0;
  const outcomes = await loadPlanOutcomes(client, ownerId, wsId, plans, now, { strict: true });

  let changed = 0;
  for (const l of lessons) {
    const since = sinceEnded(l.experiment_id, l.closed_at!, plans, outcomes, now);
    if (!since || same(l.result!.since, since)) continue;
    // Only over the row just read: a refresh running at the same time may have written a newer result, and this waits for the next.
    const w = await svc.from("growth_experiments").update({ result: { ...l.result!, since } }).eq("id", l.id).eq("user_id", ownerId).eq("updated_at", l.updated_at);
    if (w.error) throw w.error;
    changed++;
  }
  return changed;
}
