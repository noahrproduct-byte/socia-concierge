// The spending guard both evaluation runners share (scripts/evals/guarded.ts), with no model and no network.
import { describe, expect, it } from "vitest";
import { ANSWER_TOKENS_LOW, CHARS_PER_TOKEN, DEFAULT_BUDGET_USD, PRICE_SOURCE, SpendGuard, estimate, ledgerTotal, priceOf, sizeOf, worstCaseUsd } from "./spendGuard";

const sonnet = priceOf("claude-sonnet-5-5");

describe("the spending guard", () => {
  it("prices from lib/aiSpend.ts, an unknown model as the dearest, and says where the price comes from", () => {
    expect(sonnet).toMatchObject({ inputPerM: 2, outputPerM: 10, source: PRICE_SOURCE });
    expect(priceOf("claude-opus-5-5")).toMatchObject({ inputPerM: 4, outputPerM: 20 });
    expect(priceOf("some-new-model")).toMatchObject({ inputPerM: 4, outputPerM: 20 });
    expect(DEFAULT_BUDGET_USD).toBe(10);
  });

  it("prices Haiku 5.5 on its usual card, and on its long-prompt card only when the request passes 100,000 tokens", () => {
    const haiku = priceOf("claude-haiku-5-5");
    expect(haiku).toMatchObject({ inputPerM: 0.1, outputPerM: 0.5, long: { inputPerM: 0.5, outputPerM: 2.5, fromTokens: 100_000 } });
    expect(sonnet.long).toBeUndefined();
    // 100,000 characters is 50,000 guard tokens: the usual card.
    expect(worstCaseUsd({ chars: 100_000, maxTokens: 1_000, images: 0 }, haiku)).toBeCloseTo((50_000 * 0.1 + 1_000 * 0.5) / 1e6, 12);
    // 300,000 characters is 150,000 guard tokens: past the line, the long card for the whole request.
    expect(worstCaseUsd({ chars: 300_000, maxTokens: 1_000, images: 0 }, haiku)).toBeCloseTo((150_000 * 0.5 + 1_000 * 2.5) / 1e6, 12);
  });

  it("measures a request as sent: system, text, the answer format; counts images", () => {
    const s = sizeOf({ system: "abcd", max_tokens: 16000, output_config: { format: { type: "json_schema" } }, messages: [{ content: [{ type: "text", text: "12345" }, { type: "image" }, { type: "text", text: "67" }] }] });
    expect(s).toEqual({ chars: 4 + 5 + 2 + JSON.stringify({ format: { type: "json_schema" } }).length, maxTokens: 16000, images: 1 });
  });

  it("estimates low and high the way the Phase 2 report did, and a ceiling with no retry", () => {
    const sizes = [{ chars: 24000, maxTokens: 16000, images: 0 }, { chars: 24000, maxTokens: 16000, images: 0 }];
    const e = estimate(sizes, sonnet);
    expect(e.low).toEqual({ inTokens: 12000, outTokens: 2 * ANSWER_TOKENS_LOW, usd: (12000 * 2 + 12000 * 10) / 1e6 });
    expect(e.high).toEqual({ inTokens: 16000, outTokens: 32000, usd: (16000 * 2 + 32000 * 10) / 1e6 });
    expect(e.ceilingUsd).toBeCloseTo(2 * ((24000 / CHARS_PER_TOKEN.guard) * 2 + 16000 * 10) / 1e6, 10);
    expect(e.ceilingUsd).toBeGreaterThan(e.high.usd);
  });

  it("stops before a call whose worst case would pass the budget, counting what the ledger already holds", () => {
    const size = { chars: 24000, maxTokens: 16000, images: 0 };
    const worst = worstCaseUsd(size, sonnet);
    expect(worst).toBeCloseTo(0.184, 3);
    const g = new SpendGuard(1, sonnet, 1 - worst + 0.0001);
    expect(g.allows([size]).ok).toBe(false);
    expect(g.allows([size]).reason).toMatch(/would pass the budget/);
    expect(new SpendGuard(1, sonnet, 1 - worst - 0.0001).allows([size]).ok).toBe(true);
    // A pair is allowed only when both fit.
    expect(new SpendGuard(1, sonnet, 1 - worst * 1.5).allows([size, size]).ok).toBe(false);
    // A request with no answer limit has no ceiling, so it is never allowed.
    expect(new SpendGuard(10, sonnet).allows([{ ...size, maxTokens: 0 }]).ok).toBe(false);
    expect(() => new SpendGuard(0, sonnet)).toThrow();
  });

  it("counts the actual usage of each answer, and the worst case when none came back", () => {
    const g = new SpendGuard(10, sonnet, 0.5);
    const size = { chars: 24000, maxTokens: 16000, images: 0 };
    expect(g.record("claude-sonnet-5-5", { input_tokens: 6000, output_tokens: 7000 }, size)).toEqual({ usd: (6000 * 2 + 7000 * 10) / 1e6, basis: "usage" });
    expect(g.spentUsd).toBeCloseTo(0.5 + 0.082, 10);
    const none = g.record("claude-sonnet-5-5", null, size);
    expect(none.basis).toBe("worst case (no usage returned)");
    expect(none.usd).toBeCloseTo(worstCaseUsd(size, sonnet), 10);
    expect(g.remainingUsd).toBeCloseTo(10 - 0.582 - none.usd, 10);
    expect(ledgerTotal([{ usd: 0.1 }, { usd: 0.25 }])).toBeCloseTo(0.35, 10);
  });
});
