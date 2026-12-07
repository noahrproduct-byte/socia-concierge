// One evaluation, end to end: send a built plan under its ceiling (lib/ai/evals/run.ts), read the results back from
// the journal, check every answer, and write the results, the report and Noah's sheet. The paid run and the dry run
// are the same code; only the sender differs (a real one, or lib/ai/evals/fake.ts). Nothing here holds a key.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { PRICE_WARNING } from "@/lib/studioClips/evals/spendGuard";
import { RULE, type Params } from "./costEval";
import { fakeSender } from "./fake";
import { reportMarkdown, sheetHtml, sheetKey, sheetPairs, summarize } from "./report";
import { buildPlan, collect, collectCacheProbe, outputPaths, runPlan, type BuiltPlan, type PlanName } from "./run";

export type EvaluateOptions = {
  plan: BuiltPlan;
  send: (p: Params) => Promise<unknown>;
  clock?: () => number;
  budgetUsd: number;
  dir: string;
  seed: number;
  mode: "dry run" | "paid run";
  log?: (line: string) => void;
  now?: () => Date;
  /**
   * The spend ledger: every paid run of every plan and folder shares one (SHARED_LEDGER), so --max-usd is one ceiling
   * over all of them. Only the dry run keeps its own, inside its folder (its stand-in money is not money).
   */
  ledgerPath?: string;
};

export type Evaluation = { paths: ReturnType<typeof outputPaths>; spentUsd: number; spentThisRunUsd: number; stopped: string | null; sentCalls: number; report: string };

/** Run a plan and write everything it found. Resumes from the journal in `dir`: answered calls are never sent again. */
export async function evaluate(o: EvaluateOptions): Promise<Evaluation> {
  const paths = outputPaths(o.dir);
  mkdirSync(o.dir, { recursive: true });
  const now = o.now ?? (() => new Date());
  const ledgerPath = o.ledgerPath ?? paths.ledger;
  const run = await runPlan({ plan: o.plan, send: o.send, clock: o.clock, budgetUsd: o.budgetUsd, journalPath: paths.journal, ledgerPath, seed: o.seed, log: o.log, now: () => now().toISOString() });
  const results = collect(o.plan, paths.journal, o.seed);
  const tasks = summarize(results);
  const cacheProbe = collectCacheProbe(o.plan, paths.journal);
  const report = reportMarkdown(tasks, { plan: o.plan, mode: o.mode, budgetUsd: o.budgetUsd, spentUsd: run.spentUsd, spentThisRunUsd: run.spentThisRunUsd, stopped: run.stopped, seed: o.seed, writtenAt: now().toISOString(), priceWarning: PRICE_WARNING, ledgerPath, cacheProbe });
  const pairs = sheetPairs(results);
  writeFileSync(paths.results, JSON.stringify({
    plan: o.plan.name, mode: o.mode, writtenAt: now().toISOString(), budgetUsd: o.budgetUsd, ceilingUsd: o.plan.ceilingUsd, seed: o.seed,
    spentUsd: run.spentUsd, spentThisRunUsd: run.spentThisRunUsd, stopped: run.stopped, rule: RULE.text,
    retries: "none: each request is sent once (maxRetries 0), with no second call when an answer is cut off",
    ledger: ledgerPath, cacheProbe, tasks, cases: results.map((r) => ({ ...r, calls: r.calls.map(({ text, ...c }) => ({ ...c, answer: text })) })),
  }, null, 2));
  writeFileSync(paths.report, report);
  writeFileSync(paths.sheet, sheetHtml(pairs, { plan: o.plan.name, mode: o.mode }));
  writeFileSync(paths.key, JSON.stringify(sheetKey(pairs), null, 2));
  return { paths, spentUsd: run.spentUsd, spentThisRunUsd: run.spentThisRunUsd, stopped: run.stopped, sentCalls: run.sentCalls, report };
}

/**
 * The dry run: the whole pipeline on a stand-in that answers with canned text. Starts from an empty folder each
 * time (a dry run never resumes), with the plan's own maximum as its ceiling unless one is given.
 */
export async function dryRun(name: PlanName, dir: string, opts: { budgetUsd?: number; seed?: number; log?: (line: string) => void; now?: () => Date; plans?: Parameters<typeof buildPlan>[1] } = {}): Promise<Evaluation & { plan: BuiltPlan; sent: number }> {
  rmSync(dir, { recursive: true, force: true });
  const plan = buildPlan(name, opts.plans);
  const fake = fakeSender(plan);
  const res = await evaluate({ plan, send: fake.send, clock: fake.clock, budgetUsd: opts.budgetUsd ?? plan.ceilingUsd, dir, seed: opts.seed ?? 1, mode: "dry run", log: opts.log, now: opts.now });
  return { ...res, plan, sent: fake.sent.length };
}
