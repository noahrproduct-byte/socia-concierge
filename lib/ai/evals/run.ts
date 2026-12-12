import { homedir } from "node:os";
// The cost evaluation's plans and its run (lib/ai/evals/costEval.ts has the pure parts). A plan is a list of tasks,
// the arms each sends and how many of its cases; built, it is every request, with the most each call can cost.
// The run sends them through the repo's guarded, resumable runner (lib/studioClips/evals/evalRun.ts runJobs): each
// request once, no retry on a cut-off answer, a hard spending ceiling, a journal that resumes without paying twice.
//
// Order, per case: the arms first (as one group, started only when their worst case plus the worst case of the judge
// calls that will compare them still fits under the ceiling), then the judge calls for that case. So the judge's
// share is held back before an arm is sent, and the run stops cleanly at the ceiling with every finished case
// complete and written.
import { join } from "node:path";
import type { TaskId } from "@/lib/ai/tasks";
import { priceOf, estimate, sizeOf, strictSizeOf, type Estimate } from "@/lib/studioClips/evals/spendGuard";
import { recordedFor, runJobs, type EvalJob, type JournalEntry, type readAnswer } from "@/lib/studioClips/evals/evalRun";
import { ARM_LABEL, JUDGE, answerText, armParams, armsFor, baselineSecond, callCeilingUsd, judgeAnswerCap, judgeBoundSize, judgeCeilingUsd, judgeParams, readJudge, type Arm, type ArmId, type JudgeReading, type Params } from "./costEval";
import { casesOf, evalTask, type EvalCase, type Evaluated } from "./cases";
import type { ProductRequest } from "./costEval";

// ------------------------------------------------------------------ plans ----

export type PlanName = "first" | "small" | "medium" | "large";
export type PlanTask = { task: TaskId; arms: Exclude<ArmId, "baseline">[]; cases: number };

/**
 * The three sized plans (about $10, $18 and $25 at the most they can cost). Each lists, per task, the arms sent
 * beside the baseline and how many of its cases (the first n, in cases.ts order), highest estimated saving first,
 * which is also the order they run in, so a run stopped by its ceiling has covered the biggest savings. Every task
 * has at least 4 cases, the fewest the decision rule (RULE.minJudged) accepts. The small plan leaves out the
 * Content Plan: at its 32,000-token limit four Opus cases with one arm alone could cost about $6.8. An arm (d) is
 * only sent beside its (b) and (c). The ceiling is computed from the real requests (buildPlan, with strictSizeOf);
 * lib/ai/evals/costEval.test.ts holds each under its target.
 */
export const PLANS: Record<PlanName, { targetUsd: number; tasks: PlanTask[] }> = {
  // The smallest batch that can move a decision (Noah, 2026-12-10): the four light tasks named in the brief, on
  // their cheaper model, 4 cases each. Answers whether account audits, niche descriptions, captions and video ideas
  // can leave Opus / high effort before any larger spend.
  first: {
    targetUsd: 4.5,
    tasks: [
      { task: "video_ideas", arms: ["cheaper-model"], cases: 4 },
      { task: "caption", arms: ["cheaper-model"], cases: 4 },
      { task: "account_audit", arms: ["cheaper-model"], cases: 4 },
      { task: "niche_describe", arms: ["cheaper-model"], cases: 4 },
    ],
  },
  small: {
    targetUsd: 10,
    tasks: [
      { task: "plan_step_idea", arms: ["cheaper-model"], cases: 4 },
      { task: "video_ideas", arms: ["cheaper-model"], cases: 4 },
      { task: "caption", arms: ["effort-down", "cheaper-model"], cases: 4 },
      { task: "comment_reply", arms: ["cheaper-model"], cases: 6 },
      { task: "discover_adapt", arms: ["cheaper-model"], cases: 4 },
      { task: "niche_scan_templates", arms: ["cheaper-model"], cases: 4 },
      { task: "account_audit", arms: ["cheaper-model"], cases: 4 },
      { task: "niche_describe", arms: ["cheaper-model"], cases: 4 },
    ],
  },
  medium: {
    targetUsd: 18,
    tasks: [
      { task: "content_plan", arms: ["effort-down"], cases: 4 },
      { task: "plan_step_idea", arms: ["effort-down", "cheaper-model"], cases: 4 },
      { task: "video_ideas", arms: ["cheaper-model"], cases: 4 },
      { task: "caption", arms: ["effort-down", "cheaper-model"], cases: 4 },
      { task: "comment_reply", arms: ["cheaper-model"], cases: 6 },
      { task: "discover_adapt", arms: ["cheaper-model"], cases: 4 },
      { task: "niche_scan_templates", arms: ["cheaper-model"], cases: 4 },
      { task: "account_audit", arms: ["cheaper-model"], cases: 4 },
      { task: "niche_describe", arms: ["cheaper-model"], cases: 4 },
    ],
  },
  large: {
    targetUsd: 25,
    tasks: [
      { task: "content_plan", arms: ["effort-down", "cheaper-model"], cases: 4 },
      { task: "plan_step_idea", arms: ["effort-down", "cheaper-model", "cheaper-model-lower-effort"], cases: 4 },
      { task: "video_ideas", arms: ["cheaper-model"], cases: 4 },
      { task: "caption", arms: ["effort-down", "cheaper-model"], cases: 4 },
      { task: "comment_reply", arms: ["cheaper-model"], cases: 6 },
      { task: "discover_adapt", arms: ["effort-down", "cheaper-model", "cheaper-model-lower-effort"], cases: 4 },
      { task: "niche_scan_templates", arms: ["cheaper-model"], cases: 4 },
      { task: "account_audit", arms: ["effort-low", "cheaper-model", "cheaper-model-lower-effort"], cases: 4 },
      { task: "niche_describe", arms: ["effort-low", "cheaper-model", "cheaper-model-lower-effort"], cases: 4 },
    ],
  },
};

export const isPlanName = (v: unknown): v is PlanName => v === "first" || v === "small" || v === "medium" || v === "large";

/** One case of one task: the arm calls (baseline first) and the bound on each judge call that compares an arm with the baseline. */
export type Unit = {
  id: string;
  task: TaskId;
  caseIndex: number;
  evalCase: EvalCase;
  arms: Arm[];
  jobs: EvalJob[];
  judges: { arm: ArmId; armIndex: number; ceilingUsd: number }[];
  armsCeilingUsd: number;
  judgeCeilingUsd: number;
};

/**
 * The measured cache pair: the Planner's baseline sent twice WITH the product's 1-hour cache markers, on two days of
 * the same account (the second should read what the first wrote). The arms are compared without cache markers so no
 * arm's cost per task depends on which arm happened to write the cache first; this pair measures the cache itself.
 */
export type CacheProbe = { jobs: EvalJob[]; ceilingUsd: number; uncachedKeys: string[] };

export type BuiltPlan = { name: PlanName; units: Unit[]; cacheProbe: CacheProbe | null; ceilingUsd: number; armCalls: number; judgeCalls: number; armEstimate: Estimate };

/** The cases of the cache pair: two days of Salvo's plan, which share their account context. */
export const CACHE_PROBE_CASES = ["plan_step_idea/salvos-own-idea", "plan_step_idea/salvos-third-day"];

/** A request with every cache_control marker removed (the comparison is made without caching; see CacheProbe). */
export function withoutCache(req: ProductRequest): ProductRequest {
  const strip = (v: string | Record<string, unknown>[]) => (typeof v === "string" ? v : v.map(({ cache_control: _c, ...rest }) => { void _c; return rest; }));
  return { ...req, system: strip(req.system), content: strip(req.content) };
}

const jobKey = (unit: string, arm: ArmId) => `${unit}/${arm}`;
const judgeKey = (unit: string, arm: ArmId) => `${unit}/judge/${arm}`;
export const cacheKey = (caseId: string) => `${caseId}/cached`;

/** Every request of a plan with the most each can cost. No call is made. */
export function buildPlan(name: PlanName, plans = PLANS): BuiltPlan {
  const units: Unit[] = [];
  for (const pt of plans[name].tasks) {
    const all = armsFor(pt.task);
    const arms = all.filter((a) => a.id === "baseline" || pt.arms.includes(a.id as Exclude<ArmId, "baseline">));
    const missing = pt.arms.filter((id) => !arms.some((a) => a.id === id));
    if (missing.length) throw new Error(`${pt.task} has no arm ${missing.join(", ")} (lib/ai/evals/costEval.ts armsFor)`);
    const t = evalTask(pt.task);
    casesOf(pt.task).slice(0, pt.cases).forEach((c, caseIndex) => {
      const jobs: EvalJob[] = arms.map((a) => ({ key: jobKey(c.id, a.id), caseId: c.id, group: c.id, label: `${c.id} ${a.id}`, params: armParams(withoutCache(c.request), a) }));
      const judges = arms.flatMap((a, armIndex) => {
        if (a.id === "baseline") return [];
        const bound = judgeBoundSize({ taskLabel: t.label, brief: briefOf(c), criteria: t.judge, capFirst: judgeAnswerCap(t.judgeChars, arms[0].maxTokens), capSecond: judgeAnswerCap(t.judgeChars, a.maxTokens) });
        return [{ arm: a.id, armIndex, ceilingUsd: judgeCeilingUsd(bound) }];
      });
      const armsCeilingUsd = jobs.reduce((s, j) => s + callCeilingUsd(j.params), 0);
      units.push({ id: c.id, task: pt.task, caseIndex, evalCase: c, arms, jobs, judges, armsCeilingUsd, judgeCeilingUsd: judges.reduce((s, j) => s + j.ceilingUsd, 0) });
    });
  }
  const cacheProbe = units.some((u) => u.task === "plan_step_idea") ? buildCacheProbe() : null;
  const ceilingUsd = units.reduce((s, u) => s + u.armsCeilingUsd + u.judgeCeilingUsd, 0) + (cacheProbe?.ceilingUsd ?? 0);
  const armJobs = units.flatMap((u) => u.jobs);
  return {
    name, units, cacheProbe, ceilingUsd,
    armCalls: armJobs.length, judgeCalls: units.reduce((s, u) => s + u.judges.length, 0),
    // The low and high estimate of the arm calls, per model, added up (the guard's method: 4 and 3 characters a token).
    armEstimate: sumEstimates(armJobs),
  };
}

function buildCacheProbe(): CacheProbe {
  const base = armsFor("plan_step_idea")[0];
  const cases = CACHE_PROBE_CASES.map((id) => casesOf("plan_step_idea").find((c) => c.id === id)!);
  const jobs = cases.map((c) => ({ key: cacheKey(c.id), caseId: c.id, group: "cache-probe", label: `${c.id} cached`, params: armParams(c.request, base) }));
  return { jobs, ceilingUsd: jobs.reduce((s, j) => s + callCeilingUsd(j.params), 0), uncachedKeys: cases.map((c) => jobKey(c.id, "baseline")) };
}

function sumEstimates(jobs: EvalJob[]): Estimate {
  const byModel = new Map<string, EvalJob[]>();
  for (const j of jobs) byModel.set(String(j.params.model), [...(byModel.get(String(j.params.model)) ?? []), j]);
  const parts = [...byModel.entries()].map(([m, js]) => estimate(js.map((j) => sizeOf(j.params as never)), priceOf(m)));
  const add = (k: "low" | "high") => ({ inTokens: parts.reduce((s, p) => s + p[k].inTokens, 0), outTokens: parts.reduce((s, p) => s + p[k].outTokens, 0), usd: parts.reduce((s, p) => s + p[k].usd, 0) });
  const calls = jobs.length, ceiling = parts.reduce((s, p) => s + p.ceilingUsd, 0);
  const low = add("low"), high = add("high");
  return { calls, chars: parts.reduce((s, p) => s + p.chars, 0), low, high, ceilingUsd: ceiling, perCall: { lowUsd: calls ? low.usd / calls : 0, highUsd: calls ? high.usd / calls : 0, ceilingUsd: calls ? ceiling / calls : 0 } };
}

/** What the judge is shown of the request: the user content as text. */
export function briefOf(c: EvalCase): string {
  const content = c.request.content;
  return typeof content === "string" ? content : content.map((b) => (typeof b.text === "string" ? b.text : "")).join("\n\n");
}

/** What the judge and the human sheet see of an answer. */
export function shownAnswer(task: TaskId, ev: Evaluated): string {
  if (task === "comment_reply") return ev.readable || "NO_REPLY (no reply is posted)";
  return JSON.stringify(ev.parsed, null, 1);
}

// ------------------------------------------------------------------ the run ----

/** An answer read for the journal: plain text and JSON alike (the case's own checks run later, from the text). */
export const readAny: typeof readAnswer = (res) => {
  const r = (res ?? {}) as { stop_reason?: string };
  const text = answerText(res);
  if (r.stop_reason === "refusal") return { status: "refused", data: null, error: "The model declined this request." };
  if (r.stop_reason === "max_tokens") return { status: "cut off", data: null, error: "The answer stopped at its limit; not asked again." };
  if (!text.trim()) return { status: "unreadable", data: null, error: "Empty answer." };
  return { status: "answered", data: null, error: null };
};

/** A sender that also records how long the call took, on the response it returns (kept in the journal). */
export const timed = (send: (p: Params) => Promise<unknown>, clock: () => number = Date.now) => async (p: Params): Promise<unknown> => {
  const t = clock();
  const res = await send(p);
  return { ...(res as object), socia_eval_ms: clock() - t };
};

export type RunOptions = {
  plan: BuiltPlan;
  send: (p: Params) => Promise<unknown>;
  budgetUsd: number;
  journalPath: string;
  ledgerPath: string;
  seed: number;
  log?: (line: string) => void;
  now?: () => string;
  clock?: () => number;
};

export type RunResult = { stopped: string | null; spentUsd: number; spentThisRunUsd: number; sentCalls: number };

/** Send a built plan under the ceiling. Resumable: answered calls in the journal are never sent again. */
export async function runPlan(o: RunOptions): Promise<RunResult> {
  const log = o.log ?? (() => undefined);
  const send = timed(o.send, o.clock);
  let stopped: string | null = null, spentUsd = 0, first: number | null = null, sentCalls = 0;
  const common = { runner: "cost-efficiency", journalPath: o.journalPath, ledgerPath: o.ledgerPath, budgetUsd: o.budgetUsd, price: priceOf(JUDGE.model), priceFor: priceOf, sizeFor: strictSizeOf, send, log, now: o.now, read: readAny };
  for (const u of o.plan.units) {
    const armRun = await runJobs({ ...common, jobs: u.jobs, reserveUsd: () => u.judgeCeilingUsd });
    first ??= armRun.spentBeforeUsd;
    spentUsd = armRun.spentUsd;
    sentCalls += armRun.sent.length;
    if (armRun.stopped) { stopped = armRun.stopped; break; }
    const judgeJobs = judgeJobsFor(u, o.journalPath, o.seed);
    if (!judgeJobs.length) continue;
    const judgeRun = await runJobs({ ...common, jobs: judgeJobs });
    spentUsd = judgeRun.spentUsd;
    sentCalls += judgeRun.sent.length;
    if (judgeRun.stopped) { stopped = judgeRun.stopped; break; }
  }
  if (!stopped && o.plan.cacheProbe) {
    const probe = await runJobs({ ...common, jobs: o.plan.cacheProbe.jobs });
    first ??= probe.spentBeforeUsd;
    spentUsd = probe.spentUsd;
    sentCalls += probe.sent.length;
    stopped = probe.stopped;
  }
  return { stopped, spentUsd, spentThisRunUsd: spentUsd - (first ?? 0), sentCalls };
}

/** The judge requests for a case: one per arm whose answer and the baseline's were both read by the product. */
export function judgeJobsFor(u: Unit, journal: string | Map<string, JournalEntry>, seed: number): EvalJob[] {
  // The journal's path, or what was already read from it (collect reads it once for every case).
  const rec = typeof journal === "string" ? recordedFor(u.jobs, journal) : journal;
  const t = evalTask(u.task);
  const evaluated = (arm: ArmId) => {
    const e = rec.get(jobKey(u.id, arm));
    if (!e || e.status !== "answered") return null;
    const ev = u.evalCase.evaluate(answerText(e.response));
    return ev.parsed == null ? null : ev;
  };
  const base = evaluated("baseline");
  if (!base) return [];
  return u.judges.flatMap((j) => {
    const ev = evaluated(j.arm);
    if (!ev) return [];
    const second = baselineSecond(seed, u.caseIndex, j.armIndex);
    const arm = u.arms[j.armIndex];
    const [first, other] = second ? [shownAnswer(u.task, ev), shownAnswer(u.task, base)] : [shownAnswer(u.task, base), shownAnswer(u.task, ev)];
    const [capFirst, capSecond] = second ? [judgeAnswerCap(t.judgeChars, arm.maxTokens), judgeAnswerCap(t.judgeChars, u.arms[0].maxTokens)] : [judgeAnswerCap(t.judgeChars, u.arms[0].maxTokens), judgeAnswerCap(t.judgeChars, arm.maxTokens)];
    const params = judgeParams({ taskLabel: t.label, brief: briefOf(u.evalCase), criteria: t.judge, first, second: other, capFirst, capSecond });
    return [{ key: judgeKey(u.id, j.arm), caseId: u.id, group: `${u.id}/judge`, label: `${u.id} judge ${j.arm}`, params }];
  });
}

// ------------------------------------------------------------------ results ----

export type CallResult = {
  arm: ArmId; model: string; effort: string | null; status: JournalEntry["status"] | "not sent";
  usd: number; ms: number | null; stopReason: string | null; usage: JournalEntry["usage"];
  /** The product's non-streamed client would have asked again with 2.5 times the room (lib/anthropic.ts); never done here. */
  retryWouldFire: boolean;
  evaluated: Evaluated | null; completed: boolean; text: string;
};
export type JudgeResult = { arm: ArmId; status: JournalEntry["status"] | "not sent"; usd: number; baselineSecond: boolean; reading: JudgeReading | null };
export type UnitResult = { id: string; task: TaskId; label: string; caseIndex: number; calls: CallResult[]; judges: JudgeResult[] };

/** The cache pair as recorded, beside the same two requests sent without markers in the comparison. */
export type CacheProbeResult = { calls: { caseId: string; status: string; usd: number; usage: JournalEntry["usage"]; uncachedUsd: number | null; uncachedUsage: JournalEntry["usage"] }[] };

/** The cache pair read back from the journal; null when the plan has none. */
export function collectCacheProbe(plan: BuiltPlan, journalPath: string): CacheProbeResult | null {
  if (!plan.cacheProbe) return null;
  const uncachedJobs = plan.units.flatMap((u) => u.jobs).filter((j) => plan.cacheProbe!.uncachedKeys.includes(j.key));
  const rec = recordedFor([...plan.cacheProbe.jobs, ...uncachedJobs], journalPath);
  return {
    calls: plan.cacheProbe.jobs.map((j, i) => {
      const e = rec.get(j.key), u = rec.get(plan.cacheProbe!.uncachedKeys[i]);
      return { caseId: j.caseId, status: e?.status ?? "not sent", usd: e?.usd ?? 0, usage: e?.usage ?? null, uncachedUsd: u ? u.usd : null, uncachedUsage: u?.usage ?? null };
    }),
  };
}

/** Every case's calls and judge verdicts, read back from the journal (what was not sent says so). */
export function collect(plan: BuiltPlan, journalPath: string, seed: number): UnitResult[] {
  const armRec = recordedFor(plan.units.flatMap((u) => u.jobs), journalPath);
  const allJobs = plan.units.flatMap((u) => [...u.jobs, ...judgeJobsFor(u, armRec, seed)]);
  const rec = recordedFor(allJobs, journalPath);
  return plan.units.map((u) => {
    const t = evalTask(u.task);
    const calls: CallResult[] = u.arms.map((a) => {
      const e = rec.get(jobKey(u.id, a.id));
      const text = e ? answerText(e.response) : "";
      const evaluated = e && (e.status === "answered" || e.status === "cut off") && text ? u.evalCase.evaluate(text) : null;
      const answered = e?.status === "answered";
      return {
        arm: a.id, model: a.model, effort: a.effort, status: e?.status ?? "not sent", usd: e?.usd ?? 0,
        ms: typeof (e?.response as { socia_eval_ms?: unknown } | null)?.socia_eval_ms === "number" ? (e!.response as { socia_eval_ms: number }).socia_eval_ms : null,
        stopReason: e?.stopReason ?? null, usage: e?.usage ?? null,
        retryWouldFire: !t.streamed && e?.stopReason === "max_tokens",
        evaluated, completed: Boolean(answered && evaluated && evaluated.checks.every((c) => !c.gate || c.pass)), text,
      };
    });
    const judges: JudgeResult[] = u.judges.map((j) => {
      const e = rec.get(judgeKey(u.id, j.arm));
      const second = baselineSecond(seed, u.caseIndex, j.armIndex);
      const raw = e?.status === "answered" ? parseJudge(answerText(e.response)) : null;
      return { arm: j.arm, status: e?.status ?? "not sent", usd: e?.usd ?? 0, baselineSecond: second, reading: raw ? readJudge(raw, t.judge, second) : null };
    });
    return { id: u.id, task: u.task, label: u.evalCase.label, caseIndex: u.caseIndex, calls, judges };
  });
}

const parseJudge = (text: string): unknown => {
  try { return JSON.parse(text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()); } catch { return null; }
};

export { ARM_LABEL };

/**
 * The one spend ledger every paid run of this evaluation uses, whatever the plan, output folder, checkout or
 * folder the script is started from: a fixed place in the home folder of the person running it, outside every
 * repository copy. It is local to that machine and that account; deleting the file resets the total, which is
 * why the doc tells Noah where it is.
 */
export const SHARED_LEDGER = join(homedir(), ".socia", "eval-spend-ledger.jsonl");

/** Where a run writes: the results (JSON), the report (markdown), the sheet (HTML) and its key (JSON), the journal and the ledger. */
export const outputPaths = (dir: string) => ({
  results: join(dir, "results.json"), report: join(dir, "report.md"), sheet: join(dir, "human-sheet.html"), key: join(dir, "human-sheet-key.json"),
  journal: join(dir, "calls.journal.jsonl"), ledger: join(dir, "eval-spend-ledger.jsonl"),
});
