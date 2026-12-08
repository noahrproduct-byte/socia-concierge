// The decision runner scores the real decision step (roadmap 6f, 8b), with no key and no network. Every case the step
// can make the record of runs end to end the way scripts/evals/decision-cases.ts runs it: its request built in "step"
// mode and written by opportunityEdl against a stand-in client (the answer's `decision` field asked for), the call made
// by the shared guarded run (evalRun.ts runJobs) with a stand-in sender that returns the case's stand-in answer, and
// the answered call scored by the job's own `score` (evalRun.ts scoreRecorded: decideCut, which reads the field with
// answer.ts readAnswer, executeDecided, decidedRecord, composed as buildFromBrief composes them; decisions.ts
// stepCutAndRecord). Each passes; the same run with the case's misreading answer fails, so a paid run's score means
// something. Every statement of every case fails on a record or cut changed to break only it. And the order of the
// step's calls in the harness is held to server.ts's own source, so the two cannot drift apart unnoticed.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[] }));
// The cut's model client: records the request and answers with an empty cut. Nothing is sent anywhere.
vi.mock("@/lib/anthropic", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/anthropic")>()),
  anthropic: { messages: { create: async (params: Record<string, unknown>) => { seen.sent.push(params); return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ segments: [], text: [] }) }], usage: {} }; } } },
}));
vi.mock("@/lib/aiUsage", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/aiUsage")>()), recordAiUsage: () => undefined }));

import { DECISION_ANSWER_RULES } from "@/lib/creativeDecision/answer";
import { cutDecisionSchema } from "@/lib/creativeDecision/types";
import { opportunityEdl } from "../analysis";
import { DECISION_CASES, PLAN_CASES, SCOPE_CASES } from "./decisions.cases";
import { answerOf, decisionCaseProblems, decisionJobs, decisionRequest, flip, flipCut, holdsOn, readsCut, scoreDecision, sentCases, stepAsk, stepCutAndRecord, type DecisionCase, type DecisionRequest, type StandIn } from "./decisions";
import { runJobs, scoreRecorded, type Params } from "./evalRun";
import { priceOf } from "./spendGuard";

const ALL_CASES = [...DECISION_CASES, ...PLAN_CASES, ...SCOPE_CASES];
const STEP_CASES = sentCases(ALL_CASES);

beforeEach(() => { vi.stubEnv("ANTHROPIC_API_KEY", ""); seen.sent.length = 0; });

/** Every request in "step" mode, written by opportunityEdl as buildFromBrief asks it with the step on. */
async function requests(cases: DecisionCase[]): Promise<{ made: DecisionRequest[]; params: Params[] }> {
  const made: DecisionRequest[] = [];
  const params: Params[] = [];
  for (const c of cases) {
    const r = await decisionRequest(c, "step");
    const ask = stepAsk(r);
    await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, ask.style, ask.opts);
    made.push(r);
    params.push(seen.sent[seen.sent.length - 1]);
  }
  return { made, params };
}

/** The shared guarded run, its sender a stand-in that answers each case with `pick(case)`; then every job scored. */
async function run(cases: DecisionCase[], pick: (c: DecisionCase) => StandIn) {
  const { made, params } = await requests(cases);
  const jobs = decisionJobs(cases, params, made);
  const dir = mkdtempSync(join(tmpdir(), "decision-step-"));
  const journalPath = join(dir, "decision.journal.jsonl");
  const byText = new Map(params.map((p, i) => [JSON.stringify(p), cases[i]]));
  const send = async (p: Params) => {
    const c = byText.get(JSON.stringify(p))!;
    return { model: "claude-sonnet-5-5", stop_reason: "end_turn", usage: { input_tokens: 21_000, output_tokens: 5_000 }, content: [{ type: "text", text: JSON.stringify(answerOf(pick(c))) }] };
  };
  const report = await runJobs({ runner: "decision-cases", jobs, journalPath, ledgerPath: join(dir, "eval-spend-ledger.jsonl"), budgetUsd: 1000, price: priceOf("claude-sonnet-5-5"), send });
  return { report, scored: scoreRecorded(jobs, journalPath), made, params };
}

describe("the decision runner, on the decision step", () => {
  it("every case is well formed; only the two that need a style value read from words are left to the structured mode", () => {
    expect(ALL_CASES.flatMap(decisionCaseProblems)).toEqual([]);
    expect(new Set(ALL_CASES.map((c) => c.id)).size).toBe(ALL_CASES.length);
    expect(ALL_CASES.filter((c) => c.stepCannot).map((c) => c.id)).toEqual(["instruction-beats-preference-text-box", "unsupported-free-position"]);
    expect(STEP_CASES).toHaveLength(ALL_CASES.length - 2);
    // A case with neither a stand-in nor a reason is caught, and so is a misreading answer that is the stand-in itself.
    const bare: DecisionCase = { ...SCOPE_CASES[0], standIn: undefined, misread: undefined };
    expect(decisionCaseProblems(bare).join("\n")).toMatch(/no stand-in answer for the decision step[\s\S]*no misreading answer/);
    expect(decisionCaseProblems({ ...SCOPE_CASES[0], misread: { says: "same", answer: SCOPE_CASES[0].standIn! } }).join("\n")).toContain("the misreading answer is the stand-in answer");
  });

  it("the scope cases cover what the brief asked: Rule B captions, key words four ways, what the editor cannot do, ungrounded asks, SOCIA's words, the transcript and the reference, and the plan", () => {
    const ids = SCOPE_CASES.map((c) => c.id);
    expect(ids).toEqual([
      "scope-no-captions-not-applied", "scope-key-words-off", "scope-key-words-only-named", "scope-key-words-add", "scope-key-words-time-range",
      "scope-cannot-typography-capitals-animation", "scope-cannot-part-of-the-video", "scope-ungrounded-asks-ignored", "scope-socia-words-not-the-ask",
      "scope-transcript-and-reference-not-an-ask", "scope-plan-words-block-execution", "scope-plan-hypothesis-labelled",
    ]);
    const asks = SCOPE_CASES.flatMap((c) => c.standIn!.decision.asks);
    for (const op of ["remove", "change", "add"] as const) expect(asks.some((a) => a.target === "key_words" && a.operation === op), op).toBe(true);
    expect(asks.some((a) => a.target === "key_words" && a.scope === "range")).toBe(true);
    for (const t of ["typography", "capitalisation", "animation"] as const) expect(asks.some((a) => a.target === t)).toBe(true);
    expect(asks.some((a) => a.quote === undefined)).toBe(true);
  });

  it("asks for the answer's decision field, in the request the runner records, wherever the person said something", async () => {
    const { params } = await requests(STEP_CASES);
    for (const [i, p] of params.entries()) expect(JSON.stringify(p), STEP_CASES[i].id).toContain(JSON.stringify(DECISION_ANSWER_RULES.split("\n")[0]).slice(1, -1));
  });

  it("every case passes end to end with its stand-in answer, through the shared run and the job's own score, with no key and no network", async () => {
    const { report, scored } = await run(STEP_CASES, (c) => c.standIn!);
    expect(report.sent.map((e) => e.status)).toEqual(STEP_CASES.map(() => "answered"));
    expect(scored).toHaveLength(STEP_CASES.length);
    for (const x of scored) {
      expect(x.score, x.job.caseId).toMatchObject({ result: "pass", failed: [] });
      const rec = x.score!.detail as ReturnType<typeof stepCutAndRecord>["decision"];
      expect(cutDecisionSchema.safeParse(rec).success, x.job.caseId).toBe(true);
      // Made by the decision step, with the call's cost from the response's usage.
      expect(rec.madeBy, x.job.caseId).toBe("decision_step");
      expect(rec.cost, x.job.caseId).toMatchObject({ modelCalls: 1, tokensIn: 21_000, tokensOut: 5_000 });
    }
  });

  it("every case fails with its misreading answer, through the same run: the score catches a model that misreads", async () => {
    const { scored } = await run(STEP_CASES, (c) => c.misread!.answer);
    expect(scored.map((x) => x.status)).toEqual(STEP_CASES.map(() => "answered"));
    for (const x of scored) {
      expect(x.score!.result, `${x.job.caseId}: ${STEP_CASES.find((c) => c.id === x.job.caseId)!.misread!.says}`).toBe("fail");
      expect(x.score!.failed.every((f) => /^(expected|must not|the cut): /.test(f)), x.job.caseId).toBe(true);
    }
  });

  it("a case the run did not answer is not scored, and a score that throws is a failure, never a pass", async () => {
    const [c] = STEP_CASES;
    const { made, params } = await requests([c]);
    const jobs = decisionJobs([c], params, made);
    const dir = mkdtempSync(join(tmpdir(), "decision-step-"));
    const journalPath = join(dir, "d.journal.jsonl");
    await runJobs({ runner: "decision-cases", jobs, journalPath, ledgerPath: join(dir, "l.jsonl"), budgetUsd: 1000, price: priceOf("claude-sonnet-5-5"), send: async () => ({ stop_reason: "max_tokens", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: "{" }] }) });
    expect(scoreRecorded(jobs, journalPath)).toMatchObject([{ status: "cut off", score: null }]);
    const thrown = scoreRecorded([{ ...jobs[0], score: () => { throw new Error("boom"); } }], journalPath);
    expect(thrown[0].score).toBeNull();
    // Answered, with a score that throws.
    const journal2 = join(dir, "e.journal.jsonl");
    await runJobs({ runner: "decision-cases", jobs, journalPath: journal2, ledgerPath: join(dir, "l2.jsonl"), budgetUsd: 1000, price: priceOf("claude-sonnet-5-5"), send: async () => ({ stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify(answerOf(c.standIn!)) }] }) });
    expect(scoreRecorded([{ ...jobs[0], score: () => { throw new Error("boom"); } }], journal2)[0].score).toMatchObject({ result: "fail", failed: ["could not be scored: boom"] });
  });

  it("each statement of each case fails on a record or a cut changed to break only it, and names it", async () => {
    for (const c of STEP_CASES) {
      const { decision: rec, edl } = stepCutAndRecord(await decisionRequest(c, "step"), answerOf(c.standIn!));
      for (const st of c.expected) {
        const [r, e] = readsCut(st.check) ? [rec, flipCut(edl, st.check, false)] : [flip(rec, st.check, false), edl];
        expect(holdsOn(st.check, r, e), `${c.id}: ${st.says}`).toBe(false);
        expect(scoreDecision(c, r, e).failed, `${c.id}: ${st.says}`).toContain(`expected: ${st.says}`);
      }
      for (const st of c.mustNot) {
        const [r, e] = readsCut(st.check) ? [rec, flipCut(edl, st.check, true)] : [flip(rec, st.check, true), edl];
        expect(holdsOn(st.check, r, e), `${c.id}: ${st.says}`).toBe(true);
        expect(scoreDecision(c, r, e).failed, `${c.id}: ${st.says}`).toContain(`must not: ${st.says}`);
      }
      // A statement read from the cut, scored without the cut, fails and says so.
      if ([...c.expected, ...c.mustNot].some((st) => readsCut(st.check))) expect(scoreDecision(c, rec).failed.some((f) => f.startsWith("not checked, no cut given: ")), c.id).toBe(true);
    }
  });

  it("the record says what the step did, as the scope cases need it: Rule B captions, key words, the unsupported, the ungrounded", async () => {
    const made = async (id: string) => { const c = SCOPE_CASES.find((x) => x.id === id)!; return stepCutAndRecord(await decisionRequest(c, "step"), answerOf(c.standIn!)); };
    const noCaptions = await made("scope-no-captions-not-applied");
    expect(noCaptions.edl.captions).toEqual({ source: "transcript" });
    const range = await made("scope-key-words-time-range");
    expect(range.edl.emphasis).toContain("pizza");
    expect(range.edl.emphasis).not.toContain("morning");
    const ungrounded = await made("scope-ungrounded-asks-ignored");
    expect(ungrounded.decided.ungrounded).toHaveLength(3);
    expect(ungrounded.decided.settings.asks).toEqual([]);
    // Nothing of the person's or SOCIA's words is stored on the record.
    const socia = SCOPE_CASES.find((x) => x.id === "scope-socia-words-not-the-ask")!;
    const s = JSON.stringify((await made(socia.id)).decision);
    for (const w of [socia.brief.prompt!, socia.brief.expanded!, socia.brief.guide!]) expect(s).not.toContain(w);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// One code path with the server. buildFromBrief (lib/studioClips/server.ts) composes the decision step inline; it is
// not edited or called here. stepCutAndRecord composes the same exported functions in the same order. This reads both
// sources and fails when the order of those calls, or what the key calls are given, differs.
// ---------------------------------------------------------------------------------------------------------------

const source = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
/** The text of a top-level function, from its signature to the closing brace at the start of a line. */
function body(src: string, signature: string): string {
  const start = src.indexOf(signature);
  if (start < 0) throw new Error(`No ${signature} in the source.`);
  const end = src.indexOf("\n}\n", start);
  return src.slice(start, end);
}
/** The calls named, in the order of their first call in `text` (a name not called is an error). */
function callOrder(text: string, names: string[]): string[] {
  const at = names.map((n) => {
    const m = new RegExp(`(?<![\\w.])${n}\\(`).exec(text);
    if (!m) throw new Error(`${n} is not called.`);
    return [n, m.index] as const;
  });
  return [...at].sort((a, b) => a[1] - b[1]).map(([n]) => n);
}

/** The step's calls in buildFromBrief, and in the harness: server helper names mapped to what each helper calls. */
const SERVER = ["decideCut", "decidedFloor", "withDefaultTheme", "personalized", "asNewCut", "executeDecided", "decidedRecord", "editorRulesFor", "plannedRecord"];
const HARNESS = ["decideCut", "shaped", "withDefaultTheme", "personalizeEdl", "asNewCut", "executeDecided", "decidedRecord", "editorRulesFor", "planAfterCut"];
const HELPERS: Record<string, { signature: string; calls: string[] }> = {
  decidedFloor: { signature: "async function decidedFloor(", calls: ["decideOn", "shaped"] },
  personalized: { signature: "function personalized(", calls: ["personalizeEdl"] },
  plannedRecord: { signature: "function plannedRecord(", calls: ["planAfterCut"] },
};

describe("the harness and buildFromBrief compose the decision step the same way", () => {
  const server = source("../server.ts");
  const build = body(server, "export async function buildFromBrief(");
  const harness = body(source("./decisions.ts"), "export function stepCutAndRecord(");
  const request = body(source("./decisions.ts"), "export async function decisionRequest(") + body(source("./decisions.ts"), "export function stepAsk(");

  it("the same calls in the same order; each server helper calls what the harness calls in its place", () => {
    expect(callOrder(build, SERVER)).toEqual(SERVER);
    expect(callOrder(harness, HARNESS)).toEqual(HARNESS);
    for (const [name, h] of Object.entries(HELPERS)) expect(callOrder(body(server, h.signature), h.calls), name).toEqual(h.calls);
    // decideCut reads the answer's field with answer.ts readAnswer, in both paths alike.
    expect(body(source("../../creativeDecision/decide.ts"), "export function decideCut(")).toMatch(/readAnswer\(/);
  });

  it("the key calls are given the same things", () => {
    // The shape: the decided style and its note, the genre only where it agrees.
    expect(body(server, "async function decidedFloor(")).toContain("shaped(d.genre.kept ? raw : { ...raw, genre: undefined }, forEdl, acct, asked, d.style.id, d.style.note, briefed, person");
    expect(harness).toContain("shaped(decided.genre.kept ? raw : { ...raw, genre: undefined }, forEdl, r.acct, settingsOf(r.parts), decided.style.id, decided.style.note, true, askedOf(r.parts))");
    // Personalisation with the step's key-words rule, else the package's, and what the plan executes.
    expect(build).toContain("personalized(themed, lookKept ? null : knowledge, forEdl, decided?.settings.keyWords ?? undefined, planned)");
    expect(body(server, "function personalized(")).toContain("keyWords: keyWords ?? knowledge.keyWords, ...(planned?.execute.size ? { techniques: planned.execute } : {})");
    expect(harness).toContain("keyWords: decided.settings.keyWords ?? r.keyWords, ...(r.planned?.execute.size ? { techniques: r.planned.execute } : {})");
    // The step executes on the cut after asNewCut, with the words and the package.
    expect(build).toContain("executeDecided(edl, decided, Object.fromEntries(forEdl.map((c) => [c.id, c.words])), knowledge?.pkg ?? null)");
    expect(harness).toContain("executeDecided(edl, decided, words, r.pkg)");
    // decideCut is given the brief's parts, the offered clips, the package, the answer, today's pick and the key-words rule.
    expect(build).toContain("decideCut({ brief: parts, clips: offered.map(toDecideClip), pkg: knowledge?.pkg ?? null, answer: raw, readers: { pick }, keyWords: knowledge?.keyWords ?? null, lookKept })");
    expect(harness).toContain("decideCut({ brief: r.parts, clips: decideClipsOf(r.clips), pkg: r.pkg, answer, readers: { pick: r.pick }, keyWords: r.keyWords, lookKept: false })");
    // The record's arguments: every one the server gives that the fixtures can hold.
    for (const k of ["brief:", "pkg:", "personalized:", "lookKept", "footageClips:", "brandRead:", "executed", "cost", "editorRules:"]) {
      expect(build.slice(build.indexOf("decidedRecord(")), k).toContain(k);
      expect(harness.slice(harness.indexOf("decidedRecord(")), k).toContain(k);
    }
    // The request: the style a rule decides before the answer, and the field asked for where the person said something.
    expect(build).toContain("styleBeforeCut({ clips: offered.map(toDecideClip), brief: parts })");
    expect(build).toContain("{ decisionStep: personSaid(parts), onUsage: calls.add }");
    expect(request).toContain("styleBeforeCut({ clips: decideClips, brief: parts })");
    expect(request).toContain("{ decisionStep: personSaid(r.parts) }");
  });

  it("the order check catches a server that executes before it personalises", () => {
    const swapped = build.replace("personalized(themed", "__P__").replace("executeDecided(edl", "personalized(themed").replace("__P__", "executeDecided(edl");
    expect(callOrder(swapped, SERVER)).not.toEqual(SERVER);
    expect(() => callOrder("decideCut(x)", ["decideCut", "shaped"])).toThrow("shaped is not called.");
  });
});
