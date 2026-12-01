// The model evaluation of the nine independent creative properties (docs/editor/CREATIVE_DECISIONS.md section 11,
// "Model evaluation cases"). PAID: one cut-model call per case, on SOCIA's Anthropic key. Never run by a test or by CI
// (vitest excludes scripts/evals/); run by hand, only with Noah's approval to spend the credits.
//
//   npx tsx scripts/evals/creative-properties.ts --estimate                                       (measures every request; no key, no call)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --out <results.json>          (prints the plan and the cost, stops)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --yes --out <results.json>    (runs)
//
// Optional: --only <id>[,<id>...] runs those cases only, in the order given. --budget <usd> (default 10) and --ledger
// <path> (default: eval-spend-ledger.jsonl beside --out) are the spending guard shared with
// scripts/evals/knowledge-influence.ts (lib/studioClips/evals/spendGuard.ts, scripts/evals/guarded.ts): the two
// runners read and append to the same ledger, so together they never pass one budget.
//
// Each case's request is built through the brief cut's own path (caseRequest in
// lib/studioClips/evals/creativeProperties.ts: the four brief parts, briefText/partsForModel, opportunityFromBrief,
// the editing style) and sent by opportunityEdl (lib/studioClips/analysis.ts), which adds BRIEF_CUT_RULES and the cut
// prompt and picks the model with modelFor("studio_edl"), exactly as buildFromBrief does. The model's structured
// answer is scored property by property; a table is printed and the requests, answers, usage, cost, scores and model
// are written to --out. Not the same as a cut in the app in three ways: no frames are sent (the fixture has none),
// edlWithFloor's second call for a cut that came back too short is not made, and an answer cut off at its limit is
// not asked for again (the app's client would ask once more with 2.5 times the room): each case is exactly one call.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BudgetStop, flag, installGuarded, installRecorder, ledgerPath, ledgerSpent, money, value, type Call } from "./guarded";

async function main(): Promise<number> {
  const estimateOnly = flag("--estimate");
  if (!flag("--run-model") && !estimateOnly) {
    console.error("This makes one paid model call per case. Run it with --run-model (and ANTHROPIC_API_KEY and --out), only with approval to spend the credits; or --estimate to measure the requests with no call. Nothing was run.");
    return 2;
  }
  const out = value("--out");
  if (!estimateOnly) {
    if (!process.env.ANTHROPIC_API_KEY?.trim()) {
      console.error("ANTHROPIC_API_KEY is not set. Nothing was run.");
      return 2;
    }
    if (!out) {
      console.error("Give the results file: --out <path.json>. Nothing was run.");
      return 2;
    }
  }

  // Loaded only past the guards: the model client is never built without them.
  const { CASES } = await import("../../lib/studioClips/evals/creativeProperties.cases");
  const { PROPERTIES, caseRequest, scoreCase } = await import("../../lib/studioClips/evals/creativeProperties");
  const { DEFAULT_BUDGET_USD, PRICE_WARNING, SpendGuard, estimate, priceOf } = await import("../../lib/studioClips/evals/spendGuard");
  const { modelFor } = await import("../../lib/anthropic");
  const { opportunityEdl } = await import("../../lib/studioClips/analysis");

  const only = value("--only")?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
  const unknown = only?.filter((id) => !CASES.some((c) => c.id === id)) ?? [];
  if (unknown.length) {
    console.error(`No case with id ${unknown.join(", ")}. Nothing was run.`);
    return 2;
  }
  const budget = Number(value("--budget") ?? DEFAULT_BUDGET_USD);
  if (!(budget > 0)) {
    console.error("--budget must be a number of dollars above 0. Nothing was run.");
    return 2;
  }
  const cases = only ? only.map((id) => CASES.find((c) => c.id === id)!) : CASES;
  const requests = cases.map((c) => ({ c, r: caseRequest(c) }));

  // Every request, built and measured with no call.
  const recorded: Call[] = [];
  await installRecorder(recorded);
  for (const { r } of requests) if (!r.whole) await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, r.pick.id);
  const calls = recorded.length;
  const model = modelFor("studio_edl");
  const price = priceOf(model);
  const est = estimate(recorded.map((x) => x.size), price);
  console.log(`${cases.length} cases, ${calls} model calls (one per case${calls < cases.length ? `; ${cases.length - calls} kept the whole video and make none` : ""}).`);
  console.log(`Model the cut uses here: ${model} (modelFor("studio_edl")). Price used: ${money(price.inputPerM)} per million tokens in, ${money(price.outputPerM)} out, from ${price.source}.`);
  console.log(`WARNING: ${PRICE_WARNING}`);
  console.log(`Estimate: low ${money(est.low.usd)} (${money(est.perCall.lowUsd)} a call), high ${money(est.high.usd)} (${money(est.perCall.highUsd)} a call). Most it can cost with no retry: ${money(est.ceilingUsd)}.`);
  if (estimateOnly) {
    console.log("Nothing was sent.");
    return 0;
  }
  const ledger = ledgerPath(out!);
  const before = ledgerSpent(ledger);
  console.log(`Budget ${money(budget)}; already spent in ${ledger}: ${money(before)}; left ${money(Math.max(0, budget - before))}.`);
  if (!flag("--yes")) {
    console.log("Nothing was run. Add --yes to make these calls.");
    return 0;
  }

  const guard = new SpendGuard(budget, price, before);
  const sent: Call[] = [];
  let current = { caseId: "" };
  await installGuarded({ guard, ledger, runner: "creative-properties", calls: sent, context: () => current });
  type Row = { id: string; prompt: string; route: "cut" | "whole"; model: string | null; error: string | null; cutOff: boolean; request: unknown; response: unknown; usage: unknown; usd: number; raw: unknown; scores: ReturnType<typeof scoreCase> | null };
  const rows: Row[] = [];
  let stopped: string | null = null;
  for (const { c, r } of requests) {
    if (r.whole) {
      rows.push({ id: c.id, prompt: c.prompt, route: "whole", model: null, error: null, cutOff: false, request: null, response: null, usage: null, usd: 0, raw: null, scores: null });
      console.log(`${c.id}: kept the whole video, no model call`);
      continue;
    }
    current = { caseId: c.id };
    const n = sent.length;
    try {
      const { raw, model: used } = await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, r.pick.id);
      const call = sent[n];
      rows.push({ id: c.id, prompt: c.prompt, route: "cut", model: used, error: null, cutOff: false, request: call?.params ?? null, response: call?.response ?? null, usage: call?.entry?.usage ?? null, usd: call?.entry?.usd ?? 0, raw, scores: scoreCase(c, raw) });
      console.log(`${c.id}: answered, ${money(call?.entry?.usd ?? 0)}`);
    } catch (e) {
      const call = sent[n];
      const msg = e instanceof Error ? e.message : String(e);
      const cutOff = (call?.response as { stop_reason?: string } | null)?.stop_reason === "max_tokens";
      if (e instanceof BudgetStop) {
        stopped = `Stopped before ${c.id}: ${msg}`;
        console.log(stopped);
        break;
      }
      rows.push({ id: c.id, prompt: c.prompt, route: "cut", model, error: msg, cutOff, request: call?.params ?? null, response: call?.response ?? null, usage: call?.entry?.usage ?? null, usd: call?.entry?.usd ?? 0, raw: null, scores: null });
      console.log(`${c.id}: ${cutOff ? "cut off at its answer limit, not retried" : `failed (${msg})`}`);
    }
  }

  const mark = { pass: "pass", fail: "FAIL", "not expressible": "n/e", "nothing to score": "-" } as const;
  const width = Math.max(...rows.map((x) => x.id.length));
  console.log(`\n${"case".padEnd(width)}  ${PROPERTIES.map((p) => p.slice(0, 8).padEnd(8)).join(" ")}`);
  for (const x of rows) {
    const cells = x.scores ? x.scores.map((s) => mark[s.result].padEnd(8)) : PROPERTIES.map(() => (x.error ? "error" : "whole").padEnd(8));
    console.log(`${x.id.padEnd(width)}  ${cells.join(" ")}`);
  }
  const failed = rows.flatMap((x) => (x.scores ?? []).filter((s) => s.result === "fail").map((s) => `${x.id} ${s.property}: ${s.failed.join("; ")}`));
  if (failed.length) console.log(`\nFailures:\n${failed.join("\n")}`);
  const passedCases = rows.filter((x) => x.scores && x.scores.every((s) => s.result !== "fail")).length;
  console.log(`\n${passedCases} of ${rows.length} cases passed every scored property; ${rows.filter((x) => x.error).length} errors.`);

  console.log(`\nSpent this run: ${money(guard.spentUsd - before)}; in the ledger: ${money(guard.spentUsd)} of ${money(budget)}.${stopped ? `\n${stopped}` : ""}`);

  const path = resolve(out!);
  writeFileSync(path, JSON.stringify({ ranAt: new Date().toISOString(), model, price, priceWarning: PRICE_WARNING, budgetUsd: budget, spentBeforeUsd: before, spentThisRunUsd: guard.spentUsd - before, ledger, retries: "none: the guarded sender sends each request once (no retryOnMaxTokens, SDK maxRetries 0)", stopped, cases: rows }, null, 2));
  console.log(`Results written to ${path}`);
  return 0;
}

main().then((code) => process.exit(code), (e) => {
  console.error(e);
  process.exit(1);
});
