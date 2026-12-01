// The knowledge influence evaluation (docs/editing-knowledge/EVALUATIONS.md). PAID: two cut-model calls per case
// (without and with the knowledge under test), on SOCIA's Anthropic key. Never run by a test or by CI (vitest excludes
// scripts/evals/); run by hand, only with Noah's approval to spend. Nothing has been run.
//
//   npx tsx scripts/evals/knowledge-influence.ts --estimate                                                    (measures every request; no key, no call)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/knowledge-influence.ts --run-model --out <results.json>         (prints the plan, stops)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/knowledge-influence.ts --run-model --yes --out <results.json>   (runs)
//
// Options:
//   --only <id>[,<id>...]   a named subset, still in level order
//   --level <n>             levels 1 to n only (Noah's six, lib/studioClips/evals/levels.ts; this set has cases at
//                           levels 1, 4, 5 and 6). Replaces --priority, which is refused
//   --include-retrieval-limited   also send cases marked retrieval-limited (off by default: they are listed as not run)
//   --include-conflict-resolved   also send conflict cases the knowledge resolves itself (conflictResolvedByKnowledge;
//                           off by default: they are listed as not run, and are not conflict tests)
//   --budget <usd>          default 10; counts everything already in the ledger and the journal
//   --prior-spend <usd>     provider cost already spent outside the runners (a connectivity test): recorded once in the
//                           ledger and counted against the budget; one total, never added twice (evalRun.ts priorSpend)
//   --ledger <path>         default: eval-spend-ledger.jsonl beside --out; the creative-properties runner uses the same
//                           default, so two runs into one folder share one budget. One run at a time per ledger and
//                           per --out: a second one refuses to start (lib/studioClips/evals/evalRun.ts, lock files)
//   --max-calls <n>         at most n calls in this run; a pair that would pass n is not started (never half a pair)
//   --rerun <id>[,<id>...]  send again the named cases' calls that failed, were cut off, are in flight or changed
//                           (never one that was answered)
//   --repeat <n>            each condition n times (default 1); each run is its own pair
//
// Resume: run the same command with the same --out. The journal beside it (<out>.journal.jsonl) holds every call's
// request, response, usage and cost, flushed to disk as each returns; answered calls are kept and never sent again
// (lib/studioClips/evals/evalRun.ts). The results file is rebuilt from the journal after every run.
//
// Each case's two requests are built by caseRequests (lib/studioClips/evals/knowledgeInfluence.ts): the brief cut's
// own functions, and for each condition the knowledge block from the cut's own retrieval path over TEST loaders, with
// no EDITING_KNOWLEDGE. opportunityEdl (lib/studioClips/analysis.ts) writes each request, with the model from
// modelFor("studio_edl") as a cut does, against a recorder; the recorded request is what is sent, once.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { exitOnStop, fail, flag, installRecorder, ledgerPath, list, money, optionRefusal, pendingJobs, plainSender, priorSpendArg, printPlan, refusal, value } from "./guarded";

async function main(): Promise<number> {
  const refused = refusal("This makes two paid model calls per case.") ?? optionRefusal();
  if (refused) { console.error(refused); return 2; }

  // Loaded only past the checks above.
  const { CASES } = await import("../../lib/studioClips/evals/knowledgeInfluence.cases");
  const { BRANDS, brandOf, caseRequests, cutFrom, scorePair, decisionsOf, levelOf, selectCases, CONDITIONS } = await import("../../lib/studioClips/evals/knowledgeInfluence");
  const { LEVEL_NAMES, parseLevel } = await import("../../lib/studioClips/evals/levels");
  const { DEFAULT_BUDGET_USD, PRICE_WARNING, estimate, priceOf, sizeOf } = await import("../../lib/studioClips/evals/spendGuard");
  const { journalPathFor, planRun, readJsonl, recordedFor, runJobs, spentWithPrior } = await import("../../lib/studioClips/evals/evalRun");
  type EvalJob = import("../../lib/studioClips/evals/evalRun").EvalJob;
  type JournalEntry = import("../../lib/studioClips/evals/evalRun").JournalEntry;
  type LedgerLine = import("../../lib/studioClips/evals/evalRun").LedgerLine;
  const { modelFor } = await import("../../lib/anthropic");
  const { opportunityEdl } = await import("../../lib/studioClips/analysis");

  const only = list("--only");
  const unknown = only?.filter((id) => !CASES.some((c) => c.id === id)) ?? [];
  if (unknown.length) { console.error(`No case with id ${unknown.join(", ")}. Nothing was run.`); return 2; }
  const rerun = new Set(list("--rerun") ?? []);
  const level = parseLevel(value("--level")).level;
  const repeat = Math.max(1, Math.floor(Number(value("--repeat") ?? 1)));
  const budget = Number(value("--budget") ?? DEFAULT_BUDGET_USD);
  const maxCalls = value("--max-calls") ? Number(value("--max-calls")) : undefined;
  // In level order; retrieval-limited cases and conflicts the knowledge resolves itself are left out and listed, never
  // sent or counted, unless asked for.
  const { run: cases, notRun } = selectCases(CASES, { only, level, includeRetrievalLimited: flag("--include-retrieval-limited"), includeConflictResolved: flag("--include-conflict-resolved") });

  // Every request, built and recorded with no call.
  const recorded: Record<string, unknown>[] = [];
  await installRecorder(recorded);
  const built: { c: (typeof CASES)[number]; r: Awaited<ReturnType<typeof caseRequests>> }[] = [];
  const jobs: EvalJob[] = [];
  for (const c of cases) {
    const r = await caseRequests(c);
    const params: Record<string, Record<string, unknown>> = {};
    for (const cond of CONDITIONS) {
      if (r[cond].whole) throw new Error(`${c.id}: the brief route would keep the whole video; a case must make a cut.`);
      await opportunityEdl(r[cond].opp, r[cond].clips, r[cond].acct, undefined, r[cond].text, null, r[cond].pick.id);
      params[cond] = recorded[recorded.length - 1];
    }
    built.push({ c, r });
    for (let run = 1; run <= repeat; run++) {
      for (const cond of CONDITIONS) {
        jobs.push({ key: `${c.id}/${cond}/run${run}`, caseId: c.id, group: `${c.id}/run${run}`, label: `${c.id} ${cond}${repeat > 1 ? ` run ${run}` : ""}`, params: params[cond] });
      }
    }
  }
  const model = modelFor("studio_edl");
  const price = priceOf(model);
  const all = estimate(jobs.map((j) => sizeOf(j.params)), price);
  console.log(`${cases.length} cases, in this order: ${cases.map((c) => `${c.id} (level ${levelOf(c)})`).join(", ")}.`);
  for (const n of notRun) console.log(`Not run: ${n.id} (level ${n.level}, ${LEVEL_NAMES[n.level]}): ${n.why}`);

  if (flag("--estimate")) {
    printPlan({ model, price, warning: PRICE_WARNING, all, pending: all, plan: null, budget, spentBefore: null, ledger: null });
    for (const { c, r } of built) {
      const [w, k] = CONDITIONS.map((cond) => sizeOf(jobs.find((j) => j.key === `${c.id}/${cond}/run1`)!.params));
      const e = estimate([w, k], price);
      console.log(`  ${c.id} (level ${levelOf(c)}, ${brandOf(c)}): without ${w.chars.toLocaleString("en-US")} chars, with ${k.chars.toLocaleString("en-US")} (block ${(r.with.acct.knowledge ?? "").length}); pair low ${money(e.low.usd)}, high ${money(e.high.usd)}, at most ${money(e.ceilingUsd)}`);
    }
    for (const l of [...new Set(cases.map(levelOf))]) {
      const e = estimate(jobs.filter((j) => levelOf(cases.find((c) => c.id === j.caseId)!) === l).map((j) => sizeOf(j.params)), price);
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
  const report = await runJobs({ runner: "knowledge-influence", jobs, journalPath: journal, ledgerPath: ledger, budgetUsd: budget, price, send: await plainSender(), rerun, maxCalls, priorSpendUsd: priorSpendArg(), log: (l) => console.log(l) });

  // The results, rebuilt from the journal: both answers in full, their decisions, the scores.
  const rec = recordedFor(jobs, journal);
  const rows = built.map(({ c, r }) => {
    const runs = Array.from({ length: repeat }, (_, i) => i + 1).map((run) => {
      const answer = (cond: string) => rec.get(`${c.id}/${cond}/run${run}`) ?? null;
      const w = answer("without"), k = answer("with");
      const ok = (e: JournalEntry | null) => e?.status === "answered" && e.data;
      type Raw = Parameters<typeof scorePair>[1];
      const score = ok(w) && ok(k)
        ? scorePair(c, w!.data as Raw, k!.data as Raw, { without: () => cutFrom(w!.data as Raw, c, r.without), with: () => cutFrom(k!.data as Raw, c, r.with) })
        : null;
      const side = (e: JournalEntry | null) => (e ? { status: e.status, at: e.at, model: e.model, request: e.request, response: e.response, answer: e.data, decisions: ok(e) ? decisionsOf(e.data as Raw) : null, usage: e.usage, usd: e.usd, basis: e.basis, error: e.error } : null);
      return { run, without: side(w), with: side(k), score };
    });
    return { id: c.id, level: levelOf(c), priority: c.priority, kind: c.kind, decisive: c.decisive, library: c.library, brand: BRANDS[brandOf(c)].summary, purpose: c.purpose, mayMoveWhat: c.mayMoveWhat, mustNotMoveWhat: c.mustNotMoveWhat, engineInvariants: (c.engineInvariants ?? []).map((e) => e.says), block: { without: r.without.acct.knowledge ?? null, with: r.with.acct.knowledge ?? null }, runs };
  });
  writeFileSync(out, JSON.stringify({
    writtenAt: new Date().toISOString(), model, price, priceWarning: PRICE_WARNING, budgetUsd: budget, journal, ledger,
    priorSpendUsd: report.priorSpendUsd, spentBeforeUsd: report.spentBeforeUsd, spentThisRunUsd: report.spentThisRunUsd, spentUsd: report.spentUsd, stopped: report.stopped,
    retries: "none: each request is sent once by a plain SDK client (maxRetries 0), without lib/anthropic.ts retryOnMaxTokens",
    notRun, cases: rows,
  }, null, 2));

  console.log("");
  for (const x of rows) for (const run of x.runs) {
    if (!run.score) { console.log(`${x.id} (level ${x.level}): not scored (without ${run.without?.status ?? "not sent"}, with ${run.with?.status ?? "not sent"})`); continue; }
    const s = run.score;
    const inf = s.influence.of ? `influence: ${s.influence.moved} moved, ${s.influence.already} already so, ${s.influence.notMoved} not moved, ${s.influence.movedAway} moved away, of ${s.influence.of}` : "no relevant change named";
    console.log(`${x.id} (level ${x.level}): guards ${s.verdict}; ${inf}; differs: ${s.changed.join(", ") || "nothing"} (${s.substance})`);
    for (const m of s.mustHold.filter((m) => !m.with)) console.log(`   guard "${m.says}": ${m.outcome}`);
    // Engine invariants: recorded, not scored, not a model decision. One that does not hold means the editor changed.
    for (const e of s.engineInvariants.filter((e) => !e.with || !e.without)) console.log(`   engine invariant (not scored) "${e.says}" did not hold: the editor's steps changed; read the cut`);
  }
  for (const n of notRun) console.log(`${n.id} (level ${n.level}): not run, ${n.why}`);
  console.log(`\nSpent this run: ${money(report.spentThisRunUsd)}; in all: ${money(report.spentUsd)} of ${money(budget)}.${report.stopped ? `\n${report.stopped}` : ""}`);
  console.log(`Results written to ${out}; journal ${journal}. Read both answers' decisions there, not only this table. One sample per condition says little on its own.`);
  return 0;
}

main().then((code) => process.exit(code), fail);
