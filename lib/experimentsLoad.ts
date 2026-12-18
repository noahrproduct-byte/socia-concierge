// Server side of experiments (lib/experiments.ts): the test posts the recent
// plans tagged for each of the strategy's experiments, with what became of
// each (lib/planOutcomesLoad.ts), and the verdict. Read-only. Server only.

import { scopeToWorkspace } from "./workspaces";
import { loadPlanOutcomes } from "./planOutcomesLoad";
import type { PlanOutcome } from "./planOutcomes";
import type { Deliverable } from "./schema";
import type { GrowthStrategy } from "./strategy";
import { evaluateExperiment, experimentPlatform, type ExperimentRow, type ExperimentTest, type PlatformResult } from "./experiments";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** Plans looked back over for test posts: about two months of weekly plans. */
const PLANS_BACK = 10;

export type { ExperimentRow };

export async function experimentResults(supabase: Supa, ownerId: string, workspaceId: string | null, strategy: GrowthStrategy | null | undefined, now = new Date()): Promise<ExperimentRow[]> {
  const exps = (strategy?.experiments ?? []).filter((e) => e.id);
  if (!exps.length) return [];
  // A failed read is an error, never "no post has tested it": every caller shows nothing then.
  const { data, error } = await scopeToWorkspace(supabase.from("plans").select("id, data, created_at").eq("user_id", ownerId), workspaceId)
    .order("created_at", { ascending: false }).limit(PLANS_BACK);
  if (error) throw error;
  const plans = (data ?? []) as { id: string; data: Deliverable; created_at: string }[];
  const tagged = plans.filter((p) => (p.data?.weeklyPlan ?? []).some((it) => it.experiment));
  const outcomes = tagged.length ? await loadPlanOutcomes(supabase, ownerId, workspaceId, tagged, now) : new Map<string, PlanOutcome>();
  const testsFor = new Map<string, { test: ExperimentTest; results: PlatformResult[] }[]>();
  for (const p of tagged) {
    const o = outcomes.get(p.id);
    (p.data.weeklyPlan ?? []).forEach((it, i) => {
      if (!it.experiment || it.decision?.status === "rejected") return;
      const io = o?.items[i];
      const test: ExperimentTest = {
        planId: p.id, planCreatedAt: p.created_at, day: it.day, title: it.title || it.concept.slice(0, 80),
        state: io?.state ?? "unscheduled", platform: null, permalink: io?.permalink ?? null,
        multiplier: null, early: false, publishedAt: io?.publishedAt ?? null,
      };
      testsFor.set(it.experiment, [...(testsFor.get(it.experiment) ?? []), { test, results: io?.results ?? [] }]);
    });
  }
  const settledOn = (id: string): ExperimentTest[] => {
    const rows = testsFor.get(id) ?? [], on = experimentPlatform(rows.map((r) => r.results));
    return rows.map(({ test, results }) => {
      const r = results.find((x) => x.platform === on);
      return r ? { ...test, platform: r.platform, multiplier: r.measured ? r.multiplier : null, early: r.early } : test;
    });
  };
  return exps.map((e) => ({ id: e.id!, hypothesis: e.hypothesis, status: e.status ?? "running", result: evaluateExperiment(settledOn(e.id!)) }));
}
