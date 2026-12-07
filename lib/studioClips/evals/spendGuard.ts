// The spending guard both model evaluation runners use (scripts/evals/creative-properties.ts and
// scripts/evals/knowledge-influence.ts), so the two share one budget. Noah, 2026-12-01: "Establish a spending guard and
// account for retries. Do not automatically retry every failed evaluation. Stop and report before exceeding the
// approved budget. Record actual model usage and cost."
//
// Pure: sizes, prices, the estimate and the guard's arithmetic. The journal, the ledger and resuming are evalRun.ts;
// the network part is the runners' (scripts/evals/guarded.ts). Prices come from lib/aiSpend.ts (claudeMicros, SOCIA's own list-price table), which a
// person must check against the provider's current price page before a run: the table can be out of date.

import { claudeMicros, listPrice } from "@/lib/aiSpend";

export const DEFAULT_BUDGET_USD = 10;

/** Where the per-token price comes from, said with every estimate. */
export const PRICE_SOURCE = "lib/aiSpend.ts TOKEN_PRICES, through listPrice (SOCIA's own list-price table, the one claudeMicros uses)";
export const PRICE_WARNING = "Check the provider's current price page for this model before the run: this table is SOCIA's copy and can be out of date.";

/** Characters per token: 4 is the low estimate for English, 3 the high, 2 what the guard assumes (never too few). */
export const CHARS_PER_TOKEN = { low: 4, high: 3, guard: 2 } as const;

/**
 * Answer tokens per call (thinking is billed as answer tokens). Low: 6,000, because a brief cut "thinks past 6000
 * tokens" (lib/studioClips/analysis.ts opportunityEdl). High and guard: the call's own max_tokens, all it can use.
 */
export const ANSWER_TOKENS_LOW = 6000;

/** Prices per million tokens; `long` is the card a request pays once its prompt passes `fromTokens` (Haiku 5.5). */
export type Price = { model: string; inputPerM: number; outputPerM: number; long?: { inputPerM: number; outputPerM: number; fromTokens: number }; source: string };

/** USD per million tokens in and out for a model, from SOCIA's table (an unknown model is priced as the dearest). */
export function priceOf(model: string): Price {
  const card = listPrice(model);
  return {
    model,
    inputPerM: card.input,
    outputPerM: card.output,
    ...(card.long ? { long: { inputPerM: card.long.input, outputPerM: card.long.output, fromTokens: card.long.fromTokens } } : {}),
    source: PRICE_SOURCE,
  };
}

/** One request's size: every character sent (system, text, the answer format) and the answer tokens it allows. */
/**
 * One request's size. `strictInTokens` and `inputX` are set only by strictSizeOf (the cost evaluation): a proven
 * bound on the prompt's tokens, and the dearest price multiple any of them can be billed at (a cache write).
 */
export type RequestSize = { chars: number; maxTokens: number; images: number; strictInTokens?: number; inputX?: number };

type Params = { system?: unknown; messages?: { content?: unknown }[]; max_tokens?: unknown; output_config?: unknown };

/** The size of a Messages request as it would be sent. Images are counted, not sized (none of these evaluations sends one). */
export function sizeOf(params: Params): RequestSize {
  let chars = typeof params.system === "string" ? params.system.length : JSON.stringify(params.system ?? "").length;
  let images = 0;
  for (const m of params.messages ?? []) {
    const content = m.content;
    if (typeof content === "string") chars += content.length;
    else if (Array.isArray(content)) for (const c of content as { type?: string; text?: string }[]) {
      if (c?.type === "text") chars += (c.text ?? "").length;
      else if (c?.type === "image") images += 1;
    }
  }
  if (params.output_config) chars += JSON.stringify(params.output_config).length;
  return { chars, maxTokens: Number(params.max_tokens) || 0, images };
}

const usd = (inTok: number, outTok: number, p: Price) => (inTok * p.inputPerM + outTok * p.outputPerM) / 1_000_000;

/**
 * The most one request can cost: input at the guard's 2 characters a token, the whole answer allowance. No retry.
 * A model with a long-prompt card is priced on it only when that estimated prompt passes its line.
 */
export const worstCaseUsd = (s: RequestSize, p: Price): number => {
  const inTok = s.strictInTokens ?? Math.ceil(s.chars / CHARS_PER_TOKEN.guard);
  const card = p.long && inTok > p.long.fromTokens ? { ...p, ...p.long } : p;
  return usd(inTok * (s.inputX ?? 1), s.maxTokens, card);
};

/** Tokens added to every request in the strict bound, for the provider's own framing (roles, the answer format's instructions). */
export const REQUEST_OVERHEAD_TOKENS = 1000;
/** Cache prices as multiples of the input price (lib/aiSpend.ts): a 5-minute write, a 1-hour write. */
const CACHE_WRITE_X = { "5m": 1.25, "1h": 2 } as const;

const textBytes = (v: unknown): number => {
  if (typeof v === "string") return Buffer.byteLength(v, "utf8");
  if (Array.isArray(v)) return v.reduce((a: number, b) => a + textBytes(b), 0);
  if (v && typeof v === "object") {
    const o = v as { type?: unknown; text?: unknown; content?: unknown };
    if (typeof o.text === "string") return Buffer.byteLength(o.text, "utf8");
    if (o.content !== undefined) return textBytes(o.content);
  }
  return 0;
};

/**
 * A request's size with a strict bound on its prompt tokens, for a run whose maximum must be a proven ceiling (the
 * cost evaluation, scripts/evals/cost-efficiency.ts). The bound: every token covers at least one byte of UTF-8 text
 * (true of byte-level BPE tokenizers; Anthropic's tokenizer is not published, so this is the assumption the bound
 * rests on), so the prompt is at most the UTF-8 bytes of every text sent (system, messages, the answer format's
 * JSON) plus REQUEST_OVERHEAD_TOKENS. Any cache_control marker prices the whole prompt at that write's multiple (a
 * 1-hour write is 2x input), which no mix of reads, writes and plain input can pass.
 */
export function strictSizeOf(params: Params): RequestSize {
  const base = sizeOf(params);
  const bytes = textBytes(params.system) + (params.messages ?? []).reduce((a, m) => a + textBytes(m.content), 0) + (params.output_config ? Buffer.byteLength(JSON.stringify(params.output_config), "utf8") : 0);
  const json = JSON.stringify([params.system ?? null, params.messages ?? null]);
  const inputX = /"cache_control"/.test(json) ? (/"ttl":"1h"/.test(json) ? CACHE_WRITE_X["1h"] : CACHE_WRITE_X["5m"]) : 1;
  return { ...base, strictInTokens: bytes + REQUEST_OVERHEAD_TOKENS, inputX };
}

export type Estimate = {
  calls: number; chars: number;
  low: { inTokens: number; outTokens: number; usd: number };
  high: { inTokens: number; outTokens: number; usd: number };
  /** Every call at the guard's worst case. With no retry this is the most the run can cost. */
  ceilingUsd: number;
  perCall: { lowUsd: number; highUsd: number; ceilingUsd: number };
};

/** The estimate for a set of requests, the method of the Phase 2 report's section 8. */
export function estimate(sizes: RequestSize[], p: Price): Estimate {
  const chars = sizes.reduce((a, s) => a + s.chars, 0);
  const n = sizes.length;
  const lowIn = Math.round(chars / CHARS_PER_TOKEN.low), highIn = Math.round(chars / CHARS_PER_TOKEN.high);
  const lowOut = n * ANSWER_TOKENS_LOW, highOut = sizes.reduce((a, s) => a + s.maxTokens, 0);
  const low = { inTokens: lowIn, outTokens: lowOut, usd: usd(lowIn, lowOut, p) };
  const high = { inTokens: highIn, outTokens: highOut, usd: usd(highIn, highOut, p) };
  const ceilingUsd = sizes.reduce((a, s) => a + worstCaseUsd(s, p), 0);
  return { calls: n, chars, low, high, ceilingUsd, perCall: { lowUsd: n ? low.usd / n : 0, highUsd: n ? high.usd / n : 0, ceilingUsd: n ? ceilingUsd / n : 0 } };
}

export type Usage = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

/**
 * The budget across runs and runners: what the ledger and the journal already hold plus this run's calls. Before each
 * pair (or single call) the run asks `allows` with the worst case of what it is about to send; after each call,
 * `record` adds the actual cost. Nothing is ever retried by the guard or by the run.
 */
export class SpendGuard {
  private spent: number;
  constructor(readonly budgetUsd: number, readonly price: Price, spentBeforeUsd = 0) {
    if (!(budgetUsd > 0)) throw new Error("The budget must be more than $0.");
    this.spent = Math.max(0, spentBeforeUsd);
  }
  get spentUsd(): number { return this.spent; }
  get remainingUsd(): number { return Math.max(0, this.budgetUsd - this.spent); }

  /**
   * Whether these requests can all be sent without the worst case passing the budget. `prices` (one per request)
   * prices each on its own model, else the guard's price; `reserveUsd` must still be left afterwards (calls a later
   * step makes from these answers).
   */
  allows(sizes: RequestSize[], prices?: Price[], reserveUsd = 0): { ok: boolean; worstUsd: number; reason: string | null } {
    const worstUsd = sizes.reduce((a, s, i) => a + worstCaseUsd(s, prices?.[i] ?? this.price), 0);
    if (sizes.some((s) => !s.maxTokens)) return { ok: false, worstUsd, reason: "A request has no max_tokens, so its cost has no ceiling." };
    if (this.spent + worstUsd + Math.max(0, reserveUsd) > this.budgetUsd) {
      const held = reserveUsd > 0 ? `, with $${reserveUsd.toFixed(4)} held for the calls made from their answers` : "";
      return { ok: false, worstUsd, reason: `Spent $${this.spent.toFixed(4)} of $${this.budgetUsd.toFixed(2)}; the next ${sizes.length === 1 ? "call" : `${sizes.length} calls`} could cost up to $${worstUsd.toFixed(4)}${held}, which would pass the budget.` };
    }
    return { ok: true, worstUsd, reason: null };
  }

  /** The cost of one answered call, from its usage; the worst case when the provider returned none. Added to the total. */
  record(model: string, usage: Usage | null, size: RequestSize): { usd: number; basis: "usage" | "worst case (no usage returned)" } {
    const known = usage && (usage.input_tokens != null || usage.output_tokens != null);
    const cost = known ? claudeMicros(model, usage) / 1_000_000 : worstCaseUsd(size, priceOf(model));
    this.spent += cost;
    return { usd: cost, basis: known ? "usage" : "worst case (no usage returned)" };
  }
}

/** The total of a ledger's entries. */
export const ledgerTotal = (entries: { usd: number }[]): number => entries.reduce((a, e) => a + (Number(e.usd) || 0), 0);
