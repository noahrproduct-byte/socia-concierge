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
// be read. Only the caller's own abort is passed on as it is.
//
// What is translated: system text, text and pictures in messages (a picture named by address is read here and sent as data), a last assistant message (a prefill), the
// answer limit, the effort, and a JSON schema answer (output_config.format). Server only.
import { randomUUID } from "node:crypto";
import { raiseAdminAlarm } from "@/lib/providerAlarm";
import { claudeFallback, isOpenAiModel } from "./openaiModels";

const RESPONSES_URL = "https://api.openai.com/v1/responses";
const MESSAGES = /\/v1\/messages(\?|$)/;
/** How long OpenAI gets before the step is sent to Claude instead. The slowest step of the benchmark took 87 s. */
export const OPENAI_TIMEOUT_MS = 150_000;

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
  }
  const u = j.usage ?? {};
  const cached = Number(u.input_tokens_details?.cached_tokens) || 0;
  return {
    message: {
      id: `msg_oai_${typeof j.id === "string" && j.id ? j.id : randomUUID()}`, type: "message", role: "assistant", model: o.model,
      content: [{ type: "text", text }], stop_reason: cut ? "max_tokens" : "end_turn", stop_sequence: null,
      usage: { input_tokens: Math.max(0, (Number(u.input_tokens) || 0) - cached), output_tokens: Number(u.output_tokens) || 0, cache_read_input_tokens: cached, cache_creation_input_tokens: 0 },
    },
  };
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
    const toClaude = (why: string, once = false) => {
      const line = `[openai] ${model} not used (${why}); the step runs on ${stand}`;
      if (once) warnOnce(`${model}:${why}`, line); else console.warn(line);
      return inner(input, { ...init, body: JSON.stringify({ ...body, model: stand }) });
    };

    const key = process.env.OPENAI_API_KEY;
    if (!key) return toClaude("no OPENAI_API_KEY", true);
    const cant = untranslatable(body);
    if (cant) return toClaude(`can't translate: ${cant}`, true);

    const limit = AbortSignal.timeout(OPENAI_TIMEOUT_MS);
    const signal = init.signal ? AbortSignal.any([init.signal, limit]) : limit;
    let res: Response, req: Record<string, any>, prefill: string;
    try {
      // Pictures named by address are read here (a GET each) and sent as data.
      const pictures: Record<string, string> = {};
      await Promise.all(pictureUrls(body).map(async (u) => {
        const r = await inner(u, { signal });
        if (!r.ok) throw new Error(`a picture could not be read (${r.status})`);
        pictures[u] = `data:${r.headers.get("content-type") ?? "image/jpeg"};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
      }));
      ({ req, prefill } = toResponses(body, model, pictures));
      res = await inner(RESPONSES_URL, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(req), signal,
      });
    } catch (e) {
      // The caller gave up (its own time limit, a closed request): that is theirs to hear, not a reason to start again.
      if (init.signal?.aborted) throw e;
      return toClaude(limit.aborted ? `no answer in ${OPENAI_TIMEOUT_MS / 1000} s` : `not reached: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
    }
    const j: any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = `${res.status} ${String(j?.error?.message ?? "").replace(/\s+/g, " ").slice(0, 200)}`.trim();
      if (needsAdmin(res.status, j?.error)) {
        void raiseAdminAlarm({
          fingerprint: `provider-refused:openai:${new Date().toISOString().slice(0, 10)}`, platform: "openai",
          title: "OpenAI is refusing the video editor's requests",
          body: "OpenAI turned a request down because of the API key or the account's balance, so the editing steps that run on OpenAI are running on Claude instead. Videos are still made, at Claude's price. Check the key and the balance in OpenAI's dashboard under Billing.",
          detail: why,
        });
      }
      return toClaude(why);
    }
    const got = fromResponses(j, { model, prefill, structured: Boolean(req.text) });
    if ("unusable" in got) {
      // This answer may have been billed by OpenAI; its tokens are in the log, not in the cost ledger.
      return toClaude(`${got.unusable}; tokens in ${Number(j?.usage?.input_tokens) || 0}, out ${Number(j?.usage?.output_tokens) || 0}`);
    }
    return body.stream
      ? new Response(asClaudeStream(got.message), { status: 200, headers: { "content-type": "text/event-stream" } })
      : Response.json(got.message);
  };
}
