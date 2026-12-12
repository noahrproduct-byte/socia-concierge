// S4: a call's own time limit (callTimeout) stands still while the cost guard reserves and runs whole from the
// send, so a slow ledger never shortens it; with no reservation in between it behaves like AbortSignal.timeout.
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); }, NextResponse: { json: () => null } }));
vi.mock("@/lib/costLedger/store", async (orig) => ({
  ...(await orig<typeof import("@/lib/costLedger/store")>()),
  // A ledger that takes 300 ms to reserve.
  guardReserve: vi.fn(async () => { await new Promise((r) => setTimeout(r, 300)); return { ok: true, id: "r", created: true, status: "reserved", wouldRefuse: null, periodMicros: 0, ceilingMicros: null }; }),
  settleCost: vi.fn(async () => null),
}));

import { callTimeout } from "./callTimeout";
import { retryOnMaxTokens } from "@/lib/anthropic";

describe("callTimeout", () => {
  it("ends a call that runs past it, like AbortSignal.timeout", async () => {
    const s = callTimeout(30);
    await new Promise((r) => setTimeout(r, 60));
    expect(s.aborted).toBe(true);
  });

  it("is paused while the guard reserves: a 200 ms limit still gives the call its 200 ms after a 300 ms reservation", async () => {
    const create = vi.fn(async (_p: unknown, o: { signal: AbortSignal }) => {
      await new Promise((r) => setTimeout(r, 100));
      if (o.signal.aborted) throw new Error("aborted");
      return { id: "m", model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [], usage: { input_tokens: 1, output_tokens: 1 } };
    });
    const c = { messages: { create } } as unknown as Anthropic;
    retryOnMaxTokens(c);
    const res = await (c.messages as unknown as { createOnce: (p: unknown, o: unknown) => Promise<unknown> }).createOnce({ model: "claude-sonnet-5-5", max_tokens: 10, messages: [] }, { signal: callTimeout(200) });
    expect(res).toMatchObject({ id: "m" });
  });

  it("gives ElevenLabs its whole time after the reservation too (the voice routes, S4)", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "k");
    vi.stubGlobal("fetch", vi.fn(async (_u: unknown, init: { signal?: AbortSignal }) => {
      await new Promise((r) => setTimeout(r, 100));
      if (init.signal?.aborted) throw new Error("aborted");
      return Response.json({ audio_base64: Buffer.from("mp3").toString("base64"), alignment: null });
    }));
    const { speakLine } = await import("@/lib/voiceover/elevenlabs");
    const out = await speakLine({ text: "Hi", voiceId: "v", signal: callTimeout(200) });
    expect(out.audio.byteLength).toBeGreaterThan(0);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
