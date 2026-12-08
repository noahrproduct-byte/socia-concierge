// S10: the guarded client's fetch through the real Anthropic SDK, against a local fake API that streams SSE.
// Everything a caller can do with a stream (.on("text"), .finalMessage(), .withResponse(), async iteration,
// abort) must give the caller exactly what an unguarded client gives, and an abort must close the upstream.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ log: [] as string[] }));
vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); }, NextResponse: { json: () => null } }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));
vi.mock("./store", async (orig) => ({
  ...(await orig<typeof import("./store")>()),
  guardReserve: vi.fn(async () => { h.log.push("reserve"); return { ok: true, id: "row-s", created: true, status: "reserved", wouldRefuse: null, periodMicros: 0, ceilingMicros: null }; }),
  settleCost: vi.fn(async (id: string, micros: number | null) => { h.log.push(`settle:${micros}`); return { id, status: "settled", changed: true }; }),
  releaseCost: vi.fn(async (id: string) => { h.log.push("release"); return { id, status: "released", changed: true }; }),
  markUncertain: vi.fn(async (id: string) => { h.log.push("uncertain"); return { id, status: "uncertain", changed: true }; }),
}));

import { guardedFetch } from "./claude";

const WORDS = ["Hello", " there", ", how", " are", " you", "?"];
const events = (): { event: string; data: Record<string, unknown> }[] => [
  { event: "message_start", data: { type: "message_start", message: { id: "msg_sdk_1", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 25, output_tokens: 1 } } } },
  { event: "content_block_start", data: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } },
  ...WORDS.map((w) => ({ event: "content_block_delta", data: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: w } } })),
  { event: "content_block_stop", data: { type: "content_block_stop", index: 0 } },
  { event: "message_delta", data: { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 12 } } },
  { event: "message_stop", data: { type: "message_stop" } },
];

let server: Server;
let base = "";
const closed: boolean[] = [];

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let done = false;
    req.on("data", () => {});
    res.on("close", () => { closed.push(done); });
    res.writeHead(200, { "content-type": "text/event-stream", "request-id": "req_1" });
    const list = events();
    let i = 0;
    const tick = () => {
      if (res.destroyed) return;
      if (i >= list.length) { done = true; res.end(); return; }
      const e = list[i++];
      res.write(`event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`);
      setTimeout(tick, 5);
    };
    tick();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { h.log = []; vi.stubEnv("COST_GUARD_MODE", "shadow"); });

const clients = () => ({
  plain: new Anthropic({ apiKey: "test", baseURL: base, maxRetries: 0, fetch }),
  guarded: new Anthropic({ apiKey: "test", baseURL: base, maxRetries: 0, fetch: guardedFetch(fetch) }),
});
const params = { model: "claude-sonnet-5-5", max_tokens: 100, messages: [{ role: "user" as const, content: "hi" }] };

async function everything(c: Anthropic) {
  const texts: string[] = [];
  const s1 = c.messages.stream(params);
  s1.on("text", (t) => texts.push(t));
  const final = await s1.finalMessage();
  const { data, response } = await c.messages.create({ ...params, stream: true }).withResponse();
  const iterated: unknown[] = [];
  for await (const ev of data) iterated.push(ev);
  const iter2: unknown[] = [];
  for await (const ev of c.messages.stream(params)) iter2.push(ev);
  return { texts, final, iterated, iter2, status: response.status, contentType: response.headers.get("content-type") };
}

describe("a stream through the real SDK", () => {
  it("gives the caller exactly what an unguarded client gives, and is reserved and settled around it", async () => {
    const { plain, guarded } = clients();
    const want = await everything(plain);
    expect(h.log).toEqual([]);
    const got = await everything(guarded);
    expect(got).toEqual(want);
    expect(got.texts.join("")).toBe(WORDS.join(""));
    // And byte for byte, below the SDK.
    const init = { method: "POST", body: JSON.stringify({ ...params, stream: true }), headers: { "content-type": "application/json" } };
    const raw = new Uint8Array(await (await fetch(`${base}/v1/messages`, init)).arrayBuffer());
    const through = new Uint8Array(await (await guardedFetch(fetch)(`${base}/v1/messages`, init)).arrayBuffer());
    expect(Buffer.from(through).equals(Buffer.from(raw))).toBe(true);
    await vi.waitFor(() => expect(h.log.filter((l) => l === "reserve")).toHaveLength(4));
    await vi.waitFor(() => expect(h.log.filter((l) => l.startsWith("settle:"))).toHaveLength(4));
  });

  it("closes the upstream when the caller aborts, and settles at what was received", async () => {
    const { guarded } = clients();
    closed.length = 0;
    const s = guarded.messages.stream(params);
    await new Promise<void>((r) => s.on("text", () => r()));
    s.abort();
    await s.finalMessage().catch(() => undefined);
    await vi.waitFor(() => expect(closed).toEqual([false]));
    await vi.waitFor(() => expect(h.log.some((l) => l.startsWith("settle:") || l === "uncertain")).toBe(true));
    // Something arrived (the start and some text): it is settled at that, never at the whole estimate.
    expect(h.log.find((l) => l.startsWith("settle:"))).toBeDefined();
  });
});
