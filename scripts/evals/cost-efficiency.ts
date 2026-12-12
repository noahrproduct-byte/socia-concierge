// Cost efficiency slice B2: the consolidated evaluation of SOCIA's most expensive AI tasks against cheaper settings
// (docs/ai/evaluation-plan.md). A paid run needs Noah's approval: it refuses unless SOCIA_EVAL_APPROVED=1 and
// --max-usd are both given. Never run by a test or by CI (vitest excludes scripts/evals/).
//
//   npx tsx scripts/evals/cost-efficiency.ts --plan small --dry-run                  (no key, no call: a stand-in answers)
//   npx tsx scripts/evals/cost-efficiency.ts --plan small --plan-only                (prints the plan and its maximum)
//   SOCIA_EVAL_APPROVED=1 ANTHROPIC_API_KEY=... npx tsx scripts/evals/cost-efficiency.ts --plan small --max-usd 10 --run
//
// Options: --out <dir> (default evals/out/cost-efficiency/<plan>, gitignored; the dry run writes to <dir>-dry-run),
// --seed <n> (the judge's order, default 1). Every paid run, of every plan and folder, spends against one shared
// ledger (~/.socia/eval-spend-ledger.jsonl, outside every checkout): --max-usd is one ceiling over all of them, and there is no option to
// start a new budget; raising the ceiling takes a higher --max-usd from Noah.
//
// A run prints the plan and the ceiling first, then sends each request once (a plain SDK client, maxRetries 0, streamed,
// no second call when an answer is cut off) through the repo's guarded runner (lib/studioClips/evals/evalRun.ts): the
// spend guard holds back a case's judge calls before sending its arms, stops before anything that could pass the
// ceiling, and the journal in the output folder makes the same command resume without paying for an answered call
// twice. The key is read from ANTHROPIC_API_KEY by the SDK and never printed.
import { resolve } from "node:path";
import { exitOnStop, fail, flag, money, plainStreamSender, value } from "./guarded";

import { maxUsdRefusal, paidRunRefusal } from "../../lib/ai/evals/costEval";

const USAGE = "Usage: npx tsx scripts/evals/cost-efficiency.ts --plan <first|small|medium|large> (--dry-run | --plan-only | --max-usd <n> --run) [--out <dir>] [--seed <n>]";

async function main(): Promise<number> {
  const name = value("--plan");
  const modes = ["--dry-run", "--run", "--plan-only"].filter(flag);
  const seedArg = value("--seed");
  if (!name || !["first", "small", "medium", "large"].includes(name) || modes.length !== 1 || (seedArg != null && !Number.isInteger(Number(seedArg)))) {
    console.error(USAGE);
    return 2;
  }
  const maxUsd = value("--max-usd");
  if (flag("--max-usd") && maxUsd == null) { console.error("--max-usd needs a number of dollars above 0. Nothing was run."); return 2; }
  const badMax = maxUsdRefusal(maxUsd, false);
  if (badMax) { console.error(badMax); return 2; }
  if (flag("--run")) {
    const refused = paidRunRefusal(process.env, maxUsd);
    if (refused) { console.error(refused); return 2; }
  }
  const seed = seedArg == null ? 1 : Number(seedArg);
  const { buildPlan } = await import("../../lib/ai/evals/run");
  const { planSummary } = await import("../../lib/ai/evals/report");
  const { PRICE_WARNING } = await import("../../lib/studioClips/evals/spendGuard");
  const plan = buildPlan(name as "first" | "small" | "medium" | "large");
  console.log(planSummary(plan, PRICE_WARNING));
  const out = resolve(value("--out") ?? `evals/out/cost-efficiency/${plan.name}`);

  if (flag("--plan-only")) { console.log("Nothing was sent."); return 0; }

  if (flag("--dry-run")) {
    const { dryRun } = await import("../../lib/ai/evals/evaluate");
    const dir = `${out}-dry-run`;
    const res = await dryRun(plan.name, dir, { seed, budgetUsd: maxUsd ? Number(maxUsd) : undefined, log: () => undefined });
    console.log(`Dry run: ${res.sent} requests answered by the stand-in; nothing was sent to a model. ${res.stopped ? `Stopped: ${res.stopped}` : "Every planned call was made."}`);
    console.log(`Report ${res.paths.report}\nResults ${res.paths.results}\nSheet ${res.paths.sheet} (key ${res.paths.key})`);
    return 0;
  }

  const budget = Number(maxUsd);
  // The baselines as this environment resolves them: the registry's defaults (paidRunRefusal has refused any override).
  const { taskModel } = await import("../../lib/ai/tasks");
  const { JUDGE } = await import("../../lib/ai/evals/costEval");
  for (const t of [...new Set(plan.units.map((u) => u.task))]) {
    const base = plan.units.find((u) => u.task === t)!.arms[0];
    console.log(`Baseline ${t}: ${taskModel(t)} here (registry default ${base.model}), effort ${base.effort ?? "none"}, max_tokens ${base.maxTokens}.`);
    if (taskModel(t) !== base.model) { console.error(`${t} resolves to ${taskModel(t)} here, not the registry's ${base.model}. Nothing was run.`); return 2; }
  }
  console.log(`Judge: ${JUDGE.model}, effort ${JUDGE.effort}, max_tokens ${JUDGE.maxTokens}. Production's own overrides, if any, are set in Vercel and must be checked there by Noah.`);
  // One ceiling across every run: the shared ledger counts what every earlier run of every plan spent.
  const { SHARED_LEDGER } = await import("../../lib/ai/evals/run");
  const { readJsonl, spentSoFar, latestByCall } = await import("../../lib/studioClips/evals/evalRun");
  const ledger = resolve(SHARED_LEDGER);
  const before = spentSoFar(latestByCall(readJsonl<{ callId: string; usd: number }>(ledger).entries), []);
  console.log(`Ceiling: ${money(budget)} for all paid runs together. Already spent on the shared ledger ${ledger}: ${money(before)}; left ${money(Math.max(0, budget - before))}. The plan cannot cost more than ${money(plan.ceilingUsd)}${budget - before < plan.ceilingUsd ? "; with what is left the run stops before the plan is complete and writes what it has" : ""}. Results in ${out}.`);
  exitOnStop();
  const { evaluate } = await import("../../lib/ai/evals/evaluate");
  const res = await evaluate({ plan, send: await plainStreamSender(), budgetUsd: budget, dir: out, seed, mode: "paid run", ledgerPath: ledger, log: (l) => console.log(l) });
  console.log(`Spent this run ${money(res.spentThisRunUsd)}; in all on the shared ledger ${money(res.spentUsd)} of the one ceiling ${money(budget)}.${res.stopped ? `\n${res.stopped}` : ""}`);
  console.log(`Report ${res.paths.report}\nResults ${res.paths.results}\nSheet ${res.paths.sheet} (key ${res.paths.key})`);
  return 0;
}

if (process.argv[1] && /cost-efficiency\.ts$/.test(process.argv[1])) main().then((code) => process.exit(code), fail);
