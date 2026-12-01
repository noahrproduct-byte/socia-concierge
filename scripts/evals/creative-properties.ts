// Runs the creative-property model evaluation cases (docs/editor/CREATIVE_DECISIONS.md section 11, "Model evaluation
// cases"). PAID: one cut-model call per case, on SOCIA's Anthropic key. Never run by a test or by CI (vitest excludes
// scripts/evals/); run by hand, only with Noah's approval to spend the credits. Nothing has been run.
//
//   npx tsx scripts/evals/creative-properties.ts --estimate                                                    (measures every request; no key, no call)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --out <results.json>         (prints the plan, stops)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --yes --out <results.json>   (runs)
//
// Options, the same as scripts/evals/knowledge-influence.ts: --only <id>[,<id>...] (those cases, in the order given),
// --budget <usd> (default 10), --ledger <path> (default: eval-spend-ledger.jsonl beside --out, shared with the other
// runner so the two never pass one budget together; one run at a time per ledger and per --out, a second refuses to
// start), --max-calls <n>, --rerun <id>[,<id>...], --prior-spend <usd>, --level <n> (levels 1 to n of Noah's six,
// lib/studioClips/evals/levels.ts; this set has cases at levels 2, 3 and 6). The cases run in level order, --only
// included (docs/editing-knowledge/EVALUATIONS.md, "Run levels").
//
// Resume: the same command with the same --out reads the journal beside it (<out>.journal.jsonl) and never sends an
// answered call again (lib/studioClips/evals/evalRun.ts).
//
// Each case's request is built through the brief cut's own path (caseRequest in
// lib/studioClips/evals/creativeProperties.ts: the four brief parts, briefText/partsForModel, opportunityFromBrief,
// the editing style) and written by opportunityEdl (lib/studioClips/analysis.ts), which adds BRIEF_CUT_RULES and the
// cut prompt and picks the model with modelFor("studio_edl"), exactly as buildFromBrief does, against a recorder; the
// recorded request is sent once. Not the same as a cut in the app in three ways: no frames are sent (the fixture has
// none), edlWithFloor's second call for a cut that came back too short is not made, and an answer cut off at its limit
// is not asked for again (the app's client would ask once more with 2.5 times the room): each case is at most one call.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { exitOnStop, fail, flag, installRecorder, ledgerPath, list, money, optionRefusal, pendingJobs, plainSender, priorSpendArg, printPlan, refusal, value } from "./guarded";

async function main(): Promise<number> {
  const refused = refusal("This makes one paid model call per case.") ?? optionRefusal();
  if (refused) { console.error(refused); return 2; }

  // Loaded only past the checks above.
  const { CASES } = await import("../../lib/studioClips/evals/creativeProperties.cases");
  const { PROPERTIES, caseRequest, scoreCase } = await import("../../lib/studioClips/evals/creativeProperties");
  const { DEFAULT_BUDGET_USD, PRICE_WARNING, estimate, priceOf, sizeOf } = await import("../../lib/studioClips/evals/spendGuard");
  const { journalPathFor, planRun, readJsonl, recordedFor, runJobs, spentWithPrior } = await import("../../lib/studioClips/evals/evalRun");
  const { LEVEL_NAMES, byLevel, creativeLevel, parseLevel } = await import("../../lib/studioClips/evals/levels");
  type EvalJob = import("../../lib/studioClips/evals/evalRun").EvalJob;
  type JournalEntry = import("../../lib/studioClips/evals/evalRun").JournalEntry;
  type LedgerLine = import("../../lib/studioClips/evals/evalRun").LedgerLine;
  const { modelFor } = await import("../../lib/anthropic");
  const { opportunityEdl } = await import("../../lib/studioClips/analysis");

  const only = list("--only");
  const unknown = only?.filter((id) => !CASES.some((c) => c.id === id)) ?? [];
  if (unknown.length) { console.error(`No case with id ${unknown.join(", ")}. Nothing was run.`); return 2; }
  const rerun = new Set(list("--rerun") ?? []);
  const budget = Number(value("--budget") ?? DEFAULT_BUDGET_USD);
  const maxCalls = value("--max-calls") ? Number(value("--max-calls")) : undefined;
  const level = parseLevel(value("--level")).level ?? 6;
  const cases = byLevel(CASES.filter((c) => (!only || only.includes(c.id)) && creativeLevel(c.id) <= level), (c) => creativeLevel(c.id));
  const requests = cases.map((c) => ({ c, r: caseRequest(c) }));

  // Every request, built and recorded with no call.
  const recorded: Record<string, unknown>[] = [];
  await installRecorder(recorded);
  const jobs: EvalJob[] = [];
  for (const { c, r } of requests) {
    if (r.whole) continue;
    await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, r.pick.id);
    jobs.push({ key: c.id, caseId: c.id, group: c.id, label: c.id, params: recorded[recorded.length - 1] });
  }
  const model = modelFor("studio_edl");
  const price = priceOf(model);
  const all = estimate(jobs.map((j) => sizeOf(j.params)), price);
  const whole = requests.length - jobs.length;
  console.log(`${cases.length} cases, in level order (${[...new Set(cases.map((c) => creativeLevel(c.id)))].map((l) => `level ${l}: ${cases.filter((c) => creativeLevel(c.id) === l).length}`).join(", ")}), ${jobs.length} model calls (one per case${whole ? `; ${whole} kept the whole video and make none` : ""}).`);

  if (flag("--estimate")) {
    printPlan({ model, price, warning: PRICE_WARNING, all, pending: all, plan: null, budget, spentBefore: null, ledger: null });
    for (const l of [...new Set(cases.map((c) => creativeLevel(c.id)))]) {
      const e = estimate(jobs.filter((j) => creativeLevel(j.caseId) === l).map((j) => sizeOf(j.params)), price);
      console.log(`Level ${l} (${LEVEL_NAMES[l]}): ${e.calls} calls, ${e.chars.toLocaleString("en-US")} characters; low ${money(e.low.usd)}, high ${money(e.high.usd)}, at most ${money(e.ceilingUsd)}.`);
    }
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
  const report = await runJobs({ runner: "creative-properties", jobs, journalPath: journal, ledgerPath: ledger, budgetUsd: budget, price, send: await plainSender(), rerun, maxCalls, priorSpendUsd: priorSpendArg(), log: (l) => console.log(l) });

  // The results, rebuilt from the journal.
  const rec = recordedFor(jobs, journal);
  type Raw = Parameters<typeof scoreCase>[1];
  const rows = requests.map(({ c, r }) => {
    if (r.whole) return { id: c.id, level: creativeLevel(c.id), prompt: c.prompt, route: "whole" as const, status: null, request: null, response: null, answer: null, usage: null, usd: 0, error: null, scores: null };
    const e = rec.get(c.id) ?? null;
    const scores = e?.status === "answered" && e.data ? scoreCase(c, e.data as Raw) : null;
    return { id: c.id, level: creativeLevel(c.id), prompt: c.prompt, route: "cut" as const, status: e?.status ?? "not sent", request: e?.request ?? null, response: e?.response ?? null, answer: e?.data ?? null, usage: e?.usage ?? null, usd: e?.usd ?? 0, error: e?.error ?? null, scores };
  });

  const mark = { pass: "pass", fail: "FAIL", "not expressible": "n/e", "nothing to score": "-" } as const;
  const width = Math.max(...rows.map((x) => x.id.length));
  console.log(`\n${"case".padEnd(width)}  ${PROPERTIES.map((p) => p.slice(0, 8).padEnd(8)).join(" ")}`);
  for (const x of rows) {
    const cells = x.scores ? x.scores.map((s) => mark[s.result].padEnd(8)) : PROPERTIES.map(() => (x.route === "whole" ? "whole" : String(x.status)).slice(0, 8).padEnd(8));
    console.log(`${x.id.padEnd(width)}  ${cells.join(" ")}`);
  }
  const failed = rows.flatMap((x) => (x.scores ?? []).filter((s) => s.result === "fail").map((s) => `${x.id} ${s.property}: ${s.failed.join("; ")}`));
  if (failed.length) console.log(`\nFailures:\n${failed.join("\n")}`);
  const scored = rows.filter((x) => x.scores);
  console.log(`\n${scored.filter((x) => x.scores!.every((s) => s.result !== "fail")).length} of ${scored.length} scored cases passed every scored property; ${rows.filter((x) => x.route === "cut" && !x.scores).length} not scored (not sent, failed or cut off).`);
  console.log(`\nSpent this run: ${money(report.spentThisRunUsd)}; in all: ${money(report.spentUsd)} of ${money(budget)}.${report.stopped ? `\n${report.stopped}` : ""}`);

  writeFileSync(out, JSON.stringify({
    writtenAt: new Date().toISOString(), model, price, priceWarning: PRICE_WARNING, budgetUsd: budget, journal, ledger,
    priorSpendUsd: report.priorSpendUsd, spentBeforeUsd: report.spentBeforeUsd, spentThisRunUsd: report.spentThisRunUsd, spentUsd: report.spentUsd, stopped: report.stopped,
    retries: "none: each request is sent once by a plain SDK client (maxRetries 0), without lib/anthropic.ts retryOnMaxTokens",
    cases: rows,
  }, null, 2));
  console.log(`Results written to ${out}; journal ${journal}.`);
  return 0;
}

main().then((code) => process.exit(code), fail);
