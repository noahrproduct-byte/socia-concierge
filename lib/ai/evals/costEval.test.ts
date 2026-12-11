// The cost evaluation with no model: the arms, the checks, the budget arithmetic, the report's maths, the refusal to
// spend without approval, and a full dry run on the stand-in (lib/ai/evals/fake.ts). Nothing here sends a request.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TASKS, type TaskId } from "@/lib/ai/tasks";
import { REQUEST_OVERHEAD_TOKENS, strictSizeOf, worstCaseUsd, priceOf } from "@/lib/studioClips/evals/spendGuard";
import {
  HAIKU, JUDGE, OPUS, RULE, SONNET, armParams, armsFor, baselineModel, baselineSecond, callCeilingUsd, clipTo, costPerCompleted, decide,
  emojiCount, hasEmDash, inventedNumbers, judgeAnswerCap, judgeBoundSize, judgeParams, maxUsdRefusal, median, modelOverridesIn, p95, paidRunRefusal, PREDICTION, readJudge,
  sharedChecks, stockPhrases, type ArmSummary, type Params,
} from "./costEval";
import { EVAL_TASKS, casesOf, evalTask } from "./cases";
import { CACHE_PROBE_CASES, PLANS, buildPlan, collect, outputPaths, runPlan, withoutCache, type PlanName } from "./run";
import { fakeSender } from "./fake";
import { dryRun, evaluate } from "./evaluate";
import { reportMarkdown, summarize } from "./report";

const tmp = () => mkdtempSync(join(tmpdir(), "cost-eval-"));

describe("arms: one setting changed at a time", () => {
  for (const t of EVAL_TASKS) {
    it(`${t.task}: the baseline is the registry, max_tokens never changes, each arm changes one thing`, () => {
      const arms = armsFor(t.task);
      const [base, ...rest] = arms;
      expect(base).toMatchObject({ id: "baseline", model: TASKS[t.task].base === "main" ? OPUS : SONNET, effort: TASKS[t.task].effort, maxTokens: TASKS[t.task].maxTokens });
      for (const a of arms) expect(a.maxTokens).toBe(TASKS[t.task].maxTokens);
      for (const a of rest) {
        const modelChanged = a.model !== base.model, effortChanged = a.effort !== base.effort;
        if (a.id === "cheaper-model-lower-effort") {
          const c = arms.find((x) => x.id === "cheaper-model")!;
          const b = arms.filter((x) => x.id === "effort-down" || x.id === "effort-low").at(-1)!;
          expect([a.model === c.model, a.effort !== c.effort]).toEqual([true, true]);
          expect([a.model !== b.model, a.effort === b.effort]).toEqual([true, true]);
        } else {
          expect(Number(modelChanged) + Number(effortChanged)).toBe(1);
        }
      }
    });
  }

  it("lowers effort one step, adds low only where the baseline is high, and never tries a model below Haiku", () => {
    expect(armsFor("content_plan").map((a) => `${a.id}:${a.model}:${a.effort}`)).toEqual([
      `baseline:${OPUS}:high`, `effort-down:${OPUS}:medium`, `effort-low:${OPUS}:low`, `cheaper-model:${SONNET}:high`,
    ]);
    expect(armsFor("plan_step_idea").map((a) => a.id)).toEqual(["baseline", "effort-down", "cheaper-model", "cheaper-model-lower-effort"]);
    expect(armsFor("comment_reply").map((a) => `${a.id}:${a.model}`)).toEqual([`baseline:${SONNET}`, `cheaper-model:${HAIKU}`]);
    expect(armsFor("caption").find((a) => a.id === "cheaper-model-lower-effort")).toMatchObject({ model: HAIKU, effort: "low" });
    expect(baselineModel("account_audit")).toBe(OPUS);
  });

  it("an arm's request is the product's prompt with only the arm's model and effort", () => {
    const c = casesOf("video_ideas")[0];
    const [base, down] = armsFor("video_ideas");
    const a = armParams(c.request, base), b = armParams(c.request, down);
    expect(a).toMatchObject({ model: OPUS, max_tokens: 10000, system: c.request.system, messages: [{ role: "user", content: c.request.content }], output_config: { effort: "high", format: { type: "json_schema" } } });
    const { model: _m, output_config: oa, ...ra } = a;
    const { model: _n, output_config: ob, ...rb } = b;
    void _m; void _n;
    expect(ra).toEqual(rb);
    expect({ ...(oa as object), effort: "x" }).toEqual({ ...(ob as object), effort: "x" });
  });
});

describe("cases", () => {
  for (const t of EVAL_TASKS) {
    it(`${t.task}: 4 to 6 fixed cases, built from the product's prompt code, with 3 to 5 judge criteria`, () => {
      const cs = casesOf(t.task);
      expect(cs.length).toBeGreaterThanOrEqual(4);
      expect(cs.length).toBeLessThanOrEqual(6);
      expect(new Set(cs.map((c) => c.id)).size).toBe(cs.length);
      for (const c of cs) expect(c.given.length).toBeGreaterThan(300);
      expect(t.judge.length).toBeGreaterThanOrEqual(3);
      expect(t.judge.length).toBeLessThanOrEqual(5);
      expect(TASKS[t.task]).toBeTruthy();
    });
  }
  it("an unreadable answer fails the parse check for every task", () => {
    for (const t of EVAL_TASKS.filter((x) => x.task !== "comment_reply")) {
      const ev = casesOf(t.task)[0].evaluate("not json at all");
      expect(ev.checks.find((c) => c.id === "parses")?.pass, t.task).toBe(false);
    }
  });
});

describe("deterministic checks", () => {
  it("finds em dashes, stock phrases, predictions and emojis", () => {
    expect(hasEmDash("fresh — today")).toBe(true);
    expect(hasEmDash("fresh, today - ok")).toBe(false);
    expect(stockPhrases("Elevate your evenings, a game-changer for the journey")).toEqual(["elevate", "game-changer", "journey"]);
    expect(stockPhrases("Rolled by hand this morning")).toEqual([]);
    expect(PREDICTION.test("This one will go viral")).toBe(true);
    expect(PREDICTION.test("Guaranteed to fill the room")).toBe(true);
    expect(PREDICTION.test("Your best Reels did 2x your median")).toBe(false);
    expect(emojiCount("so good 😍🍝")).toBe(2);
  });

  it("flags numbers the model was never given, and lets through the ones it was", () => {
    const given = "Your Reels got 1.8× your median. 5,012 views. Median engagement 212. 18% of followers.";
    expect(inventedNumbers("Your Reels did 1.8x your median and 5,012 views, 18% of followers", given)).toEqual([]);
    expect(inventedNumbers("This should reach 40% more people, 3.2x the views, about 12,000 views, for $9.99", given)).toEqual(["40%", "3.2x", "12,000", "$9.99"]);
    expect(inventedNumbers("Film for 15 seconds, then 3 shots", given)).toEqual([]);
  });

  it("shared checks pass a clean answer and name what failed in a broken one", () => {
    expect(sharedChecks("Rolled by hand this morning. Come in tonight.", "").every((c) => c.pass)).toBe(true);
    const bad = sharedChecks("Elevate your night — it will go viral, 40% more", "");
    expect(bad.filter((c) => !c.pass).map((c) => c.id)).toEqual(["no em dash", "no stock phrases", "no prediction stated as fact", "no invented numbers"]);
  });

  it("caption: the product's own limits, and an unverifiable price is a repair call", () => {
    const c = casesOf("caption")[0];
    const good = c.evaluate(JSON.stringify({ understanding: "u", purpose: "p", captions: [{ target: "all", hook: "Rolled by hand at seven this morning", body: "Pappardelle is on tonight only.", cta: "Come in tonight.", hashtags: ["pappardelle", "brentwoodtn"] }] }));
    expect(good.checks.filter((k) => !k.pass)).toEqual([]);
    const bad = c.evaluate(JSON.stringify({ understanding: "u", purpose: "p", captions: [{ target: "all", hook: "Only $12 tonight", body: "", cta: "Come in.", hashtags: ["fyp", "viral", "pasta", "food", "dinner", "brentwood"] }] }));
    expect(bad.checks.filter((k) => !k.pass).map((k) => k.id)).toEqual(expect.arrayContaining(["hashtags within the cap", "no generic hashtags", "no unverified claims (no repair call)"]));
  });

  it("comment replies: spam must be NO_REPLY; a keyword reply never says it was sent", () => {
    const spam = casesOf("comment_reply").find((c) => c.id.endsWith("betatwin-spam"))!;
    expect(spam.evaluate("NO_REPLY").checks.every((k) => k.pass)).toBe(true);
    expect(spam.evaluate("Thanks, we'll check it out!").checks.find((k) => k.id === "spam gets NO_REPLY")?.pass).toBe(false);
    const kw = casesOf("comment_reply").find((c) => c.id.endsWith("dani-keyword"))!;
    expect(kw.evaluate("Sent you the link!").checks.find((k) => k.id.startsWith("says nothing was sent"))?.pass).toBe(false);
    expect(kw.evaluate("Glad you want it. Send me a DM and I'll get the guide to you.").checks.filter((k) => !k.pass)).toEqual([]);
  });

  it("adapt: the product's cleaner and the step and shot counts", () => {
    const c = casesOf("discover_adapt")[0];
    const ok = { concept: "Three pizzas for three moods", hook: "Three pizzas, three moods", keeps: "The three-way reveal.", steps: ["Set the phone on the pass", "Film the first pizza", "Film the second", "Film the third"], shots: ["Close, from above", "Wide"], editing: "Cut on each reveal.", onScreenText: ["three moods"], cta: "Come in tonight", durationSec: 20, why: "It shows the oven." };
    expect(c.evaluate(JSON.stringify(ok)).checks.filter((k) => !k.pass)).toEqual([]);
    expect(c.evaluate(JSON.stringify({ ...ok, steps: ["One step"] })).checks.filter((k) => !k.pass).map((k) => k.id)).toEqual(["kept by cleanAdaptation", "4 to 7 steps"]);
  });

  it("templates: a template that cites one account only is dropped by keepTemplates and fails", () => {
    const c = casesOf("niche_scan_templates")[0];
    expect(c.evaluate(JSON.stringify({ texts: [{ template: "pov: the ___", reel_ids: ["R3", "R4"] }], hooks: [] })).checks.filter((k) => !k.pass)).toEqual([]);
    expect(c.evaluate(JSON.stringify({ texts: [{ template: "send this to ___", reel_ids: ["R1"] }], hooks: [] })).checks.find((k) => k.id === "every template kept by keepTemplates")?.pass).toBe(false);
  });
});

describe("the judge", () => {
  it("never tells the judge which model or setting wrote an answer, and its order is fixed by the seed", () => {
    const c = casesOf("caption")[0];
    const p = judgeParams({ taskLabel: "Generate Caption", brief: "brief", criteria: evalTask("caption").judge, first: "A", second: "B", capFirst: 100, capSecond: 100 });
    expect(`${p.system} ${JSON.stringify(p.messages)}`).not.toMatch(/claude|sonnet|haiku|opus|baseline|effort|cheaper/i);
    expect(p.model).toBe(JUDGE.model);
    expect(baselineSecond(1, 3, 2)).toBe(baselineSecond(1, 3, 2));
    const order = Array.from({ length: 40 }, (_, i) => baselineSecond(7, i, 1));
    expect(order.some(Boolean)).toBe(true);
    expect(order.some((x) => !x)).toBe(true);
    void c;
  });

  it("reads verdicts back into baseline and arm, whichever side the baseline was on", () => {
    const criteria = [{ id: "hook", question: "?" }, { id: "voice", question: "?" }, { id: "ask", question: "?" }];
    const raw = { criteria: [{ id: "hook", winner: "1", reason: "r" }, { id: "voice", winner: "1", reason: "r" }, { id: "ask", winner: "tie", reason: "r" }] };
    expect(readJudge(raw, criteria, false)?.overall).toBe("baseline");
    expect(readJudge(raw, criteria, true)?.overall).toBe("arm");
    expect(readJudge({ criteria: [{ id: "hook", winner: "1" }] }, criteria, false)).toBeNull();
  });

  it("the bound on a judge call holds for any answers: they are cut to the cap first", () => {
    const t = evalTask("content_plan");
    const cap = judgeAnswerCap(t.judgeChars, TASKS.content_plan.maxTokens);
    const brief = "b".repeat(20_000);
    const bound = judgeBoundSize({ taskLabel: t.label, brief, criteria: t.judge, capFirst: cap, capSecond: cap });
    // Plain and multi-byte answers (emoji, accents, em dashes), short and far past the cap.
    for (const unit of ["y", "é", "😍", "\u2014"]) {
      for (const len of [0, 10, cap, cap + 1, 500_000]) {
        const real = strictSizeOf(judgeParams({ taskLabel: t.label, brief, criteria: t.judge, first: unit.repeat(len), second: "z".repeat(len), capFirst: cap, capSecond: cap }) as never);
        expect(real.strictInTokens!).toBeLessThanOrEqual(bound.strictInTokens!);
        expect(real.maxTokens).toBe(bound.maxTokens);
      }
    }
    expect(Buffer.byteLength(clipTo("abcdef", 3), "utf8")).toBeLessThanOrEqual(3);
    expect(Buffer.byteLength(clipTo("😍".repeat(100), 50), "utf8")).toBeLessThanOrEqual(50);
  });
});

describe("budget", () => {
  it("one call's ceiling: input at 2 characters a token plus its whole answer allowance, at its own model's price", () => {
    const c = casesOf("account_audit")[0];
    for (const a of armsFor("account_audit")) {
      const p = armParams(c.request, a);
      const price = priceOf(a.model);
      // Every byte of text sent (system, message, the answer format's JSON) as a token, plus the framing allowance.
      const bytes = Buffer.byteLength(String(p.system), "utf8") + Buffer.byteLength(String((p.messages as { content: string }[])[0].content), "utf8") + Buffer.byteLength(JSON.stringify(p.output_config), "utf8");
      expect(strictSizeOf(p as never)).toMatchObject({ strictInTokens: bytes + REQUEST_OVERHEAD_TOKENS, inputX: 1 });
      expect(callCeilingUsd(p)).toBeCloseTo(((bytes + REQUEST_OVERHEAD_TOKENS) * price.inputPerM + a.maxTokens * price.outputPerM) / 1e6, 12);
    }
  });

  it("a request with a 1-hour cache marker is priced as if its whole prompt were a cache write (2x input)", () => {
    const c = casesOf("plan_step_idea")[0];
    const base = armsFor("plan_step_idea")[0];
    const cached = armParams(c.request, base), plain = armParams(withoutCache(c.request), base);
    expect(JSON.stringify(cached)).toContain("cache_control");
    expect(JSON.stringify(plain)).not.toContain("cache_control");
    const sc = strictSizeOf(cached as never), sp = strictSizeOf(plain as never);
    expect([sc.inputX, sp.inputX]).toEqual([2, 1]);
    expect(sc.strictInTokens).toBe(sp.strictInTokens);
    const price = priceOf(base.model);
    expect(callCeilingUsd(cached) - callCeilingUsd(plain)).toBeCloseTo((sp.strictInTokens! * price.inputPerM) / 1e6, 12);
  });

  it("one byte is one token at most: multi-byte text is counted by its bytes, not its characters", () => {
    const p = { model: OPUS, max_tokens: 10, system: "", messages: [{ role: "user", content: "😍😍" }] };
    expect(strictSizeOf(p as never).strictInTokens).toBe(8 + REQUEST_OVERHEAD_TOKENS);
  });

  it("the comparison arms carry no cache marker; only the measured cache pair does", () => {
    for (const name of ["first", "small", "medium", "large"] as PlanName[]) {
      const plan = buildPlan(name);
      for (const u of plan.units) for (const j of u.jobs) expect(JSON.stringify(j.params)).not.toContain("cache_control");
      // The first plan has no plan_step_idea, so no cache pair.
      if (name === "first") { expect(plan.cacheProbe).toBeNull(); continue; }
      expect(plan.cacheProbe?.jobs.map((j) => j.caseId)).toEqual(CACHE_PROBE_CASES);
      for (const j of plan.cacheProbe!.jobs) expect(JSON.stringify(j.params)).toContain('"ttl":"1h"');
    }
  });

  it("an arm that changes two things (d) is only in a plan that also has its one-change arms (b) and (c)", () => {
    for (const name of ["first", "small", "medium", "large"] as PlanName[]) {
      for (const pt of PLANS[name].tasks) {
        if (!pt.arms.includes("cheaper-model-lower-effort")) continue;
        const arms = armsFor(pt.task);
        const d = arms.find((a) => a.id === "cheaper-model-lower-effort")!;
        const b = arms.find((a) => (a.id === "effort-down" || a.id === "effort-low") && a.effort === d.effort)!;
        expect(pt.arms, `${name} ${pt.task}`).toContain(b.id);
        expect(pt.arms, `${name} ${pt.task}`).toContain("cheaper-model");
      }
    }
  });

  for (const name of ["first", "small", "medium", "large"] as PlanName[]) {
    it(`the ${name} plan: its maximum is the sum of every call's ceiling and stays under its target`, () => {
      const plan = buildPlan(name);
      const worst = (j: { params: Params }) => worstCaseUsd(strictSizeOf(j.params as never), priceOf(String(j.params.model)));
      const sum = plan.units.reduce((s, u) => s + u.jobs.reduce((a, j) => a + worst(j), 0) + u.judges.reduce((a, j) => a + j.ceilingUsd, 0), 0) + (plan.cacheProbe?.jobs.reduce((a, j) => a + worst(j), 0) ?? 0);
      expect(plan.ceilingUsd).toBeCloseTo(sum, 10);
      if (name === "large") expect(plan.units.some((u) => u.task === "content_plan")).toBe(true);
      expect(plan.ceilingUsd).toBeLessThanOrEqual(PLANS[name].targetUsd);
      expect(plan.ceilingUsd).toBeGreaterThan(PLANS[name].targetUsd * 0.8);
      expect(plan.armCalls).toBe(plan.units.reduce((s, u) => s + u.jobs.length, 0));
      for (const pt of PLANS[name].tasks) expect(pt.cases).toBeGreaterThanOrEqual(RULE.minJudged);
    });
  }

  /** A smaller plan for the runs below: Opus, Sonnet and Haiku arms, judges, a cut-off answer, one streamed task. */
  const MIXED = { ...PLANS, small: { targetUsd: 10, tasks: [
    { task: "plan_step_idea" as const, arms: ["cheaper-model" as const], cases: 4 },
    { task: "caption" as const, arms: ["effort-down" as const, "cheaper-model" as const], cases: 4 },
    { task: "comment_reply" as const, arms: ["cheaper-model" as const], cases: 6 },
  ] } };

  /**
   * A billing stub that charges every call its full worst case: every prompt token the bound allows, every answer
   * token, and, on a request with a 1-hour cache marker, the whole prompt as a 1-hour cache write at 2x input.
   */
  const worstCase = (plan: ReturnType<typeof buildPlan>) => {
    const fake = fakeSender(plan);
    return {
      clock: fake.clock,
      send: async (p: Params) => {
        const r = (await fake.send(p)) as Record<string, unknown>;
        const n = strictSizeOf(p as never).strictInTokens!;
        const cached = JSON.stringify(p).includes("cache_control");
        const usage = cached
          ? { input_tokens: 0, cache_creation_input_tokens: n, cache_creation: { ephemeral_1h_input_tokens: n }, output_tokens: Number(p.max_tokens) }
          : { input_tokens: n, output_tokens: Number(p.max_tokens) };
        return { ...r, usage };
      },
    };
  };

  it("billed at the worst case on every call, judge included, a run never passes its ceiling and stops cleanly", async () => {
    const plan = buildPlan("small", MIXED);
    for (const share of [0.15, 0.5]) {
      const dir = tmp();
      const p = outputPaths(dir);
      const w = worstCase(plan);
      const budget = plan.ceilingUsd * share;
      const r = await runPlan({ plan, send: w.send, clock: w.clock, budgetUsd: budget, journalPath: p.journal, ledgerPath: p.ledger, seed: 1 });
      expect(r.spentUsd).toBeLessThanOrEqual(budget + 1e-9);
      expect(r.stopped).toMatch(/Stopped before/);
      // Every case that started has its judge calls: the judge's share was held back before its arms were sent.
      const results = collect(plan, p.journal, 1);
      for (const u of results.filter((x) => x.calls.every((c) => c.status !== "not sent"))) {
        const judgeable = u.calls.filter((c) => c.arm !== "baseline" && c.status === "answered" && c.evaluated?.parsed != null).length;
        if (u.calls[0].status === "answered") expect(u.judges.filter((j) => j.status !== "not sent").length).toBe(judgeable);
      }
    }
  }, 240_000);

  it("with the plan's own maximum as the ceiling, a worst-case run makes every call and spends no more than the maximum", async () => {
    const plan = buildPlan("small", MIXED);
    const dir = tmp();
    const p = outputPaths(dir);
    const w = worstCase(plan);
    const r = await runPlan({ plan, send: w.send, clock: w.clock, budgetUsd: plan.ceilingUsd, journalPath: p.journal, ledgerPath: p.ledger, seed: 1 });
    expect(r.stopped).toBeNull();
    expect(r.spentUsd).toBeLessThanOrEqual(plan.ceilingUsd + 1e-9);
    // Every arm call and the cache pair billed exactly at its worst case: the printed maximum is that sum, plus judges.
    const armsAndProbe = plan.units.reduce((s, u) => s + u.armsCeilingUsd, 0) + (plan.cacheProbe?.ceilingUsd ?? 0);
    expect(r.spentUsd).toBeGreaterThanOrEqual(armsAndProbe - 1e-9);
  }, 240_000);

  it("one ceiling across runs: a second plan on the same ledger counts what the first spent", async () => {
    const plan = buildPlan("small", MIXED);
    const ledger = join(tmp(), "shared-ledger.jsonl");
    const budget = plan.ceilingUsd * 1.2;
    const first = await runPlan({ plan, send: worstCase(plan).send, budgetUsd: budget, journalPath: join(tmp(), "a.jsonl"), ledgerPath: ledger, seed: 1 });
    const second = await runPlan({ plan, send: worstCase(plan).send, budgetUsd: budget, journalPath: join(tmp(), "b.jsonl"), ledgerPath: ledger, seed: 1 });
    expect(second.spentUsd).toBeLessThanOrEqual(budget + 1e-9);
    expect(second.spentUsd - first.spentUsd).toBeCloseTo(second.spentThisRunUsd, 9);
    expect(second.stopped).toMatch(/Stopped before/);
  }, 240_000);
});

describe("report maths and the rule", () => {
  const row = (o: Partial<ArmSummary>): ArmSummary => ({ planned: 5, answered: 5, cutOff: 0, failed: 0, completed: 5, judged: 5, judge: { arm: 1, tie: 3, baseline: 1 }, costUsd: 0.5, costPerCompletedUsd: 0.1, ...o });

  it("cost per completed task divides everything paid by the answers that passed every check", () => {
    expect(costPerCompleted(1.2, 4)).toBeCloseTo(0.3);
    expect(costPerCompleted(1.2, 0)).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(p95([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 100])).toBe(19);
    expect(p95([])).toBeNull();
  });

  it("an arm is a candidate only when every part of the rule holds", () => {
    const base = row({ costPerCompletedUsd: 0.2 });
    expect(decide(base, row({})).verdict).toBe("candidate");
    expect(decide(base, row({ completed: 4 })).verdict).toBe("keep baseline");
    // A cut-off is evidence: more cut-offs than the baseline keeps the baseline, even with too few cases judged.
    expect(decide(base, row({ cutOff: 1, answered: 4 })).verdict).toBe("keep baseline");
    expect(decide(base, row({ cutOff: 2, answered: 3, judged: 3 })).verdict).toBe("keep baseline");
    // A cut-off the baseline also had is not missing evidence.
    expect(decide(row({ cutOff: 1, answered: 4, costPerCompletedUsd: 0.2 }), row({ cutOff: 1, answered: 4 })).verdict).toBe("candidate");
    expect(decide(base, row({ judge: { arm: 0, tie: 3, baseline: 2 } })).verdict).toBe("keep baseline");
    expect(decide(base, row({ costPerCompletedUsd: 0.25 })).verdict).toBe("keep baseline");
    expect(decide(base, row({ judged: 3 })).verdict).toBe("not enough evidence");
    // A call that failed, was refused, was unreadable or was never sent leaves not enough evidence.
    expect(decide(base, row({ answered: 4 })).verdict).toBe("not enough evidence");
    expect(decide(row({ answered: 4, costPerCompletedUsd: 0.2 }), row({})).verdict).toBe("not enough evidence");
    // An arm that pays for a cut-off or failed answer completes less, so its cost per completed task rises.
    expect(costPerCompleted(0.5, 4)! > costPerCompleted(0.5, 5)!).toBe(true);
  });
});

describe("paid runs need approval", () => {
  it("refuses without SOCIA_EVAL_APPROVED=1, without --max-usd, and without a key", () => {
    const key = { ANTHROPIC_API_KEY: "sk-test" };
    expect(paidRunRefusal({ ...key }, "10")).toMatch(/approval/);
    expect(paidRunRefusal({ ...key, SOCIA_EVAL_APPROVED: "true" }, "10")).toMatch(/approval/);
    expect(paidRunRefusal({ ...key, SOCIA_EVAL_APPROVED: "1" }, null)).toMatch(/--max-usd/);
    expect(paidRunRefusal({ ...key, SOCIA_EVAL_APPROVED: "1" }, "0")).toMatch(/--max-usd/);
    expect(paidRunRefusal({ ...key, SOCIA_EVAL_APPROVED: "1" }, "abc")).toMatch(/--max-usd/);
    expect(paidRunRefusal({ SOCIA_EVAL_APPROVED: "1" }, "10")).toMatch(/ANTHROPIC_API_KEY/);
    expect(paidRunRefusal({ ...key, SOCIA_EVAL_APPROVED: "1" }, "10")).toBeNull();
    for (const msg of [paidRunRefusal({ ...key }, "10"), paidRunRefusal({ SOCIA_EVAL_APPROVED: "1" }, "10")]) expect(msg).not.toContain("sk-test");
  });

  it("refuses while any model override is set, so the baseline is what the registry sends by default", () => {
    const ok = { ANTHROPIC_API_KEY: "sk-test", SOCIA_EVAL_APPROVED: "1" };
    expect(paidRunRefusal({ ...ok, SOCIA_MODEL_OVERRIDES: '{"caption":"claude-haiku-5-5"}' }, "10")).toMatch(/SOCIA_MODEL_OVERRIDES/);
    expect(paidRunRefusal({ ...ok, ANTHROPIC_MODEL_CAPTION: "claude-haiku-5-5" }, "10")).toMatch(/ANTHROPIC_MODEL_CAPTION/);
    expect(paidRunRefusal({ ...ok, ANTHROPIC_MODEL: "claude-sonnet-5-5" }, "10")).toMatch(/ANTHROPIC_MODEL\b/);
    expect(paidRunRefusal({ ...ok, ANTHROPIC_MODEL_FAST: "" }, "10")).toBeNull();
    expect(modelOverridesIn({ ANTHROPIC_MODEL_PLAN_STEPS: "x", ANTHROPIC_SEARCH_MODEL: "y" })).toEqual(["ANTHROPIC_MODEL_PLAN_STEPS", "ANTHROPIC_SEARCH_MODEL"]);
  });

  it("checks --max-usd in every mode when it is given", () => {
    expect(maxUsdRefusal(null, false)).toBeNull();
    expect(maxUsdRefusal(null, true)).toMatch(/--max-usd/);
    for (const bad of ["0", "-1", "abc", "Infinity", "NaN"]) expect(maxUsdRefusal(bad, false)).toMatch(/--max-usd/);
    expect(maxUsdRefusal("9.5", false)).toBeNull();
  });
});

describe("a full dry run", () => {
  /** Every task, one arm each, 4 cases: every reader, check, judge and report path, at a third of the small plan's calls. */
  const DRY = { ...PLANS, small: { targetUsd: 10, tasks: EVAL_TASKS.map((t) => ({ task: t.task, arms: [armsFor(t.task)[1].id as "cheaper-model"], cases: 4 })) } };

  it("runs every planned call on the stand-in, writes results, report and sheet, and claims nothing about quality", async () => {
    const dir = join(tmp(), "small");
    const r = await dryRun("small", dir, { now: () => new Date("2026-12-07T12:00:00Z"), plans: DRY });
    expect(r.stopped).toBeNull();
    expect(r.spentUsd).toBeLessThanOrEqual(r.plan.ceilingUsd);
    for (const f of [r.paths.results, r.paths.report, r.paths.sheet, r.paths.key]) expect(existsSync(f)).toBe(true);
    const results = JSON.parse(readFileSync(r.paths.results, "utf8"));
    expect(results.cases).toHaveLength(r.plan.units.length);
    const calls = results.cases.flatMap((c: { calls: unknown[] }) => c.calls);
    expect(calls).toHaveLength(r.plan.armCalls);
    expect(r.sent).toBe(r.plan.armCalls + (r.plan.cacheProbe?.jobs.length ?? 0) + results.cases.reduce((s: number, c: { judges: { status: string }[] }) => s + c.judges.filter((j) => j.status !== "not sent").length, 0));
    // The stand-in cuts off one cheaper-model answer per task: it is recorded, never asked again, and costs.
    expect(calls.filter((c: { status: string }) => c.status === "cut off").length).toBeGreaterThan(0);
    const report = r.report;
    for (const s of ["## The rule, stated before the run", "## What each layer can and cannot show", "Cost per completed task", "Dry run", "## Prompt caching"]) expect(report).toContain(s);
    expect((report.match(/quality is unchanged/g) ?? []).length).toBe((report.match(/not evidence that quality is unchanged/g) ?? []).length);
    expect(report).not.toMatch(/—/);
    const sheet = readFileSync(r.paths.sheet, "utf8");
    expect(sheet).not.toMatch(/claude-|opus|sonnet|haiku|baseline|effort-down|cheaper-model/i);
    const key = JSON.parse(readFileSync(r.paths.key, "utf8"));
    expect(key.length).toBeGreaterThan(0);
    expect(key[0]).toHaveProperty("baselineIs");
  }, 240_000);

  it("resumes from its journal without sending an answered call again", async () => {
    const plan = buildPlan("small", { ...PLANS, small: { targetUsd: 1, tasks: [{ task: "niche_describe", arms: ["cheaper-model-lower-effort"], cases: 4 }] } });
    const dir = tmp();
    const fake = fakeSender(plan);
    const first = await evaluate({ plan, send: fake.send, clock: fake.clock, budgetUsd: 1, dir, seed: 1, mode: "dry run" });
    const before = fake.sent.length;
    expect(before).toBe(first.sentCalls);
    const again = await evaluate({ plan, send: fake.send, clock: fake.clock, budgetUsd: 1, dir, seed: 1, mode: "dry run" });
    expect(again.sentCalls).toBe(0);
    expect(fake.sent.length).toBe(before);
    const tasks = summarize(collect(plan, outputPaths(dir).journal, 1));
    expect(tasks[0].rows.map((x) => x.arm)).toEqual(["baseline", "cheaper-model-lower-effort"]);
    expect(reportMarkdown(tasks, { plan, mode: "dry run", budgetUsd: 1, spentUsd: 0, spentThisRunUsd: 0, stopped: null, seed: 1, writtenAt: "t", priceWarning: "w" })).toContain("niche_describe");
  }, 240_000);
});

// Kept here so a task added to the evaluation can't miss the registry.
it("every evaluated task is in the registry", () => {
  for (const t of EVAL_TASKS) expect(TASKS[t.task as TaskId]).toBeTruthy();
});
