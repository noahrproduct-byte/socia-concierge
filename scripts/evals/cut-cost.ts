// Speed and cost a cut, from cuts already made (roadmap 8c; docs/editing-knowledge/CONSOLIDATED-TESTING.md, "Speed and
// cost a cut"). No model call, no network, no key: it reads two files a person exported and prints the report of
// lib/studioClips/evals/cutCost.ts.
//
//   npx tsx scripts/evals/cut-cost.ts --cuts <cuts.json> [--usage <usage.json>]
//
// --cuts: a JSON array of the test cuts, each `{ "id": ..., "decision": <studio_builds.edl -> 'decision'> }` (or
// `{ "id", "edl" }`). Each record's `cost` gives calls, tokens and the model's time a cut; a cut without a record, or a
// record without cost, is counted as not measured.
// --usage: optional, a JSON array of the `props` of the `ai_usage` product events of the same accounts over the same
// time (each holds task, model, tokens and duration_ms). Nothing ties an event to its cut, so they are priced together,
// by task, with SOCIA's own price table, and divided by the number of cuts: dollars a cut on average, an estimate.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fail, value } from "./guarded";

async function main(): Promise<number> {
  const cutsPath = value("--cuts");
  if (!cutsPath) { console.error("Give the cuts: --cuts <cuts.json> (see the header of this file). Nothing was read."); return 2; }
  const { readDecision } = await import("../../lib/creativeDecision/record");
  const { costReportText, cutCostReport, pricedPart } = await import("../../lib/studioClips/evals/cutCost");
  type UsageCall = import("../../lib/studioClips/evals/cutCost").UsageCall;

  const raw = JSON.parse(readFileSync(resolve(cutsPath), "utf8")) as { id?: string; decision?: unknown; edl?: { decision?: unknown } }[];
  if (!Array.isArray(raw)) { console.error("--cuts must hold a JSON array. Nothing was read."); return 2; }
  const cuts = raw.map((c, i) => ({ id: String(c.id ?? i + 1), decision: readDecision(c.decision ?? c.edl?.decision) }));
  console.log(costReportText(cutCostReport(cuts)));

  const usagePath = value("--usage");
  if (usagePath) {
    const rows = JSON.parse(readFileSync(resolve(usagePath), "utf8")) as Record<string, unknown>[];
    const calls: UsageCall[] = rows.map((p) => ({
      feature: String(p.feature ?? "unknown") as UsageCall["feature"],
      res: { model: p.model ?? null, usage: { input_tokens: p.input_tokens, output_tokens: p.output_tokens, cache_read_input_tokens: p.cache_read_input_tokens, cache_creation_input_tokens: p.cache_creation_input_tokens } },
      meta: { ...(typeof p.task === "string" ? { task: p.task as never } : {}), ...(typeof p.duration_ms === "number" ? { ms: p.duration_ms } : {}) },
    }));
    const pooled = cutCostReport([{ id: "every call in the window", decision: null, calls }]);
    const p = pooled.pricing;
    console.log(`\nEvery AI call of these accounts in the window (${calls.length} events), by task:`);
    for (const t of pooled.byTask) console.log(`- ${t.task} (${t.models.join(", ") || "model not given"}): ${t.calls} calls, ${t.usd !== null ? `$${t.usd.toFixed(4)}` : `not known (${t.priced} of ${t.read} priced, $${t.pricedUsd.toFixed(4)} for those)`}`);
    console.log(pricedPart(p));
    // A figure a cut only when every call was priced: a part divided by the cuts would read as the whole.
    if (p.read && p.priced === p.read && cuts.length) console.log(`Estimated $${(p.pricedUsd / cuts.length).toFixed(4)} a cut over ${cuts.length} cuts, every task. Calls of other work in the window (a study, a caption) are in it too: read the tasks.`);
    else if (cuts.length) console.log(p.read ? "No figure a cut: not every call could be priced." : "No figure a cut: no call was read.");
  }
  return 0;
}

main().then((code) => process.exit(code), fail);
