import { describe, it, expect, vi, beforeEach } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { anthropic, createOnce, retryOnMaxTokens, RETRY_MAX_TOKENS } from "./anthropic";
import { callMeta } from "./ai/callMeta";
import { usageProps } from "./aiUsage";

const reply = (stop: string, out = 10) => ({ stop_reason: stop, content: [{ type: "text", text: "{}" }], usage: { input_tokens: 100, output_tokens: out } });

function fakeClient(create: ReturnType<typeof vi.fn>) {
  const c = { messages: { create } } as unknown as Anthropic;
  retryOnMaxTokens(c);
  return c;
}

describe("an answer cut off at max_tokens", () => {
  beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => undefined); });

  it("is asked for once more with 2.5x the room, and both calls count in the usage", async () => {
    const create = vi.fn().mockResolvedValueOnce(reply("max_tokens", 6000)).mockResolvedValueOnce(reply("end_turn", 9000));
    const c = fakeClient(create);
    const res = await c.messages.create({ model: "m", max_tokens: 6000, messages: [] } as never);
    expect(create.mock.calls.map((x) => (x[0] as { max_tokens: number }).max_tokens)).toEqual([6000, 15000]);
    expect((res as unknown as { stop_reason: string; usage: { input_tokens: number; output_tokens: number } })).toMatchObject({ stop_reason: "end_turn", usage: { input_tokens: 200, output_tokens: 15000 } });
  });

  it("carries a marker that it was asked twice, with cache reads and writes added up like the rest", async () => {
    const cached = (stop: string, out: number, read: number, write: number) => ({ ...reply(stop, out), usage: { input_tokens: 100, output_tokens: out, cache_read_input_tokens: read, cache_creation_input_tokens: write, cache_creation: { ephemeral_5m_input_tokens: write, ephemeral_1h_input_tokens: 0 } } });
    const create = vi.fn().mockResolvedValueOnce(cached("max_tokens", 6000, 0, 900)).mockResolvedValueOnce(cached("end_turn", 9000, 900, 0));
    const res = await fakeClient(create).messages.create({ model: "m", max_tokens: 6000, messages: [] } as never);
    expect(callMeta(res)).toMatchObject({ retried: true });
    expect(typeof callMeta(res)?.ms).toBe("number");
    expect((res as unknown as { usage: unknown }).usage).toMatchObject({
      input_tokens: 200, output_tokens: 15000, cache_read_input_tokens: 900, cache_creation_input_tokens: 900,
      cache_creation: { ephemeral_5m_input_tokens: 900, ephemeral_1h_input_tokens: 0 },
    });
    // The marker is not part of the message: nothing that serialises or compares it sees it.
    expect(Object.keys(res as object)).not.toContain("__socia_call");
    expect(JSON.stringify(res)).not.toContain("socia");
    // And it reaches the usage row.
    expect(usageProps("clip_card", res, { task: "studio_clip" })).toMatchObject({ task: "studio_clip", retried: true, stop_reason: "end_turn", input_tokens: 200 });
  });

  it("a call that finished the first time is marked with its time only, never as retried", async () => {
    const create = vi.fn().mockResolvedValue(reply("end_turn"));
    const res = await fakeClient(create).messages.create({ model: "m", max_tokens: 100, messages: [] } as never);
    expect(callMeta(res)?.retried).toBeUndefined();
    const props = usageProps("ask", res, { task: "ask" });
    expect(props).toMatchObject({ task: "ask", stop_reason: "end_turn" });
    expect(props).not.toHaveProperty("retried");
    expect(typeof props?.duration_ms).toBe("number");
    // A streamed call has no marker; its call site gives the time.
    expect(usageProps("ask", reply("end_turn"), { task: "ask", ms: 1234.4 })).toMatchObject({ duration_ms: 1234 });
    expect(usageProps("ask", reply("end_turn"))).not.toHaveProperty("duration_ms");
  });

  it("is left alone when it finished, when streaming, or when already at the ceiling", async () => {
    const done = vi.fn().mockResolvedValue(reply("end_turn"));
    await fakeClient(done).messages.create({ model: "m", max_tokens: 100, messages: [] } as never);
    expect(done).toHaveBeenCalledTimes(1);
    const streaming = vi.fn().mockResolvedValue(reply("max_tokens"));
    await fakeClient(streaming).messages.create({ model: "m", max_tokens: 100, stream: true, messages: [] } as never);
    expect(streaming).toHaveBeenCalledTimes(1);
    const capped = vi.fn().mockResolvedValue(reply("max_tokens"));
    await fakeClient(capped).messages.create({ model: "m", max_tokens: RETRY_MAX_TOKENS, messages: [] } as never);
    expect(capped).toHaveBeenCalledTimes(1);
  });

  it("the call for a caller that must be sent once is sent once, cut off or not, with its text made whole all the same", async () => {
    const create = vi.fn().mockResolvedValue(reply("max_tokens"));
    const c = fakeClient(create) as unknown as { messages: { createOnce: (p: unknown, o?: unknown) => Promise<{ stop_reason: string }> } };
    const options = { timeout: 5, maxRetries: 0 };
    const res = await c.messages.createOnce({ model: "m", max_tokens: 3000, system: "half \ud83d", messages: [] }, options);
    expect(create).toHaveBeenCalledTimes(1);
    expect(res.stop_reason).toBe("max_tokens");
    expect(create.mock.calls[0]).toEqual([{ model: "m", max_tokens: 3000, system: "half \ufffd", messages: [] }, options]);
  });

  it("the exported call that is sent once goes to the shared client's unrepeated call, never to the one that asks again", async () => {
    const messages = anthropic.messages as unknown as { createOnce: (p: unknown, o?: unknown) => Promise<unknown>; create: (p: unknown, o?: unknown) => Promise<unknown> };
    const unrepeated = vi.spyOn(messages, "createOnce").mockResolvedValue(reply("max_tokens"));
    const repeating = vi.spyOn(messages, "create").mockResolvedValue(reply("end_turn"));
    const options = { timeout: 5, maxRetries: 0 };
    expect(await createOnce({ model: "m", max_tokens: 3000, messages: [] }, options)).toMatchObject({ stop_reason: "max_tokens" });
    expect(unrepeated.mock.calls).toEqual([[{ model: "m", max_tokens: 3000, messages: [] }, options]]);
    expect(repeating).not.toHaveBeenCalled();
    unrepeated.mockRestore();
    repeating.mockRestore();
  });

  it("asks only once more, never in a loop", async () => {
    const create = vi.fn().mockResolvedValue(reply("max_tokens"));
    const res = await fakeClient(create).messages.create({ model: "m", max_tokens: 1000, messages: [] } as never);
    expect(create).toHaveBeenCalledTimes(2);
    expect((res as unknown as { stop_reason: string }).stop_reason).toBe("max_tokens");
  });
});

describe("a streaming call", () => {
  it("gets the SDK's own reply object back, so messages.stream() can call .withResponse()", () => {
    const apiPromise = { withResponse: () => Promise.resolve({}) };
    const create = vi.fn().mockReturnValue(apiPromise);
    const out = fakeClient(create).messages.create({ model: "m", max_tokens: 100, stream: true, messages: [] } as never);
    expect(out).toBe(apiPromise);
    expect(typeof (out as unknown as { withResponse: unknown }).withResponse).toBe("function");
  });

  it("works through the real SDK's messages.stream()", async () => {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const sse = [
      ["message_start", { type: "message_start", message: { id: "m1", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 0 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "hi" } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }],
      ["message_stop", { type: "message_stop" }],
    ].map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join("");
    const fetch = vi.fn(async () => new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } }));
    const client = new Anthropic({ apiKey: "test", fetch: fetch as never });
    retryOnMaxTokens(client);
    const msg = await client.messages.stream({ model: "m", max_tokens: 100, messages: [{ role: "user", content: "x" }] }).finalMessage();
    expect(msg.content[0]).toMatchObject({ type: "text", text: "hi" });
  });
});

describe("the retry with more room", () => {
  it("is streamed, since the SDK refuses a non-streamed call that large", async () => {
    const create = vi.fn().mockResolvedValue(reply("max_tokens", 16000));
    const finalMessage = vi.fn().mockResolvedValue(reply("end_turn", 20000));
    const stream = vi.fn().mockReturnValue({ finalMessage });
    const c = { messages: { create, stream } } as unknown as Anthropic;
    retryOnMaxTokens(c);
    const res = await c.messages.create({ model: "m", max_tokens: 16000, messages: [] } as never);
    expect(create).toHaveBeenCalledTimes(1);
    expect((stream.mock.calls[0][0] as { max_tokens: number }).max_tokens).toBe(RETRY_MAX_TOKENS);
    expect((res as unknown as { stop_reason: string }).stop_reason).toBe("end_turn");
  });
});

describe("text with half an emoji", () => {
  it("is made whole before it is sent, everywhere in the request", async () => {
    const { wellFormed } = await import("./anthropic");
    const cut = "Great pizza 🍕".slice(0, -1); // ends on half of the emoji
    expect(JSON.stringify(cut)).toContain("\\ud83c");
    const clean = wellFormed({ messages: [{ role: "user", content: [{ type: "text", text: cut }] }] });
    expect(JSON.stringify(clean)).not.toMatch(/\\ud8[0-3]/);
    expect(wellFormed("Great pizza 🍕")).toBe("Great pizza 🍕");
    const create = vi.fn().mockResolvedValue(reply("end_turn"));
    await fakeClient(create).messages.create({ model: "m", max_tokens: 100, system: cut, messages: [{ role: "user", content: cut }] } as never);
    const sent = create.mock.calls[0][0] as { system: string; messages: { content: string }[] };
    expect(sent.system.endsWith("�")).toBe(true);
    expect(sent.messages[0].content.endsWith("�")).toBe(true);
  });
});

// The installed SDK itself, with a stand-in for the network: nothing leaves this machine. What a look relies on
// (lib/videoObservations/askModel.ts): one request and no more, and a time limit that ends the whole call.
describe("the call that is sent once, through the real SDK with a stand-in network", () => {
  const fetched: { url: string; body: { max_tokens?: number; stream?: boolean } }[] = [];
  /** Answers with a whole message, or sends its headers and then never finishes the body unless the request's signal ends it. */
  const network = (kind: "whole" | "stalls") => (async (url: unknown, init?: { body?: unknown; signal?: AbortSignal | null }) => {
    fetched.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
    const headers = { "content-type": "application/json", "request-id": "TEST" };
    if (kind === "whole") return new Response(JSON.stringify({ id: "msg_TEST", type: "message", role: "assistant", model: "m", content: [{ type: "text", text: "{" }], stop_reason: "max_tokens", usage: { input_tokens: 10, output_tokens: 3000 } }), { status: 200, headers });
    const body = new ReadableStream<Uint8Array>({ start(c) { init?.signal?.addEventListener("abort", () => c.error(new DOMException("TEST aborted", "AbortError"))); } });
    return new Response(body, { status: 200, headers });
  }) as unknown as typeof fetch;
  const client = (kind: "whole" | "stalls") => {
    const c = new Anthropic({ apiKey: "TEST-not-a-key", fetch: network(kind) });
    retryOnMaxTokens(c);
    return c.messages as unknown as { createOnce: (p: unknown, o?: unknown) => Promise<{ stop_reason?: string }> };
  };
  const ask = { model: "m", max_tokens: 3000, messages: [{ role: "user", content: "TEST" }] };
  beforeEach(() => { fetched.length = 0; });

  it("an answer cut off at its ceiling is one request, handed back as it is", async () => {
    const res = await client("whole").createOnce(ask, { maxRetries: 0 });
    expect(res.stop_reason).toBe("max_tokens");
    expect(fetched.map((f) => [f.body.max_tokens, f.body.stream])).toEqual([[3000, undefined]]);
  });

  it("a body that never finishes is ended by the call's signal; the SDK's own time limit alone does not end it", async () => {
    const began = Date.now();
    await expect(client("stalls").createOnce(ask, { timeout: 300, maxRetries: 0, signal: AbortSignal.timeout(300) })).rejects.toThrow();
    expect(Date.now() - began).toBeLessThan(2_000);
    expect(fetched).toHaveLength(1);
    // Without the signal the same call is still waiting long after its time limit: the SDK stops timing at the headers.
    fetched.length = 0;
    const stop = new AbortController();
    const waiting = client("stalls").createOnce(ask, { timeout: 300, maxRetries: 0, signal: stop.signal }).then(() => "answered", () => "ended");
    expect(await Promise.race([waiting, new Promise((r) => setTimeout(() => r("still waiting"), 1_200))])).toBe("still waiting");
    stop.abort();
    expect(await waiting).toBe("ended");
    expect(fetched).toHaveLength(1);
  }, 15_000);
});
