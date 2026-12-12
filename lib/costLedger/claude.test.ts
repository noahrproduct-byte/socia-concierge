import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";

const h = vi.hoisted(() => ({
  log: [] as string[],
  answer: null as unknown,
  mode: "shadow",
}));
vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); }, NextResponse: { json: () => null } }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));
vi.mock("@/lib/providerAlarm", async (orig) => ({ ...(await orig<typeof import("@/lib/providerAlarm")>()), raiseAdminAlarm: vi.fn(async () => {}) }));
vi.mock("./store", async (orig) => ({
  ...(await orig<typeof import("./store")>()),
  guardReserve: vi.fn(async (e: { micros: number; key: string | null }, o: { mode: string }) => {
    h.log.push(`reserve:${e.micros}:${o.mode}`);
    return h.answer ?? { ok: true, id: "row-1", created: true, status: "reserved", wouldRefuse: null, periodMicros: 0, ceilingMicros: null };
  }),
  settleCost: vi.fn(async (id: string, micros: number | null) => { h.log.push(`settle:${id}:${micros}`); return { id, status: "settled", changed: true }; }),
  releaseCost: vi.fn(async (id: string) => { h.log.push(`release:${id}`); return { id, status: "released", changed: true }; }),
  markUncertain: vi.fn(async (id: string) => { h.log.push(`uncertain:${id}`); return { id, status: "uncertain", changed: true }; }),
  attributeCost: vi.fn(async (id: string, owner: string | null, feature: string | null) => { h.log.push(`attribute:${id}:${owner}:${feature}`); return true; }),
  recordCost: vi.fn(async () => { h.log.push("record"); return { id: "x", created: true }; }),
}));

import { claudeEstimate, guardedFetch, reservationFor, sseUsage, usageUnits } from "./claude";
import { claudeMicros } from "@/lib/aiSpend";
import { retryOnMaxTokens } from "@/lib/anthropic";
import { recordAiUsage } from "@/lib/aiUsage";

const flush = () => new Promise((r) => setTimeout(r, 0));
const reply = (id: string, stop: string, out: number) => ({ id, model: "claude-sonnet-5-5", stop_reason: stop, content: [{ type: "text", text: "{}" }], usage: { input_tokens: 100, output_tokens: out } });
function fakeClient(create: ReturnType<typeof vi.fn>) {
  const c = { messages: { create } } as unknown as Anthropic;
  retryOnMaxTokens(c);
  return c;
}

beforeEach(() => { h.log = []; h.answer = null; vi.stubEnv("COST_GUARD_MODE", "shadow"); vi.spyOn(console, "warn").mockImplementation(() => undefined); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("claudeEstimate", () => {
  const body = { model: "claude-sonnet-5-5", max_tokens: 2000, system: "x".repeat(4000), messages: [{ role: "user", content: "y".repeat(2000) }] };

  it("is above what the call can really cost, and counts the cut-off retry when the client may make it", () => {
    const once = claudeEstimate(body, { allowRetry: false });
    // 6,000 characters is at most ~2,000 tokens in practice; the estimate counts 3,000, and all 2,000 output tokens.
    // (The role "user" is text too: 4 more characters.)
    expect(once.micros).toBe(3002 * 2 + 2000 * 10);
    expect(once.micros).toBeGreaterThan(claudeMicros("claude-sonnet-5-5", { input_tokens: 2000, output_tokens: 2000 }));
    const twice = claudeEstimate(body, { allowRetry: true });
    expect(twice.micros).toBe(3002 * 2 * 2 + (2000 + 5000) * 10);
    expect(twice.basis).toBe("prompt_max_tokens_and_retry");
    // At the retry's ceiling there is no retry to count.
    expect(claudeEstimate({ ...body, max_tokens: 32_000 }, { allowRetry: true }).basis).toBe("prompt_max_tokens");
  });

  it("counts images, cache writes and web searches, and prices an unknown model like the dearest", () => {
    const img = claudeEstimate({ model: "claude-sonnet-5-5", max_tokens: 0, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", data: "A".repeat(900_000) } }] }] }, { allowRetry: false });
    expect(img.micros).toBe((5000 + 2) * 2);
    const cached = claudeEstimate({ model: "claude-sonnet-5-5", max_tokens: 0, system: [{ type: "text", text: "z".repeat(200), cache_control: { type: "ephemeral" } }] }, { allowRetry: false });
    expect(cached.micros).toBe(102 * 2 * 2);
    const search = claudeEstimate({ model: "claude-sonnet-5-5", max_tokens: 0, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }] }, { allowRetry: false });
    expect(search.micros).toBeGreaterThanOrEqual(30_000);
    expect(claudeEstimate({ model: "mystery", max_tokens: 1000 }, { allowRetry: false }).micros).toBe(1000 * 20);
  });
});

describe("the shared client's create wrapper", () => {
  it("reserves before the call (with the retry), and settles after it with both calls' usage", async () => {
    const create = vi.fn(async (p: { max_tokens: number }) => { h.log.push(`create:${p.max_tokens}`); return p.max_tokens === 6000 ? reply("m1", "max_tokens", 6000) : reply("m2", "end_turn", 9000); });
    const res = await fakeClient(create).messages.create({ model: "claude-sonnet-5-5", max_tokens: 6000, messages: [] } as never);
    await flush();
    const est = claudeEstimate({ model: "claude-sonnet-5-5", max_tokens: 6000, messages: [] }, { allowRetry: true }).micros;
    // One reservation for both calls; the stream the retry uses (when the client has one) is part of it.
    expect(h.log).toEqual([`reserve:${est}:shadow`, "create:6000", "create:15000", `settle:row-1:${claudeMicros("claude-sonnet-5-5", (res as unknown as { usage: never }).usage)}`]);
  });

  it("releases on a refusal the API didn't bill and marks uncertain on a network failure", async () => {
    const bad = vi.fn(async () => { throw Object.assign(new Error("invalid"), { status: 400 }); });
    await expect(fakeClient(bad).messages.create({ model: "m", max_tokens: 10, messages: [] } as never)).rejects.toThrow("invalid");
    await flush();
    expect(h.log.slice(1)).toEqual(["release:row-1"]);
    h.log = [];
    const lost = vi.fn(async () => { throw new Error("Connection error."); });
    await expect(fakeClient(lost).messages.create({ model: "m", max_tokens: 10, messages: [] } as never)).rejects.toThrow("Connection");
    await flush();
    expect(h.log.slice(1)).toEqual(["uncertain:row-1"]);
  });

  it("in shadow never changes the answer, even when enforce would have refused", async () => {
    h.answer = { ok: true, id: "row-9", created: true, status: "reserved", wouldRefuse: "system_ceiling", periodMicros: 1, ceilingMicros: 1 };
    const create = vi.fn(async () => reply("m3", "end_turn", 5));
    expect(await fakeClient(create).messages.create({ model: "m", max_tokens: 10, messages: [] } as never)).toEqual(reply("m3", "end_turn", 5));
  });

  it("in enforce refuses before anything is sent", async () => {
    vi.stubEnv("COST_GUARD_MODE", "enforce");
    h.answer = { ok: false, refused: "system_ceiling", periodMicros: 1, ceilingMicros: 1 };
    const create = vi.fn(async () => reply("m4", "end_turn", 5));
    await expect(fakeClient(create).messages.create({ model: "m", max_tokens: 10, messages: [] } as never)).rejects.toMatchObject({ code: "cost_refused", reason: "system_ceiling" });
    await expect((fakeClient(create).messages as unknown as { createOnce: (p: unknown) => Promise<unknown> }).createOnce({ model: "m", max_tokens: 10, messages: [] })).rejects.toMatchObject({ code: "cost_refused" });
    expect(create).not.toHaveBeenCalled();
  });

  it("reserves createOnce without the retry", async () => {
    const create = vi.fn(async () => reply("m5", "max_tokens", 10));
    await (fakeClient(create).messages as unknown as { createOnce: (p: unknown) => Promise<unknown> }).createOnce({ model: "claude-sonnet-5-5", max_tokens: 10, messages: [] });
    expect(h.log[0]).toBe(`reserve:${claudeEstimate({ model: "claude-sonnet-5-5", max_tokens: 10 }, { allowRetry: false }).micros}:shadow`);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("is off when COST_GUARD_MODE=off", async () => {
    vi.stubEnv("COST_GUARD_MODE", "off");
    await fakeClient(vi.fn(async () => reply("m6", "end_turn", 1))).messages.create({ model: "m", max_tokens: 10, messages: [] } as never);
    await flush();
    expect(h.log).toEqual([]);
  });
});

describe("recordAiUsage after a guarded call", () => {
  it("names the reservation's owner and feature instead of writing a second row; an unguarded answer is recorded as before", async () => {
    const create = vi.fn(async () => reply("m7", "end_turn", 5));
    const res = await fakeClient(create).messages.create({ model: "claude-sonnet-5-5", max_tokens: 10, messages: [] } as never);
    recordAiUsage("11111111-2222-4333-8444-555555555555", "caption", res, { task: "caption" });
    await flush();
    expect(h.log).toContain("attribute:row-1:11111111-2222-4333-8444-555555555555:caption");
    expect(h.log).not.toContain("record");
    // The answer is read once: the same response recorded again is a plain record.
    expect(reservationFor(res)).toBeNull();
    h.log = [];
    recordAiUsage(null, "caption", reply("not-guarded", "end_turn", 5));
    await flush();
    expect(h.log).toEqual(["record"]);
  });
});

function sse(events: Record<string, unknown>[]): ReadableStream<Uint8Array> {
  const text = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 40)); c.enqueue(bytes.slice(40)); c.close(); } });
}
const START = { type: "message_start", message: { id: "msg_s1", model: "claude-opus-5-5", usage: { input_tokens: 1200, cache_read_input_tokens: 0 } } };
const DELTA = { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 300 } };
const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

describe("the client's fetch (streams callers make themselves)", () => {
  it("reserves before sending, passes the stream through unchanged, and settles from its usage at the end", async () => {
    const inner = vi.fn(async () => { h.log.push("send"); return new Response(sse([START, DELTA]), { headers: { "content-type": "text/event-stream" } }); });
    const res = await guardedFetch(inner as never)("https://api.anthropic.com/v1/messages", post({ model: "claude-opus-5-5", max_tokens: 500, stream: true, messages: [] }));
    const text = await res.text();
    expect(text).toContain("message_delta");
    await flush();
    expect(h.log[0]).toMatch(/^reserve:/);
    expect(h.log[1]).toBe("send");
    expect(h.log[2]).toBe(`settle:row-1:${claudeMicros("claude-opus-5-5", { input_tokens: 1200, cache_read_input_tokens: 0, output_tokens: 300 })}`);
    const found = reservationFor({ id: "msg_s1" });
    expect(found?.key).toMatch(/^reserve:op:/);
    expect(await found?.ready).toBe("row-1");
  });

  it("marks uncertain when the reader stops early, releases a 429, and leaves other requests alone", async () => {
    const inner = vi.fn(async () => new Response(sse([START, DELTA]), { headers: { "content-type": "text/event-stream" } }));
    const res = await guardedFetch(inner as never)("https://api.anthropic.com/v1/messages", post({ model: "m", max_tokens: 5, stream: true }));
    await res.body!.cancel();
    await flush();
    expect(h.log.at(-1)).toBe("uncertain:row-1");
    h.log = [];
    const busy = vi.fn(async () => new Response("{}", { status: 429 }));
    expect((await guardedFetch(busy as never)("https://api.anthropic.com/v1/messages", post({ model: "m", max_tokens: 5 }))).status).toBe(429);
    await flush();
    expect(h.log).toEqual([expect.stringMatching(/^reserve:/), "release:row-1"]);
    h.log = [];
    await guardedFetch(vi.fn(async () => new Response("{}")) as never)("https://api.anthropic.com/v1/messages/count_tokens", post({ model: "m" }));
    expect(h.log).toEqual([]);
  });

  it("releases a request aborted before it was sent, and settles a stream cut off midway at what it received (S9)", async () => {
    const ctl = new AbortController();
    ctl.abort();
    const inner = vi.fn(async () => { throw Object.assign(new Error("This operation was aborted"), { name: "AbortError" }); });
    await expect(guardedFetch(inner as never)("https://api.anthropic.com/v1/messages", { ...post({ model: "m", max_tokens: 5, stream: true }), signal: ctl.signal })).rejects.toThrow(/abort/);
    await flush();
    expect(h.log.at(-1)).toBe("release:row-1");
    h.log = [];
    const text = { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "x".repeat(300) } };
    const res = await guardedFetch(vi.fn(async () => new Response(sse([START, text]), { headers: { "content-type": "text/event-stream" } })) as never)("https://api.anthropic.com/v1/messages", post({ model: "claude-opus-5-5", max_tokens: 500, stream: true }));
    const reader = res.body!.getReader();
    await reader.read();
    await reader.read();
    await reader.cancel();
    await flush();
    // 1,200 input tokens from message_start, and at least 100 output tokens for the 300 characters streamed.
    expect(h.log.at(-1)).toBe(`settle:row-1:${claudeMicros("claude-opus-5-5", { input_tokens: 1200, cache_read_input_tokens: 0, output_tokens: 100 })}`);
  });

  it("in enforce answers a refusal with a 400 the SDK won't retry, without sending", async () => {
    vi.stubEnv("COST_GUARD_MODE", "enforce");
    h.answer = { ok: false, refused: "system_ceiling", periodMicros: 1, ceilingMicros: 1 };
    const inner = vi.fn();
    const res = await guardedFetch(inner as never)("https://api.anthropic.com/v1/messages", post({ model: "m", max_tokens: 5, stream: true }));
    expect(res.status).toBe(400);
    expect(res.headers.get("x-socia-cost-refused")).toBe("system_ceiling");
    expect(inner).not.toHaveBeenCalled();
  });
});

describe("sseUsage and usageUnits", () => {
  it("reads the id and merges start and delta usage, across chunk boundaries", () => {
    const r = sseUsage();
    const s = `data: ${JSON.stringify(START)}\n\ndata: ${JSON.stringify(DELTA)}\n\n`;
    r.push(s.slice(0, 17)); r.push(s.slice(17));
    expect(r.result()).toEqual({ id: "msg_s1", model: "claude-opus-5-5", usage: { input_tokens: 1200, cache_read_input_tokens: 0, output_tokens: 300 }, stop: "end_turn", textChars: 0 });
    expect(usageUnits({ input_tokens: 1, output_tokens: 2, server_tool_use: { web_search_requests: 1 } }, "end_turn")).toMatchObject({ tokens_in: 1, tokens_out: 2, web_searches: 1, stop_reason: "end_turn" });
  });
});
