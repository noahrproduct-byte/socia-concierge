// Calls, tokens and time for one cut, on its decision record (roadmap 8c), and a report over many cuts. Pure: no
// model call, no database, nothing recorded.
//
// What it reads: exactly what lib/aiUsage.ts recordAiUsage is given for each model call of a cut, the feature, the
// response (its `model` and `usage`, and the shared client's call facts attached by lib/ai/callMeta.ts: how long the
// call took and whether the client asked again after a max_tokens stop) and the call site's meta (the registry task,
// lib/ai/tasks.ts, and a duration a streamed call measured itself). So one list, kept beside each recordAiUsage call of
// a cut, is all a caller needs.
//
// What it fills (lib/creativeDecision/types.ts `cost`, every field optional, "absent: not measured, never zero"):
//   - modelCalls: the calls made to the provider. A call the shared client asked again after a max_tokens stop is
//     two calls (its usage is the two calls' sum, lib/aiUsage.ts usageProps `retried`).
//   - tokensIn: every prompt token, the input, the cache reads and the cache writes; tokensOut: the answer's tokens
//     (thinking included, as the provider bills it). Each only when EVERY call of the cut returned that number: a
//     total over some of the calls would read as the cut's and be too low, so it is left out instead.
//   - ms: the model's time for the cut, the sum of its calls' durations, only when every call has one. Not the cut's
//     whole time (retrieval, shaping, the save are not in it).
// A cut that made no model call (the whole video kept, wholeAsk) has `{ modelCalls: 0, tokensIn: 0, tokensOut: 0,
// ms: 0 }`: measured, and nothing was spent.
//
// Called at the cut maker's save sites (lib/studioClips/server.ts usageList); where it is and is not filled yet is
// written in docs/editing-knowledge/EVALUATIONS.md, "Cost and time on the record", the one description of it.
//
// The pricing rule: a call is priced only when every token figure its price is made from is present, the prompt's
// input tokens and the answer's output tokens (the cache fields are absent on a call that used no cache, which the
// provider reports as no cache tokens, so their absence counts as zero). A call without them is "not known", never $0
// and never priced on the part that is there. A total (a cut's, a task's) is given only when every call it covers was
// priced; otherwise the report gives the priced part labelled as the priced part ("for the N of M calls that could be
// priced") and says how many calls could not be priced.
//
// The report (cutCostReport) prices each call with SOCIA's own table (lib/aiSpend.ts claudeMicros, the function every
// AI call's cost is recorded with, so the report and the app's own spend figures agree). It is an estimate from a
// copy of the provider's list prices: a model the table does not know is priced as the dearest, and is named.

import { callMeta } from "@/lib/ai/callMeta";
import type { AiFeature, UsageMeta } from "@/lib/aiUsage";
import { claudeMicros } from "@/lib/aiSpend";
import type { CutDecision, DecisionCost } from "@/lib/creativeDecision/types";
import { PRICE_SOURCE, PRICE_WARNING } from "./spendGuard";

/** One model call of a cut: the arguments recordAiUsage was given, less the owner. */
export type UsageCall = { feature: AiFeature; res: unknown; meta?: UsageMeta };

type Usage = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

/** One call, read: its task, model, the provider calls it stands for, tokens, time and price. Null where not given. */
export type CallRead = {
  task: string;
  model: string | null;
  calls: number;
  tokensIn: number | null;
  tokensOut: number | null;
  ms: number | null;
  /** Millionths of a dollar by SOCIA's table (claudeMicros); null when the input or output tokens are not given (the pricing rule). */
  micros: number | null;
};

const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** One call as the cost reads it. Pure. */
export function readCall(c: UsageCall): CallRead {
  const r = (c.res ?? null) as { model?: unknown; usage?: Usage | null } | null;
  const u = r?.usage ?? null;
  const meta = callMeta(c.res);
  const input = count(u?.input_tokens);
  // The cache fields are absent on a call that used no cache: that is zero, not unknown. The input count is what says
  // whether the prompt was reported at all.
  const tokensIn = input === null ? null : input + (count(u?.cache_read_input_tokens) ?? 0) + (count(u?.cache_creation_input_tokens) ?? 0);
  const ms = count(c.meta?.ms ?? meta?.ms);
  return {
    task: c.meta?.task ?? c.feature,
    model: typeof r?.model === "string" ? r.model : null,
    calls: meta?.retried ? 2 : 1,
    tokensIn,
    tokensOut: count(u?.output_tokens),
    ms: ms === null ? null : Math.round(ms),
    micros: u && tokensIn !== null && count(u.output_tokens) !== null ? claudeMicros(typeof r?.model === "string" ? r.model : null, u) : null,
  };
}

/** A sum over every call, or null when any call lacks the number. */
const sumAll = (xs: (number | null)[]): number | null => (xs.some((x) => x === null) ? null : xs.reduce<number>((a, x) => a + (x as number), 0));

/** The decision record's `cost` for one cut, from its calls. Pure. */
export function decisionCostFrom(calls: UsageCall[]): DecisionCost {
  const read = calls.map(readCall);
  const tokensIn = sumAll(read.map((r) => r.tokensIn));
  const tokensOut = sumAll(read.map((r) => r.tokensOut));
  const ms = sumAll(read.map((r) => r.ms));
  return {
    modelCalls: read.reduce((a, r) => a + r.calls, 0),
    ...(tokensIn !== null ? { tokensIn } : {}),
    ...(tokensOut !== null ? { tokensOut } : {}),
    ...(ms !== null ? { ms } : {}),
  };
}

// ------------------------------------------------------------ the report ----

/** Count, mean, median and largest of what was measured; null when nothing was. */
export type Spread = { n: number; mean: number; median: number; max: number } | null;

function spread(xs: number[]): Spread {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return { n: s.length, mean: s.reduce((a, x) => a + x, 0) / s.length, median: s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2, max: s[s.length - 1] };
}

/** One cut for the report: its record (its `cost`), and the calls behind it where they were kept. */
export type CutCostInput = { id: string; decision: CutDecision | null; calls?: UsageCall[] | null };

export type TaskRow = {
  task: string;
  models: string[];
  /** Provider calls, counted as decisionCostFrom counts them. */
  calls: number;
  /** Cuts that made at least one call of this task. */
  cuts: number;
  tokensIn: number | null;
  tokensOut: number | null;
  ms: number | null;
  /** Estimated dollars, all of this task's calls; null when any of them could not be priced (the pricing rule). */
  usd: number | null;
  /** Calls read (one per recordAiUsage call), how many of them could be priced, and the dollars of those. */
  read: number;
  priced: number;
  pricedUsd: number;
};

export type CutCostReport = {
  cuts: number;
  /** Cuts whose record holds each figure; a cut without it is counted here as not measured, never as zero. */
  measured: { modelCalls: number; tokensIn: number; tokensOut: number; ms: number; usd: number };
  /** Every call kept with the cuts: how many were read, how many could be priced, and the dollars of the priced ones. */
  pricing: { read: number; priced: number; pricedUsd: number };
  /** Per cut, over the cuts that have the figure. Dollars only from calls: a record holds no model, so no price. */
  perCut: { modelCalls: Spread; tokensIn: Spread; tokensOut: Spread; ms: Spread; usd: Spread };
  byTask: TaskRow[];
  /** Cuts with no record (made before it existed, or not readable). */
  noRecord: string[];
  /** Cuts whose record's cost disagrees with the calls kept beside it: which, and how. */
  mismatches: string[];
  priceSource: string;
  priceWarning: string;
};

const FIELDS = ["modelCalls", "tokensIn", "tokensOut", "ms"] as const;

/** The report over a set of cuts. Pure. */
export function cutCostReport(cuts: CutCostInput[]): CutCostReport {
  const noRecord = cuts.filter((c) => !c.decision).map((c) => c.id);
  const withRecord = cuts.filter((c) => c.decision);
  const of = (k: (typeof FIELDS)[number]) => withRecord.flatMap((c) => (typeof c.decision!.cost[k] === "number" ? [c.decision!.cost[k] as number] : []));
  const mismatches: string[] = [];
  const usdPerCut: number[] = [];
  const tasks = new Map<string, { models: Set<string>; calls: number; cuts: Set<string>; tokensIn: (number | null)[]; tokensOut: (number | null)[]; ms: (number | null)[]; micros: (number | null)[] }>();
  for (const c of cuts) {
    if (!c.calls) continue;
    const read = c.calls.map(readCall);
    // No call read, no figure: an empty list says nothing was kept, not that the cut cost $0.
    const micros = read.length ? sumAll(read.map((r) => r.micros)) : null;
    if (micros !== null) usdPerCut.push(micros / 1_000_000);
    if (c.decision) {
      const want = decisionCostFrom(c.calls);
      for (const k of FIELDS) if (c.decision.cost[k] !== want[k]) mismatches.push(`${c.id}: ${k} is ${c.decision.cost[k] ?? "absent"} on the record and ${want[k] ?? "absent"} from its calls`);
    }
    for (const r of read) {
      const t = tasks.get(r.task) ?? { models: new Set<string>(), calls: 0, cuts: new Set<string>(), tokensIn: [], tokensOut: [], ms: [], micros: [] };
      if (r.model) t.models.add(r.model);
      t.calls += r.calls;
      t.cuts.add(c.id);
      t.tokensIn.push(r.tokensIn); t.tokensOut.push(r.tokensOut); t.ms.push(r.ms); t.micros.push(r.micros);
      tasks.set(r.task, t);
    }
  }
  const byTask: TaskRow[] = [...tasks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([task, t]) => {
    const micros = sumAll(t.micros);
    const known = t.micros.filter((m): m is number => m !== null);
    return { task, models: [...t.models].sort(), calls: t.calls, cuts: t.cuts.size, tokensIn: sumAll(t.tokensIn), tokensOut: sumAll(t.tokensOut), ms: sumAll(t.ms), usd: micros === null ? null : micros / 1_000_000, read: t.micros.length, priced: known.length, pricedUsd: known.reduce((a, m) => a + m, 0) / 1_000_000 };
  });
  return {
    cuts: cuts.length,
    pricing: { read: byTask.reduce((a, t) => a + t.read, 0), priced: byTask.reduce((a, t) => a + t.priced, 0), pricedUsd: byTask.reduce((a, t) => a + t.pricedUsd, 0) },
    measured: { modelCalls: of("modelCalls").length, tokensIn: of("tokensIn").length, tokensOut: of("tokensOut").length, ms: of("ms").length, usd: usdPerCut.length },
    perCut: { modelCalls: spread(of("modelCalls")), tokensIn: spread(of("tokensIn")), tokensOut: spread(of("tokensOut")), ms: spread(of("ms")), usd: spread(usdPerCut) },
    byTask,
    noRecord,
    mismatches,
    priceSource: PRICE_SOURCE,
    priceWarning: PRICE_WARNING,
  };
}

const num = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;
const line = (name: string, s: Spread, f: (n: number) => string, of: number) => (s ? `${name}: ${f(s.mean)} a cut on average, median ${f(s.median)}, at most ${f(s.max)} (${s.n} of ${of} cuts measured)` : `${name}: not measured on any cut`);

/**
 * The priced part of a set of calls, said as the priced part and never as a total when a call could not be priced.
 * Pure.
 */
export function pricedPart(p: { read: number; priced: number; pricedUsd: number }): string {
  if (!p.read) return "No call was read, so there is no cost figure.";
  if (p.priced === p.read) return `Estimated: ${usd(p.pricedUsd)} for all ${p.read} call${p.read === 1 ? "" : "s"}.`;
  return `Estimated cost not known: ${p.read - p.priced} of ${p.read} calls could not be priced (no input or output tokens given). ${p.priced ? `${usd(p.pricedUsd)} for the ${p.priced} of ${p.read} calls that could be priced; the rest is not in it.` : "No call could be priced."}`;
}

/** The report as lines a person reads. Every figure says how many cuts it rests on. Pure. */
export function costReportText(r: CutCostReport): string {
  const out = [
    `${r.cuts} cut${r.cuts === 1 ? "" : "s"}; ${r.noRecord.length} without a decision record.`,
    line("Model calls", r.perCut.modelCalls, (n) => num(n, 1), r.cuts),
    line("Tokens in", r.perCut.tokensIn, (n) => num(n), r.cuts),
    line("Tokens out", r.perCut.tokensOut, (n) => num(n), r.cuts),
    line("Model time", r.perCut.ms, (n) => `${num(n / 1000, 1)} s`, r.cuts),
    line("Estimated cost", r.perCut.usd, usd, r.cuts),
    "",
    "By task (from the calls kept with the cuts):",
    ...(r.byTask.length ? r.byTask.map((t) => `- ${t.task} (${t.models.join(", ") || "model not given"}): ${t.calls} call${t.calls === 1 ? "" : "s"} over ${t.cuts} cut${t.cuts === 1 ? "" : "s"}; tokens in ${t.tokensIn === null ? "not given" : num(t.tokensIn)}, out ${t.tokensOut === null ? "not given" : num(t.tokensOut)}; time ${t.ms === null ? "not given" : `${num(t.ms / 1000, 1)} s`}; estimated ${t.usd !== null ? `${usd(t.usd)}, ${usd(t.usd / t.cuts)} a cut` : t.priced ? `not known: ${usd(t.pricedUsd)} for the ${t.priced} of ${t.read} calls that could be priced` : "not known: no call could be priced"}`) : ["- no calls were kept with these cuts"]),
    ...(r.pricing.read && r.pricing.priced < r.pricing.read ? ["", pricedPart(r.pricing)] : []),
    "",
    `Prices: ${r.priceSource}. An estimate, not a bill. ${r.priceWarning}`,
  ];
  if (r.mismatches.length) out.push("", "The record's cost disagrees with its calls:", ...r.mismatches.map((m) => `- ${m}`));
  return out.join("\n");
}
