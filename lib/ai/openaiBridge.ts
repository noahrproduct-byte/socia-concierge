// The door to OpenAI for the tasks SOCIA_MODEL_OVERRIDES moves there (Noah, 2026-12-21: the hybrid editor of the
// stage 2 benchmark, docs/editor/openai-stage2-2026-12-21.md). It sits under the shared Claude client's fetch
// (lib/anthropic.ts), below the cost guard and the credit watcher, so every caller, the cut-off retry and the
// cost ledger work as they do for Claude:
//
//   a request for a gpt-* model  ->  the same request as OpenAI's Responses API  ->  the answer in Claude's shape
//
// OpenAI is never the only way a video gets made. The same request goes to the Claude model of the same tier
// (lib/ai/openaiModels.ts claudeFallback) when there is no OPENAI_API_KEY, when the request holds something this
// file doesn't translate (tools, documents), and when OpenAI fails, takes too long or sends an answer that can't
// be read. Only the caller's own abort is passed on as it is. After a failure OpenAI is left alone for a while
// (REST_MS), and a request that fell back once is not sent there again, so the SDK's own retries and the next
// steps of the same video don't wait on it a second time.
//
// Money: the cost guard above reserves a gpt-* request at OpenAI's price plus its stand-in's. An OpenAI answer
// that was thrown away is written to the cost ledger at its real usage, and one that timed out or dropped after
// it was sent is written as uncertain, so spend that may have happened is counted.
//
// What is translated: system text, text and pictures in messages (a picture named by address is read here and sent as data), a last assistant message (a prefill), the
// answer limit, the effort, and a JSON schema answer (output_config.format). Server only.
import { createHash, randomUUID } from "node:crypto";
import { claudeMicros } from "@/lib/aiSpend";
import { claudeEstimate, usageUnits } from "@/lib/costLedger/claude";
import { later, reserveFor, settleTicket, uncertainTicket } from "@/lib/costLedger/guard";
import { raiseAdminAlarm } from "@/lib/providerAlarm";
import { claudeFallback, isOpenAiModel, openAiTimeoutMs } from "./openaiModels";
import { effortFor } from "./tasks";

const RESPONSES_URL = "https://api.openai.com/v1/responses";
const MESSAGES = /\/v1\/messages(\?|$)/;
/** How long OpenAI is left alone after it failed, timed out or couldn't be reached; and after it refused the key or the balance. */
export const REST_MS = 60_000;
export const REST_REFUSED_MS = 10 * 60_000;
/** How long a request that fell back is remembered, so a retry of it goes straight to Claude. */
const REMEMBER_MS = 5 * 60_000;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Body = { model?: string; max_tokens?: number; system?: unknown; messages?: any[]; tools?: unknown; tool_choice?: unknown; stream?: boolean; output_config?: { effort?: string; format?: { type?: string; schema?: unknown } } };

const textOf = (c: unknown): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((b: any) => (b?.type === "text" ? b.text : "")).join("\n") : "");

/** Why this request can't be sent to OpenAI as it is, or null when it can. Pure. */
export function untranslatable(body: Body): string | null {
  if (!Array.isArray(body.messages) || !body.messages.length) return "no messages";
  if (!(Number(body.max_tokens) > 0)) return "no answer limit";
  if (Array.isArray(body.tools) ? body.tools.length : body.tools) return "tools";
  if (body.tool_choice) return "tools";
  if (body.output_config?.format && body.output_config.format.type !== "json_schema") return "answer format";
  for (const m of body.messages) {
    if (m?.role !== "user" && m?.role !== "assistant") return "message role";
    if (typeof m.content === "string") continue;
    if (!Array.isArray(m.content)) return "message content";
    for (const b of m.content) {
      if (b?.type === "text" && typeof b.text === "string") continue;
      if (b?.type === "image" && m.role === "user" && ((b.source?.type === "base64" && typeof b.source.data === "string") || (b.source?.type === "url" && typeof b.source.url === "string"))) continue;
      return `${String(b?.type ?? "unknown")} block`;
    }
  }
  return null;
}

/**
 * A JSON schema as OpenAI's strict format wants it: every property required and no others allowed. A property
 * SOCIA left optional may be null instead (dropNulls takes those out of the answer again). Pure.
 */
export function strictSchema(s: unknown, optional = false): unknown {
  if (!s || typeof s !== "object") return s;
  if (Array.isArray(s)) return s.map((x) => strictSchema(x));
  const o = { ...(s as Record<string, unknown>) };
  if (o.type === "object" && o.properties) {
    const req = new Set((o.required as string[] | undefined) ?? []);
    const props = o.properties as Record<string, unknown>;
    o.properties = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, strictSchema(v, !req.has(k))]));
    o.required = Object.keys(props);
    o.additionalProperties = false;
  }
  if (o.items) o.items = strictSchema(o.items);
  for (const k of ["anyOf", "oneOf"]) if (Array.isArray(o[k])) o[k] = (o[k] as unknown[]).map((x) => strictSchema(x));
  if (o.oneOf) { o.anyOf = o.oneOf; delete o.oneOf; }
  if (optional) {
    if (Array.isArray(o.anyOf)) o.anyOf = [...(o.anyOf as unknown[]), { type: "null" }];
    else if (typeof o.type === "string") { o.type = [o.type, "null"]; if (Array.isArray(o.enum)) o.enum = [...(o.enum as unknown[]), null]; }
    else if (Array.isArray(o.type) && !(o.type as string[]).includes("null")) o.type = [...(o.type as string[]), "null"];
  }
  return o;
}

/** OpenAI's strict format sends null for a field SOCIA left optional; SOCIA reads a missing field, so nulls are dropped. Pure. */
export function dropNulls(v: any): any {
  if (Array.isArray(v)) return v.map(dropNulls);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, dropNulls(x)]));
  return v;
}

/** OpenAI's effort for the one SOCIA asked Claude for: it has no step above high. Pure. */
export const openAiEffort = (effort: string | undefined): "low" | "medium" | "high" => (effort === "low" ? "low" : effort === "high" || effort === "xhigh" || effort === "max" ? "high" : "medium");

/** Every picture a request names by its address. Pure. */
export function pictureUrls(body: Body): string[] {
  const urls = (body.messages ?? []).flatMap((m) => (Array.isArray(m.content) ? m.content : [])).flatMap((b: any) => (b?.type === "image" && b.source?.type === "url" ? [String(b.source.url)] : []));
  return [...new Set(urls)];
}

/**
 * The request as OpenAI's Responses API takes it, and the prefill to take off the answer again. `pictures` holds
 * the pictures named by address, already read (address to data URL): they are sent as data, the way the benchmark
 * sent them, so OpenAI never has to reach SOCIA's storage itself. Pure.
 */
export function toResponses(body: Body, model: string, pictures: Record<string, string> = {}): { req: Record<string, any>; prefill: string } {
  const input: any[] = [];
  const msgs = body.messages ?? [];
  let prefill = "";
  msgs.forEach((m, i) => {
    if (m.role === "assistant" && i === msgs.length - 1) { prefill = textOf(m.content); return; }
    const blocks = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    input.push({
      role: m.role,
      content: blocks.map((b: any) => (b.type === "text"
        ? { type: m.role === "assistant" ? "output_text" : "input_text", text: b.text }
        : { type: "input_image", image_url: b.source.type === "url" ? pictures[b.source.url] ?? b.source.url : `data:${b.source.media_type ?? "image/jpeg"};base64,${b.source.data}` })),
    });
  });
  if (prefill) input.push({ role: "user", content: [{ type: "input_text", text: `Begin your answer with exactly: ${prefill}` }] });
  const format = body.output_config?.format;
  return {
    prefill,
    req: {
      model, instructions: textOf(body.system), input, max_output_tokens: body.max_tokens, store: false,
      reasoning: { effort: openAiEffort(body.output_config?.effort) },
      ...(format?.type === "json_schema" ? { text: { format: { type: "json_schema", name: "answer", schema: strictSchema(format.schema), strict: true } } } : {}),
    },
  };
}

export type ClaudeShaped = { id: string; type: "message"; role: "assistant"; model: string; content: [{ type: "text"; text: string }]; stop_reason: "end_turn" | "max_tokens"; stop_sequence: null; usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number } };

/**
 * OpenAI's answer as a Claude message, or the reason it can't be used (the step then goes to Claude). An answer
 * that ran out of room is passed on as "max_tokens", which the shared client asks again with more room, as it
 * does for Claude. input_tokens is the uncached part, the way Claude counts it. Pure apart from the id.
 */
export function fromResponses(j: any, o: { model: string; prefill: string; structured: boolean }): { message: ClaudeShaped } | { unusable: string } {
  if (!j || typeof j !== "object") return { unusable: "no answer" };
  const cut = j.status === "incomplete" && j.incomplete_details?.reason === "max_output_tokens";
  if (j.status !== "completed" && !cut) return { unusable: `status ${String(j.status ?? "unknown")}${j.incomplete_details?.reason ? ` (${j.incomplete_details.reason})` : ""}` };
  const parts = (Array.isArray(j.output) ? j.output : []).filter((x: any) => x?.type === "message").flatMap((x: any) => (Array.isArray(x.content) ? x.content : []));
  if (parts.some((c: any) => c?.type === "refusal")) return { unusable: "refused" };
  let text: string = parts.filter((c: any) => c?.type === "output_text").map((c: any) => c.text ?? "").join("");
  if (o.prefill && text.startsWith(o.prefill)) text = text.slice(o.prefill.length);
  if (!cut && !text.trim()) return { unusable: "empty answer" };
  if (o.structured && !cut) {
    try { text = JSON.stringify(dropNulls(JSON.parse(text))); } catch { return { unusable: "answer is not the JSON asked for" }; }
  } else if (!cut && brokenJson(text)) {
    return { unusable: "answer holds JSON that can't be read" };
  }
  return {
    message: {
      id: `msg_oai_${typeof j.id === "string" && j.id ? j.id : randomUUID()}`, type: "message", role: "assistant", model: o.model,
      content: [{ type: "text", text }], stop_reason: cut ? "max_tokens" : "end_turn", stop_sequence: null,
      usage: claudeUsage(j.usage),
    },
  };
}

/** OpenAI's usage the way Claude counts it: input_tokens is the uncached part. Pure. */
export function claudeUsage(u: any): ClaudeShaped["usage"] {
  const cached = Number(u?.input_tokens_details?.cached_tokens) || 0;
  return { input_tokens: Math.max(0, (Number(u?.input_tokens) || 0) - cached), output_tokens: Number(u?.output_tokens) || 0, cache_read_input_tokens: cached, cache_creation_input_tokens: 0 };
}

/**
 * The editor's steps that ask for JSON in plain text read it the same way (first "{" to last "}", code fences
 * off). An answer that holds a "{" and can't be read that way is no use to them; plain prose is left for the caller. Pure.
 */
export function brokenJson(text: string): boolean {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0) return false;
  if (b <= a) return true;
  try { JSON.parse(t.slice(a, b + 1)); return false; } catch { return true; }
}

/** OpenAI's words about a failure, with anything shaped like a key taken out before it is logged. Pure. */
export function safeReason(status: number, message: unknown): string {
  if (status === 401 || status === 403) return `${status} the key was not accepted`;
  return `${status} ${String(message ?? "").replace(/\b(sk|sess|org|proj)-[\w*.\-…]{4,}/gi, "[removed]").replace(/\s+/g, " ").slice(0, 200)}`.trim();
}

/** The same message as the server-sent events messages.stream() reads. Pure. */
export function asClaudeStream(msg: ClaudeShaped): string {
  const ev = (type: string, data: Record<string, unknown>) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  return ev("message_start", { message: { ...msg, content: [], stop_reason: null, usage: { ...msg.usage, output_tokens: 0 } } })
    + ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })
    + ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: msg.content[0].text } })
    + ev("content_block_stop", { index: 0 })
    + ev("message_delta", { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: msg.usage.output_tokens } })
    + ev("message_stop", {});
}

/** Whether OpenAI's refusal is one only an admin can fix: a key it doesn't accept, or no balance left. Pure. */
export function needsAdmin(status: number, error: { code?: unknown; type?: unknown } | null | undefined): boolean {
  return status === 401 || status === 403 || error?.code === "insufficient_quota" || error?.type === "insufficient_quota";
}

const warned = new Set<string>();
function warnOnce(key: string, line: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(line);
}

// Per server instance: when OpenAI may be asked again, and the requests that already fell back.
const restUntil = new Map<string, number>();
const fellBack = new Map<string, number>();
/** For tests: forget every rest and remembered request. */
export function resetOpenAiBridge(): void { restUntil.clear(); fellBack.clear(); warned.clear(); }
const digest = (body: string) => createHash("sha256").update(body).digest("hex");

/**
 * An OpenAI call that was sent and whose answer isn't used: written to the cost ledger on its own, at its real
 * usage when OpenAI gave one, as uncertain when nobody knows whether it was billed. Never throws, never waits.
 */
function recordUnused(model: string, body: Body, usage: unknown | null): void {
  later(async () => {
    try {
      const est = claudeEstimate({ ...body, model } as Parameters<typeof claudeEstimate>[0], { allowRetry: false, ownPriceOnly: true });
      const paid = usage ? claudeUsage(usage) : null;
      const micros = paid ? claudeMicros(model, paid) : null;
      const ticket = await reserveFor({ provider: "anthropic", feature: "", model, estimateMicros: micros ?? est.micros, estimateBasis: paid ? "openai_answer_unused" : "openai_no_answer", units: { max_tokens: est.maxTokens }, note: "openai" });
      await (paid ? settleTicket(ticket, micros, usageUnits(paid, "unused", model)) : uncertainTicket(ticket));
    } catch (e) {
      console.error(`[openai] an unused ${model} call was not written to the cost ledger: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
    }
  });
}

/**
 * A fetch for the Claude client that answers gpt-* requests from OpenAI and passes everything else on untouched.
 * `inner` is the real fetch; both providers are reached through it.
 */
export function openAiBridge(inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    if ((init?.method ?? "GET").toUpperCase() !== "POST" || !MESSAGES.test(url) || typeof init?.body !== "string") return inner(input, init);
    let body: Body;
    try { body = JSON.parse(init.body) as Body; } catch { return inner(input, init); }
    const model = body?.model;
    if (!body || typeof model !== "string" || !isOpenAiModel(model)) return inner(input, init);

    const stand = claudeFallback(model);
    const now = Date.now();
    const id = digest(init.body);
    const toClaude = (why: string, o: { once?: boolean; restMs?: number } = {}) => {
      const line = `[openai] ${model} not used (${why}); the step runs on ${stand}`;
      if (o.once) warnOnce(`${model}:${why}`, line); else console.warn(line);
      if (o.restMs) restUntil.set(model, Date.now() + o.restMs);
      for (const [k, until] of fellBack) if (until <= now) fellBack.delete(k);
      fellBack.set(id, now + REMEMBER_MS);
      // The effort goes along only when the stand-in takes one.
      const { effort, ...rest } = body.output_config ?? {};
      const output_config = { ...rest, ...(effort ? effortFor(stand, effort as Parameters<typeof effortFor>[1]) : {}) };
      const { output_config: _was, ...plain } = body;
      void _was;
      const sent = { ...plain, model: stand, ...(Object.keys(output_config).length ? { output_config } : {}) };
      return inner(input, { ...init, body: JSON.stringify(sent) });
    };

    const key = process.env.OPENAI_API_KEY;
    if (!key) return toClaude("no OPENAI_API_KEY", { once: true });
    const cant = untranslatable(body);
    if (cant) return toClaude(`can't translate: ${cant}`, { once: true });
    if ((fellBack.get(id) ?? 0) > now) return toClaude("this request already fell back", { once: true });
    if ((restUntil.get(model) ?? 0) > now) return toClaude("left alone after a failure", { once: true });

    const timeoutMs = openAiTimeoutMs(model);
    const limit = AbortSignal.timeout(timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, limit]) : limit;
    let res: Response, req: Record<string, any>, prefill: string;
    let sent = false;
    try {
      // Pictures named by address are read here (a GET each) and sent as data.
      const pictures: Record<string, string> = {};
      await Promise.all(pictureUrls(body).map(async (u) => {
        const r = await inner(u, { signal });
        if (!r.ok) throw new Error(`a picture could not be read (${r.status})`);
        pictures[u] = `data:${r.headers.get("content-type") ?? "image/jpeg"};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
      }));
      ({ req, prefill } = toResponses(body, model, pictures));
      sent = true;
      res = await inner(RESPONSES_URL, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(req), signal,
      });
    } catch (e) {
      // The caller gave up (its own time limit, a closed request): that is theirs to hear, not a reason to start again.
      // Sent and then nothing: OpenAI may have billed what it had written so far.
      if (sent) recordUnused(model, body, null);
      if (init.signal?.aborted) throw e;
      return toClaude(limit.aborted ? `no answer in ${timeoutMs / 1000} s` : `not reached: ${String((e as Error)?.message ?? e).slice(0, 120)}`, { restMs: sent ? REST_MS : undefined });
    }
    const j: any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = safeReason(res.status, j?.error?.message);
      const refused = needsAdmin(res.status, j?.error);
      if (refused) {
        void raiseAdminAlarm({
          fingerprint: `provider-refused:openai:${new Date().toISOString().slice(0, 10)}`, platform: "openai",
          title: "OpenAI is refusing the video editor's requests",
          body: "OpenAI turned a request down because of the API key or the account's balance, so the editing steps that run on OpenAI are running on Claude instead. Videos are still made, at Claude's price. Check the key and the balance in OpenAI's dashboard under Billing.",
          detail: why,
        });
      }
      // A request OpenAI turned down for what is in it (400, 413, 422) says nothing about the next one: no rest.
      const ownFault = res.status === 400 || res.status === 413 || res.status === 422;
      return toClaude(why, { restMs: refused ? REST_REFUSED_MS : ownFault ? undefined : REST_MS });
    }
    const got = fromResponses(j, { model, prefill, structured: Boolean(req.text) });
    if ("unusable" in got) {
      // Answered, so billed: its own line in the cost ledger, beside the stand-in's.
      recordUnused(model, body, j?.usage ?? null);
      return toClaude(got.unusable);
    }
    return body.stream
      ? new Response(asClaudeStream(got.message), { status: 200, headers: { "content-type": "text/event-stream" } })
      : Response.json(got.message);
  };
}
