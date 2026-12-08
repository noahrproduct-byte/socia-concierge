// Runs the decision evaluation cases (docs/editing-knowledge/EVALUATIONS.md, "Decision cases"). PAID: one cut-model
// call per case, on SOCIA's Anthropic key. Never run by a test or by CI (vitest excludes scripts/evals/); run by hand,
// only with Noah's approval to spend the credits. Nothing has been run.
//
//   npx tsx scripts/evals/decision-cases.ts --estimate                                                    (measures every request; no key, no call)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/decision-cases.ts --run-model --out <results.json>         (prints the plan, stops)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/decision-cases.ts --run-model --yes --out <results.json>   (runs)
//
// --plan adds the technique plan's cases (decisions.cases.ts PLAN_CASES): each request is made as a cut the decision
// step makes with staged knowledge released, so it carries the plan's guide, and the record holds the plan with each
// planned technique's check of the cut the model's answer made. The plan itself needs no model (decisions.test.ts
// checks every plan statement with none); what a paid run adds is whether the model followed the guide.
//
// Options, the same as the other two runners: --only <id>[,<id>...], --budget <usd> (default 10), --ledger <path>
// (default: eval-spend-ledger.jsonl beside --out, shared with the other runners, so all three spend one budget; one run
// at a time per ledger and per --out), --max-calls <n>, --rerun <id>[,<id>...], --prior-spend <usd>, --level <n>.
// Resume: the same command with the same --out reads the journal beside it and never sends an answered call again
// (lib/studioClips/evals/evalRun.ts).
//
// What a run shows, and when to make one. Each case's request is the one a real cut makes from the person's words
// (lib/studioClips/evals/decisions.ts decisionRequest, mode "words": the brief's parts, the real retrieval over the
// fixtures, the knowledge block, written by opportunityEdl exactly as buildFromBrief does, against a recorder; the
// recorded request is sent once). The answer is made into a cut and its decision record by today's steps (cutAndRecord:
// decisionRecordFrom), and the record is scored. Nothing on this branch reads the person's words into the record, so
// until the decision step (lib/creativeDecision/decide.ts, workstream D) is merged and wired here, the cases whose
// words ask for something fail whatever the model answers (decisions.test.ts pins which). Run this only after that.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { exitOnStop, fail, flag, installRecorder, ledgerPath, list, money, optionRefusal, pendingJobs, plainSender, priorSpendArg, printPlan, refusal, value } from "./guarded";

async function main(): Promise<number> {
  const refused = refusal("This makes one paid model call per case.") ?? optionRefusal();
  if (refused) { console.error(refused); return 2; }

  // Loaded only past the checks above.
  const { DECISION_CASES: DECISIONS, PLAN_CASES } = await import("../../lib/studioClips/evals/decisions.cases");
  const DECISION_CASES = flag("--plan") ? [...DECISIONS, ...PLAN_CASES] : DECISIONS;
  const { cutAndRecord, decisionJobs, decisionRequest, scoreDecision } = await import("../../lib/studioClips/evals/decisions");
  const { decisionCostFrom } = await import("../../lib/studioClips/evals/cutCost");
  const { DEFAULT_BUDGET_USD, PRICE_WARNING, estimate, priceOf, sizeOf } = await import("../../lib/studioClips/evals/spendGuard");
  const { journalPathFor, planRun, readJsonl, recordedFor, runJobs, spentWithPrior } = await import("../../lib/studioClips/evals/evalRun");
  const { byLevel, parseLevel } = await import("../../lib/studioClips/evals/levels");
  type JournalEntry = import("../../lib/studioClips/evals/evalRun").JournalEntry;
  type LedgerLine = import("../../lib/studioClips/evals/evalRun").LedgerLine;
  type RawEdl = import("../../lib/studioClips/edl").RawEdl;
  const { modelFor } = await import("../../lib/anthropic");
  const { opportunityEdl } = await import("../../lib/studioClips/analysis");

  const only = list("--only");
  const unknown = only?.filter((id) => !DECISION_CASES.some((c) => c.id === id)) ?? [];
  if (unknown.length) { console.error(`No case with id ${unknown.join(", ")}. Nothing was run.`); return 2; }
  const rerun = new Set(list("--rerun") ?? []);
  const budget = Number(value("--budget") ?? DEFAULT_BUDGET_USD);
  const maxCalls = value("--max-calls") ? Number(value("--max-calls")) : undefined;
  const level = parseLevel(value("--level")).level ?? 6;
  const cases = byLevel(DECISION_CASES.filter((c) => (!only || only.includes(c.id)) && c.level <= level), (c) => c.level);

  // Every request, built and recorded with no call.
  const recorded: Record<string, unknown>[] = [];
  await installRecorder(recorded);
  const requests = [];
  for (const c of cases) {
    const r = await decisionRequest(c, "words");
    await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, r.pick.id);
    requests.push({ c, r, params: recorded[recorded.length - 1] });
  }
  const jobs = decisionJobs(cases, requests.map((x) => x.params));
  const model = modelFor("studio_edl");
  const price = priceOf(model);
  const all = estimate(jobs.map((j) => sizeOf(j.params)), price);
  console.log(`${cases.length} decision cases, in level order, ${jobs.length} model calls (one per case).`);

  if (flag("--estimate")) {
    printPlan({ model, price, warning: PRICE_WARNING, all, pending: all, plan: null, budget, spentBefore: null, ledger: null });
    console.log("Nothing was sent.");
    return 0;
  }

  const out = resolve(value("--out")!);
  const journal = journalPathFor(out);
  const ledger = ledgerPath(out);
  const plan = planRun(jobs, readJsonl<JournalEntry>(journal).entries, rerun);
  const prior = spentWithPrior(readJsonl<LedgerLine>(ledger).entries, readJsonl<JournalEntry>(journal).entries, priorSpendArg());
  if (prior.error) { console.error(prior.error); return 2; }
  printPlan({ model, price, warning: PRICE_WARNING, all, pending: estimate(pendingJobs(plan).map((j) => sizeOf(j.params)), price), plan, budget, spentBefore: prior.spentUsd, ledger, priorSpend: prior.priorUsd });
  console.log("Until the decision step is merged, the cases whose words ask for something fail whatever the answer (see the header of this file).");
  if (!flag("--yes")) { console.log("Nothing was run. Add --yes to make these calls."); return 0; }

  exitOnStop();
  const report = await runJobs({ runner: "decision-cases", jobs, journalPath: journal, ledgerPath: ledger, budgetUsd: budget, price, send: await plainSender(), rerun, maxCalls, priorSpendUsd: priorSpendArg(), log: (l) => console.log(l) });

  // The results, rebuilt from the journal: each answer made into a cut and its record, the record scored.
  const rec = recordedFor(jobs, journal);
  const rows = requests.map(({ c, r }) => {
    const e = rec.get(`decision:${c.id}`) ?? null;
    if (e?.status !== "answered" || !e.data) return { id: c.id, level: c.level, status: e?.status ?? "not sent", usd: e?.usd ?? 0, record: null, score: null, request: e?.request ?? null, response: e?.response ?? null, error: e?.error ?? null };
    const made = cutAndRecord(r, e.data as RawEdl, decisionCostFrom([{ feature: "clip_edl", res: e.response, meta: { task: "studio_edl" } }]));
    return { id: c.id, level: c.level, status: e.status, usd: e.usd, record: made.decision, score: scoreDecision(c, made.decision, made.edl), request: e.request, response: e.response, error: null };
  });
  for (const x of rows) console.log(`${x.id}: ${x.score ? (x.score.result === "pass" ? "pass" : `FAIL: ${x.score.failed.join("; ")}`) : x.status}`);
  const scored = rows.filter((x) => x.score);
  console.log(`\n${scored.filter((x) => x.score!.result === "pass").length} of ${scored.length} scored cases passed; ${rows.length - scored.length} not scored (not sent, failed or cut off).`);
  console.log(`Spent this run: ${money(report.spentThisRunUsd)}; in all: ${money(report.spentUsd)} of ${money(budget)}.${report.stopped ? `\n${report.stopped}` : ""}`);

  writeFileSync(out, JSON.stringify({
    writtenAt: new Date().toISOString(), model, price, priceWarning: PRICE_WARNING, budgetUsd: budget, journal, ledger,
    priorSpendUsd: report.priorSpendUsd, spentBeforeUsd: report.spentBeforeUsd, spentThisRunUsd: report.spentThisRunUsd, spentUsd: report.spentUsd, stopped: report.stopped,
    recordMadeBy: "today's steps (decisionRecordFrom); the decision step is not on this branch",
    retries: "none: each request is sent once by a plain SDK client (maxRetries 0)",
    cases: rows,
  }, null, 2));
  console.log(`Results written to ${out}; journal ${journal}.`);
  return 0;
}

main().then((code) => process.exit(code), fail);
