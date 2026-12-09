// Runs the decision evaluation cases (docs/editing-knowledge/EVALUATIONS.md, "Decision cases"). PAID: one cut-model
// call per case, on SOCIA's Anthropic key. Never run by a test or by CI (vitest excludes scripts/evals/); run by hand,
// only with Noah's approval to spend the credits. Nothing has been run.
//
//   npx tsx scripts/evals/decision-cases.ts --estimate                                                    (measures every request; no key, no call)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/decision-cases.ts --run-model --out <results.json>         (prints the plan, stops)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/decision-cases.ts --run-model --yes --out <results.json>   (runs)
//
// By default: the decision cases (decisions.cases.ts DECISION_CASES) and the scope cases (SCOPE_CASES) that make no
// plan. --plan adds the technique plan's cases (PLAN_CASES), the scope cases and decision cases made with both switches on, each made as a cut the
// decision step makes with staged knowledge released (the plan's guide sent, the plan on the record). Not sent, and
// listed with why: the cases whose record needs a style value read from the person's words (`stepCannot`), and the
// cases that need what no live cut has today (`liveCannot`: a content format no live source gives, a technique
// category, a chosen Reel whose values are lent). A case not sent is never counted as passed.
//
// Options, the same as the other two runners: --only <id>[,<id>...], --budget <usd> (default 10), --ledger <path>
// (default: eval-spend-ledger.jsonl beside --out, shared with the other runners, so all three spend one budget; one run
// at a time per ledger and per --out), --max-calls <n>, --rerun <id>[,<id>...], --prior-spend <usd>, --level <n>.
// Resume: the same command with the same --out reads the journal beside it and never sends an answered call again
// (lib/studioClips/evals/evalRun.ts).
//
// What a run shows. Each case's request is the request buildFromBrief makes with the decision step on
// (lib/studioClips/evals/decisions.ts stepRequest): the retrieval request from cut.ts requestFor over the same
// arguments buildFromBrief gives knowledgeForCut, filled as a live cut's is (lib/editingKnowledge/cutInputs.ts: the
// content format from the kind of video a case's person chose; no platform, objective, chosen reference, transcript or
// technique category, which no case's live cut has), the step's inputs as server.ts decisionInputs makes them,
// the block, the style a rule decides before the answer and the answer's `decision` field asked for; written by
// opportunityEdl, against a recorder; the recorded request is sent once. The fixtures' libraries are in memory, and
// the account's held-back preferences are not reproduced. Each answered call is scored by its job (evalRun.ts
// scoreRecorded): the answer made into a cut and its record by the decision step itself (stepCutAndRecord: decideCut,
// which reads the field with answer.ts readAnswer, the shape, fillCut and finishCut, personalisation, executeDecided,
// decidedRecord, in buildFromBrief's order; decisionStep.test.ts holds the request and the order to server.ts), and
// the record and the cut scored. An answer whose cut is short enough that buildFromBrief would ask the model again is
// "not scored": the runner never makes that second call. Nothing has been run.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { exitOnStop, fail, flag, installRecorder, ledgerPath, list, money, optionRefusal, pendingJobs, plainSender, priorSpendArg, printPlan, refusal, value } from "./guarded";

async function main(): Promise<number> {
  const refused = refusal("This makes one paid model call per case.") ?? optionRefusal();
  if (refused) { console.error(refused); return 2; }

  // Loaded only past the checks above.
  const { DECISION_CASES: DECISIONS, PLAN_CASES, SCOPE_CASES } = await import("../../lib/studioClips/evals/decisions.cases");
  // A decision case made with both switches on (its look value is read only there, branch ws-exec) goes with --plan.
  const ALL_CASES = flag("--plan") ? [...DECISIONS, ...SCOPE_CASES, ...PLAN_CASES] : [...DECISIONS.filter((c) => !c.plan), ...SCOPE_CASES.filter((c) => !c.plan)];
  const { decisionJobs, decisionRequest, notSentBecause, sentCases, stepAsk } = await import("../../lib/studioClips/evals/decisions");
  const DECISION_CASES = sentCases(ALL_CASES);
  const notSentAll = ALL_CASES.filter((c) => !DECISION_CASES.includes(c));
  const { DEFAULT_BUDGET_USD, PRICE_WARNING, estimate, priceOf, sizeOf } = await import("../../lib/studioClips/evals/spendGuard");
  const { journalPathFor, planRun, readJsonl, runJobs, scoreRecorded, spentWithPrior } = await import("../../lib/studioClips/evals/evalRun");
  const { byLevel, parseLevel } = await import("../../lib/studioClips/evals/levels");
  type JournalEntry = import("../../lib/studioClips/evals/evalRun").JournalEntry;
  type LedgerLine = import("../../lib/studioClips/evals/evalRun").LedgerLine;
  const { modelFor } = await import("../../lib/anthropic");
  const { opportunityEdl } = await import("../../lib/studioClips/analysis");

  const only = list("--only");
  const unknown = only?.filter((id) => !DECISION_CASES.some((c) => c.id === id)) ?? [];
  if (unknown.length) {
    const why = unknown.map((id) => { const c = notSentAll.find((x) => x.id === id); return c ? `${id} is never sent (${notSentBecause(c).join("; ")})` : `no case ${id}`; });
    console.error(`${why.join(". ")}. Nothing was run.`);
    return 2;
  }
  // The cases not sent, only among those this run selects (--only, --level).
  const notSent = notSentAll.filter((c) => !only && c.level <= (parseLevel(value("--level")).level ?? 6));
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
    // As buildFromBrief asks with the decision step on: the style decided before the answer, the decision field asked for.
    const r = await decisionRequest(c, "step");
    const ask = stepAsk(r);
    await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, ask.style, ask.opts);
    requests.push({ c, r, params: recorded[recorded.length - 1] });
  }
  const jobs = decisionJobs(cases, requests.map((x) => x.params), requests.map((x) => x.r));
  const model = modelFor("studio_edl");
  const price = priceOf(model);
  const all = estimate(jobs.map((j) => sizeOf(j.params)), price);
  console.log(`${cases.length} decision and scope cases, in level order, ${jobs.length} model calls (one per case).`);
  for (const c of notSent) console.log(`Not sent: ${c.id}. ${notSentBecause(c).join("; ").replace(/\.$/, "")}.`);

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
  if (!flag("--yes")) { console.log("Nothing was run. Add --yes to make these calls."); return 0; }

  exitOnStop();
  const report = await runJobs({ runner: "decision-cases", jobs, journalPath: journal, ledgerPath: ledger, budgetUsd: budget, price, send: await plainSender(), rerun, maxCalls, priorSpendUsd: priorSpendArg(), log: (l) => console.log(l) });

  // The results, rebuilt from the journal: each answered call scored by its job (the decision step's record and cut).
  const rows = scoreRecorded(jobs, journal).map(({ job, entry, status, score }) => {
    const c = cases.find((x) => x.id === job.caseId)!;
    return { id: c.id, level: c.level, status, usd: entry?.usd ?? 0, record: score?.detail ?? null, score: score ? { result: score.result, failed: score.failed, notCompared: score.notCompared ?? [], ...(score.reason ? { reason: score.reason } : {}) } : null, request: entry?.request ?? null, response: entry?.response ?? null, error: entry?.error ?? null };
  });
  for (const x of rows) console.log(`${x.id}: ${x.score ? (x.score.result === "pass" ? "pass" : x.score.result === "not scored" ? `NOT SCORED: ${x.score.reason}` : `FAIL: ${x.score.failed.join("; ")}`) : x.status}`);
  const scored = rows.filter((x) => x.score && x.score.result !== "not scored");
  console.log(`\n${scored.filter((x) => x.score!.result === "pass").length} of ${scored.length} scored cases passed; ${rows.length - scored.length} not scored (not sent, failed, cut off, or would trigger a second call); ${notSent.length} never sent (listed above).`);
  console.log(`Spent this run: ${money(report.spentThisRunUsd)}; in all: ${money(report.spentUsd)} of ${money(budget)}.${report.stopped ? `\n${report.stopped}` : ""}`);

  writeFileSync(out, JSON.stringify({
    writtenAt: new Date().toISOString(), model, price, priceWarning: PRICE_WARNING, budgetUsd: budget, journal, ledger,
    priorSpendUsd: report.priorSpendUsd, spentBeforeUsd: report.spentBeforeUsd, spentThisRunUsd: report.spentThisRunUsd, spentUsd: report.spentUsd, stopped: report.stopped,
    recordMadeBy: "the decision step (decideCut, executeDecided, decidedRecord), composed in buildFromBrief's order (decisions.ts stepCutAndRecord)",
    notSent: notSent.map((c) => ({ id: c.id, why: notSentBecause(c), liveCannot: c.liveCannot ?? [] })),
    retries: "none: each request is sent once by a plain SDK client (maxRetries 0)",
    cases: rows,
  }, null, 2));
  console.log(`Results written to ${out}; journal ${journal}.`);
  return 0;
}

main().then((code) => process.exit(code), fail);
