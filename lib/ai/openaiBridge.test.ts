// The door to OpenAI (lib/ai/openaiBridge.ts): what is translated, what comes back in Claude's shape, and that the
// Claude model of the same tier answers whenever OpenAI can't. No request leaves this file: fetch is a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/providerAlarm", () => ({ raiseAdminAlarm: vi.fn(() => Promise.resolve()) }));
// The cost ledger's writes, stood in for: what would be reserved, settled or left uncertain is read from the calls.
vi.mock("@/lib/costLedger/guard", async (orig) => ({
  ...(await orig<typeof import("@/lib/costLedger/guard")>()),
  later: (fn: () => Promise<unknown>) => { void fn(); },
  reserveFor: vi.fn(async (spec: { provider: string }) => ({ id: "t1", key: "k1", mode: "enforce", wouldRefuse: null, provider: spec.provider, ready: Promise.resolve("t1") })),
  settleTicket: vi.fn(async () => null),
  uncertainTicket: vi.fn(async () => null),
}));

import { raiseAdminAlarm } from "@/lib/providerAlarm";
import { asClaudeStream, brokenJson, dropNulls, fromResponses, needsAdmin, openAiBridge, openAiEffort, pictureUrls, resetOpenAiBridge, safeReason, strictSchema, toResponses, untranslatable } from "./openaiBridge";
import { claudeFallback, isOpenAiModel, openAiTimeoutMs } from "./openaiModels";
import { reserveFor, settleTicket, uncertainTicket } from "@/lib/costLedger/guard";
import { effortFor, fastModel, isTask, mainModel, OPENAI_TASKS, taskModel } from "./tasks";
import { claudeMicros, hasListPrice, listPrice } from "@/lib/aiSpend";
import { claudeEstimate } from "@/lib/costLedger/claude";

const SOL = "gpt-6.2-sol", TERRA = "gpt-6.1-terra";
const MESSAGES = "https://api.anthropic.com/v1/messages";
const ask = (extra: Record<string, unknown> = {}) => ({ model: SOL, max_tokens: 800, system: [{ type: "text", text: "You edit videos.", cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: "Plan the cut." }], output_config: { effort: "high" }, ...extra });
const done = (text: string, extra: Record<string, unknown> = {}) => ({ id: "resp_1", status: "completed", output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 1000, output_tokens: 200, input_tokens_details: { cached_tokens: 400 } }, ...extra });

type Call = { url: string; init?: RequestInit };
function door(answer: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const inner = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => { const c = { url: String(input), init }; calls.push(c); return answer(c); }) as unknown as typeof fetch;
  const send = (body: unknown, init: RequestInit = {}) => openAiBridge(inner)(MESSAGES, { method: "POST", headers: { "x-api-key": "claude-key" }, body: JSON.stringify(body), ...init });
  return { calls, send };
}
const claudeAnswer = () => Response.json({ id: "msg_1", type: "message", model: "claude-opus-5-5", content: [{ type: "text", text: "from Claude" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });

const tick = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => { resetOpenAiBridge(); vi.stubEnv("OPENAI_API_KEY", "test-key"); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); for (const f of [raiseAdminAlarm, reserveFor, settleTicket, uncertainTicket]) vi.mocked(f).mockClear(); });

describe("which models are OpenAI's and who stands in for them", () => {
  it("gpt models are OpenAI's; Claude's and none are not", () => {
    expect([SOL, TERRA, "GPT-6.3-astra"].every(isOpenAiModel)).toBe(true);
    expect([null, undefined, "", "claude-opus-5-5"].some(isOpenAiModel)).toBe(false);
  });
  it("the Claude model of the same tier stands in", () => {
    expect(claudeFallback(SOL)).toBe("claude-opus-5-5");
    expect(claudeFallback("gpt-6.3-astra")).toBe("claude-opus-5-5");
    expect(claudeFallback(TERRA)).toBe("claude-sonnet-5-5");
    expect(claudeFallback("gpt-6-luna")).toBe("claude-haiku-5-5");
    vi.stubEnv("ANTHROPIC_MODEL_FAST", "claude-haiku-5-5");
    expect(claudeFallback(TERRA)).toBe("claude-haiku-5-5");
  });
  it("a stand-in is never one of OpenAI's, whatever the base models were set to", () => {
    vi.stubEnv("ANTHROPIC_MODEL", SOL);
    vi.stubEnv("ANTHROPIC_MODEL_FAST", TERRA);
    expect([mainModel(), fastModel()]).toEqual(["claude-opus-5-5", "claude-sonnet-5-5"]);
    expect(claudeFallback(SOL)).toBe("claude-opus-5-5");
    expect(claudeFallback(TERRA)).toBe("claude-sonnet-5-5");
    expect(taskModel("caption")).toBe("claude-sonnet-5-5");
    expect(taskModel("studio_batch")).toBe("claude-opus-5-5");
  });
  it("the quick steps get less time than the cut and the designs, and both less than their routes", () => {
    expect(openAiTimeoutMs(TERRA)).toBeLessThanOrEqual(60_000);
    expect(openAiTimeoutMs(SOL)).toBeLessThanOrEqual(120_000);
    expect(openAiTimeoutMs(SOL)).toBeGreaterThan(87_000);
  });
  it("only the video editor's steps can be moved to OpenAI", () => {
    vi.stubEnv("SOCIA_MODEL_OVERRIDES", JSON.stringify({ studio_edl: SOL, studio_instruct: TERRA, caption: SOL, comment_reply: TERRA, studio_make_review: "claude-opus-5-5" }));
    expect(taskModel("studio_edl")).toBe(SOL);
    expect(taskModel("studio_instruct")).toBe(TERRA);
    expect(taskModel("studio_make_review")).toBe("claude-opus-5-5");
    expect(taskModel("caption")).toBe("claude-sonnet-5-5");
    expect(taskModel("comment_reply")).toBe("claude-sonnet-5-5");
    vi.stubEnv("ANTHROPIC_MODEL_CAPTION", "gpt-6-luna");
    vi.stubEnv("SOCIA_MODEL_OVERRIDES", "");
    expect(taskModel("caption")).toBe("claude-sonnet-5-5");
    expect(OPENAI_TASKS.every(isTask)).toBe(true);
  });
  it("a task's effort is sent for an OpenAI model too", () => {
    expect(effortFor(SOL, "low")).toEqual({ effort: "low" });
    expect(effortFor("claude-3-haiku", "low")).toEqual({});
  });
});

describe("the request as OpenAI takes it", () => {
  it("system, messages, the answer limit and the effort", () => {
    const { req, prefill } = toResponses(ask(), SOL);
    expect(prefill).toBe("");
    expect(req).toMatchObject({ model: SOL, instructions: "You edit videos.", max_output_tokens: 800, store: false, reasoning: { effort: "high" } });
    expect(req.input).toEqual([{ role: "user", content: [{ type: "input_text", text: "Plan the cut." }] }]);
    expect(req.text).toBeUndefined();
  });
  it("OpenAI has no effort above high, and medium when none was asked for", () => {
    expect([undefined, "low", "medium", "high", "xhigh", "max"].map(openAiEffort)).toEqual(["medium", "low", "medium", "high", "high", "high"]);
  });
  it("pictures: data as data, an address replaced by what was read there", () => {
    const body = ask({ messages: [{ role: "user", content: [{ type: "text", text: "Frames:" }, { type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } }, { type: "image", source: { type: "url", url: "https://x.test/f.jpg" } }] }] });
    expect(pictureUrls(body)).toEqual(["https://x.test/f.jpg"]);
    const { req } = toResponses(body, SOL, { "https://x.test/f.jpg": "data:image/jpeg;base64,WFla" });
    expect(req.input[0].content).toEqual([{ type: "input_text", text: "Frames:" }, { type: "input_image", image_url: "data:image/png;base64,QUJD" }, { type: "input_image", image_url: "data:image/jpeg;base64,WFla" }]);
  });
  it("a last assistant message becomes an instruction to begin with it", () => {
    const { req, prefill } = toResponses(ask({ messages: [{ role: "user", content: "List them." }, { role: "assistant", content: "{" }] }), SOL);
    expect(prefill).toBe("{");
    expect(req.input.at(-1)).toEqual({ role: "user", content: [{ type: "input_text", text: "Begin your answer with exactly: {" }] });
  });
  it("a JSON schema is sent strict: every property required, an optional one may be null", () => {
    const schema = { type: "object", properties: { a: { type: "string" }, b: { type: "number" }, c: { type: "string", enum: ["x"] }, d: { type: "array", items: { type: "object", properties: { e: { type: "string" } } } } }, required: ["a"] };
    const { req } = toResponses(ask({ output_config: { format: { type: "json_schema", schema } } }), SOL);
    expect(req.text.format).toMatchObject({ type: "json_schema", strict: true });
    const s = req.text.format.schema;
    expect(s.required).toEqual(["a", "b", "c", "d"]);
    expect(s.additionalProperties).toBe(false);
    expect(s.properties.a.type).toBe("string");
    expect(s.properties.b.type).toEqual(["number", "null"]);
    expect(s.properties.c).toEqual({ type: ["string", "null"], enum: ["x", null] });
    expect(s.properties.d.items).toMatchObject({ required: ["e"], additionalProperties: false });
    expect(strictSchema({ oneOf: [{ type: "string" }] })).toEqual({ anyOf: [{ type: "string" }] });
    expect(schema.required).toEqual(["a"]);
  });
  it("what it doesn't translate is named", () => {
    expect(untranslatable(ask())).toBeNull();
    expect(untranslatable(ask({ tools: [{ name: "search" }] }))).toBe("tools");
    expect(untranslatable(ask({ tools: [] }))).toBeNull();
    expect(untranslatable(ask({ max_tokens: 0 }))).toBe("no answer limit");
    expect(untranslatable(ask({ messages: [{ role: "user", content: [{ type: "document", source: { type: "base64", data: "x" } }] }] }))).toBe("document block");
    expect(untranslatable(ask({ messages: [{ role: "assistant", content: [{ type: "tool_use", id: "t", name: "n", input: {} }] }] }))).toBe("tool_use block");
    expect(untranslatable(ask({ output_config: { format: { type: "text" } } }))).toBe("answer format");
  });
});

describe("OpenAI's answer in Claude's shape", () => {
  it("text, the stop reason and usage with the cached part apart", () => {
    const r = fromResponses(done("The cut."), { model: SOL, prefill: "", structured: false });
    expect(r).toMatchObject({ message: { id: "msg_oai_resp_1", type: "message", role: "assistant", model: SOL, content: [{ type: "text", text: "The cut." }], stop_reason: "end_turn", usage: { input_tokens: 600, output_tokens: 200, cache_read_input_tokens: 400, cache_creation_input_tokens: 0 } } });
  });
  it("the prefill is taken off and nulls are dropped from a JSON answer", () => {
    const r = fromResponses(done('{"a":"x","b":null,"d":[{"e":null}]}'), { model: SOL, prefill: "", structured: true });
    expect("message" in r && r.message.content[0].text).toBe('{"a":"x","d":[{}]}');
    const p = fromResponses(done("{\"a\":1}"), { model: SOL, prefill: "{", structured: false });
    expect("message" in p && p.message.content[0].text).toBe('"a":1}');
    expect(dropNulls({ a: null, b: [null, { c: null, d: 0 }] })).toEqual({ b: [null, { d: 0 }] });
  });
  it("an answer that ran out of room is max_tokens, as it is, for the shared client to ask again", () => {
    const r = fromResponses(done('{"a":"x', { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }), { model: SOL, prefill: "", structured: true });
    expect(r).toMatchObject({ message: { stop_reason: "max_tokens", content: [{ text: '{"a":"x' }] } });
  });
  it("anything else is named as unusable", () => {
    const o = { model: SOL, prefill: "", structured: true };
    expect(fromResponses(null, o)).toEqual({ unusable: "no answer" });
    expect(fromResponses(done("x", { status: "failed" }), o)).toEqual({ unusable: "status failed" });
    expect(fromResponses(done("x", { status: "incomplete", incomplete_details: { reason: "content_filter" } }), o)).toEqual({ unusable: "status incomplete (content_filter)" });
    expect(fromResponses(done("  "), { ...o, structured: false })).toEqual({ unusable: "empty answer" });
    expect(fromResponses(done("not json"), o)).toEqual({ unusable: "answer is not the JSON asked for" });
    // A step that asks for JSON in plain text: one that opens as JSON and can't be read is no use; prose is the caller's to judge.
    expect(fromResponses(done('{"ops":[{"op":"trim"'), { ...o, structured: false })).toEqual({ unusable: "answer holds JSON that can't be read" });
    expect(fromResponses(done('Here are the changes:\n{"ops":[{"op":"trim"'), { ...o, structured: false })).toEqual({ unusable: "answer holds JSON that can't be read" });
    expect(fromResponses(done('```json\n{"ops":[]}\n```'), { ...o, structured: false })).toHaveProperty("message");
    expect([brokenJson("Here is the plan."), brokenJson('{"a":1}'), brokenJson('{"a":'), brokenJson("{"), brokenJson("[1, 2]"), brokenJson('Done: {"a":1} as asked.')]).toEqual([false, false, true, true, false, false]);
    expect(fromResponses({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] }, o)).toEqual({ unusable: "refused" });
  });
  it("the same message as a stream carries its text, stop reason and output tokens", () => {
    const r = fromResponses(done("Hi."), { model: SOL, prefill: "", structured: false });
    const sse = asClaudeStream((r as { message: Parameters<typeof asClaudeStream>[0] }).message);
    const events = [...sse.matchAll(/^data: (.+)$/gm)].map((m) => JSON.parse(m[1]));
    expect(events.map((e) => e.type)).toEqual(["message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"]);
    expect(events[2].delta.text).toBe("Hi.");
    expect(events[4]).toMatchObject({ delta: { stop_reason: "end_turn" }, usage: { output_tokens: 200 } });
    expect(events[0].message.usage).toMatchObject({ input_tokens: 600, output_tokens: 0 });
  });
});

describe("the door", () => {
  it("a Claude request, and anything that isn't a message, passes through untouched", async () => {
    const d = door(claudeAnswer);
    const body = ask({ model: "claude-opus-5-5" });
    await d.send(body);
    expect(d.calls).toHaveLength(1);
    expect(d.calls[0].url).toBe(MESSAGES);
    expect(d.calls[0].init?.body).toBe(JSON.stringify(body));
    expect((d.calls[0].init?.headers as Record<string, string>)["x-api-key"]).toBe("claude-key");
  });
  it("a gpt request goes to OpenAI with OpenAI's key only, and comes back as a Claude message", async () => {
    const d = door(() => Response.json(done("The cut.")));
    const res = await d.send(ask());
    expect(d.calls).toHaveLength(1);
    expect(d.calls[0].url).toBe("https://api.openai.com/v1/responses");
    const h = d.calls[0].init?.headers as Record<string, string>;
    expect(h.authorization).toBe("Bearer test-key");
    expect(JSON.stringify(h)).not.toContain("claude-key");
    expect(JSON.parse(String(d.calls[0].init?.body))).toMatchObject({ model: SOL, store: false });
    expect(await res.json()).toMatchObject({ model: SOL, content: [{ type: "text", text: "The cut." }], stop_reason: "end_turn" });
  });
  it("a streamed request gets a stream back", async () => {
    const res = await door(() => Response.json(done("Hi."))).send(ask({ stream: true }));
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(await res.text()).toContain('"text_delta"');
  });
  it("a picture named by address is read once and sent as data", async () => {
    const d = door((c) => (c.url === "https://x.test/f.jpg" ? new Response(new Uint8Array([88, 89, 90]), { headers: { "content-type": "image/jpeg" } }) : Response.json(done("ok"))));
    const pic = { type: "image", source: { type: "url", url: "https://x.test/f.jpg" } };
    await d.send(ask({ messages: [{ role: "user", content: [pic, pic, { type: "text", text: "Same frame twice." }] }] }));
    expect(d.calls.map((c) => c.url)).toEqual(["https://x.test/f.jpg", "https://api.openai.com/v1/responses"]);
    expect(JSON.parse(String(d.calls[1].init?.body)).input[0].content[0]).toEqual({ type: "input_image", image_url: "data:image/jpeg;base64,WFla" });
  });

  const fallsBack = async (d: ReturnType<typeof door>, body: unknown, stand = "claude-opus-5-5") => {
    const res = await d.send(body);
    const last = d.calls.at(-1)!;
    expect(last.url).toBe(MESSAGES);
    expect(JSON.parse(String(last.init?.body))).toEqual({ ...(body as object), model: stand });
    expect((last.init?.headers as Record<string, string>)["x-api-key"]).toBe("claude-key");
    expect(await res.json()).toMatchObject({ content: [{ text: "from Claude" }] });
    resetOpenAiBridge();
  };
  it("with no key, nothing goes to OpenAI and Claude answers", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const d = door(claudeAnswer);
    await fallsBack(d, ask({ model: TERRA }), "claude-sonnet-5-5");
    expect(d.calls).toHaveLength(1);
  });
  it("a request it can't translate goes to Claude without asking OpenAI", async () => {
    const d = door(claudeAnswer);
    await fallsBack(d, ask({ tools: [{ name: "search", input_schema: {} }] }));
    expect(d.calls).toHaveLength(1);
  });
  it("OpenAI failing, or answering with something unusable, sends the step to Claude", async () => {
    for (const bad of [() => Response.json({ error: { message: "overloaded" } }, { status: 500 }), () => Response.json(done("not json")), () => new Response("<html>", { status: 502 })]) {
      const d = door((c) => (c.url.includes("openai") ? bad() : claudeAnswer()));
      await fallsBack(d, ask({ output_config: { format: { type: "json_schema", schema: { type: "object", properties: {} } } } }));
      expect(d.calls).toHaveLength(2);
    }
    expect(raiseAdminAlarm).not.toHaveBeenCalled();
  });
  it("after a failure OpenAI is left alone: the next step, and a retry of the same one, go straight to Claude", async () => {
    const d = door((c) => (c.url.includes("openai") ? Response.json({ error: { message: "overloaded" } }, { status: 500 }) : claudeAnswer()));
    await d.send(ask());
    await d.send(ask({ messages: [{ role: "user", content: "Another step." }] }));
    await d.send(ask());
    expect(d.calls.map((c) => (c.url.includes("openai") ? "openai" : "claude"))).toEqual(["openai", "claude", "claude", "claude"]);
    // An answer that can't be used doesn't rest the model, but the same request is not sent there twice.
    resetOpenAiBridge();
    const d2 = door((c) => (c.url.includes("openai") ? Response.json(done("  ")) : claudeAnswer()));
    await d2.send(ask());
    await d2.send(ask());
    await d2.send(ask({ messages: [{ role: "user", content: "Another step." }] }));
    expect(d2.calls.map((c) => (c.url.includes("openai") ? "openai" : "claude"))).toEqual(["openai", "claude", "claude", "openai", "claude"]);
  });
  it("the effort goes to the stand-in only when it takes one", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("ANTHROPIC_MODEL", "claude-3-opus");
    const d = door(claudeAnswer);
    await d.send(ask({ output_config: { effort: "high", format: { type: "json_schema", schema: {} } } }));
    expect(JSON.parse(String(d.calls[0].init?.body))).toMatchObject({ model: "claude-3-opus", output_config: { format: { type: "json_schema" } } });
    expect(JSON.parse(String(d.calls[0].init?.body)).output_config.effort).toBeUndefined();
    // Nothing left to send: no empty output_config.
    const d2 = door(claudeAnswer);
    await d2.send(ask());
    expect(JSON.parse(String(d2.calls[0].init?.body))).not.toHaveProperty("output_config");
  });
  it("a request OpenAI turned down for what is in it doesn't rest the model for the next one", async () => {
    const d = door((c) => (c.url.includes("openai") ? (String(c.init?.body).includes("too long") ? Response.json({ error: { message: "too long" } }, { status: 400 }) : Response.json(done("ok"))) : claudeAnswer()));
    await d.send(ask({ messages: [{ role: "user", content: "too long" }] }));
    await d.send(ask());
    expect(d.calls.map((c) => (c.url.includes("openai") ? "openai" : "claude"))).toEqual(["openai", "claude", "openai"]);
  });
  it("an OpenAI answer that is thrown away is written to the cost ledger at what it cost", async () => {
    const d = door((c) => (c.url.includes("openai") ? Response.json(done("not json")) : claudeAnswer()));
    await d.send(ask({ output_config: { format: { type: "json_schema", schema: { type: "object", properties: {} } } } }));
    await tick();
    expect(vi.mocked(reserveFor).mock.calls[0][0]).toMatchObject({ model: SOL, estimateMicros: 3280, estimateBasis: "openai_answer_unused" });
    expect(vi.mocked(settleTicket).mock.calls[0][1]).toBe(3280);
    expect(uncertainTicket).not.toHaveBeenCalled();
  });
  it("one that was sent and never answered is written as uncertain; one OpenAI turned down is not written", async () => {
    const d = door((c) => { if (c.url.includes("openai")) throw new TypeError("fetch failed"); return claudeAnswer(); });
    await d.send(ask());
    await tick();
    expect(vi.mocked(reserveFor).mock.calls[0][0]).toMatchObject({ model: SOL, estimateBasis: "openai_no_answer" });
    // Sol's own price for the worst case, not Sol's plus its stand-in's.
    expect(vi.mocked(reserveFor).mock.calls[0][0].estimateMicros).toBe(claudeEstimate(ask(), { allowRetry: false, ownPriceOnly: true }).micros);
    expect(uncertainTicket).toHaveBeenCalledTimes(1);
    expect(settleTicket).not.toHaveBeenCalled();
    resetOpenAiBridge(); vi.mocked(reserveFor).mockClear();
    const d2 = door((c) => (c.url.includes("openai") ? Response.json({ error: { message: "bad request" } }, { status: 400 }) : claudeAnswer()));
    await d2.send(ask());
    await tick();
    expect(reserveFor).not.toHaveBeenCalled();
  });
  it("nothing shaped like a key reaches the log or the alert", async () => {
    expect(safeReason(401, "Incorrect API key provided: sk-proj-****abcd.")).toBe("401 the key was not accepted");
    expect(safeReason(429, "Quota exceeded for sk-proj-12ab****cdEF, org-abc12345")).toBe("429 Quota exceeded for [removed], [removed]");
    const warn = vi.mocked(console.warn);
    const d = door((c) => (c.url.includes("openai") ? Response.json({ error: { message: "Incorrect API key provided: sk-proj-****abcd." } }, { status: 401 }) : claudeAnswer()));
    await d.send(ask());
    expect(JSON.stringify([warn.mock.calls, vi.mocked(raiseAdminAlarm).mock.calls])).not.toMatch(/sk-proj|test-key/);
    expect(raiseAdminAlarm).toHaveBeenCalledTimes(1);
  });
  it("a picture that can't be read, or a connection that drops, sends the step to Claude", async () => {
    const pic = { type: "image", source: { type: "url", url: "https://x.test/gone.jpg" } };
    const d = door((c) => (c.url.includes("x.test") ? new Response("", { status: 404 }) : claudeAnswer()));
    await fallsBack(d, ask({ messages: [{ role: "user", content: [pic] }] }));
    const d2 = door((c) => { if (c.url.includes("openai")) throw new TypeError("fetch failed"); return claudeAnswer(); });
    await fallsBack(d2, ask());
  });
  it("a key OpenAI doesn't accept, or an empty balance, also tells the admins", async () => {
    expect(needsAdmin(401, null)).toBe(true);
    expect(needsAdmin(429, { code: "insufficient_quota" })).toBe(true);
    expect(needsAdmin(429, { code: "rate_limit_exceeded" })).toBe(false);
    expect(needsAdmin(500, null)).toBe(false);
    const d = door((c) => (c.url.includes("openai") ? Response.json({ error: { message: "You exceeded your current quota", code: "insufficient_quota" } }, { status: 429 }) : claudeAnswer()));
    await fallsBack(d, ask());
    expect(raiseAdminAlarm).toHaveBeenCalledTimes(1);
    const alarm = vi.mocked(raiseAdminAlarm).mock.calls[0][0];
    expect(alarm.platform).toBe("openai");
    expect(`${alarm.title} ${alarm.body}`).not.toMatch(/—|test-key/);
  });
  it("the caller's own abort is passed on, not answered by Claude", async () => {
    const stop = new AbortController();
    const d = door((c) => { if (c.url.includes("openai")) { stop.abort(); throw new DOMException("aborted", "AbortError"); } return claudeAnswer(); });
    await expect(d.send(ask(), { signal: stop.signal })).rejects.toThrow("aborted");
    expect(d.calls).toHaveLength(1);
  });
});

describe("what it costs", () => {
  it("OpenAI's models have their own prices", () => {
    expect([SOL, TERRA, "gpt-6.3-astra", "gpt-6-luna"].every(hasListPrice)).toBe(true);
    expect(listPrice(SOL)).toEqual({ input: 2, output: 10 });
    expect(listPrice(TERRA)).toEqual({ input: 1, output: 5 });
    // 600 uncached, 400 cached at 0.1x, 200 out, per million: 600*2 + 400*0.2 + 200*10 micro-dollars.
    expect(claudeMicros(SOL, { input_tokens: 600, output_tokens: 200, cache_read_input_tokens: 400 })).toBe(3280);
  });
  it("a step sent to OpenAI is reserved at its price plus its stand-in's, since both can be billed", () => {
    const body = { max_tokens: 1000, messages: [{ role: "user", content: "x".repeat(2000) }] };
    const at = (model: string, own = false) => claudeEstimate({ ...body, model }, { allowRetry: false, ownPriceOnly: own }).micros;
    expect(at(SOL)).toBe(at(SOL, true) + at("claude-opus-5-5"));
    expect(at(TERRA)).toBe(at(TERRA, true) + at("claude-sonnet-5-5"));
    expect(at("gpt-6.3-astra")).toBe(at("claude-opus-5-5") * 3);
    expect(at("claude-opus-5-5", true)).toBe(at("claude-opus-5-5"));
    // With the cut-off retry: two calls at each provider.
    expect(claudeEstimate({ ...body, model: SOL }, { allowRetry: true }).micros).toBe(claudeEstimate({ ...body, model: SOL }, { allowRetry: true, ownPriceOnly: true }).micros + claudeEstimate({ ...body, model: "claude-opus-5-5" }, { allowRetry: true }).micros);
  });
});

describe("through the real Claude SDK", () => {
  it("create and stream both read OpenAI's answer", async () => {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const inner = (async () => Response.json(done('{"a":"x","b":null}'))) as unknown as typeof fetch;
    const client = new Anthropic({ apiKey: "claude-key", fetch: openAiBridge(inner), maxRetries: 0 });
    const params = { model: SOL, max_tokens: 500, messages: [{ role: "user" as const, content: "Go." }], output_config: { format: { type: "json_schema" as const, schema: { type: "object", properties: { a: { type: "string" }, b: { type: "string" } }, required: ["a"] } } } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const made = await client.messages.create(params as any);
    expect(made.model).toBe(SOL);
    expect(made.content[0]).toMatchObject({ type: "text", text: '{"a":"x"}' });
    expect(made.usage).toMatchObject({ input_tokens: 600, output_tokens: 200, cache_read_input_tokens: 400 });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const streamed = await client.messages.stream(params as any).finalMessage();
    expect(streamed.content[0]).toMatchObject({ type: "text", text: '{"a":"x"}' });
    expect(streamed.stop_reason).toBe("end_turn");
    expect(streamed.usage.output_tokens).toBe(200);
  });
});
