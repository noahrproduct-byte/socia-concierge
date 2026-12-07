// Cost efficiency slice B2: the consolidated evaluation of SOCIA's most expensive AI tasks against cheaper settings.
// This file is the pure part: the arms (one setting changed at a time), the request each arm sends, the checks every
// task shares, the blind judge's request, the budget arithmetic and the summaries the report prints. The cases are
// lib/ai/evals/cases.ts, the run is lib/ai/evals/run.ts, the report lib/ai/evals/report.ts, and the command
// scripts/evals/cost-efficiency.ts. docs/ai/evaluation-plan.md is the plan for people.
//
// Noah, 2026-12-06: "Do not blindly replace Opus with Sonnet or Haiku"; "Do not claim that quality is unchanged
// without supporting evidence"; "provide the exact testing plan and maximum cost before executing it".
//
// Prices and the worst case come from the repo's spending guard (lib/studioClips/evals/spendGuard.ts, which prices
// from lib/aiSpend.ts): input at 2 characters a token (never too few for English), the whole answer allowance, no
// retry. Nothing here calls a model.
import { DEFAULT_FAST_MODEL, DEFAULT_MAIN_MODEL, TASKS, effortFor, type Effort, type TaskId } from "@/lib/ai/tasks";
import { priceOf, strictSizeOf, worstCaseUsd, type RequestSize } from "@/lib/studioClips/evals/spendGuard";

export const OPUS = DEFAULT_MAIN_MODEL;
export const SONNET = DEFAULT_FAST_MODEL;
export const HAIKU = "claude-haiku-5-5";

// ------------------------------------------------------------------ arms ----

export type ArmId = "baseline" | "effort-down" | "effort-low" | "cheaper-model" | "cheaper-model-lower-effort";

export type Arm = {
  id: ArmId;
  task: TaskId;
  model: string;
  /** output_config.effort; null when the task sends none. */
  effort: Effort | null;
  /** Never changed by an arm: the registry's limit, so a cut-off answer is measured, not hidden. */
  maxTokens: number;
  /** What this arm changes against the one it is compared with. */
  changes: string;
};

export const ARM_LABEL: Record<ArmId, string> = {
  baseline: "(a) baseline: the registry today",
  "effort-down": "(b) same model, effort one step down",
  "effort-low": "(b) same model, effort low",
  "cheaper-model": "(c) cheaper model, baseline effort",
  "cheaper-model-lower-effort": "(d) cheaper model, lower effort",
};

const STEP_DOWN: Record<Effort, Effort | null> = { max: "xhigh", xhigh: "high", high: "medium", medium: "low", low: null };
const CHEAPER: Record<string, string | null> = { [OPUS]: SONNET, [SONNET]: HAIKU, [HAIKU]: null };

/** The model a task runs on today with no override set (registry base: Opus for "main", Sonnet for "fast"). */
export const baselineModel = (task: TaskId): string => (TASKS[task].base === "main" ? OPUS : SONNET);

/**
 * Where arm (d), a cheaper model with lower effort, is worth sending in the same run: only where both (b) and (c) are
 * plausible on their own. Not for the Content Plan and video ideas: those are the product's main output, so each
 * change is tested alone first and combined only after both pass.
 */
export const COMBINED_PLAUSIBLE: Partial<Record<TaskId, boolean>> = {
  content_plan: false, video_ideas: false,
  plan_step_idea: true, discover_adapt: true, account_audit: true, niche_describe: true, caption: true, niche_scan_templates: true,
};

/**
 * Every arm for a task. (a) is the registry. (b) lowers effort one step, and a second (b) goes to low where the
 * baseline is high or above. (c) is the next cheaper model at the baseline effort. (d) is (c)'s model with the lowest
 * effort (b) tried, so it differs from (c) only in effort and from that (b) only in model. max_tokens never changes.
 */
export function armsFor(task: TaskId): Arm[] {
  const spec = TASKS[task];
  const model = baselineModel(task);
  const effort = spec.effort as Effort | null;
  const base: Arm = { id: "baseline", task, model, effort, maxTokens: spec.maxTokens, changes: "nothing" };
  const arms: Arm[] = [base];
  const down = effort ? STEP_DOWN[effort] : null;
  if (down) arms.push({ ...base, id: "effort-down", effort: down, changes: `effort ${effort} to ${down}` });
  if (effort && down && down !== "low" && (effort === "high" || effort === "xhigh" || effort === "max")) {
    arms.push({ ...base, id: "effort-low", effort: "low", changes: `effort ${effort} to low` });
  }
  const cheaper = CHEAPER[model] ?? null;
  if (cheaper) arms.push({ ...base, id: "cheaper-model", model: cheaper, changes: `model ${model} to ${cheaper}` });
  const lowest = arms.filter((a) => a.id === "effort-down" || a.id === "effort-low").at(-1);
  if (cheaper && lowest && COMBINED_PLAUSIBLE[task]) {
    arms.push({ ...base, id: "cheaper-model-lower-effort", model: cheaper, effort: lowest.effort, changes: `model ${model} to ${cheaper} and effort ${effort} to ${lowest.effort} (compared with (c), effort only)` });
  }
  return arms;
}

// ------------------------------------------------------------------ requests ----

/** A case's request as the product builds it: its system prompt, its user content and its answer format, if any. */
export type ProductRequest = { system: string | Record<string, unknown>[]; content: string | Record<string, unknown>[]; format?: Record<string, unknown> };

export type Params = Record<string, unknown>;

/** The request an arm sends: the product's prompt, the arm's model, effort and the task's max_tokens. */
export function armParams(req: ProductRequest, arm: Arm): Params {
  const effort = arm.effort ? effortFor(arm.model, arm.effort) : {};
  const output = { ...(req.format ? { format: { type: "json_schema", schema: req.format } } : {}), ...effort };
  return {
    model: arm.model,
    max_tokens: arm.maxTokens,
    system: req.system,
    ...(Object.keys(output).length ? { output_config: output } : {}),
    messages: [{ role: "user", content: req.content }],
  };
}

/** Every character of text a request sends, joined (for the invented-number check and the caching estimate). */
export function requestText(req: ProductRequest): string {
  const text = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) ? v.map((b) => (typeof (b as { text?: unknown }).text === "string" ? (b as { text: string }).text : "")).join("\n") : "");
  return `${text(req.system)}\n${text(req.content)}`;
}

// ------------------------------------------------------------------ deterministic checks ----

export type Check = { id: string; pass: boolean; note?: string };

/** One check's result. */
export const check = (id: string, pass: boolean, note?: string): Check => (pass ? { id, pass } : { id, pass, note });

/** Every string inside a parsed answer, joined by new lines: the text a person would read. */
export function allStrings(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(allStrings).filter(Boolean).join("\n");
  if (v && typeof v === "object") return Object.values(v as Record<string, unknown>).map(allStrings).filter(Boolean).join("\n");
  return "";
}

/** SOCIA writes no em dashes in user-facing text (CLAUDE.md, anti-slop standard section 6). */
export const hasEmDash = (s: string): boolean => /—/.test(s);

/**
 * Stock phrases from docs/design/anti-slop-standard.md section 6 and the marketing words the product's own prompts
 * forbid (lib/ideas/prompt.ts, the caption writer, on-screen text): unlock, elevate, ultimate, journey,
 * mouthwatering, game-changer, "you won't believe".
 */
export const STOCK = /unlock the power|\bunlock\b|supercharge|\belevat(e|es|ed|ing)\b|revolutioni[sz]e|cutting-edge|harness the power|\bseamless(ly)?\b|\beffortless(ly)?\b|game[- ]changer|you won't believe|\bultimate\b|\bjourney\b|mouth-?watering|let's dive in|in today's fast-paced|all-in-one|next-generation/i;
export const stockPhrases = (s: string): string[] => [...new Set((s.match(new RegExp(STOCK.source, "gi")) ?? []).map((m) => m.toLowerCase()))];

/** Predictions stated as fact (anti-slop standard 17.1, Noah's "no 'will go viral' copy"). */
export const PREDICTION = /\bwill go viral\b|\bgoes viral\b|\bguarantee(d|s)?\b|\bpredicted (views|reach|growth)\b|\bwill (get|reach|hit|earn) (over |more than )?\d/i;

const EMOJI = /\p{Extended_Pictographic}/gu;
export const emojiCount = (s: string): number => (s.match(EMOJI) ?? []).length;

const norm = (s: string) => s.toLowerCase().replace(/×/g, "x").replace(/\s+/g, "");
/**
 * Numbers in the answer that were never given: percentages, multiples ("2.1x"), money and counts with thousands
 * ("5,012", "18k"). Each must appear in what the model was sent. Small plain numbers (seconds, steps, days) are not
 * checked: they are directions, not claims. A heuristic; it can flag a number restated another way ("5K" for 5,012).
 */
export function inventedNumbers(answer: string, given: string): string[] {
  const found = answer.match(/[$£€]\s?\d[\d,.]*|\d+(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s?[x×](?![a-z])|\b\d{1,3}(?:,\d{3})+\b|\b\d+(?:\.\d+)?[km]\b/gi) ?? [];
  const pool = norm(given);
  return [...new Set(found.map((f) => f.trim()))].filter((f) => !pool.includes(norm(f)));
}

/** The checks every task shares, on the text a person would read. */
export function sharedChecks(readable: string, given: string): Check[] {
  const stock = stockPhrases(readable);
  const invented = inventedNumbers(readable, given);
  return [
    check("no em dash", !hasEmDash(readable)),
    check("no stock phrases", !stock.length, stock.join(", ")),
    check("no prediction stated as fact", !PREDICTION.test(readable), readable.match(PREDICTION)?.[0]),
    check("no invented numbers", !invented.length, invented.slice(0, 5).join(", ")),
  ];
}

/** An answer's text as the product reads it: the text blocks of the response, joined. */
export function answerText(res: unknown): string {
  const c = (res as { content?: { type?: string; text?: string }[] } | null)?.content ?? [];
  return c.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("");
}

/** JSON the way the product reads it: code fences stripped, then the outermost {...} as a fallback. */
export function parseJsonAnswer(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(cleaned); } catch { /* fall through */ }
  const s = cleaned.indexOf("{"), e = cleaned.lastIndexOf("}");
  if (s !== -1 && e > s) { try { return JSON.parse(cleaned.slice(s, e + 1)); } catch { return null; } }
  return null;
}

// ------------------------------------------------------------------ the judge ----

/** The judge: the strongest model, fixed settings, the same for every task and arm. It never sees a model's name. */
export const JUDGE = { model: OPUS, effort: "medium" as Effort, maxTokens: 2000 };
/** The most of the brief the judge is shown; longer text is cut with a note. Each task sets how much of an answer it reads (EvalTask.judgeChars). */
export const JUDGE_BRIEF_CHARS = 6_000;
const CUT = "\n[cut here: the rest is not shown]";

const byteLen = (s: string): number => Buffer.byteLength(s, "utf8");
const trimBytes = (s: string, n: number): string => {
  let out = "", b = 0;
  for (const ch of s) {
    const cb = byteLen(ch);
    if (b + cb > n) break;
    out += ch;
    b += cb;
  }
  return out;
};
/** Text cut to at most `n` bytes of UTF-8, the note included, so the judge's bound (in bytes) holds for any text. */
export const clipTo = (s: string, n: number): string => {
  if (byteLen(s) <= n) return s;
  const note = byteLen(CUT);
  return n <= note ? trimBytes(s, n) : `${trimBytes(s, n - note)}${CUT}`;
};

/** The most of an answer the judge is sent, in bytes: the task's own cap, and never more than 4 bytes for each answer token allowed. */
export const judgeAnswerCap = (taskChars: number, maxTokens: number): number => Math.min(taskChars, maxTokens * 4);

export type JudgeCriterion = { id: string; question: string };

const JUDGE_SYSTEM = `You compare two answers written for the same request by a social media product for small businesses and creators. You do not know how either was made. Judge only what is written, against each criterion, and nothing else: not length for its own sake, not formatting, not which came first.
For each criterion say which answer is better ("1" or "2") or "tie" when neither is clearly better, with one plain sentence that names the specific difference. Say "tie" whenever the difference would not matter to the business owner reading it.`;

const JUDGE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["criteria"],
  properties: {
    criteria: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["id", "winner", "reason"], properties: { id: { type: "string" }, winner: { type: "string", enum: ["1", "2", "tie"] }, reason: { type: "string" } } },
    },
  },
} as const;

/** The judge's request for one pair: the brief, the criteria and the two answers in the order given. */
export function judgeParams(o: { taskLabel: string; brief: string; criteria: JudgeCriterion[]; first: string; second: string; capFirst: number; capSecond: number }): Params {
  const text = [
    `# The request (${o.taskLabel})`,
    clipTo(o.brief, JUDGE_BRIEF_CHARS),
    `# Criteria`,
    o.criteria.map((c) => `- ${c.id}: ${c.question}`).join("\n"),
    `# Answer 1`,
    clipTo(o.first, o.capFirst),
    `# Answer 2`,
    clipTo(o.second, o.capSecond),
    `Judge every criterion above, by its id.`,
  ].join("\n\n");
  return {
    model: JUDGE.model, max_tokens: JUDGE.maxTokens, system: JUDGE_SYSTEM,
    output_config: { format: { type: "json_schema", schema: JUDGE_SCHEMA }, ...effortFor(JUDGE.model, JUDGE.effort) },
    messages: [{ role: "user", content: text }],
  };
}

/** The largest judge request a pair can make: both answers at their caps. Its size bounds the real one. */
export function judgeBoundSize(o: { taskLabel: string; brief: string; criteria: JudgeCriterion[]; capFirst: number; capSecond: number }): RequestSize {
  return strictSizeOf(judgeParams({ ...o, first: "x".repeat(o.capFirst), second: "x".repeat(o.capSecond) }) as never);
}

/** Small seedable random numbers (mulberry32), so the judge's order is the same on every run with the same seed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whether the baseline is shown second for this pair: by the seed, the case's index and the arm's. */
export const baselineSecond = (seed: number, caseIndex: number, armIndex: number): boolean => seeded(seed * 7919 + caseIndex * 131 + armIndex)() < 0.5;

export type Verdict = "arm" | "baseline" | "tie";
export type JudgeReading = { criteria: { id: string; verdict: Verdict; reason: string }[]; overall: Verdict };

/** The judge's answer turned back from "1"/"2" into baseline and arm; overall is whichever won more criteria. */
export function readJudge(raw: unknown, criteria: JudgeCriterion[], baselineIsSecond: boolean): JudgeReading | null {
  const rows = (raw as { criteria?: unknown })?.criteria;
  if (!Array.isArray(rows)) return null;
  const out: JudgeReading["criteria"] = [];
  for (const c of criteria) {
    const r = rows.find((x) => (x as { id?: unknown })?.id === c.id) as { winner?: unknown; reason?: unknown } | undefined;
    if (!r || (r.winner !== "1" && r.winner !== "2" && r.winner !== "tie")) return null;
    const verdict: Verdict = r.winner === "tie" ? "tie" : (r.winner === "2") === baselineIsSecond ? "baseline" : "arm";
    out.push({ id: c.id, verdict, reason: typeof r.reason === "string" ? r.reason.slice(0, 400) : "" });
  }
  const arm = out.filter((x) => x.verdict === "arm").length, base = out.filter((x) => x.verdict === "baseline").length;
  return { criteria: out, overall: arm > base ? "arm" : base > arm ? "baseline" : "tie" };
}

// ------------------------------------------------------------------ budget ----

/**
 * Why a paid run may not start, or null (scripts/evals/cost-efficiency.ts --run, checked before anything that could
 * call a model is loaded). Noah: "Do not replace existing API keys or initiate paid testing without approval." Both
 * SOCIA_EVAL_APPROVED=1 and a ceiling are required; the key is only checked for presence, never read out.
 */
export function paidRunRefusal(env: Record<string, string | undefined>, maxUsd: string | null): string | null {
  if (env.SOCIA_EVAL_APPROVED !== "1") return "A paid run needs Noah's approval: set SOCIA_EVAL_APPROVED=1 together with --max-usd. Nothing was run.";
  const bad = maxUsdRefusal(maxUsd, true);
  if (bad) return bad;
  const set = modelOverridesIn(env);
  if (set.length) return `Model overrides are set here (${set.join(", ")}): the baselines must be what the registry sends by default. Unset them and run again. Nothing was run.`;
  if (!env.ANTHROPIC_API_KEY?.trim()) return "ANTHROPIC_API_KEY is not set. Nothing was run.";
  return null;
}

/** Whether --max-usd, when given (or required), is a positive finite number of dollars. Checked in every mode. */
export function maxUsdRefusal(maxUsd: string | null, required: boolean): string | null {
  if (maxUsd == null) return required ? "A paid run needs --max-usd <dollars above 0>, the hard ceiling. Nothing was run." : null;
  return Number.isFinite(Number(maxUsd)) && Number(maxUsd) > 0 ? null : "--max-usd must be a number of dollars above 0. Nothing was run.";
}

/** Every variable that can move a task's model (lib/ai/tasks.ts) that is set in `env`, by name only. */
export function modelOverridesIn(env: Record<string, string | undefined>): string[] {
  const names = new Set(["SOCIA_MODEL_OVERRIDES", "ANTHROPIC_MODEL", "ANTHROPIC_MODEL_FAST", ...Object.values(TASKS).map((t) => t.env)]);
  return [...names].filter((n) => (env[n] ?? "").trim() !== "").sort();
}

/** The most one arm call can cost: the repo's worst case on its own model's price. */
export const callCeilingUsd = (params: Params): number => worstCaseUsd(strictSizeOf(params as never), priceOf(String(params.model)));

/** The most one judge call can cost, from its bound. */
export const judgeCeilingUsd = (bound: RequestSize): number => worstCaseUsd(bound, priceOf(JUDGE.model));

// ------------------------------------------------------------------ summaries ----

/** The middle value; null for none. */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The 95th percentile by nearest rank (with few calls this is the slowest or close to it); null for none. */
export function p95(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
}

/**
 * Cost per completed task: everything the arm paid on these cases divided by the answers that passed every
 * deterministic check. An answer that was cut off, unreadable or failed a check still costs, and completes nothing.
 * null when nothing completed.
 */
export const costPerCompleted = (totalUsd: number, completed: number): number | null => (completed > 0 ? totalUsd / completed : null);

/** The rule, fixed before any call, for calling an arm a candidate for a change. */
export const RULE = {
  /** At least this many cases judged on both sides. */
  minJudged: 4,
  /** The judge prefers the baseline overall on at most this many judged cases. */
  maxBaselinePreferred: 1,
  text:
    "Applied in this order, on the same cases. (1) An arm with more cut-off answers than the baseline keeps the baseline: a cut-off is evidence, not a gap. " +
    "(2) If any planned call of the arm or the baseline came back with no answer for another reason (failed, refused, unreadable, not sent), or fewer than 4 cases were judged, there is not enough evidence. " +
    "(3) Otherwise the arm is a candidate for a change only when it passed every deterministic check on at least as many cases as the baseline, the judge preferred the baseline overall on at most 1 judged case, " +
    "and its cost per completed task is lower than the baseline's; if not, the baseline stays. Meeting the rule is not evidence that quality is unchanged: it means this sample found no sign of a loss.",
} as const;

export type ArmSummary = {
  planned: number; answered: number; cutOff: number; failed: number; completed: number;
  judged: number; judge: { arm: number; tie: number; baseline: number };
  costUsd: number; costPerCompletedUsd: number | null;
};

export type Decision = { verdict: "candidate" | "keep baseline" | "not enough evidence"; reasons: string[] };

/** Planned calls that came back with no answer for a reason other than a cut-off (failed, refused, unreadable, not sent). */
const unanswered = (s: ArmSummary): number => s.planned - s.answered - s.cutOff;

/**
 * The rule applied to one arm against the baseline on the same cases, in this order. A cut-off answer is evidence
 * (the arm ran out of room), so more cut-offs than the baseline keeps the baseline. Calls with no answer for any
 * other reason, or too few cases judged, leave not enough evidence. Then the checks, the judge and the cost.
 */
export function decide(base: ArmSummary, arm: ArmSummary): Decision {
  if (arm.cutOff > base.cutOff) return { verdict: "keep baseline", reasons: [`${arm.cutOff} answers cut off against the baseline's ${base.cutOff}`] };
  const missing: string[] = [];
  if (unanswered(arm) > 0 || unanswered(base) > 0) missing.push(`calls with no answer for a reason other than a cut-off: baseline ${unanswered(base)}, arm ${unanswered(arm)}`);
  if (arm.judged < RULE.minJudged) missing.push(`${arm.judged} cases judged, fewer than ${RULE.minJudged}`);
  if (missing.length) return { verdict: "not enough evidence", reasons: missing };
  const fails: string[] = [];
  if (arm.completed < base.completed) fails.push(`passed every deterministic check on ${arm.completed} cases against the baseline's ${base.completed}`);
  if (arm.judge.baseline > RULE.maxBaselinePreferred) fails.push(`the judge preferred the baseline on ${arm.judge.baseline} of ${arm.judged} cases`);
  if (arm.costPerCompletedUsd == null || base.costPerCompletedUsd == null || arm.costPerCompletedUsd >= base.costPerCompletedUsd) fails.push("its cost per completed task is not lower than the baseline's");
  return fails.length ? { verdict: "keep baseline", reasons: fails } : { verdict: "candidate", reasons: ["meets every part of the rule stated in advance; this is not evidence that quality is unchanged"] };
}
