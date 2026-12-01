// The knowledge influence evaluation (docs/editing-knowledge/EVALUATIONS.md). PAID: two cut-model calls per case
// (without and with the knowledge under test), on SOCIA's Anthropic key. Never run by a test or by CI (vitest excludes
// scripts/evals/); run by hand, only with Noah's approval to spend. Nothing has been run.
//
//   npx tsx scripts/evals/knowledge-influence.ts --estimate                                   (measures every request; no key, no call)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/knowledge-influence.ts --run-model --out <results.json>         (prints the plan, stops)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/knowledge-influence.ts --run-model --yes --out <results.json>   (runs)
//
// Options: --only <id>[,<id>...] (a named subset), --priority <n> (cases of priority n or higher only, 1 the highest),
// --budget <usd> (default 10), --ledger <path> (default: eval-spend-ledger.jsonl beside --out; the creative-properties
// runner uses the same default, so two runs into one folder share one budget), --repeat <n> (each condition n times,
// default 1).
//
// Each case's two requests are built by caseRequests (lib/studioClips/evals/knowledgeInfluence.ts): the brief cut's
// own functions, and for each condition the knowledge block from cutKnowledgeFrom (lib/editingKnowledge/cut.ts: the
// cut's retrieval, its limits CUT_LIMITS and its block) over TEST loaders, with no EDITING_KNOWLEDGE. They are sent by
// opportunityEdl (lib/studioClips/analysis.ts), which picks the model with modelFor("studio_edl") as a cut does.
// Before any paid call every request is built and measured against a recorder; the guard (spendGuard.ts) then checks
// each pair's worst case against what is left of the budget, and stops before a pair that could pass it. No call is
// ever retried: an answer cut off at its limit is recorded as cut off.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BudgetStop, flag, installGuarded, installRecorder, ledgerPath, ledgerSpent, money, value, type Call } from "./guarded";

async function main(): Promise<number> {
  const estimateOnly = flag("--estimate");
  if (!flag("--run-model") && !estimateOnly) {
    console.error("This makes two paid model calls per case. Run it with --run-model (and ANTHROPIC_API_KEY and --out), only with approval to spend; or --estimate to measure the requests with no call. Nothing was run.");
    return 2;
  }
  const out = value("--out");
  if (!estimateOnly) {
    if (!process.env.ANTHROPIC_API_KEY?.trim()) { console.error("ANTHROPIC_API_KEY is not set. Nothing was run."); return 2; }
    if (!out) { console.error("Give the results file: --out <path.json>. Nothing was run."); return 2; }
  }

  // Loaded only past the checks above.
  const { CASES } = await import("../../lib/studioClips/evals/knowledgeInfluence.cases");
  const { byPriority, caseRequests, cutFrom, scorePair, decisionsOf, CONDITIONS } = await import("../../lib/studioClips/evals/knowledgeInfluence");
  const { DEFAULT_BUDGET_USD, PRICE_WARNING, SpendGuard, estimate, priceOf } = await import("../../lib/studioClips/evals/spendGuard");
  const { modelFor } = await import("../../lib/anthropic");
  const { opportunityEdl } = await import("../../lib/studioClips/analysis");

  const only = value("--only")?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
  const unknown = only?.filter((id) => !CASES.some((c) => c.id === id)) ?? [];
  if (unknown.length) { console.error(`No case with id ${unknown.join(", ")}. Nothing was run.`); return 2; }
  const maxPriority = Number(value("--priority") ?? 3);
  const repeat = Math.max(1, Math.floor(Number(value("--repeat") ?? 1)));
  const budget = Number(value("--budget") ?? DEFAULT_BUDGET_USD);
  if (!(budget > 0)) { console.error("--budget must be a number of dollars above 0. Nothing was run."); return 2; }
  const cases = byPriority(CASES.filter((c) => (!only || only.includes(c.id)) && c.priority <= maxPriority));

  // Every request, built and measured with no call.
  const recorded: Call[] = [];
  await installRecorder(recorded);
  const built = [];
  for (const c of cases) {
    const r = await caseRequests(c);
    const sizes = [];
    for (const cond of CONDITIONS) {
      if (r[cond].whole) throw new Error(`${c.id}: the brief route would keep the whole video; a case must make a cut.`);
      await opportunityEdl(r[cond].opp, r[cond].clips, r[cond].acct, undefined, r[cond].text, null, r[cond].pick.id);
      sizes.push(recorded[recorded.length - 1].size);
    }
    built.push({ c, r, sizes });
  }
  const model = modelFor("studio_edl");
  const price = priceOf(model);
  const all = built.flatMap((b) => Array.from({ length: repeat }, () => b.sizes).flat());
  const est = estimate(all, price);
  console.log(`Model the cut uses here: ${model} (modelFor("studio_edl"): ANTHROPIC_MODEL_STUDIO_EDL, else ANTHROPIC_MODEL_FAST, else the code's default).`);
  console.log(`Price used: ${money(price.inputPerM)} per million tokens in, ${money(price.outputPerM)} out, from ${price.source}.`);
  console.log(`WARNING: ${PRICE_WARNING}`);
  console.log(`${cases.length} cases, ${est.calls} calls (2 per case${repeat > 1 ? `, each ${repeat} times` : ""}), in this order: ${cases.map((c) => `${c.id} (priority ${c.priority})`).join(", ")}.`);
  console.log(`Sent: ${est.chars.toLocaleString("en-US")} characters in all; no images; up to ${Math.max(...all.map((s) => s.maxTokens)).toLocaleString("en-US")} answer tokens a call.`);
  console.log(`Estimate: low ${money(est.low.usd)} (${money(est.perCall.lowUsd)} a call), high ${money(est.high.usd)} (${money(est.perCall.highUsd)} a call). Most it can cost with no retry: ${money(est.ceilingUsd)}.`);
  if (estimateOnly) {
    for (const b of built) console.log(`  ${b.c.id}: without ${b.sizes[0].chars.toLocaleString("en-US")} chars, with ${b.sizes[1].chars.toLocaleString("en-US")} chars (block ${(b.r.with.acct.knowledge ?? "").length} chars)`);
    console.log("Nothing was sent.");
    return 0;
  }

  const ledger = ledgerPath(out!);
  const before = ledgerSpent(ledger);
  console.log(`Budget ${money(budget)}; already spent in ${ledger}: ${money(before)}; left ${money(Math.max(0, budget - before))}.`);
  if (!flag("--yes")) { console.log("Nothing was run. Add --yes to make these calls."); return 0; }

  const guard = new SpendGuard(budget, price, before);
  const calls: Call[] = [];
  let current = { caseId: "", condition: "" };
  await installGuarded({ guard, ledger, runner: "knowledge-influence", calls, context: () => current });

  type Answer = { condition: string; run: number; request: unknown; response: unknown; raw: unknown; decisions: unknown; error: string | null; cutOff: boolean; usage: unknown; usd: number };
  const rows: { id: string; priority: number; kind: string; library: string; block: { without: string | null; with: string | null }; answers: Answer[]; scores: ReturnType<typeof scorePair>[]; stopped: string | null }[] = [];
  const path = resolve(out!);
  const save = (stopped: string | null) => writeFileSync(path, JSON.stringify({
    ranAt: new Date().toISOString(), model, price, priceWarning: PRICE_WARNING, budgetUsd: budget, spentBeforeUsd: before, spentThisRunUsd: guard.spentUsd - before, ledger,
    retries: "none: the guarded sender sends each request once (no retryOnMaxTokens, SDK maxRetries 0)", stopped, cases: rows,
  }, null, 2));

  let stopped: string | null = null;
  outer: for (const { c, r, sizes } of built) {
    const row = { id: c.id, priority: c.priority, kind: c.kind, library: c.library, block: { without: r.without.acct.knowledge ?? null, with: r.with.acct.knowledge ?? null }, answers: [] as Answer[], scores: [] as ReturnType<typeof scorePair>[], stopped: null as string | null };
    rows.push(row);
    for (let run = 1; run <= repeat; run++) {
      // A pair is started only when both of its calls fit: a half pair says nothing.
      const pair = guard.allows(sizes);
      if (!pair.ok) { stopped = `Stopped before ${c.id}${repeat > 1 ? ` run ${run}` : ""}: ${pair.reason}`; row.stopped = stopped; break outer; }
      const raws: Record<string, unknown> = {};
      for (const cond of CONDITIONS) {
        current = { caseId: c.id, condition: cond };
        const n = calls.length;
        try {
          const { raw } = await opportunityEdl(r[cond].opp, r[cond].clips, r[cond].acct, undefined, r[cond].text, null, r[cond].pick.id);
          raws[cond] = raw;
          const call = calls[n];
          row.answers.push({ condition: cond, run, request: call?.params ?? null, response: call?.response ?? null, raw, decisions: decisionsOf(raw), error: null, cutOff: false, usage: call?.entry?.usage ?? null, usd: call?.entry?.usd ?? 0 });
          console.log(`${c.id} ${cond}${repeat > 1 ? ` run ${run}` : ""}: answered, ${money(call?.entry?.usd ?? 0)}`);
        } catch (e) {
          const call = calls[n];
          const msg = e instanceof Error ? e.message : String(e);
          const cutOff = (call?.response as { stop_reason?: string } | null)?.stop_reason === "max_tokens";
          row.answers.push({ condition: cond, run, request: call?.params ?? null, response: call?.response ?? null, raw: null, decisions: null, error: msg, cutOff, usage: call?.entry?.usage ?? null, usd: call?.entry?.usd ?? 0 });
          console.log(`${c.id} ${cond}: ${cutOff ? "cut off at its answer limit, not retried" : `failed (${msg})`}`);
          if (e instanceof BudgetStop) { stopped = msg; row.stopped = msg; save(stopped); break outer; }
        }
      }
      if (raws.without && raws.with) {
        const rw = raws.without as Parameters<typeof scorePair>[1], rk = raws.with as Parameters<typeof scorePair>[2];
        row.scores.push(scorePair(c, rw, rk, { without: () => cutFrom(rw, c, r.without), with: () => cutFrom(rk, c, r.with) }));
      }
      save(stopped);
    }
  }
  save(stopped);

  console.log("");
  for (const x of rows) for (const s of x.scores) {
    const inf = s.influence.of ? `influence: ${s.influence.moved} moved, ${s.influence.already} already so, ${s.influence.notMoved} not moved, ${s.influence.movedAway} moved away, of ${s.influence.of}` : "no relevant change named";
    console.log(`${x.id} (p${x.priority}): model guards ${s.verdict}; engine guards ${s.engineVerdict}; ${inf}; changed: ${s.changed.join(", ") || "nothing"}`);
    for (const m of s.mustHold.filter((m) => !m.with)) console.log(`   ${m.by} guard "${m.says}": ${m.outcome}`);
  }
  console.log(`\nSpent this run: ${money(guard.spentUsd - before)}; in the ledger: ${money(guard.spentUsd)} of ${money(budget)}.${stopped ? `\n${stopped}` : ""}`);
  console.log(`Results written to ${path}. Read both answers' decisions there, not only this table.`);
  return 0;
}

main().then((code) => process.exit(code), (e) => {
  console.error(e);
  process.exit(1);
});
