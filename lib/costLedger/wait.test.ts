// M2: what the guard costs a call in waiting, with a ledger that never answers. Every wrapped paid call must
// return the provider's result within the provider's own time plus at most RESERVE_BUDGET_MS (2 s) when the
// reservation and the plan lookup hang forever, and with ~0 added when only the settle (and everything after
// the call) hangs. The providers here answer at once, so the elapsed time is the guard's alone.
import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ hang: new Set<string>() }));
const never = () => new Promise<never>(() => {});
vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); }, NextResponse: { json: () => null } }));
vi.mock("@/lib/providerAlarm", async (orig) => ({ ...(await orig<typeof import("@/lib/providerAlarm")>()), raiseAdminAlarm: vi.fn(async () => {}) }));
vi.mock("@/lib/entitlements", async (orig) => ({ ...(await orig<typeof import("@/lib/entitlements")>()), getEntitlements: () => (h.hang.has("plan") ? never() : Promise.resolve({ plan: "growth" })) }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: (fn: string) => (h.hang.has(fn) || h.hang.has("*")
      ? never()
      : Promise.resolve({ data: [{ entry_id: "row-1", entry_status: fn === "socia_cost_guard_reserve" ? "reserved" : "settled", created: true, refused: null, would_refuse: null, changed: true }], error: null })),
    from: () => { const q: Record<string, unknown> = {}; for (const k of ["select", "eq", "in", "order", "limit", "update", "is"]) q[k] = () => q; q.maybeSingle = never; q.single = never; q.then = (r: (v: unknown) => void) => r({ data: [], error: null }); return q; },
  }),
}));
vi.mock("@/lib/generation/higgsfield", async (orig) => ({
  ...(await orig<typeof import("@/lib/generation/higgsfield")>()),
  generationProvider: () => ({ name: "higgsfield", submit: async () => ({ providerRequestId: "hf-1", statusUrl: null }), status: async () => ({ status: "processing" }) }),
}));

import { retryOnMaxTokens } from "@/lib/anthropic";
import { guardedFetch } from "./claude";
import { composeMusic } from "@/lib/music/elevenMusic";
import { speakLine } from "@/lib/voiceover/elevenlabs";
import { withTranscriptionCost } from "@/lib/transcribe/cost";
import { pageCapture } from "@/lib/studioClips/pageCapture";
import { submitGenerationJob, type GenerationJobRow } from "@/lib/generation/server";
import { withCostRecording, clipCostScope } from "@/lib/clipper/cost";
import { RESERVE_BUDGET_MS, resetGuardState } from "./guard";
import { resetLedgerState } from "./store";

const OWNER = "11111111-2222-4333-8444-555555555555";
const SLACK_MS = 600;

function calls(): Record<string, () => Promise<unknown>> {
  const client = { messages: { create: async () => ({ id: `m${Math.random()}`, model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [], usage: { input_tokens: 1, output_tokens: 1 } }) } } as unknown as Anthropic;
  retryOnMaxTokens(client);
  const sse = () => new Response("event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"s1\",\"usage\":{\"input_tokens\":1}}}\n\n", { headers: { "content-type": "text/event-stream" } });
  const job = { id: "00000000-0000-4000-8000-000000000009", user_id: OWNER, workspace_id: null, kind: "text_to_video", model: "kling-3.0-standard", prompt: "x", input_image_path: null, input: { durationSec: 5, quotedUsd: 0.3 }, idea: null, status: "queued", credits_reserved: 5, created_at: new Date().toISOString() } as unknown as GenerationJobRow;
  const svc = { from: () => { const q: Record<string, unknown> = {}; for (const k of ["update", "eq", "in", "select"]) q[k] = () => q; q.maybeSingle = async () => ({ data: { ...job, status: "processing" }, error: null }); return q; } };
  const vizard = withCostRecording({ name: "vizard", submitJob: async () => ({ providerJobId: "vz" }), getJobStatus: async () => ({ status: "processing" }), getClips: async () => [] });
  const clipJob = { id: "c9", user_id: OWNER, workspace_id: null, source_minutes: 3, options: { clipModel: "clip_v1" }, credits_reserved: 5 } as never;
  return {
    claude: () => client.messages.create({ model: "claude-sonnet-5-5", max_tokens: 10, messages: [] } as never),
    stream: async () => (await guardedFetch(async () => sse())("https://api.anthropic.com/v1/messages", { method: "POST", body: JSON.stringify({ model: "m", max_tokens: 5, stream: true }) })).text(),
    music: () => composeMusic({ prompt: "calm", seconds: 10, ownerId: OWNER }),
    voice: () => speakLine({ text: "Hi", voiceId: "v", ownerId: OWNER }),
    transcribe: () => withTranscriptionCost({ name: "assemblyai", configured: () => true, submit: async () => ({ provider: "assemblyai", id: "t" }), poll: async () => ({ status: "processing" }) }).submit("https://a", { ownerId: OWNER, costSeconds: 30 }),
    microlink: () => pageCapture("https://example.com", OWNER),
    higgsfield: () => submitGenerationJob(svc, job),
    vizard: () => clipCostScope(clipJob, () => vizard.submitJob({ kind: "youtube", url: "u" }, { clipModel: "clip_v1" } as never)),
  };
}

async function timed(): Promise<Record<string, number>> {
  const entries = Object.entries(calls());
  const out = await Promise.all(entries.map(async ([name, fn]) => {
    const began = Date.now();
    await fn();
    return [name, Date.now() - began] as const;
  }));
  return Object.fromEntries(out);
}

beforeEach(() => {
  resetLedgerState(); resetGuardState(); h.hang.clear();
  vi.stubEnv("COST_GUARD_MODE", "shadow"); vi.stubEnv("ELEVENLABS_API_KEY", "k"); vi.stubEnv("MICROLINK_API_KEY", "m");
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes("/v1/music")) return new Response(new Uint8Array(4000), { status: 200 });
    if (url.includes("text-to-speech")) return Response.json({ audio_base64: Buffer.from("mp3").toString("base64"), alignment: null });
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]), { status: 200, headers: { "content-type": "image/jpeg" } });
  }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the wait a guarded call adds", () => {
  it("is at most the 2 s budget when the reservation and the plan lookup hang forever, for every wrapped call", async () => {
    h.hang.add("*").add("plan");
    const t = await timed();
    for (const [name, ms] of Object.entries(t)) expect(ms, name).toBeLessThan(RESERVE_BUDGET_MS + SLACK_MS);
  }, 20_000);

  it("is about nothing when only the settle and the other writes after the call hang", async () => {
    for (const fn of ["socia_cost_settle", "socia_cost_release", "socia_cost_mark_uncertain", "socia_cost_attribute", "socia_cost_record"]) h.hang.add(fn);
    const t = await timed();
    for (const [name, ms] of Object.entries(t)) expect(ms, name).toBeLessThan(150);
  }, 20_000);

  it("stays within the budget in enforce when the plan lookup hangs (it is awaited there, inside the budget)", async () => {
    vi.stubEnv("COST_GUARD_MODE", "enforce");
    h.hang.add("plan");
    const t = await timed();
    for (const [name, ms] of Object.entries(t)) expect(ms, name).toBeLessThan(RESERVE_BUDGET_MS + SLACK_MS);
  }, 20_000);
});
