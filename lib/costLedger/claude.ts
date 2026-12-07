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
import { claudeMicros, listPrice, CACHE_WRITE_1H_X } from "@/lib/aiSpend";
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

/** The most one request can cost (see the top of this file), in micro-dollars. Pure. */
export function claudeEstimate(body: Body, opts: { allowRetry: boolean }): { micros: number; maxTokens: number; basis: string } {
  const model = body?.model ?? null;
  const maxTokens = Math.max(0, Number(body?.max_tokens) || 0);
  const size = promptSize([body?.system, body?.messages, body?.tools]);
  const tokensIn = Math.ceil(size.chars / 2) + size.images * IMAGE_TOKENS;
  const card = listPrice(model);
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

/** The ledger units of a response's usage. Pure. */
export function usageUnits(usage: Usage | null | undefined, stop?: string | null): CostUnits {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  return {
    tokens_in: n(usage?.input_tokens), tokens_out: n(usage?.output_tokens),
    cache_read: n(usage?.cache_read_input_tokens), cache_write: n(usage?.cache_creation_input_tokens),
    ...cacheWriteSplit(usage ?? null), web_searches: n(usage?.server_tool_use?.web_search_requests),
    ...(stop ? { stop_reason: stop } : {}), price_basis: "list_price",
  };
}

// ---- Which reservation an answer belongs to ------------------------------------------------------

const REMEMBER_MS = 15 * 60_000;
const byMessage = new Map<string, { id: string; at: number }>();

function remember(messageId: unknown, t: Ticket | null): void {
  if (typeof messageId !== "string" || !t?.id) return;
  const now = Date.now();
  if (byMessage.size > 5000) for (const [k, v] of byMessage) if (now - v.at > REMEMBER_MS || byMessage.size > 4000) byMessage.delete(k);
  byMessage.set(messageId, { id: t.id, at: now });
}

/** The ledger row reserved for this answer, if the guard reserved one (read once: the entry is forgotten). */
export function reservationFor(res: unknown): string | null {
  const id = (res as { id?: unknown } | null)?.id;
  if (typeof id !== "string") return null;
  const hit = byMessage.get(id);
  if (!hit) return null;
  byMessage.delete(id);
  return Date.now() - hit.at <= REMEMBER_MS ? hit.id : null;
}

// ---- 1. The create wrapper ----------------------------------------------------------------------

const inCall = new AsyncLocalStorage<{ ticket: Ticket | null }>();

/**
 * Run one call of the shared client under one reservation: reserved before `fn` sends anything, settled
 * with the answer's usage afterwards, released or marked uncertain when it fails. Throws CostRefused (enforce
 * only) before anything is sent.
 */
export async function guardClaudeCall<T>(params: Body, opts: { allowRetry: boolean; task?: string | null }, fn: () => Promise<T>): Promise<T> {
  if (guardMode() === "off") return fn();
  const est = claudeEstimate(params, opts);
  const ticket = await reserveFor({
    provider: "anthropic", feature: "", model: params?.model ?? null, estimateMicros: est.micros, estimateBasis: est.basis,
    units: { max_tokens: est.maxTokens, ...(opts.task ? { task: opts.task } : {}) },
  });
  return inCall.run({ ticket }, async () => {
    let res: T;
    try {
      res = await fn();
    } catch (e) {
      const rule = classifyFailure(e);
      later(() => (rule === "release" ? releaseTicket(ticket) : uncertainTicket(ticket)));
      throw e;
    }
    const r = res as { id?: unknown; model?: string; usage?: Usage; stop_reason?: string } | null;
    remember(r?.id, ticket);
    later(() => settleTicket(ticket, r?.usage ? claudeMicros(r.model ?? params?.model, r.usage) : null, usageUnits(r?.usage, r?.stop_reason)));
    return res;
  });
}

// ---- 2. The fetch (streams the callers make themselves) ------------------------------------------

const MESSAGES = /\/v1\/messages(\?|$)/;

/** A minimal SSE reader: the message id, and the usage of message_start merged with every message_delta. */
export function sseUsage(): { push: (text: string) => void; result: () => { id: string | null; model: string | null; usage: Usage | null; stop: string | null } } {
  let buf = "";
  let id: string | null = null; let model: string | null = null; let stop: string | null = null;
  let usage: Record<string, unknown> | null = null;
  const line = (l: string) => {
    if (!l.startsWith("data:")) return;
    try {
      const ev = JSON.parse(l.slice(5).trim()) as { type?: string; message?: { id?: string; model?: string; usage?: Record<string, unknown> }; usage?: Record<string, unknown>; delta?: { stop_reason?: string } };
      if (ev.type === "message_start" && ev.message) {
        id = ev.message.id ?? null; model = ev.message.model ?? null; usage = { ...(ev.message.usage ?? {}) };
      } else if (ev.type === "message_delta") {
        usage = { ...(usage ?? {}), ...Object.fromEntries(Object.entries(ev.usage ?? {}).filter(([, v]) => v != null)) };
        if (ev.delta?.stop_reason) stop = ev.delta.stop_reason;
      }
    } catch { /* not JSON: not a usage event */ }
  };
  return {
    push(text) {
      buf += text;
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) { line(buf.slice(0, i).replace(/\r$/, "")); buf = buf.slice(i + 1); }
    },
    result: () => ({ id, model, usage: usage as Usage | null, stop }),
  };
}

/** A response that says the guard refused the request: a 400, which the SDK does not retry. */
function refusedResponse(e: CostRefused): Response {
  return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: e.message } }), {
    status: 400, headers: { "content-type": "application/json", "x-socia-cost-refused": e.reason },
  });
}

/**
 * The client's fetch with the guard in front of every streamed request made outside a wrapper call. Never
 * changes a request or an answer; in shadow it never refuses.
 */
export function guardedFetch(inner: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    if (inCall.getStore() || guardMode() === "off" || (init?.method ?? "GET").toUpperCase() !== "POST" || !MESSAGES.test(url) || typeof init?.body !== "string") {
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
    let res: Response;
    try {
      res = await inner(input, init);
    } catch (e) {
      later(() => uncertainTicket(ticket));
      throw e;
    }
    if (!res.ok) {
      const rule = classifyFailure({ status: res.status });
      later(() => (rule === "release" ? releaseTicket(ticket) : uncertainTicket(ticket)));
      return res;
    }
    if (!ticket?.id) return res;
    const model = body?.model ?? null;
    if (!/text\/event-stream/.test(res.headers.get("content-type") ?? "") || !res.body) {
      // Not a stream after all: the JSON answer's usage.
      res.clone().json().then((j: { id?: string; model?: string; usage?: Usage; stop_reason?: string }) => {
        remember(j?.id, ticket);
        later(() => settleTicket(ticket, j?.usage ? claudeMicros(j.model ?? model, j.usage) : null, usageUnits(j?.usage, j?.stop_reason)));
      }, () => later(() => uncertainTicket(ticket)));
      return res;
    }
    const reader = res.body.getReader();
    const sse = sseUsage();
    const decoder = new TextDecoder();
    let seen = false;
    const finish = (ok: boolean) => {
      const r = sse.result();
      if (ok && r.usage) later(() => settleTicket(ticket, claudeMicros(r.model ?? model, r.usage), usageUnits(r.usage, r.stop)));
      else later(() => uncertainTicket(ticket, { ...usageUnits(r.usage, r.stop) }));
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
        // The caller stopped reading (an abort): what was generated is billed, and how much is unknown.
        finish(false);
        return reader.cancel(reason);
      },
    });
    return new Response(stream, { status: res.status, statusText: res.statusText, headers: res.headers });
  };
}
