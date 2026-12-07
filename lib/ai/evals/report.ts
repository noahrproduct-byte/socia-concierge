// The cost evaluation's report (lib/ai/evals/run.ts collects the results): per task and arm, quality (the share of
// answers that passed every deterministic check, the blind judge's wins, ties and losses), speed (median and 95th
// percentile), cost per call and cost per COMPLETED task, and the verdict of the rule stated in advance. Plus a sheet
// for Noah: the closest calls side by side, unlabelled, with the answer key in a separate file.
//
// The report never says quality is unchanged. It gives counts, the rule and what each layer can and cannot show.
import type { TaskId } from "@/lib/ai/tasks";
import { ARM_LABEL, RULE, costPerCompleted, decide, median, p95, requestText, type ArmId, type ArmSummary, type Decision } from "./costEval";
import { evalTask } from "./cases";
import { shownAnswer, type BuiltPlan, type CacheProbeResult, type UnitResult } from "./run";

export type ArmRow = ArmSummary & {
  arm: ArmId; model: string; effort: string | null;
  medianMs: number | null; p95Ms: number | null; costPerCallUsd: number | null;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  retryWouldFire: number;
  /** Deterministic checks that failed, with how many answers failed each. */
  failedChecks: { id: string; count: number }[];
  /** The judge, per criterion: arm wins, ties, baseline wins. */
  criteria: { id: string; arm: number; tie: number; baseline: number }[];
  judgeCutOff: number;
  decision: Decision | null;
};

export type TaskReport = { task: TaskId; label: string; cases: number; rows: ArmRow[]; judgeUsd: number };

const n = (v: number | null | undefined) => (typeof v === "number" && v > 0 ? v : 0);

/** Every arm of every task, summed over its cases. */
export function summarize(results: UnitResult[]): TaskReport[] {
  const tasks = [...new Set(results.map((r) => r.task))];
  return tasks.map((task) => {
    const units = results.filter((r) => r.task === task);
    const arms = units[0].calls.map((c) => c.arm);
    const rows: ArmRow[] = arms.map((arm) => {
      const calls = units.map((u) => u.calls.find((c) => c.arm === arm)!);
      const judges = units.map((u) => u.judges.find((j) => j.arm === arm)).filter((j): j is NonNullable<typeof j> => Boolean(j));
      const readings = judges.map((j) => j.reading).filter((r): r is NonNullable<typeof r> => Boolean(r));
      const answered = calls.filter((c) => c.status === "answered");
      const costUsd = calls.reduce((s, c) => s + c.usd, 0);
      const completed = calls.filter((c) => c.completed).length;
      const fails = new Map<string, number>();
      for (const c of calls) for (const k of c.evaluated?.checks ?? []) if (k.gate && !k.pass) fails.set(k.id, (fails.get(k.id) ?? 0) + 1);
      const crit = evalTask(task).judge.map((q) => ({
        id: q.id,
        arm: readings.filter((r) => r.criteria.find((x) => x.id === q.id)?.verdict === "arm").length,
        tie: readings.filter((r) => r.criteria.find((x) => x.id === q.id)?.verdict === "tie").length,
        baseline: readings.filter((r) => r.criteria.find((x) => x.id === q.id)?.verdict === "baseline").length,
      }));
      const ms = calls.filter((c) => c.status === "answered" || c.status === "cut off").map((c) => c.ms).filter((x): x is number => x != null);
      const sent = calls.filter((c) => c.status !== "not sent");
      return {
        arm, model: calls[0].model, effort: calls[0].effort,
        planned: calls.length, answered: answered.length, cutOff: calls.filter((c) => c.status === "cut off").length,
        failed: calls.filter((c) => c.status === "failed" || c.status === "refused" || c.status === "unreadable").length,
        completed, judged: readings.length,
        judge: { arm: readings.filter((r) => r.overall === "arm").length, tie: readings.filter((r) => r.overall === "tie").length, baseline: readings.filter((r) => r.overall === "baseline").length },
        costUsd, costPerCompletedUsd: costPerCompleted(costUsd, completed),
        medianMs: median(ms), p95Ms: p95(ms), costPerCallUsd: sent.length ? costUsd / sent.length : null,
        tokens: {
          input: calls.reduce((s, c) => s + n(c.usage?.input_tokens), 0), output: calls.reduce((s, c) => s + n(c.usage?.output_tokens), 0),
          cacheRead: calls.reduce((s, c) => s + n(c.usage?.cache_read_input_tokens), 0), cacheWrite: calls.reduce((s, c) => s + n(c.usage?.cache_creation_input_tokens), 0),
        },
        retryWouldFire: calls.filter((c) => c.retryWouldFire).length,
        failedChecks: [...fails.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
        criteria: crit,
        judgeCutOff: judges.filter((j) => j.status === "cut off").length,
        decision: null,
      };
    });
    const base = rows.find((r) => r.arm === "baseline")!;
    for (const r of rows) if (r.arm !== "baseline") r.decision = decide(base, r);
    const judgeUsd = units.reduce((s, u) => s + u.judges.reduce((a, j) => a + j.usd, 0), 0);
    return { task, label: evalTask(task).label, cases: units.length, rows, judgeUsd };
  });
}

// ------------------------------------------------------------------ text ----

export const LAYERS = [
  "Deterministic checks: whether each answer parses with the product's own reader, passes the product's validator and keeps the written rules (counts, lengths, hashtags, no em dash, no stock phrases, no prediction, no unverifiable claim). They show rule breaking reliably. They cannot show whether an answer is good, only that it is not broken in these ways; the invented-number check is a pattern match and can flag a number restated another way.",
  "The blind judge: the strongest model at fixed settings compares the baseline with one arm per case, in an order set by the seed, without model names, criterion by criterion. It shows which answer reads better to a careful reader against the product's own rules. It cannot replace people: it may prefer answers that sound like its own model family (the judge is Opus, the baseline of most tasks), it reads the brief and not the account's real situation, and long answers are cut at a fixed length.",
  "Noah's sheet: the closest calls side by side, unlabelled. It shows what a person who knows the customers sees. It is a spot check of a few pairs, not a measurement.",
  "Across all three: a few fixture brands and 4 to 6 cases per task are a small sample, not real customers; images the product sends (a Reel's cover, a caption's frames) are not sent here; each request is sent once, so one unlucky answer moves the counts. A difference of one case is noise.",
];

const usd = (v: number | null) => (v == null ? "n/a" : `$${v.toFixed(v < 0.01 ? 5 : 4)}`);
const sec = (v: number | null) => (v == null ? "n/a" : `${(v / 1000).toFixed(1)} s`);

/** The stable start of a task's requests (its system prompt) as a share of what it sends, and its size in tokens (estimate). */
function cachingLine(plan: BuiltPlan, task: TaskId): string {
  const units = plan.units.filter((u) => u.task === task);
  if (!units.length) return "";
  const sysText = (u: (typeof units)[number]) => {
    const sys = u.evalCase.request.system;
    return typeof sys === "string" ? sys : sys.map((b) => String(b.text ?? "")).join("");
  };
  const share = units.reduce((s, u) => s + sysText(u).length / requestText(u.evalCase.request).length, 0) / units.length;
  const tokens = Math.round(units.reduce((s, u) => s + sysText(u).length, 0) / units.length / 4);
  const same = units.every((u) => sysText(u) === sysText(units[0]));
  const cached = JSON.stringify(units[0].evalCase.request).includes("cache_control");
  const verdict = cached ? "already cached by the product"
    : tokens < 512 ? "under the 512-token minimum, so caching would not apply"
    : same ? "the same for every account and long enough to cache (512-token minimum); pays only when another request sends it within 5 minutes"
    : "long enough to cache but written per account, so only a second request for the same account within 5 minutes would read it";
  return `${task}: instructions about ${tokens.toLocaleString("en-US")} tokens (estimate at 4 characters a token), ${Math.round(share * 100)}% of a request on average; ${verdict}.`;
}

/** Lines sent twice in one request: a trim candidate only when the repeat is exact. */
function repeatedLines(plan: BuiltPlan, task: TaskId): string[] {
  const units = plan.units.filter((u) => u.task === task);
  const found = new Set<string>();
  for (const u of units) {
    const seen = new Set<string>();
    for (const l of requestText(u.evalCase.request).split("\n").map((x) => x.trim()).filter((x) => x.length >= 60)) {
      if (seen.has(l)) found.add(l.slice(0, 90));
      seen.add(l);
    }
  }
  return [...found];
}

export type ReportMeta = { plan: BuiltPlan; mode: "dry run" | "paid run"; budgetUsd: number; spentUsd: number; spentThisRunUsd: number; stopped: string | null; seed: number; writtenAt: string; priceWarning: string; ledgerPath?: string; cacheProbe?: CacheProbeResult | null };

/** The report as markdown. */
export function reportMarkdown(tasks: TaskReport[], meta: ReportMeta): string {
  const out: string[] = [];
  out.push(`# Cost efficiency evaluation: ${meta.plan.name} plan (${meta.mode})`);
  if (meta.mode === "dry run") out.push(`**Dry run.** Every answer, token count, duration and verdict below comes from a stand-in, not a model. The numbers test the pipeline and say nothing about any model.`);
  out.push(`Written ${meta.writtenAt}. Ceiling ${usd(meta.budgetUsd)} (the plan cannot cost more than ${usd(meta.plan.ceilingUsd)}). Spent this run ${usd(meta.spentThisRunUsd)}; spent in all on the ${meta.mode === "dry run" ? "dry run's own" : "shared"} ledger${meta.ledgerPath ? ` (${meta.ledgerPath})` : ""}, every run and every plan together: ${usd(meta.spentUsd)}, against the one ceiling of ${usd(meta.budgetUsd)}. ${meta.plan.armCalls} arm calls and up to ${meta.plan.judgeCalls} judge calls planned. Judge order seed ${meta.seed}.${meta.stopped ? `\n\nStopped early: ${meta.stopped} The cases not reached are shown as not sent.` : ""}`);
  out.push(`Prices: lib/aiSpend.ts list prices. ${meta.priceWarning}`);
  out.push(`## The rule, stated before the run\n${RULE.text}`);
  out.push(`## What each layer can and cannot show\n${LAYERS.map((l) => `- ${l}`).join("\n")}`);
  out.push(`## Results`);
  for (const t of tasks) {
    out.push(`### ${t.label} (${t.task}), ${t.cases} cases`);
    const table = [
      "| Arm | Model, effort | Answered | Cut off | Passed every check | Judge: arm better, tie, baseline better | Median | p95 | Cost per call | Cost per completed task | Verdict |",
      "|---|---|---|---|---|---|---|---|---|---|---|",
      ...t.rows.map((r) => {
        const judge = r.arm === "baseline" ? "(compared against)" : `${r.judge.arm}, ${r.judge.tie}, ${r.judge.baseline} of ${r.judged} judged`;
        return `| ${ARM_LABEL[r.arm]} | ${r.model}, ${r.effort ?? "none"} | ${r.answered} of ${r.planned} | ${r.cutOff} | ${r.completed} of ${r.planned} | ${judge} | ${sec(r.medianMs)} | ${sec(r.p95Ms)} | ${usd(r.costPerCallUsd)} | ${usd(r.costPerCompletedUsd)} | ${r.decision ? r.decision.verdict : ""} |`;
      }),
    ];
    out.push(table.join("\n"));
    for (const r of t.rows) {
      const bits = [
        r.failedChecks.length ? `failed checks: ${r.failedChecks.map((f) => `${f.id} (${f.count})`).join(", ")}` : "no failed checks",
        `tokens in ${r.tokens.input.toLocaleString("en-US")}, out ${r.tokens.output.toLocaleString("en-US")}, cache read ${r.tokens.cacheRead.toLocaleString("en-US")}, cache write ${r.tokens.cacheWrite.toLocaleString("en-US")}`,
        r.retryWouldFire ? `the product would have paid for ${r.retryWouldFire} retry call(s) with 2.5 times the room` : "",
        r.arm !== "baseline" && r.judged ? `per criterion (arm, tie, baseline): ${r.criteria.map((c) => `${c.id} ${c.arm}/${c.tie}/${c.baseline}`).join("; ")}` : "",
        r.judgeCutOff ? `${r.judgeCutOff} judge answer(s) cut off` : "",
        r.decision ? `verdict: ${r.decision.verdict}, because ${r.decision.reasons.join("; ")}` : "",
      ].filter(Boolean);
      out.push(`- ${ARM_LABEL[r.arm]}: ${bits.join(". ")}.`);
    }
    out.push(`Judge calls for this task cost ${usd(t.judgeUsd)} (not counted in the arms' cost per task).`);
  }
  out.push(`## Prompt caching`);
  out.push("Every arm above was sent with the cache markers removed, so no arm's cost depends on which one wrote the cache first. The product's cached cost is lower than these numbers for all arms alike.");
  const probe = meta.cacheProbe;
  if (probe) {
    out.push(`Measured: the Planner's baseline sent twice with the product's 1-hour cache, on two days of the same account (the second can read what the first wrote).`);
    for (const c of probe.calls) {
      const u = c.usage ?? {};
      out.push(`- ${c.caseId}: ${c.status}; cache write ${(u.cache_creation_input_tokens ?? 0).toLocaleString("en-US")} tokens, cache read ${(u.cache_read_input_tokens ?? 0).toLocaleString("en-US")}, plain input ${(u.input_tokens ?? 0).toLocaleString("en-US")}; cost ${usd(c.usd)} against ${usd(c.uncachedUsd)} for the same request without markers (answers differ in length, so compare the input lines, not only the totals).`);
    }
  } else out.push("No measured cache pair in this plan (it has no Planner cases).");
  out.push(`Estimated, from the requests:`);
  for (const t of tasks) { const l = cachingLine(meta.plan, t.task); if (l) out.push(`- ${l}`); }
  out.push(`## Trimming: candidates only (out of scope for this slice)`);
  for (const t of tasks) {
    const rep = repeatedLines(meta.plan, t.task);
    out.push(`- ${t.task}: ${rep.length ? `${rep.length} line(s) sent twice in the same request, for example "${rep[0]}..."` : "no exact repeated line of 60 characters or more"}.`);
  }
  return out.join("\n\n") + "\n";
}

// ------------------------------------------------------------------ Noah's sheet ----

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type SheetPair = { n: number; task: TaskId; caseId: string; label: string; first: string; second: string; baselineIs: 1 | 2; arm: ArmId; judge: string };

/**
 * The closest calls: pairs the judge called a tie overall or decided by one criterion, then the rest by margin; at
 * most `max`. The answers in the order the judge saw them. Model names and arm names stay in the key.
 */
export function sheetPairs(results: UnitResult[], max = 16): SheetPair[] {
  const pairs: (SheetPair & { margin: number })[] = [];
  for (const u of results) {
    const base = u.calls.find((c) => c.arm === "baseline");
    if (!base?.evaluated) continue;
    for (const j of u.judges) {
      const arm = u.calls.find((c) => c.arm === j.arm);
      if (!arm?.evaluated || !j.reading) continue;
      const a = j.reading.criteria.filter((c) => c.verdict === "arm").length, b = j.reading.criteria.filter((c) => c.verdict === "baseline").length;
      const bs = shownAnswer(u.task, base.evaluated), as = shownAnswer(u.task, arm.evaluated);
      pairs.push({
        n: 0, task: u.task, caseId: u.id, label: u.label, arm: j.arm, margin: Math.abs(a - b),
        first: j.baselineSecond ? as : bs, second: j.baselineSecond ? bs : as, baselineIs: j.baselineSecond ? 2 : 1,
        judge: j.reading.criteria.map((c) => `${c.id}: ${c.verdict === "tie" ? "tie" : (c.verdict === "baseline") === j.baselineSecond ? "2" : "1"}`).join(", "),
      });
    }
  }
  return pairs.sort((x, y) => x.margin - y.margin).slice(0, max).map(({ margin: _m, ...p }, i) => { void _m; return { ...p, n: i + 1 }; });
}

/** The sheet: each pair side by side, unlabelled, and a place to write which is better. */
export function sheetHtml(pairs: SheetPair[], meta: { plan: string; mode: string }): string {
  const rows = pairs.map((p) => `
<section>
  <h2>Pair ${p.n}: ${esc(evalTask(p.task).label)}, ${esc(p.label)}</h2>
  <div class="pair">
    <div><h3>Answer 1</h3><pre>${esc(p.first)}</pre></div>
    <div><h3>Answer 2</h3><pre>${esc(p.second)}</pre></div>
  </div>
  <p>Better: 1 / 2 / no difference. Why, in a sentence:</p>
</section>`).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Cost evaluation: pairs to check</title>
<style>body{font:14px/1.5 system-ui,sans-serif;margin:24px;max-width:1400px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}pre{white-space:pre-wrap;background:#f6f6f6;padding:12px;max-height:600px;overflow:auto}section{border-top:1px solid #ddd;padding-top:12px;margin-top:24px}</style>
</head><body>
<h1>Pairs to check (${esc(meta.plan)} plan, ${esc(meta.mode)})</h1>
<p>Each pair is two answers to the same request. Which model or setting wrote which is not shown; the key is in a separate file. The closest calls by the judge come first.${meta.mode === "dry run" ? " Dry run: these answers are canned, not written by a model." : ""}</p>
${rows || "<p>No pair was judged.</p>"}
</body></html>
`;
}

/** The sheet's key: which answer was the baseline and which arm the other was. */
export const sheetKey = (pairs: SheetPair[]) => pairs.map((p) => ({ pair: p.n, task: p.task, case: p.caseId, baselineIs: p.baselineIs, otherIs: p.arm, judge: p.judge }));

// ------------------------------------------------------------------ the plan, printed before any call ----

/** The plan as text: per task, the arms, the cases and the calls, the most each part can cost, and how that is worked out. */
export function planSummary(plan: BuiltPlan, priceWarning: string): string {
  const lines: string[] = [];
  const probe = plan.cacheProbe ? plan.cacheProbe.jobs.length : 0;
  lines.push(`Plan "${plan.name}": ${plan.armCalls} arm calls, up to ${plan.judgeCalls} judge calls${probe ? ` and ${probe} cache calls` : ""}; it cannot cost more than ${usd(plan.ceilingUsd)}.`);
  for (const task of [...new Set(plan.units.map((u) => u.task))]) {
    const units = plan.units.filter((u) => u.task === task);
    const arms = units[0].arms.map((a) => `${a.id} (${a.model}, ${a.effort ?? "none"})`).join(", ");
    const armsUsd = units.reduce((s, u) => s + u.armsCeilingUsd, 0), judgeUsd = units.reduce((s, u) => s + u.judgeCeilingUsd, 0);
    lines.push(`  ${task}: ${units.length} cases x ${units[0].arms.length} arms [${arms}] = ${units.length * units[0].arms.length} calls, at most ${usd(armsUsd)}; ${units.reduce((s, u) => s + u.judges.length, 0)} judge calls, at most ${usd(judgeUsd)}.`);
  }
  if (plan.cacheProbe) lines.push(`  cache pair: the Planner baseline twice with its 1-hour cache markers, at most ${usd(plan.cacheProbe.ceilingUsd)}.`);
  lines.push("Why it cannot cost more: each request is built by the product's own prompt code. Its prompt is counted as at most one token per byte of UTF-8 text sent (every token covers at least one byte) plus 1,000 tokens of framing, and priced at 2x input wherever a 1-hour cache marker could make it a cache write. Its whole answer allowance (max_tokens, thinking included) is charged at the model's list price, with no retry. Each judge call is counted with both answers cut to their byte cap. A run holds back a case's judge calls before sending its arms and stops before any group whose worst case would pass the ceiling.");
  lines.push(`Prices: lib/aiSpend.ts list prices (Opus $4/$20, Sonnet $2/$10, Haiku $0.10/$0.50 per million tokens in/out). ${priceWarning}`);
  return lines.join("\n");
}
