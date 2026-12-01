// The model evaluation of the nine independent creative properties (docs/editor/CREATIVE_DECISIONS.md section 11,
// "Model evaluation cases"). PAID: one cut-model call per case, on SOCIA's Anthropic key. Never run by a test or by CI
// (vitest excludes scripts/evals/); run by hand, only with Noah's approval to spend the credits.
//
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --out <results.json>          (prints the cost, stops)
//   ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --yes --out <results.json>    (runs)
//
// Optional: --only <id>[,<id>...] runs those cases only.
//
// Each case's request is built through the brief cut's own path (caseRequest in
// lib/studioClips/evals/creativeProperties.ts: the four brief parts, briefText/partsForModel, opportunityFromBrief,
// the editing style) and sent by opportunityEdl (lib/studioClips/analysis.ts), which adds BRIEF_CUT_RULES and the cut
// prompt and picks the model with modelFor("studio_edl"), exactly as buildFromBrief does. The model's structured
// answer is scored property by property; a table is printed and the answers, scores and model are written to --out.
// Not the same as a cut in the app in two ways: no frames are sent (the fixture has none), and edlWithFloor's second
// call for a cut that came back too short is not made, so a case is always one call.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string): string | null => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
};

async function main(): Promise<number> {
  if (!flag("--run-model")) {
    console.error("This makes one paid model call per case. Run it with --run-model (and ANTHROPIC_API_KEY set), only with approval to spend the credits.");
    return 2;
  }
  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    console.error("ANTHROPIC_API_KEY is not set. Nothing was run.");
    return 2;
  }
  const out = value("--out");
  if (!out) {
    console.error("Give the results file: --out <path.json>. Nothing was run.");
    return 2;
  }

  // Loaded only past the guards: the model client is never built without them.
  const { CASES } = await import("../../lib/studioClips/evals/creativeProperties.cases");
  const { PROPERTIES, caseRequest, scoreCase } = await import("../../lib/studioClips/evals/creativeProperties");
  const { modelFor } = await import("../../lib/anthropic");

  const only = value("--only")?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
  const unknown = only?.filter((id) => !CASES.some((c) => c.id === id)) ?? [];
  if (unknown.length) {
    console.error(`No case with id ${unknown.join(", ")}. Nothing was run.`);
    return 2;
  }
  const cases = only ? CASES.filter((c) => only.includes(c.id)) : CASES;
  const requests = cases.map((c) => ({ c, r: caseRequest(c) }));
  const calls = requests.filter(({ r }) => !r.whole).length;
  const model = modelFor("studio_edl");
  console.log(`${cases.length} cases, ${calls} model calls (one per case${calls < cases.length ? `; ${cases.length - calls} kept the whole video and make none` : ""}), model ${model}.`);
  if (!flag("--yes")) {
    console.log("Nothing was run. Add --yes to make these calls.");
    return 0;
  }

  const { opportunityEdl } = await import("../../lib/studioClips/analysis");
  type Row = { id: string; prompt: string; route: "cut" | "whole"; model: string | null; error: string | null; raw: unknown; scores: ReturnType<typeof scoreCase> | null };
  const rows: Row[] = [];
  for (const { c, r } of requests) {
    if (r.whole) {
      rows.push({ id: c.id, prompt: c.prompt, route: "whole", model: null, error: null, raw: null, scores: null });
      console.log(`${c.id}: kept the whole video, no model call`);
      continue;
    }
    try {
      const { raw, model: used } = await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, r.pick.id);
      rows.push({ id: c.id, prompt: c.prompt, route: "cut", model: used, error: null, raw, scores: scoreCase(c, raw) });
      console.log(`${c.id}: answered`);
    } catch (e) {
      rows.push({ id: c.id, prompt: c.prompt, route: "cut", model, error: e instanceof Error ? e.message : String(e), raw: null, scores: null });
      console.log(`${c.id}: failed (${e instanceof Error ? e.message : String(e)})`);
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

  const path = resolve(out);
  writeFileSync(path, JSON.stringify({ ranAt: new Date().toISOString(), model, cases: rows }, null, 2));
  console.log(`Results written to ${path}`);
  return 0;
}

main().then((code) => process.exit(code), (e) => {
  console.error(e);
  process.exit(1);
});
