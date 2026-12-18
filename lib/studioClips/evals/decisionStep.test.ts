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
import { LIVE_CANNOT, SECOND_CALL, STAND_IN_ANSWER, answerOf, decisionCaseProblems, decisionJobs, decisionRequest, flip, flipCut, holdsOn, notSentBecause, readsCut, scoreDecision, scoreStep, sentCases, stepAsk, stepCutAndRecord, type DecisionCase, type DecisionRequest, type StandIn } from "./decisions";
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
  it("every case is well formed; which are not sent, and why, is pinned: three need what no live cut sends", () => {
    expect(ALL_CASES.flatMap(decisionCaseProblems)).toEqual([]);
    expect(new Set(ALL_CASES.map((c) => c.id)).size).toBe(ALL_CASES.length);
    // Since 2026-12-08 (branch ws-exec) a look value read from the person's words reaches the cut with both switches on,
    // so the two cases that needed one are sent (they were `stepCannot`).
    expect(ALL_CASES.filter((c) => c.stepCannot).map((c) => c.id)).toEqual([]);
    // Since 2026-12-07 a live cut's request carries its honest inputs (lib/editingKnowledge/cutInputs.ts): the two plan
    // cases that needed only the talking_head format are sent, the person having chosen the kind of video "talking head".
    expect(Object.fromEntries(ALL_CASES.filter((c) => c.liveCannot).map((c) => [c.id, c.liveCannot]))).toEqual({
      "preference-beats-technique-caption-box": ["category", "reference"],
      "technique-beats-reference-italic": ["category", "reference"],
      "plan-targeted-music-request": ["category"],
    });
    expect(notSentBecause(ALL_CASES.find((c) => c.id === "plan-targeted-music-request")!)).toEqual([LIVE_CANNOT.category]);
    expect(STEP_CASES).toHaveLength(ALL_CASES.length - 3);
    // A sent case may not name a technique category, nor a format other than the one its person's chosen kind names.
    expect(decisionCaseProblems({ ...PLAN_CASES[0], plan: { format: "restaurant", techniqueCategories: ["typography"] } }).join("\n")).toMatch(/names a content format[\s\S]*names a technique category/);
    expect(decisionCaseProblems({ ...PLAN_CASES[0], plan: { format: "talking_head" } }).join("\n")).toContain("names a content format");
    expect(decisionCaseProblems({ ...PLAN_CASES[0], plan: { format: "talking_head" }, live: { kind: "product demo" } }).join("\n")).toContain("names a content format");
    expect(decisionCaseProblems({ ...PLAN_CASES[0], plan: { format: "talking_head" }, live: { kind: "talking head" } })).toEqual([]);
    expect(decisionCaseProblems({ ...SCOPE_CASES[0], liveCannot: ["nope" as never] }).join("\n")).toContain("liveCannot names no reason, or one that does not exist");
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
      "scope-words-set-caption-style", "scope-ungrounded-style-ask-ignored",
    ]);
    const asks = SCOPE_CASES.flatMap((c) => c.standIn?.decision.asks ?? []);
    for (const op of ["remove", "change", "add"] as const) expect(asks.some((a) => a.target === "key_words" && a.operation === op), op).toBe(true);
    expect(asks.some((a) => a.target === "key_words" && a.scope === "range")).toBe(true);
    for (const t of ["typography", "capitalisation", "animation"] as const) expect(asks.some((a) => a.target === t)).toBe(true);
    expect(asks.some((a) => a.quote === undefined)).toBe(true);
  });

  it("each sent case's request is filled as a live cut's: the format only from the kind of video its person chose, nothing else, and its named format is that one", async () => {
    for (const c of STEP_CASES) {
      const r = await decisionRequest(c, "step");
      const kind = Boolean(c.live?.kind);
      const post = Boolean(c.live?.plan);
      expect(r.filled, c.id).toMatchObject({ format: kind ? "talking_head" : null, platform: post ? "instagram" : null, objective: post ? "TEST lunch visits" : null, referenceIds: null, techniqueCategories: null, sources: { format: kind ? "kind" : "none", platform: post ? "plan_post" : "none", objective: post ? "plan_post" : "none", references: "none", categories: "none" } });
      if (c.plan?.format) expect(r.filled?.format, c.id).toBe(c.plan.format);
      // The record names the filled field and its source, only where one was filled.
      const rec = stepCutAndRecord(r, answerOf(c.standIn!)).decision;
      expect(rec.request ?? null, c.id).toEqual(kind || post ? { format: { value: kind ? "talking_head" : null, from: kind ? "kind" : "none" }, platform: { value: post ? "instagram" : null, from: post ? "plan_post" : "none" }, objective: { given: post, from: post ? "plan_post" : "none" }, references: { count: 0, from: "none" }, categories: { count: 0, from: "none" } } : null);
      // A filled request protects what the cut is about, who it is for and SOCIA's guidance: none left out for length.
      if (kind || post) expect(r.pkg.budget.omitted.filter((o) => ["footage_analysis", "brand", "socia_guidance"].includes(o.part)), c.id).toEqual([]);
    }
    // Every sent case runs on the same talking footage; the two with a chosen kind are the two plan cases that need its format.
    expect(STEP_CASES.filter((c) => c.live?.kind).map((c) => c.id)).toEqual(["plan-brand-no-key-words-beats-emphasis", "scope-plan-words-block-execution"]);
    // One sent case was started from a plan post: its platform and purpose fill the request (branch ws-exec, 2026-12-08).
    expect(STEP_CASES.filter((c) => c.live?.plan).map((c) => c.id)).toEqual(["scope-words-set-caption-style"]);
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

describe("an answer whose cut buildFromBrief would ask for again", () => {
  it("is not scored: the runner never makes the second call, so a score would describe a cut no live cut is", async () => {
    const c = SCOPE_CASES.find((x) => x.id === "scope-key-words-time-range")!;
    const r = await decisionRequest(c, "step");
    // Two seconds of a 19-second footage set: under the floor (the lesser of 10 s, the genre's shortest and half the footage).
    const short = { ...answerOf(c.standIn!), segments: [{ clipId: "clip-oven", in: 0.4, out: 2.4 }] };
    expect(stepCutAndRecord(r, short).secondCall).toBe(true);
    expect(scoreStep(c, r, short)).toMatchObject({ result: "not scored", reason: SECOND_CALL });
    // The stand-in answers are over it, and fillCut then brings the cut to the brief's floor before the step executes.
    const made = stepCutAndRecord(r, answerOf(c.standIn!));
    expect(made.secondCall).toBe(false);
    expect(made.edl.segments.reduce((a, x) => a + (x.out - x.in), 0)).toBeGreaterThan(STAND_IN_ANSWER.segments.reduce((a, x) => a + (x.out - x.in), 0));
    for (const x of STEP_CASES) for (const ans of [x.standIn!, x.misread!.answer]) expect(stepCutAndRecord(await decisionRequest(x, "step"), answerOf(ans)).secondCall, x.id).toBe(false);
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

/** The top-level parts of an object literal's text (`{ a: x, b, ...(c) }`): each key with its value text, spreads by their text. */
function literalParts(text: string): { keys: Record<string, string>; spreads: string[] } {
  const inner = text.trim().replace(/^\{/, "").replace(/\}$/, "");
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of inner) {
    if ("({[".includes(ch)) depth++;
    if (")}]".includes(ch)) depth--;
    if (ch === "," && depth === 0) { parts.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  const keys: Record<string, string> = {};
  const spreads: string[] = [];
  for (const p of parts) {
    if (p.startsWith("...")) { spreads.push(p); continue; }
    const at = p.indexOf(":");
    if (at < 0) keys[p] = p; else keys[p.slice(0, at).trim()] = p.slice(at + 1).trim();
  }
  return { keys, spreads };
}
/** The text of the object literal that starts right after `opener` in `src` (balanced braces). */
function literalAfter(src: string, opener: string): string {
  const start = src.indexOf(opener);
  if (start < 0) throw new Error(`No ${opener} in the source.`);
  const from = start + opener.length - 1;
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    if (src[i] === "{") depth++;
    if (src[i] === "}" && --depth === 0) return src.slice(from, i + 1);
  }
  throw new Error(`Unbalanced literal after ${opener}.`);
}

/** The step's calls in buildFromBrief, and in the harness: server helper names mapped to what each helper calls. */
const SERVER = ["decideCut", "decidedFloor", "fillCut", "finishCut", "withDefaultTheme", "personalized", "asNewCut", "executeDecided", "decidedRecord", "editorRulesFor", "plannedRecord"];
const HARNESS = ["decideCut", "shaped", "fillCut", "finishCut", "withDefaultTheme", "personalizeEdl", "asNewCut", "executeDecided", "decidedRecord", "editorRulesFor", "planAfterCut"];
const HELPERS: Record<string, { signature: string; calls: string[] }> = {
  decidedFloor: { signature: "async function decidedFloor(", calls: ["decideOn", "shaped"] },
  personalized: { signature: "function personalized(", calls: ["personalizeEdl"] },
  plannedRecord: { signature: "function plannedRecord(", calls: ["planAfterCut"] },
};

describe("the harness and buildFromBrief compose the decision step the same way", () => {
  const server = source("../server.ts");
  const mine = source("./decisions.ts");
  const build = body(server, "export async function buildFromBrief(");
  const harness = body(mine, "export function stepCutAndRecord(");
  const request = body(mine, "export async function stepRequest(") + body(mine, "export function stepAsk(");

  it("the same calls in the same order; each server helper calls what the harness calls in its place", () => {
    expect(callOrder(build, SERVER)).toEqual(SERVER);
    expect(callOrder(harness, HARNESS)).toEqual(HARNESS);
    for (const [name, h] of Object.entries(HELPERS)) expect(callOrder(body(server, h.signature), h.calls), name).toEqual(h.calls);
    // decideCut reads the answer's field with answer.ts readAnswer, in both paths alike.
    expect(body(source("../../creativeDecision/decide.ts"), "export function decideCut(")).toMatch(/readAnswer\(/);
  });

  it("finishCut is server.ts's own text, copied verbatim with the notes it reads", () => {
    const fin = (src: string) => src.slice(src.indexOf("function finishCut(edl: Edl"), src.indexOf("\n}\n", src.indexOf("function finishCut(edl: Edl")) + 2);
    expect(fin(mine)).toBe(fin(server));
    expect(fin(mine).length).toBeGreaterThan(500);
    for (const name of ["JOIN_NOTE", "CHECK_NOTE", "SPEECH_NOTE"]) {
      const line = server.split("\n").find((l) => l.startsWith(`const ${name} =`))!;
      expect(mine.split("\n"), name).toContain(line);
    }
  });

  it("the cut is filled, finished and asked for again exactly as the server does it", () => {
    // fillCut to the brief's floor, then finishCut on the filled segments, then the quiet shots' volume.
    expect(build).toContain("fillCut(edl.segments, (takesSpares(edl.read) ? usable : []).map((r) => ({ id: r.id, position: r.position, durationSec: r.duration_s ?? 0, moments: r.card?.moments ?? [] })), Math.min(briefFloorSec(footageSec), ...kindFloor(ownerId, edl.read)), { maxSec: edl.targetSec.max, skip: new Set([...takes.repeats.keys(), ...(edl.broll ?? []).map((b) => b.clipId)]) })");
    expect(harness).toContain("fillCut(edl.segments, (takesSpares(edl.read) ? r.clips : []).map((x) => ({ id: x.id, position: x.position, durationSec: x.durationSec, moments: x.card?.moments ?? [] })), Math.min(briefFloorSec(footageSec), ...kindFloor(r.acct.ownerId, edl.read)), { maxSec: edl.targetSec.max, skip: new Set<string>([...(edl.broll ?? []).map((b) => b.clipId)]) })");
    expect(build).toContain("replaceCut(edl, layOver(edl, forEdl, hides ? mustNotShow(usable, null, hides) : mustNotShow(usable, prompt)));");
    expect(harness).toContain("layOver(executed.edl, forEdl)");
    expect(build).toContain("const footageSec = usable.filter((r) => opp.clipIds.includes(r.id)).reduce((a, r) => a + (r.duration_s ?? 0), 0);");
    expect(harness).toContain("const footageSec = offered.reduce((a, x) => a + x.durationSec, 0);");
    for (const line of ["Object.assign(edl, finishCut({ ...edl, segments: filled.segments }, forEdl, ", "edl.segments = edl.segments.map((s) => (edl.actionSound && !s.sound && !(edl.read && s.volume === 0) ? { ...s, volume: QUIET_ROOM_VOLUME } : s));", "edl.cleanSound = true;"]) {
      expect(build, line).toContain(line);
      expect(harness, line).toContain(line);
    }
    // decidedFloor's second call: the same floor, read from the same cut.
    const floor = body(server, "async function decidedFloor(");
    for (const line of ["const genreMin = edl.genre ? HOUSE_PACING[edl.genre].lengthSec[0] : 10;", "const floor = Math.min(10, genreMin, footageSec * 0.5, ...kindFloor(", "footageSec >= 6 && len < floor"]) {
      expect(floor, line).toContain(line);
      expect(harness, line).toContain(line);
    }
    expect(floor).toContain("const len = edlDurationSec(aim ? shape(first.raw, false) : edl);");
    expect(harness).toContain("const len = edlDurationSec(edl);");
  });

  it("the retrieval request: the same arguments to requestFor as buildFromBrief gives knowledgeForCut, field for field, its honest inputs from the same function, and nothing else", () => {
    const srv = literalParts(literalAfter(build, "knowledgeForCut({"));
    const hrn = literalParts(literalAfter(request, "const args: CutKnowledgeArgs = {"));
    // Each field and where its value comes from, the server's and the harness's.
    const SOURCES: Record<string, [string, string]> = {
      client: ["client", "null as unknown as CutKnowledgeArgs[\"client\"]"],
      ownerId: ["ownerId", "FIXTURE_OWNER"],
      wsId: ["wsId", "WS_A"],
      brief: ["cutBrief(parts, Boolean(reference))", "cutBrief(parts, false)"],
      industry: ["acct.niche", "DECISION_ACCOUNT.niche"],
      brandDetail: ["acct.brand", "DECISION_ACCOUNT.brand"],
      patternScope: ["args.knowledge?.patternScope ?? null", "null"],
      projectId: ["project.id", "P1"],
      holdBack: ["holdBackFor(personal)", "null"],
    };
    expect(Object.keys(srv.keys).sort()).toEqual(Object.keys(SOURCES).sort());
    // The harness names what the cut knows before the answer as a field; the server, as a spread with the step on (below).
    expect(Object.keys(hrn.keys).sort()).toEqual([...Object.keys(SOURCES), "sources"].sort());
    expect(hrn.keys.sources).toBe("sourcesOf(kind, null, destinationOfPlanPost(c.live?.plan), c.live?.dna ?? null, { footage })");
    for (const [k, [a, b]] of Object.entries(SOURCES)) {
      expect(srv.keys[k], `server ${k}`).toBe(a);
      expect(hrn.keys[k], `harness ${k}`).toBe(b);
    }
    // The spreads: the kind of video (only where the confirmed profile governs; the case's person's, `live.kind`), the
    // step's inputs and, with the step on, what the cut knows before the answer (cutInputs.ts sourcesOf: the kind of
    // video, the Reel the person started from, the format of the brand's studied videos, else of the clips' cards, and
    // My editing style's references; no case has a started Reel or My editing style references).
    expect(srv.spreads).toEqual(["...(kind ? { kind } : {})", "...(inputs ?? {})", "...(engine ? { sources: sourcesOf(kind, args.knowledge?.startedReel, destination, dna, { footage, myStyle }) } : {})"]);
    expect(hrn.spreads).toEqual(["...(kind ? { kind } : {})", "...inputs"]);
    // The step's inputs, as server.ts decisionInputs makes them.
    const si = literalParts(literalAfter(body(server, "function decisionInputs("), "return {"));
    const hi = literalParts(literalAfter(request, "const inputs = {"));
    expect(Object.keys(si.keys)).toEqual(["decisionStep", "footage", "lessons", "playbook"]);
    expect(Object.keys(hi.keys)).toEqual(["decisionStep", "footage", "lessons", "playbook"]);
    expect([si.keys.decisionStep, si.keys.lessons, si.keys.playbook]).toEqual(["true", "acct.learned ?? null", "acct.playbook ?? null"]);
    expect([hi.keys.decisionStep, hi.keys.lessons, hi.keys.playbook]).toEqual(["true", "DECISION_ACCOUNT.learned ?? null", "DECISION_ACCOUNT.playbook ?? null"]);
    expect(si.keys.footage).toBe("footageForRetrieval({ clips: offered.map(toDecideClip), allClipIds: seen.map((r) => r.id), repeats: new Set(takes.repeats.keys()) })");
    expect(hi.keys.footage).toBe("footageForRetrieval({ clips: decideClipsOf(offered), allClipIds: clips.map((x) => x.id), repeats: new Set<string>() })");
    expect(si.spreads).toEqual(["...(stagedReleased() ? { plan: true } : {})"]);
    expect(hi.spreads).toEqual(["...(c.plan ? { plan: true } : {})"]);
    // Neither names a request field itself: the format, platform, objective and chosen reference are filled only by
    // requestFor from `sources` (cutInputs.ts filledInputs), and no transcript or technique category is ever sent.
    for (const f of ["format", "platform", "objective", "transcript", "referenceIds", "techniqueCategories", "projectOverrides", "footageSummary"]) {
      expect(Object.keys({ ...srv.keys, ...si.keys }), f).not.toContain(f);
      expect(Object.keys({ ...hrn.keys, ...hi.keys }), f).not.toContain(f);
    }
    // The request from those arguments is cutRequest's (shared code), and the package and block as knowledgeForCut makes them.
    const kfc = body(source("../../editingKnowledge/cut.ts"), "export async function knowledgeForCut(");
    for (const [a, b] of [
      ["const { req, deps: d, filled } = await requestFor(a, held);", "const { req, deps: loaders, filled } = await requestFor(args, kind ? deps({ prefs: c.knowledge.preferences ? [...PREFERENCES, KIND_PREFERENCE] : [KIND_PREFERENCE]"],
      ["retrieveEditingContext(req, d)", "retrieveEditingContext(req, loaders)"],
      ["const keyWords = keyWordsRule(a.brief);", "const keyWords = keyWordsRule(args.brief);"],
      ["contextBlock(pkg, { keyWords, maxChars: CUT_LIMITS.blockChars, ...(a.decisionStep ? { namesBudgetCuts: true } : {}) })", "contextBlock(pkg, { keyWords, maxChars: CUT_LIMITS.blockChars, ...(args.decisionStep ? { namesBudgetCuts: true } : {}) })"],
    ]) {
      expect(kfc, a).toContain(a);
      expect(request, b).toContain(b);
    }
    // The plan, as techniquePlanFor makes it: the filled request's format and objective, the style decided before the answer.
    expect(body(server, "function techniquePlanFor(")).toContain("planTechniques({ pkg: k.pkg, classification: { style, format: filled?.format ?? null }, footage: inputs.footage?.counts ?? null, objective: Boolean(filled?.objective), lookKept, personSpoke })");
    expect(build).toContain("techniquePlanFor(knowledge, inputs, before, lookKept, personSaid(parts) || Boolean(parts.expanded?.trim()), requested as FilledInputs | null)");
    expect(request).toContain("planTechniques({ pkg, classification: { style: before, format: filled?.format ?? null }, footage: inputs.footage?.counts ?? null, objective: Boolean(filled?.objective), lookKept: false, personSpoke: personSaid(parts) || Boolean(parts.expanded?.trim()) })");
    // The record names what the request was filled with, from the same function, where retrieval answered.
    expect(build).toContain("request: requestRecordOf(knowledge || emptyPkg ? requested as FilledInputs | null : null)");
    expect(body(mine, "export function stepCutAndRecord(")).toContain("request: requestRecordOf(r.filled ?? null)");
  });

  it("the key calls are given the same things", () => {
    // The shape: the decided style and its note, the genre only where it agrees.
    expect(body(server, "async function decidedFloor(")).toContain("shaped(d.genre.kept ? raw : { ...raw, genre: undefined }, forEdl, acct, asked, d.style.id, d.style.note, briefed, person");
    expect(harness).toContain("shaped(decided.genre.kept ? raw : { ...raw, genre: undefined }, forEdl, r.acct, settingsOf(r.parts), decided.style.id, decided.style.note, true, askedOf(r.parts))");
    // Personalisation only with knowledge, with the step's key-words rule, else the package's, and what the plan executes.
    expect(build).toContain("personalized(themed, lookKept ? null : knowledge, forEdl, decided?.settings.keyWords ?? undefined, planned)");
    expect(body(server, "function personalized(")).toContain("if (!knowledge) return { edl, done: null };");
    expect(body(server, "function personalized(")).toContain("keyWords: keyWords ?? knowledge.keyWords, ...(planned?.execute.size ? { techniques: planned.execute } : {})");
    expect(harness).toContain("const personalized = knowledge ? personalizeEdl(");
    expect(harness).toContain("keyWords: decided.settings.keyWords ?? knowledge.keyWords, ...(r.planned?.execute.size ? { techniques: r.planned.execute } : {})");
    // The step executes on the cut after asNewCut, with the words and the package.
    expect(build).toContain("executeDecided(edl, decided, Object.fromEntries(forEdl.map((c) => [c.id, c.words])), knowledge?.pkg ?? null)");
    expect(harness).toContain("executeDecided(edl, decided, words, knowledge?.pkg ?? null)");
    // decideCut is given the brief's parts, the offered clips, the package, the answer, today's pick and the key-words rule.
    expect(build).toContain("decideCut({ brief: parts, clips: offered.map(toDecideClip), pkg: knowledge?.pkg ?? null, answer: raw, kind: craftOn(ownerId) ? kindStyle(raw?.read) : null, readers: { pick }, keyWords: knowledge?.keyWords ?? null, lookKept, lookAsks })");
    expect(harness).toContain("decideCut({ brief: r.parts, clips: decideClipsOf(offered), pkg: knowledge?.pkg ?? null, answer, kind: craftOn(r.acct.ownerId) ? kindStyle(answer?.read) : null, readers: { pick: r.pick }, keyWords: knowledge?.keyWords ?? null, lookKept: false, lookAsks: Boolean(r.lookAsks) })");
    // The record's arguments: every one the server gives that the fixtures can hold.
    for (const k of ["brief:", "pkg:", "personalized:", "lookKept", "footageClips:", "brandRead:", "executed", "cost", "editorRules:", "request:"]) {
      expect(build.slice(build.indexOf("decidedRecord(")), k).toContain(k);
      expect(harness.slice(harness.indexOf("decidedRecord(")), k).toContain(k);
    }
    // The request: the style a rule decides before the answer, and the field asked for where the person said something.
    expect(build).toContain("styleBeforeCut({ clips: offered.map(toDecideClip), brief: parts })");
    expect(build).toContain("{ decisionStep: personSaid(parts), lookAsks, onUsage: calls.add }");
    // The look asks only with both switches on: the same condition as the plan's candidates (decisionInputs `plan`).
    expect(build).toContain("const lookAsks = Boolean(inputs?.plan);");
    expect(request).toContain("lookAsks: Boolean(inputs.plan)");
    expect(request).toContain("styleBeforeCut({ clips: decideClipsOf(offered), brief: parts })");
    expect(request).toContain("{ decisionStep: personSaid(r.parts), lookAsks: Boolean(r.lookAsks) }");
  });

  it("the checks catch a drift: a server that executes before it personalises, or a request that gains a field", () => {
    const swapped = build.replace("personalized(themed", "__P__").replace("executeDecided(edl", "personalized(themed").replace("__P__", "executeDecided(edl");
    expect(callOrder(swapped, SERVER)).not.toEqual(SERVER);
    expect(() => callOrder("decideCut(x)", ["decideCut", "shaped"])).toThrow("shaped is not called.");
    const withFormat = literalParts(literalAfter(build.replace("industry: acct.niche,", "industry: acct.niche, format: \"talking_head\","), "knowledgeForCut({"));
    expect(Object.keys(withFormat.keys)).toContain("format");
  });
});
