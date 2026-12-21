// Every Claude call goes through the guard (lib/costLedger/guard.ts) at the two places all of them pass:
//
//   1. the shared client's create wrapper (lib/anthropic.ts): every non-streamed call and createOnce. One
//      reservation per call for the worst case, which for create includes the cut-off retry (a second call
//      with min(32,000, 2.5x) the room and the same prompt), so the retry counts against the same reservation.
//      Settled with both calls' usage (the wrapper already adds them up).
//   2. the client's fetch (guardedFetch, below): every streamed call a caller makes itself (messages.stream,
//      create with stream: true), per HTTP request, settled from the stream's own usage events. A request made
//      inside a wrapper call (the retry's stream, the SDK's own retries) is part of that call's reservation and
//      passes straight through.
//
// The shared client knows the request but not whose it is; the code around a call says that afterwards
// (lib/aiUsage.ts recordAiUsage with the owner and feature), so each reservation is remembered by the
// answer's message id for a while and lib/aiUsage.ts names its owner and feature then (attributeCost). Code
// that knows the owner first can say so with withCostContext, and the account's allowance is then checked at
// the reservation itself.
//
// The estimate is an upper bound: prompt text at one token per two characters (Claude averages three to four),
// 5,000 tokens per image, priced as if all of it were written to the one-hour cache when the request asks for
// caching (2x input), plus max_tokens of output, plus every web search the tools allow. Server only.

import { AsyncLocalStorage } from "node:async_hooks";
import { claudeMicros, hasListPrice, listPrice, CACHE_WRITE_1H_X } from "@/lib/aiSpend";
import { claudeFallback, isOpenAiModel } from "@/lib/ai/openaiModels";
import { cacheWriteSplit, type CostUnits } from "./core";
import { CostRefused, guardMode, isCostRefused, later, releaseTicket, reserveFor, settleTicket, uncertainTicket, classifyFailure, type Ticket } from "./guard";

/** The most output a cut-off retry may ask for (lib/anthropic.ts RETRY_MAX_TOKENS). */
export const RETRY_CEILING_TOKENS = 32_000;
/** Tokens counted per image, above what any image costs on SOCIA's models. */
export const IMAGE_TOKENS = 5_000;
/** Web searches counted when a tool sets no max_uses. */
export const DEFAULT_SEARCHES = 10;
const WEB_SEARCH_MICROS = 10_000;

type Body = { model?: string; max_tokens?: number; system?: unknown; messages?: unknown; tools?: unknown; stream?: boolean } | null | undefined;

/** Characters of text, images, and whether caching was asked for, in a request's prompt. Pure. */
function promptSize(v: unknown, acc = { chars: 0, images: 0, cached: false }): typeof acc {
  if (typeof v === "string") { acc.chars += v.length; return acc; }
  if (Array.isArray(v)) { for (const x of v) promptSize(x, acc); return acc; }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (o.cache_control) acc.cached = true;
    if (o.type === "image") { acc.images += 1; return acc; }
    const src = o.source as { type?: unknown; data?: unknown } | undefined;
    if (o.type === "document" && src?.type === "base64" && typeof src.data === "string") {
      // A PDF: its base64 length over two is far above its real token count (text and page images).
      acc.chars += src.data.length;
      return acc;
    }
    for (const [k, x] of Object.entries(o)) if (k !== "cache_control") promptSize(x, acc);
  }
  return acc;
}

type Card = ReturnType<typeof listPrice>;
/** Both prices added: a step sent to OpenAI can be billed there and, when that answer can't be used, by its stand-in too. */
const both = (a: Card, b: Card): Card => ({ input: a.input + b.input, output: a.output + b.output, ...(b.long ? { long: { input: a.input + b.long.input, output: a.output + b.long.output, fromTokens: b.long.fromTokens } } : {}) });

/** The most one request can cost (see the top of this file), in micro-dollars. Pure. */
export function claudeEstimate(body: Body, opts: { allowRetry: boolean; /** price at the model's own card only (lib/ai/openaiBridge.ts, for the OpenAI part alone) */ ownPriceOnly?: boolean }): { micros: number; maxTokens: number; basis: string } {
  const model = body?.model ?? null;
  const maxTokens = Math.max(0, Number(body?.max_tokens) || 0);
  const size = promptSize([body?.system, body?.messages, body?.tools]);
  const tokensIn = Math.ceil(size.chars / 2) + size.images * IMAGE_TOKENS;
  // A step sent to OpenAI may be paid for there and again at the Claude model that stands in for it: both.
  const card = isOpenAiModel(model) && !opts.ownPriceOnly ? both(listPrice(model), listPrice(claudeFallback(model!))) : listPrice(model);
  const p = card.long && tokensIn > card.long.fromTokens ? card.long : card;
  const inX = size.cached ? CACHE_WRITE_1H_X : 1;
  const tools = Array.isArray(body?.tools) ? (body!.tools as { type?: unknown; max_uses?: unknown }[]) : [];
  const searches = tools.filter((t) => typeof t?.type === "string" && t.type.startsWith("web_search")).reduce((n, t) => n + (Number(t.max_uses) > 0 ? Number(t.max_uses) : DEFAULT_SEARCHES), 0);
  const retry = opts.allowRetry && maxTokens > 0 && maxTokens < RETRY_CEILING_TOKENS ? Math.min(RETRY_CEILING_TOKENS, Math.round(maxTokens * 2.5)) : 0;
  const calls = retry ? 2 : 1;
  const micros = tokensIn * p.input * inX * calls + (maxTokens + retry) * p.output + searches * WEB_SEARCH_MICROS * calls;
  return { micros: Math.ceil(micros), maxTokens, basis: retry ? "prompt_max_tokens_and_retry" : "prompt_max_tokens" };
}

type Usage = Parameters<typeof claudeMicros>[1] & { server_tool_use?: { web_search_requests?: number | null } | null };

/** The ledger units of a response's usage; a model without its own list price is priced at the fallback, an estimate. Pure. */
export function usageUnits(usage: Usage | null | undefined, stop?: string | null, model?: string | null): CostUnits {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const listed = model == null || hasListPrice(model);
  return {
    tokens_in: n(usage?.input_tokens), tokens_out: n(usage?.output_tokens),
    cache_read: n(usage?.cache_read_input_tokens), cache_write: n(usage?.cache_creation_input_tokens),
    ...cacheWriteSplit(usage ?? null), web_searches: n(usage?.server_tool_use?.web_search_requests),
    ...(stop ? { stop_reason: stop } : {}),
    ...(listed ? { price_basis: "list_price" } : { price_basis: "fallback_price", estimated: true }),
  };
}

// ---- Which reservation an answer belongs to ------------------------------------------------------

const REMEMBER_MS = 15 * 60_000;
type Remembered = { key: string | null; ready: Promise<string | null>; at: number };
const byMessage = new Map<string, Remembered>();

function remember(messageId: unknown, t: Ticket | null): void {
  if (typeof messageId !== "string" || !t?.key || t.mode === "off") return;
  const now = Date.now();
  if (byMessage.size > 5000) for (const [k, v] of byMessage) if (now - v.at > REMEMBER_MS || byMessage.size > 4000) byMessage.delete(k);
  byMessage.set(messageId, { key: t.key, ready: t.ready, at: now });
}

/**
 * The guard's reservation for this answer (its key, and its row once known), read once; null when the guard
 * was off for it. lib/aiUsage.ts names that row, or records under its key when the reservation didn't happen.
 */
export function reservationFor(res: unknown): { key: string | null; ready: Promise<string | null> } | null {
  const id = (res as { id?: unknown } | null)?.id;
  if (typeof id !== "string") return null;
  const hit = byMessage.get(id);
  if (!hit) return null;
  byMessage.delete(id);
  return Date.now() - hit.at <= REMEMBER_MS ? { key: hit.key, ready: hit.ready } : null;
}

// ---- 1. The create wrapper ----------------------------------------------------------------------

const inCall = new AsyncLocalStorage<{ ticket: Ticket | null }>();

/**
 * Run one call of the shared client under one reservation: reserved before `fn` sends anything (at most
 * RESERVE_BUDGET_MS of waiting), then settled, released or marked uncertain after the response is returned,
 * never in the caller's path. Throws CostRefused (enforce only) before anything is sent.
 */
export async function guardClaudeCall<T>(params: Body, opts: { allowRetry: boolean; task?: string | null; signal?: AbortSignal | null }, fn: () => Promise<T>): Promise<T> {
  if (guardMode() === "off") return fn();
  const est = claudeEstimate(params, opts);
  const ticket = await reserveFor({
    provider: "anthropic", feature: "", model: params?.model ?? null, estimateMicros: est.micros, estimateBasis: est.basis,
    units: { max_tokens: est.maxTokens, ...(opts.task ? { task: opts.task } : {}) },
  });
  return inCall.run({ ticket }, async () => {
    // Aborted before anything was sent: nothing can have been billed.
    if (opts.signal?.aborted) later(() => releaseTicket(ticket, { stop_reason: "aborted_before_send" }));
    let res: T;
    try {
      res = await fn();
    } catch (e) {
      const rule = opts.signal?.aborted && isAbort(e) && !sentInCall.has(ticket) ? "release" : classifyFailure(e);
      later(() => (rule === "release" ? releaseTicket(ticket) : uncertainTicket(ticket)));
      throw e;
    }
    const r = res as { id?: unknown; model?: string; usage?: Usage; stop_reason?: string } | null;
    remember(r?.id, ticket);
    const model = r?.model ?? params?.model ?? null;
    later(() => settleTicket(ticket, r?.usage ? claudeMicros(model, r.usage) : null, usageUnits(r?.usage, r?.stop_reason, model)));
    return res;
  });
}

/** The calls whose request left SOCIA (the fetch below saw it go out), so an abort after it is uncertain, not released. */
const sentInCall = new WeakSet<Ticket>();
const isAbort = (e: unknown) => /abort/i.test(String((e as { name?: unknown } | null)?.name ?? "")) || /abort/i.test(String((e as Error | null)?.message ?? ""));

// ---- 2. The fetch (streams the callers make themselves) ------------------------------------------

const MESSAGES = /\/v1\/messages(\?|$)/;

/** A minimal SSE reader: the message id, the usage of message_start merged with every message_delta, and the text streamed. */
export function sseUsage(): { push: (text: string) => void; result: () => { id: string | null; model: string | null; usage: Usage | null; stop: string | null; textChars: number } } {
  let buf = "";
  let id: string | null = null; let model: string | null = null; let stop: string | null = null;
  let usage: Record<string, unknown> | null = null;
  let textChars = 0;
  const line = (l: string) => {
    if (!l.startsWith("data:")) return;
    try {
      const ev = JSON.parse(l.slice(5).trim()) as { type?: string; message?: { id?: string; model?: string; usage?: Record<string, unknown> }; usage?: Record<string, unknown>; delta?: { stop_reason?: string; text?: string; partial_json?: string; thinking?: string } };
      if (ev.type === "message_start" && ev.message) {
        id = ev.message.id ?? null; model = ev.message.model ?? null; usage = { ...(ev.message.usage ?? {}) };
      } else if (ev.type === "message_delta") {
        usage = { ...(usage ?? {}), ...Object.fromEntries(Object.entries(ev.usage ?? {}).filter(([, v]) => v != null)) };
        if (ev.delta?.stop_reason) stop = ev.delta.stop_reason;
      } else if (ev.type === "content_block_delta" && ev.delta) {
        textChars += (ev.delta.text ?? ev.delta.partial_json ?? ev.delta.thinking ?? "").length;
      }
    } catch { /* not JSON: not a usage event */ }
  };
  return {
    push(text) {
      buf += text;
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) { line(buf.slice(0, i).replace(/\r$/, "")); buf = buf.slice(i + 1); }
    },
    result: () => ({ id, model, usage: usage as Usage | null, stop, textChars }),
  };
}

/**
 * What a stream that stopped early cost, from what it sent: its usage so far, with the output counted as at
 * least the text streamed (one token per three characters, an estimate). Null when nothing at all arrived. Pure.
 */
export function partialUsage(r: ReturnType<ReturnType<typeof sseUsage>["result"]>): Usage | null {
  if (!r.usage && !r.textChars) return null;
  const out = Math.max(Number(r.usage?.output_tokens) || 0, Math.ceil(r.textChars / 3));
  return { ...(r.usage ?? {}), output_tokens: out };
}

/** A response that says the guard refused the request: a 400, which the SDK does not retry. */
function refusedResponse(e: CostRefused): Response {
  return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: e.message } }), {
    status: 400, headers: { "content-type": "application/json", "x-socia-cost-refused": e.reason },
  });
}

/**
 * The client's fetch with the guard in front of every streamed request made outside a wrapper call. Never
 * changes a request or an answer (the body is passed through byte for byte); in shadow it never refuses.
 */
export function guardedFetch(inner: typeof fetch): typeof fetch {
  return async (input, init) => {
    const call = inCall.getStore();
    if (call) {
      // Part of a wrapper call's reservation: note that the request went out, and pass it through.
      if (call.ticket) sentInCall.add(call.ticket);
      return inner(input, init);
    }
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    if (guardMode() === "off" || (init?.method ?? "GET").toUpperCase() !== "POST" || !MESSAGES.test(url) || typeof init?.body !== "string") {
      return inner(input, init);
    }
    let body: Body = null;
    try { body = JSON.parse(init.body) as Body; } catch { return inner(input, init); }
    const est = claudeEstimate(body, { allowRetry: false });
    let ticket: Ticket | null;
    try {
      ticket = await reserveFor({ provider: "anthropic", feature: "", model: body?.model ?? null, estimateMicros: est.micros, estimateBasis: est.basis, units: { max_tokens: est.maxTokens } });
    } catch (e) {
      if (isCostRefused(e)) return refusedResponse(e as CostRefused);
      throw e;
    }
    const model = body?.model ?? null;
    const abortedBefore = Boolean(init?.signal?.aborted);
    let res: Response;
    try {
      res = await inner(input, init);
    } catch (e) {
      // Aborted before it was sent: nothing billed. Any other failure, or an abort mid-flight: unknown.
      later(() => (abortedBefore ? releaseTicket(ticket, { stop_reason: "aborted_before_send" }) : uncertainTicket(ticket)));
      throw e;
    }
    if (!res.ok) {
      const rule = classifyFailure({ status: res.status });
      later(() => (rule === "release" ? releaseTicket(ticket) : uncertainTicket(ticket)));
      return res;
    }
    if (!ticket?.key) return res;
    if (!/text\/event-stream/.test(res.headers.get("content-type") ?? "") || !res.body) {
      // Not a stream after all: the JSON answer's usage.
      res.clone().json().then((j: { id?: string; model?: string; usage?: Usage; stop_reason?: string }) => {
        remember(j?.id, ticket);
        const m = j?.model ?? model;
        later(() => settleTicket(ticket, j?.usage ? claudeMicros(m, j.usage) : null, usageUnits(j?.usage, j?.stop_reason, m)));
      }, () => later(() => uncertainTicket(ticket)));
      return res;
    }
    const reader = res.body.getReader();
    const sse = sseUsage();
    const decoder = new TextDecoder();
    let seen = false;
    let finished = false;
    const finish = (complete: boolean) => {
      if (finished) return;
      finished = true;
      const r = sse.result();
      const m = r.model ?? model;
      if (complete && r.usage) {
        later(() => settleTicket(ticket, claudeMicros(m, r.usage), usageUnits(r.usage, r.stop, m)));
        return;
      }
      // Stopped early: settled at what was received (an estimate), or uncertain when nothing came back.
      const part = partialUsage(r);
      if (part) later(() => settleTicket(ticket, claudeMicros(m, part), { ...usageUnits(part, r.stop ?? "stopped_early", m), estimated: true, price_basis: "partial_stream" }));
      else later(() => uncertainTicket(ticket));
    };
    const stream = new ReadableStream<Uint8Array>({
      async pull(ctl) {
        try {
          const { done, value } = await reader.read();
          if (done) { finish(true); ctl.close(); return; }
          sse.push(decoder.decode(value, { stream: true }));
          if (!seen) { const r = sse.result(); if (r.id) { remember(r.id, ticket); seen = true; } }
          ctl.enqueue(value);
        } catch (e) {
          finish(false);
          ctl.error(e);
        }
      },
      cancel(reason) {
        // The caller stopped reading (an abort): the upstream is closed, and what was received is what is known.
        finish(false);
        return reader.cancel(reason);
      },
    });
    return new Response(stream, { status: res.status, statusText: res.statusText, headers: res.headers });
  };
}
