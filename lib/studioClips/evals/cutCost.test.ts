// Calls, tokens and time on a cut's decision record, and the report over many cuts (cutCost.ts). No model call.
import { describe, expect, it } from "vitest";
import { markCall } from "@/lib/ai/callMeta";
import { claudeMicros } from "@/lib/aiSpend";
import { usageProps } from "@/lib/aiUsage";
import { decisionRecordFrom } from "@/lib/creativeDecision/record";
import { cutDecisionSchema } from "@/lib/creativeDecision/types";
import { costReportText, cutCostReport, decisionCostFrom, pricedPart, readCall, type UsageCall } from "./cutCost";

const res = (model: string, usage: Record<string, number> | null, meta?: { ms?: number; retried?: boolean }) =>
  markCall({ model, stop_reason: "end_turn", content: [], ...(usage ? { usage } : {}) }, meta ?? {});
const edl = (u: Record<string, number> | null, meta?: { ms?: number; retried?: boolean }): UsageCall => ({ feature: "clip_edl", res: res("claude-sonnet-5-5", u, meta), meta: { task: "studio_edl" } });

describe("the cost on one cut's record", () => {
  it("counts calls, every prompt token (cache included), answer tokens and the model's time", () => {
    const calls = [
      edl({ input_tokens: 6000, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500, output_tokens: 4000 }, { ms: 21_000 }),
      { feature: "studio_instruct", res: res("claude-haiku-5-5", { input_tokens: 800, output_tokens: 120 }, { ms: 900 }), meta: { task: "studio_instruct" } } as UsageCall,
    ];
    const cost = decisionCostFrom(calls);
    expect(cost).toEqual({ modelCalls: 2, tokensIn: 8300, tokensOut: 4120, ms: 21_900 });
    // It fits the record and goes in through decisionRecordFrom's own argument.
    expect(cutDecisionSchema.parse(decisionRecordFrom({ cost })).cost).toEqual(cost);
  });

  it("reads what recordAiUsage is given, the same way usageProps does", () => {
    const c = edl({ input_tokens: 10, output_tokens: 20 }, { ms: 1234.4, retried: true });
    const props = usageProps(c.feature, c.res, c.meta)!;
    const r = readCall(c);
    expect([r.task, r.model, r.tokensOut, r.ms]).toEqual([props.task, props.model, props.output_tokens, props.duration_ms]);
    // The client asked again after a max_tokens stop: two provider calls, one usage that is their sum.
    expect(r.calls).toBe(2);
    expect(props.retried).toBe(true);
    // A duration the call site measured (a streamed call) wins over the client's, as in usageProps.
    expect(readCall({ ...c, meta: { task: "studio_edl", ms: 50 } }).ms).toBe(50);
  });

  it("leaves out what was not measured on every call: a partial total is never the cut's", () => {
    const noUsage = edl(null, { ms: 3000 });
    const noTime = edl({ input_tokens: 100, output_tokens: 10 });
    expect(decisionCostFrom([edl({ input_tokens: 100, output_tokens: 10 }, { ms: 10 }), noUsage])).toEqual({ modelCalls: 2, ms: 3010 });
    expect(decisionCostFrom([noTime])).toEqual({ modelCalls: 1, tokensIn: 100, tokensOut: 10 });
    // No call at all (the whole video kept): measured, nothing spent.
    expect(decisionCostFrom([])).toEqual({ modelCalls: 0, tokensIn: 0, tokensOut: 0, ms: 0 });
    // Nonsense numbers are not counted as numbers.
    expect(decisionCostFrom([edl({ input_tokens: -5, output_tokens: Number.NaN }, { ms: 1 })])).toEqual({ modelCalls: 1, ms: 1 });
  });
});

describe("the report over many cuts", () => {
  const cutA = [edl({ input_tokens: 20_000, output_tokens: 6000 }, { ms: 30_000 })];
  const cutB = [edl({ input_tokens: 22_000, output_tokens: 9000 }, { ms: 40_000, retried: true }), { feature: "studio_visuals", res: res("claude-sonnet-5-5", { input_tokens: 2000, output_tokens: 500 }, { ms: 4000 }), meta: { task: "studio_visuals" } } as UsageCall];
  const rec = (calls: UsageCall[] | null) => decisionRecordFrom(calls ? { cost: decisionCostFrom(calls) } : {});

  it("gives calls, tokens, time and estimated dollars a cut, by task, from the app's own price table", () => {
    const r = cutCostReport([{ id: "a", decision: rec(cutA), calls: cutA }, { id: "b", decision: rec(cutB), calls: cutB }]);
    expect(r.cuts).toBe(2);
    expect(r.perCut.modelCalls).toEqual({ n: 2, mean: 2, median: 2, max: 3 });
    expect(r.perCut.ms).toEqual({ n: 2, mean: 37_000, median: 37_000, max: 44_000 });
    const usdA = claudeMicros("claude-sonnet-5-5", { input_tokens: 20_000, output_tokens: 6000 }) / 1e6;
    expect(usdA).toBeCloseTo(0.1, 6);
    expect(r.perCut.usd!.max).toBeGreaterThan(usdA);
    const edlRow = r.byTask.find((t) => t.task === "studio_edl")!;
    expect(edlRow).toMatchObject({ calls: 3, cuts: 2, tokensIn: 42_000, tokensOut: 15_000, ms: 70_000, models: ["claude-sonnet-5-5"] });
    expect(r.byTask.map((t) => t.task)).toEqual(["studio_edl", "studio_visuals"]);
    expect(r.mismatches).toEqual([]);
    const text = costReportText(r);
    expect(text).toContain("studio_edl (claude-sonnet-5-5): 3 calls over 2 cuts");
    expect(text).toContain("(2 of 2 cuts measured)");
    expect(text).toContain("An estimate, not a bill.");
  });

  it("counts a cut without a record, or a record without cost, as not measured, never as zero", () => {
    const r = cutCostReport([{ id: "old", decision: null }, { id: "unmeasured", decision: rec(null) }, { id: "a", decision: rec(cutA), calls: cutA }]);
    expect(r.noRecord).toEqual(["old"]);
    expect(r.measured).toEqual({ modelCalls: 1, tokensIn: 1, tokensOut: 1, ms: 1, usd: 1 });
    expect(r.perCut.modelCalls).toEqual({ n: 1, mean: 1, median: 1, max: 1 });
    expect(costReportText(r)).toContain("(1 of 3 cuts measured)");
    expect(costReportText(cutCostReport([]))).toContain("Model calls: not measured on any cut");
  });

  it("prices a call only when its input and output tokens are both given: never in part, never as $0", () => {
    const outputOnly = edl({ output_tokens: 16_000 }, { ms: 1 });
    const empty = edl({}, { ms: 1 });
    expect(readCall(outputOnly)).toMatchObject({ tokensIn: null, tokensOut: 16_000, micros: null });
    expect(readCall(empty)).toMatchObject({ tokensIn: null, tokensOut: null, micros: null });
    for (const calls of [[outputOnly], [empty]]) {
      const r = cutCostReport([{ id: "a", decision: rec(calls), calls }]);
      expect(r.perCut.usd).toBeNull();
      expect(r.byTask[0]).toMatchObject({ usd: null, read: 1, priced: 0, pricedUsd: 0 });
      expect(r.pricing).toEqual({ read: 1, priced: 0, pricedUsd: 0 });
      const text = costReportText(r);
      expect(text).toContain("Estimated cost not known: 1 of 1 calls could not be priced");
      expect(text).toContain("No call could be priced.");
      expect(text).not.toMatch(/\$0\.0000/);
    }
  });

  it("a mixed set: the priced part is said as the priced part, and no total or figure a cut is given", () => {
    const priced = cutA;
    const unpriced = [edl({ output_tokens: 16_000 }, { ms: 1 })];
    const r = cutCostReport([{ id: "a", decision: rec(priced), calls: priced }, { id: "b", decision: rec(unpriced), calls: unpriced }]);
    const usdA = claudeMicros("claude-sonnet-5-5", { input_tokens: 20_000, output_tokens: 6000 }) / 1e6;
    expect(r.pricing).toEqual({ read: 2, priced: 1, pricedUsd: usdA });
    expect(r.byTask[0]).toMatchObject({ task: "studio_edl", usd: null, read: 2, priced: 1 });
    // Only cut a is priced; the cut that could not be is not counted as $0.
    expect(r.perCut.usd).toEqual({ n: 1, mean: usdA, median: usdA, max: usdA });
    const text = costReportText(r);
    expect(text).toContain("for the 1 of 2 calls that could be priced");
    expect(text).toContain("1 of 2 calls could not be priced");
    expect(text).not.toContain("in all");
    expect(text).toContain("(1 of 2 cuts measured)");
  });

  it("no call read: no dollar figure, not $0", () => {
    expect(pricedPart({ read: 0, priced: 0, pricedUsd: 0 })).toBe("No call was read, so there is no cost figure.");
    const r = cutCostReport([{ id: "a", decision: rec([]), calls: [] }]);
    expect(r.pricing).toEqual({ read: 0, priced: 0, pricedUsd: 0 });
    expect(r.perCut.usd).toBeNull();
    expect(r.measured.usd).toBe(0);
    const text = costReportText(r);
    expect(text).toContain("Estimated cost: not measured on any cut");
    expect(text).not.toMatch(/\$0\.0000/);
  });

  it("says where a record's cost disagrees with the calls kept beside it", () => {
    const r = cutCostReport([{ id: "a", decision: rec(cutB), calls: cutA }]);
    expect(r.mismatches).toEqual(expect.arrayContaining(["a: modelCalls is 3 on the record and 1 from its calls"]));
    expect(costReportText(r)).toContain("The record's cost disagrees with its calls:");
  });
});
