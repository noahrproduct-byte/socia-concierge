// lib/aiUsage.ts writes every call to the cost ledger as well, and keeps its
// product_events and ai_spend writes exactly as they were.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  trackEvent: vi.fn(async () => undefined),
  addSpend: vi.fn(async () => undefined),
  addJobSpend: vi.fn(async () => undefined),
  recordCost: vi.fn(async () => null),
}));
// Inside a request, next/server after() queues work for after the response; outside one it throws.
const req = vi.hoisted(() => ({ on: false, queued: [] as (() => unknown)[] }));

vi.mock("next/server", () => ({
  after: (fn: () => unknown) => {
    if (!req.on) throw new Error("outside a request");
    req.queued.push(fn);
  },
}));
vi.mock("./events", () => ({ trackEvent: h.trackEvent }));
vi.mock("./aiSpend", async (orig) => ({ ...(await orig<typeof import("./aiSpend")>()), addSpend: h.addSpend }));
vi.mock("./jobBudget", async (orig) => ({ ...(await orig<typeof import("./jobBudget")>()), addJobSpend: h.addJobSpend }));
vi.mock("./costLedger/store", () => ({ recordCost: h.recordCost }));

import { recordAiUsage, recordMusic, recordTranscription, recordVoice } from "./aiUsage";
import { claudeMicros, musicMicros, transcriptionMicros, voiceMicros } from "./aiSpend";
import { runAsJob } from "./jobBudget";
import { markCall } from "./ai/callMeta";

const OWNER = "11111111-2222-4333-8444-555555555555";
const res = { model: "claude-sonnet-5-5", usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 200, cache_creation_input_tokens: 0 } };

beforeEach(() => { for (const f of Object.values(h)) f.mockClear(); req.on = false; req.queued = []; vi.unstubAllEnvs(); });

describe("AI usage into the cost ledger", () => {
  it("records a person's Claude call in all three places", async () => {
    recordAiUsage(OWNER, "caption", res);
    const micros = claudeMicros(res.model, res.usage);
    expect(h.trackEvent).toHaveBeenCalledWith(null, OWNER, "ai_usage", {
      feature: "caption", model: "claude-sonnet-5-5", input_tokens: 1000, output_tokens: 500,
      cache_read_input_tokens: 200, cache_creation_input_tokens: 0, web_search_requests: null,
      // The same figure the month's total gets, on the dated row.
      micros,
    });
    expect(h.addSpend).toHaveBeenCalledWith(OWNER, micros);
    expect(h.addJobSpend).not.toHaveBeenCalled();
    expect(h.recordCost).toHaveBeenCalledTimes(1);
    expect(h.recordCost).toHaveBeenCalledWith(expect.objectContaining({
      ownerId: OWNER, provider: "anthropic", feature: "caption", model: "claude-sonnet-5-5", source: "user", job: null, micros,
      units: expect.objectContaining({ tokens_in: 1000, tokens_out: 500, cache_read: 200, cache_write: 0 }),
    }));
  });

  it("marks a call inside an automatic job as background, and records system work that has no owner", async () => {
    await runAsJob("niche-scan", async () => { recordAiUsage(null, "niche_scan", res); });
    expect(h.addJobSpend).toHaveBeenCalledTimes(1);
    // No owner: still no product event or month counter, as before; the ledger has it.
    expect(h.trackEvent).not.toHaveBeenCalled();
    expect(h.addSpend).not.toHaveBeenCalled();
    expect(h.recordCost).toHaveBeenCalledWith(expect.objectContaining({ ownerId: null, source: "background", job: "niche-scan", feature: "niche_scan" }));
  });

  it("carries #502's task, stop reason, retry marker and duration, and the cache write's 5m / 1h split", () => {
    const usage = { input_tokens: 500, output_tokens: 9000, cache_read_input_tokens: 0, cache_creation_input_tokens: 3000, cache_creation: { ephemeral_5m_input_tokens: 1000, ephemeral_1h_input_tokens: 2000 } };
    const retried = markCall({ model: "claude-sonnet-5-5", stop_reason: "end_turn", usage }, { retried: true, ms: 4321.4 });
    recordAiUsage(OWNER, "content_plan", retried, { task: "content_plan" as never });
    const entry = (h.recordCost.mock.calls[0] as unknown[])[0] as { micros: number; units: Record<string, unknown> };
    expect(entry.micros).toBe(claudeMicros("claude-sonnet-5-5", usage));
    expect(entry.units).toMatchObject({ retried: true, task: "content_plan", stop_reason: "end_turn", duration_ms: 4321, cache_write: 3000, cache_write_5m: 1000, cache_write_1h: 2000 });
    // product_events gets exactly #502's props, nothing the ledger added.
    const props = (h.trackEvent.mock.calls[0] as unknown[])[3] as Record<string, unknown>;
    expect(props).not.toHaveProperty("cache_write_1h");
    expect(props).toMatchObject({ retried: true, task: "content_plan", duration_ms: 4321 });
    // Without the marker the row says nothing about a retry.
    h.recordCost.mockClear();
    recordAiUsage(OWNER, "caption", res);
    expect(((h.recordCost.mock.calls[0] as unknown[])[0] as { units: Record<string, unknown> }).units).not.toHaveProperty("retried");
  });

  it("in shadow (the default), records transcription, music and voice with their providers exactly as before when no reservation was made for them", () => {
    recordTranscription(OWNER, "clipper", 600);
    recordMusic(OWNER, 30);
    recordVoice(OWNER, 1200);
    const rows = h.recordCost.mock.calls.map((c) => (c as unknown[])[0] as { provider: string; feature: string; micros: number });
    expect(rows.map((r) => [r.provider, r.feature, r.micros])).toEqual([
      ["assemblyai", "transcribe", transcriptionMicros(600)],
      ["elevenlabs", "music_track", musicMicros(30)],
      ["elevenlabs", "voiceover", voiceMicros(1200)],
    ]);
    // Written exactly as main writes them: no reservation key.
    for (const c of h.recordCost.mock.calls) expect((c as unknown[])[2]).toBeUndefined();
    expect(h.addSpend.mock.calls).toEqual([[OWNER, transcriptionMicros(600)], [OWNER, musicMicros(30)], [OWNER, voiceMicros(1200)]]);
  });

  it("with the guard off, records transcription, music and voice with their providers", () => {
    vi.stubEnv("COST_GUARD_MODE", "off");
    recordTranscription(OWNER, "clipper", 600);
    recordMusic(OWNER, 30);
    recordVoice(OWNER, 1200);
    const rows = h.recordCost.mock.calls.map((c) => (c as unknown[])[0] as { provider: string; feature: string; micros: number });
    expect(rows.map((r) => [r.provider, r.feature, r.micros])).toEqual([
      ["assemblyai", "transcribe", transcriptionMicros(600)],
      ["elevenlabs", "music_track", musicMicros(30)],
      ["elevenlabs", "voiceover", voiceMicros(1200)],
    ]);
    expect(h.addSpend.mock.calls).toEqual([[OWNER, transcriptionMicros(600)], [OWNER, musicMicros(30)], [OWNER, voiceMicros(1200)]]);
  });

  it("inside a request, writes all three after the response, not before", async () => {
    req.on = true;
    recordAiUsage(OWNER, "caption", res);
    expect(h.recordCost).not.toHaveBeenCalled();
    expect(h.trackEvent).not.toHaveBeenCalled();
    expect(h.addSpend).not.toHaveBeenCalled();
    expect(req.queued).toHaveLength(2); // the ledger, then the existing product_events + ai_spend pair
    for (const fn of req.queued) await fn();
    expect(h.recordCost).toHaveBeenCalledWith(expect.objectContaining({ ownerId: OWNER, provider: "anthropic", feature: "caption", source: "user" }));
    expect(h.trackEvent).toHaveBeenCalledTimes(1);
    expect(h.addSpend).toHaveBeenCalledWith(OWNER, claudeMicros(res.model, res.usage));
  });

  it("records nothing anywhere for a response without usage", () => {
    recordAiUsage(OWNER, "ask", { content: [] });
    recordTranscription(OWNER, "x", 0);
    expect(h.recordCost).not.toHaveBeenCalled();
    expect(h.trackEvent).not.toHaveBeenCalled();
  });
});
