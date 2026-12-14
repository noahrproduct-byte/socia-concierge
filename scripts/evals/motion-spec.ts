// The motion spec's test arms on one case (lib/motionSpec; docs/finance/creative-freedom-investigation-2026-12-13.md):
//   --arm explore   explore only: the moments and concepts (one Opus call), then the blind pick scoring them (one more)
//   --arm full      explore, then execute every picked concept, each spec through the validator (one retry each)
//   --arm review    the case's designed moments (the full arm's .case.json) reviewed from --frames <frames.json>
//                   ([{t, why, data (JPEG base64), seq (the moment's id)}], drawn from the composition, e.g. in the
//                   studio lab), with one revision where the review asks; writes <out>.case.json with the result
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
/**
 * spendGuard prices text only (an image is counted, not sized): here each image is priced as 1,600 input tokens, more
 * than a frame of the composition (360 wide) can be, at the guard's 2 characters a token.
 */
const IMAGE_TOKENS = 1600;
const withImages = <T extends { chars: number; images: number }>(s: T): T => ({ ...s, chars: s.chars + s.images * IMAGE_TOKENS * 2 });

/** The one send: the request exactly as lib/motionSpec/server.ts built it (its model, limit and effort from the registry). */
const send = (client: Client, params: Record<string, unknown>) => client.messages.create(params);

async function main() {
  const arm = value("--arm") ?? "explore";
  if (arm !== "explore" && arm !== "full" && arm !== "review") fail("--arm is explore, full or review. Nothing was run.");
  if (arm === "review" && !value("--frames")) fail("The review arm needs --frames <frames.json>. Nothing was run.");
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
  const { EXPLORE_SYSTEM, EXECUTE_SYSTEM, PICK_SYSTEM, exploreMessage, MAX_MOMENTS } = await import("../../lib/motionSpec/prompts");
  const { exploreInput, explore, execute, motionScenes, reviewMoments, revise } = await import("../../lib/motionSpec/server");
  const { priceOf, sizeOf, worstCaseUsd, SpendGuard } = await import("../../lib/studioClips/evals/spendGuard");
  const x = exploreInput(edl, clips, { asked });

  // The worst case before anything is sent: explore once, and for the full arm two execute calls per moment.
  const exploreSize = sizeOf({ max_tokens: TASKS.motion_explore.maxTokens, system: EXPLORE_SYSTEM, messages: [{ content: exploreMessage(x) }] });
  // The blind pick sees at most the whole transcript again and three 200-character concepts per moment.
  const pickSize = { chars: PICK_SYSTEM.length + exploreMessage(x).length + MAX_MOMENTS * 3 * 220, maxTokens: TASKS.motion_pick.maxTokens, images: 0 };
  const executeSize = sizeOf({ max_tokens: TASKS.motion_execute.maxTokens, system: EXECUTE_SYSTEM, messages: [{ content: "x".repeat(4000) }] });
  // The review arm: one review (frames counted at their size) and at most one revision per designed moment.
  const designedN = (edl.scenes ?? []).filter((sc) => sc.motion).length;
  const frameCount = arm === "review" ? (JSON.parse(readFileSync(resolve(value("--frames")!), "utf8")) as unknown[]).length : 0;
  const reviewSize = withImages({ chars: 20000, maxTokens: TASKS.motion_review.maxTokens, images: frameCount });
  const worst = arm === "review"
    ? worstCaseUsd(reviewSize, priceOf(modelFor("motion_review"))) + designedN * worstCaseUsd(executeSize, priceOf(modelFor("motion_execute")))
    : worstCaseUsd(exploreSize, priceOf(modelFor("motion_explore"))) + worstCaseUsd(pickSize, priceOf(modelFor("motion_pick"))) + (arm === "full" ? MAX_MOMENTS * 2 * worstCaseUsd(executeSize, priceOf(modelFor("motion_execute"))) : 0);
  console.log(arm === "review" ? `Arm review: a review on ${modelFor("motion_review")} of ${designedN} designed moment${designedN === 1 ? "" : "s"}, then at most one revision each on ${modelFor("motion_execute")}. Worst case ${money(worst)}.` : `Arm ${arm}: explore on ${modelFor("motion_explore")}, the blind pick on ${modelFor("motion_pick")}${arm === "full" ? `, then up to ${MAX_MOMENTS * 2} execute calls on ${modelFor("motion_execute")}` : ""}. Worst case ${money(worst)}.`);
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
    const size = withImages(sizeOf(params));
    const ok = guard.allows([size], [priceOf(String(params.model))]);
    if (!ok.ok) throw new Error(`Not sent: ${ok.reason}`);
    // Made well-formed exactly as SOCIA's client would before sending (guarded.ts's recorder does the same).
    const res = (await send(client as unknown as Client, { ...params, system: wellFormed(params.system), messages: wellFormed(params.messages) })) as { usage?: Record<string, number>; stop_reason?: string };
    const cost = guard.record(String(params.model), res.usage ?? null, size);
    const task = params.max_tokens === TASKS.motion_explore.maxTokens ? "motion_explore" : params.max_tokens === TASKS.motion_pick.maxTokens ? "motion_pick" : params.max_tokens === TASKS.motion_review.maxTokens ? "motion_review" : "motion_execute";
    calls.push({ task, usd: cost.usd, basis: cost.basis, stop: res.stop_reason ?? null });
    appendFileSync(ledger, `${JSON.stringify({ at: new Date().toISOString(), runner: "motion-spec", task, model: params.model, usd: cost.usd, basis: cost.basis })}\n`);
    return res;
  };

  const call = { ownerId: null, quiet: true };
  const result: Record<string, unknown> = { arm, case: casePath, at: new Date().toISOString() };
  const done: Awaited<ReturnType<typeof execute>>[] = [];
  if (arm === "review") {
    const frames = JSON.parse(readFileSync(resolve(value("--frames")!), "utf8")) as { t: number; why: string; data: string; seq?: string }[];
    const designed = (edl.scenes ?? []).filter((sc) => sc.motion);
    const next = [];
    try {
      const verdicts = await reviewMoments(designed, frames, {}, call);
      result.verdicts = verdicts;
      for (const sc of designed) {
        const v = verdicts.find((y) => y.id === sc.id);
        if (v?.verdict === "remove") continue;
        next.push(v?.verdict === "revise" ? (await revise(sc, v.note, x, call)) ?? sc : sc);
      }
    } catch (e) { result.error = e instanceof Error ? e.message : String(e); }
    if (next.length || result.verdicts) writeFileSync(out.replace(/\.json$/, ".case.json"), JSON.stringify({ ...kase, edl: { ...kase.edl, scenes: [...(kase.edl.scenes ?? []).filter((sc) => !sc.motion), ...next] } }, null, 2));
    result.calls = calls; result.spentUsd = guard.spentUsd;
    writeFileSync(out, JSON.stringify(result, null, 2));
    console.log(`${calls.length} call${calls.length === 1 ? "" : "s"}, ${money(guard.spentUsd)} spent. Results: ${out}${result.error ? `. Stopped: ${result.error}` : ""}`);
    return;
  }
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
