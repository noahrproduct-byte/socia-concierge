// The motion spec's test arms on one case (lib/motionSpec; docs/finance/creative-freedom-investigation-2026-12-13.md):
//   --arm explore   explore only: the moments, the concepts, their scores and the picks (one Opus call)
//   --arm full      explore, then execute every picked concept, each spec through the validator (one retry each)
// The case is a JSON file {edl, words} (words: the one clip's transcript, as the studio lab's founder case keeps them).
//
// Paid: every call is Opus at high effort. Without --run-model nothing is sent; --estimate prints the worst case with
// no key. A run needs STUDIO_MOTION_SPEC=1, --run-model, ANTHROPIC_API_KEY, --out and, if given, stays inside
// --budget (default $3): each call is checked against the budget's worst case before it is sent, and a call that could
// pass it is not sent. Every answered call's cost is added to the ledger next to --out (the other runners' ledger).
// Never imported by a test.
//
//   STUDIO_MOTION_SPEC=1 npx tsx scripts/evals/motion-spec.ts --case founder-case.json --asked-file prompt.txt \
//     --spell SOCIA --arm explore --run-model --budget 2 --out out/motion-explore.json
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fail, flag, ledgerPath, money, priorSpendArg, refusal, value } from "./guarded";

type Client = { messages: { create: (p: unknown) => Promise<unknown> } };
/** The one send: the request exactly as lib/motionSpec/server.ts built it (its model, limit and effort from the registry). */
const send = (client: Client, params: Record<string, unknown>) => client.messages.create(params);

async function main() {
  const arm = value("--arm") ?? "explore";
  if (arm !== "explore" && arm !== "full") fail("--arm is explore or full. Nothing was run.");
  // The switch first: with it off nothing else is read.
  if (!flag("--estimate") && process.env.STUDIO_MOTION_SPEC !== "1") fail("STUDIO_MOTION_SPEC is not 1, so the motion spec is off. Nothing was run.");
  const stop = refusal("The motion spec run calls Opus.");
  if (stop) fail(stop);
  const casePath = value("--case");
  if (!casePath) fail("Give the case: --case <file.json> with {edl, words}. Nothing was run.");
  const kase = JSON.parse(readFileSync(resolve(casePath!), "utf8")) as { edl: import("../../lib/studioClips/types").Edl; words: import("../../lib/studioClips/types").TranscriptWord[] };
  const asked = value("--asked-file") ? readFileSync(resolve(value("--asked-file")!), "utf8") : value("--asked") ?? "";
  const spell = value("--spell");
  // The lab's case keeps only what it changed: the frame and the empty text list are filled in.
  const base = { fps: 30, width: 1080, height: 1920, text: [], audio: [], enhance: [] } as Partial<import("../../lib/studioClips/types").Edl>;
  const edl = { ...base, ...kase.edl, ...(spell ? { spellings: spell.split(",").map((s) => s.trim()) } : {}) } as import("../../lib/studioClips/types").Edl;
  const clipId = edl.segments[0]?.clipId;
  const clips = [{ id: clipId, words: kase.words, durationSec: Math.max(...kase.words.map((w) => w.endMs)) / 1000 }];

  const { anthropic, modelFor, wellFormed } = await import("../../lib/anthropic");
  const { TASKS } = await import("../../lib/ai/tasks");
  const { EXPLORE_SYSTEM, EXECUTE_SYSTEM, exploreMessage, MAX_MOMENTS } = await import("../../lib/motionSpec/prompts");
  const { exploreInput, explore, execute, motionScenes } = await import("../../lib/motionSpec/server");
  const { priceOf, sizeOf, worstCaseUsd, SpendGuard } = await import("../../lib/studioClips/evals/spendGuard");
  const x = exploreInput(edl, clips, { asked });

  // The worst case before anything is sent: explore once, and for the full arm two execute calls per moment.
  const exploreSize = sizeOf({ max_tokens: TASKS.motion_explore.maxTokens, system: EXPLORE_SYSTEM, messages: [{ content: exploreMessage(x) }] });
  const executeSize = sizeOf({ max_tokens: TASKS.motion_execute.maxTokens, system: EXECUTE_SYSTEM, messages: [{ content: "x".repeat(4000) }] });
  const worst = worstCaseUsd(exploreSize, priceOf(modelFor("motion_explore"))) + (arm === "full" ? MAX_MOMENTS * 2 * worstCaseUsd(executeSize, priceOf(modelFor("motion_execute"))) : 0);
  console.log(`Arm ${arm}: explore on ${modelFor("motion_explore")}${arm === "full" ? `, then up to ${MAX_MOMENTS * 2} execute calls on ${modelFor("motion_execute")}` : ""}. Worst case ${money(worst)}.`);
  if (flag("--estimate")) return;

  // The budget is for the ledger as a whole (every runner writes the same one next to the results), so a second run
  // after a partial one spends only what is left, never the budget again. --prior-spend adds spend made elsewhere.
  const budget = Number(value("--budget") ?? 3);
  const out = resolve(value("--out")!);
  const ledger = ledgerPath(out);
  const before = (existsSync(ledger) ? readFileSync(ledger, "utf8").split("\n").filter(Boolean).map((l) => { try { return Number(JSON.parse(l).usd) || 0; } catch { return 0; } }) : []).reduce((a, b) => a + b, 0) + (priorSpendArg() ?? 0);
  const guard = new SpendGuard(budget, priceOf(modelFor("motion_explore")), before);
  console.log(`Already spent on this ledger: ${money(before)} of ${money(budget)}.`);
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ maxRetries: 0 });
  const calls: { task: string; usd: number; basis: string; stop: string | null }[] = [];
  // Every model call goes through the guard: checked before it is sent, recorded after.
  // (Replaced on SOCIA's client, as guarded.ts's recorder does: lib/motionSpec/server.ts calls that client.)
  const api = anthropic.messages as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> };
  api.create = async (params) => {
    const size = sizeOf(params);
    const ok = guard.allows([size], [priceOf(String(params.model))]);
    if (!ok.ok) throw new Error(`Not sent: ${ok.reason}`);
    // Made well-formed exactly as SOCIA's client would before sending (guarded.ts's recorder does the same).
    const res = (await send(client as unknown as Client, { ...params, system: wellFormed(params.system), messages: wellFormed(params.messages) })) as { usage?: Record<string, number>; stop_reason?: string };
    const cost = guard.record(String(params.model), res.usage ?? null, size);
    const task = params.max_tokens === TASKS.motion_explore.maxTokens ? "motion_explore" : "motion_execute";
    calls.push({ task, usd: cost.usd, basis: cost.basis, stop: res.stop_reason ?? null });
    appendFileSync(ledger, `${JSON.stringify({ at: new Date().toISOString(), runner: "motion-spec", task, model: params.model, usd: cost.usd, basis: cost.basis })}\n`);
    return res;
  };

  const call = { ownerId: null, quiet: true };
  const result: Record<string, unknown> = { arm, case: casePath, at: new Date().toISOString() };
  const done: Awaited<ReturnType<typeof execute>>[] = [];
  try {
    const moments = await explore(x, call);
    result.moments = moments;
    if (arm === "full") for (const m of moments) done.push(await execute(m, x, call));
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
  }
  // What was made is written even when the run stopped part way: those calls are paid for.
  if (done.length) {
    result.executed = done.map((d) => ({ at: d.moment.at, pick: d.moment.pick, ok: Boolean(d.spec), tries: d.tries, errors: d.errors, text: d.text }));
    const scenes = motionScenes(done);
    result.scenes = scenes;
    // The case with the designed moments added, for the studio lab to play.
    writeFileSync(out.replace(/\.json$/, ".case.json"), JSON.stringify({ ...kase, edl: { ...kase.edl, scenes: [...(kase.edl.scenes ?? []), ...scenes] } }, null, 2));
  }
  result.calls = calls;
  result.spentUsd = guard.spentUsd;
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(`${calls.length} call${calls.length === 1 ? "" : "s"}, ${money(guard.spentUsd)} spent. Results: ${out}${result.error ? `. Stopped: ${result.error}` : ""}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
