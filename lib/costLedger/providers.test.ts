// Every paid provider call outside Claude goes through the cost guard: the reservation is made BEFORE the
// provider is called and settled after it; a refusal the provider didn't bill is released and an unknown
// outcome is uncertain; a repeated key never spends twice. (Claude: ./claude.test.ts. Vizard end to end against
// the real tables: supabase/tests/costLedgerProviders.test.ts. Microlink: lib/studioClips/pageCapture.ledger.test.ts.)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ log: [] as string[], answers: [] as unknown[], submit: null as null | (() => Promise<unknown>) }));
vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); }, NextResponse: { json: () => null } }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));
vi.mock("@/lib/providerAlarm", async (orig) => ({ ...(await orig<typeof import("@/lib/providerAlarm")>()), raiseAdminAlarm: vi.fn(async () => {}) }));
vi.mock("./store", async (orig) => ({
  ...(await orig<typeof import("./store")>()),
  guardReserve: vi.fn(async (e: { micros: number; key: string | null; provider: string }) => {
    h.log.push(`reserve:${e.provider}:${e.micros}${e.key && !e.key.startsWith("reserve:op:") ? `:${e.key}` : ""}`);
    return h.answers.shift() ?? { ok: true, id: "row", created: true, status: "reserved", wouldRefuse: null, periodMicros: 0, ceilingMicros: null };
  }),
  settleCost: vi.fn(async (id: string, micros: number | null) => { h.log.push(`settle:${micros}`); return { id, status: "settled", changed: true }; }),
  releaseCost: vi.fn(async (id: string) => { h.log.push("release"); return { id, status: "released", changed: true }; }),
  releaseByKey: vi.fn(async (key: string) => { h.log.push(`release-key:${key}`); return { id: "k", status: "released", changed: true }; }),
  markUncertain: vi.fn(async (id: string) => { h.log.push("uncertain"); return { id, status: "uncertain", changed: true }; }),
  adjustCost: vi.fn(async (id: string, actual: number, key: string) => { h.log.push(`adjust:${actual}:${key}`); return { id: "adj", created: true, deltaMicros: 0, refused: null }; }),
  recordCost: vi.fn(async () => { h.log.push("record"); return null; }),
}));
vi.mock("@/lib/generation/higgsfield", async (orig) => ({
  ...(await orig<typeof import("@/lib/generation/higgsfield")>()),
  generationProvider: () => ({ name: "higgsfield", submit: async () => { h.log.push("provider"); return h.submit ? h.submit() : { providerRequestId: "hf-1", statusUrl: null }; }, status: async () => ({ status: "processing" }) }),
}));

import { composeMusic } from "@/lib/music/elevenMusic";
import { speakLine } from "@/lib/voiceover/elevenlabs";
import { withTranscriptionCost, LONGEST_AUDIO_SECONDS } from "@/lib/transcribe/cost";
import { generationReserveKey, generationReserveSpec, submitGenerationJob, type GenerationJobRow } from "@/lib/generation/server";
import { GenerationError } from "@/lib/generation/provider";
import { musicMicros, transcriptionMicros, voiceMicros } from "@/lib/aiSpend";
import type { TranscriptionProvider } from "@/lib/transcribe/types";
import { clipCostScope, withCostRecording } from "@/lib/clipper/cost";
import { withCostContext } from "./guard";

const OWNER = "11111111-2222-4333-8444-555555555555";
const flush = () => new Promise((r) => setTimeout(r, 0));
const fetchLogged = (res: () => Response | Promise<Response>) => vi.fn(async () => { h.log.push("provider"); return res(); });

beforeEach(() => { h.log = []; h.answers = []; h.submit = null; vi.stubEnv("ELEVENLABS_API_KEY", "k"); vi.stubEnv("COST_GUARD_MODE", "shadow"); vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("ElevenLabs music", () => {
  it("reserves the track's price before asking, and settles after", async () => {
    vi.stubGlobal("fetch", fetchLogged(() => new Response(new Uint8Array(4000), { status: 200 })));
    await composeMusic({ prompt: "calm", seconds: 30, ownerId: OWNER });
    await vi.waitFor(() => expect(h.log).toEqual([`reserve:elevenlabs:${musicMicros(30)}`, "provider", `settle:${musicMicros(30)}`]));
  });
  it("releases a busy answer and marks a lost connection uncertain", async () => {
    vi.stubGlobal("fetch", fetchLogged(() => new Response("busy", { status: 429 })));
    await expect(composeMusic({ prompt: "calm", seconds: 30 })).rejects.toThrow(/busy/);
    await vi.waitFor(() => expect(h.log.at(-1)).toBe("release"));
    h.log = [];
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("socket"); }));
    await expect(composeMusic({ prompt: "calm", seconds: 30 })).rejects.toThrow();
    await vi.waitFor(() => expect(h.log.at(-1)).toBe("uncertain"));
  });
  it("in enforce never asks when refused", async () => {
    vi.stubEnv("COST_GUARD_MODE", "enforce");
    h.answers = [{ ok: false, refused: "system_ceiling", periodMicros: 1, ceilingMicros: 1 }];
    const f = fetchLogged(() => new Response(new Uint8Array(4000)));
    vi.stubGlobal("fetch", f);
    // The route answers it as a busy service (429), with no credits used.
    await expect(composeMusic({ prompt: "calm", seconds: 30 })).rejects.toMatchObject({ kind: "busy" });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("ElevenLabs voice", () => {
  it("reserves the line's characters before asking, and settles after; a rejected line is released", async () => {
    vi.stubGlobal("fetch", fetchLogged(() => Response.json({ audio_base64: Buffer.from("mp3").toString("base64"), alignment: null })));
    await speakLine({ text: "Hello there", voiceId: "v1", ownerId: OWNER });
    await vi.waitFor(() => expect(h.log).toEqual([`reserve:elevenlabs:${voiceMicros(11)}`, "provider", `settle:${voiceMicros(11)}`]));
    h.log = [];
    vi.stubGlobal("fetch", fetchLogged(() => new Response("bad", { status: 422 })));
    await expect(speakLine({ text: "Hello there", voiceId: "v1" })).rejects.toThrow();
    await vi.waitFor(() => expect(h.log.at(-1)).toBe("release"));
  });
});

describe("AssemblyAI transcription", () => {
  const inner = (status: "done" | "error" = "done", heardMs = 61_000): TranscriptionProvider => ({
    name: "assemblyai", configured: () => true,
    submit: async () => { h.log.push("provider"); return { provider: "assemblyai", id: "t1" }; },
    poll: async () => (status === "done" ? { status: "done", transcript: { provider: "assemblyai", language: "en", text: "", words: [], durationMs: heardMs, createdAt: "" } } : { status: "error", error: "x" }),
  });

  it("reserves the audio's known length before submitting and settles at it (the recorder's own figure)", async () => {
    const p = withTranscriptionCost(inner());
    const job = await p.submit("https://a", { ownerId: OWNER, costSeconds: 60 });
    await vi.waitFor(() => expect(h.log).toEqual([`reserve:assemblyai:${transcriptionMicros(60)}`, "provider", `settle:${transcriptionMicros(60)}`]));
    await p.poll(job);
    await flush();
    expect(h.log.some((l) => l.startsWith("adjust:"))).toBe(false);
  });

  it("reserves the longest audio when the length isn't known, never nothing, and corrects it from the transcript", async () => {
    const p = withTranscriptionCost(inner());
    const job = await p.submit("https://a");
    expect(h.log[0]).toBe(`reserve:assemblyai:${transcriptionMicros(LONGEST_AUDIO_SECONDS)}`);
    await p.poll(job);
    await vi.waitFor(() => expect(h.log.at(-1)).toBe(`adjust:${transcriptionMicros(61)}:adjust:assemblyai:t1`));
  });

  it("with costNoWait, never waits for the reservation (a ledger that hangs costs the submission nothing)", async () => {
    const { guardReserve } = await import("./store");
    vi.mocked(guardReserve).mockImplementationOnce(() => new Promise(() => {}));
    const began = Date.now();
    await withTranscriptionCost(inner()).submit("https://a", { costSeconds: 30, costNoWait: true });
    expect(Date.now() - began).toBeLessThan(200);
    expect(h.log).toContain("provider");
  });
});

describe("Vizard from the create route, job not known yet", () => {
  it("in enforce reserves at the price bound from the route's minutes, never no_estimate, and releases it for the exact record (M1)", async () => {
    vi.stubEnv("COST_GUARD_MODE", "enforce");
    const p = withCostRecording({ name: "vizard", submitJob: async () => { h.log.push("provider"); return { providerJobId: "vz-x" }; }, getJobStatus: async () => ({ status: "processing" }), getClips: async () => [] });
    const { accepted } = await withCostContext({ ownerId: OWNER, creditsPaid: true, mediaSeconds: 12 * 60 },
      () => clipCostScope(null, () => p.submitJob({ kind: "youtube", url: "https://u" }, { clipModel: "clip_v2" } as never), { from: () => { throw new Error("no lookup"); } }, { ownerId: OWNER }));
    // 12 minutes of clip_v2 at the placeholder price: $0.75.
    expect(h.log[0]).toMatch(/^reserve:vizard:750000:reserve:vizard:placeholder:/);
    expect(h.log[1]).toBe("provider");
    // Not settled by the guard: the route records the exact row, and the placeholder is released.
    expect(accepted).toEqual(["vz-x"]);
    // Released by its key, whatever the reservation call answered.
    await vi.waitFor(() => expect(h.log.some((l) => l.startsWith("release-key:reserve:vizard:placeholder:"))).toBe(true));
  });
});

describe("Vizard from the create route, a submit that fails", () => {
  const run = async (fail: () => never) => {
    const p = withCostRecording({ name: "vizard", submitJob: async () => fail(), getJobStatus: async () => ({ status: "processing" }), getClips: async () => [] });
    await expect(withCostContext({ ownerId: OWNER, creditsPaid: true, mediaSeconds: 12 * 60 },
      () => clipCostScope(null, () => p.submitJob({ kind: "youtube", url: "https://u" }, { clipModel: "clip_v2" } as never), { from: () => { throw new Error("no lookup"); } }, { ownerId: OWNER }))).rejects.toThrow();
  };

  it("after sending (Vizard may have accepted it): the placeholder is released and an uncertain row of its own is kept (item 4)", async () => {
    await run(() => { throw new Error("socket hang up"); });
    await vi.waitFor(() => expect(h.log.some((l) => l.startsWith("reserve:vizard:750000:reserve:vizard:request:"))).toBe(true));
    await vi.waitFor(() => expect(h.log.at(-1)).toBe("uncertain"));
    expect(h.log.some((l) => l.startsWith("release-key:reserve:vizard:placeholder:"))).toBe(true);
  });

  it("refused or busy: only the placeholder's release", async () => {
    const { ClipperError } = await import("@/lib/clipper/provider");
    await run(() => { throw new ClipperError("busy", "4003", true); });
    await vi.waitFor(() => expect(h.log.some((l) => l.startsWith("release-key:"))).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.log.some((l) => l.includes("vizard:request:"))).toBe(false);
    expect(h.log).not.toContain("uncertain");
  });
});

describe("Higgsfield generations", () => {
  const job: GenerationJobRow = {
    id: "00000000-0000-4000-8000-000000000001", user_id: OWNER, workspace_id: null, kind: "text_to_video", model: "kling-3.0-standard", prompt: "a cup",
    input_image_path: null, input: { durationSec: 5, quotedUsd: 0.357 }, idea: null, provider: "higgsfield", provider_request_id: null,
    status: "queued", credits_reserved: 54, credits_charged: null, error: null, created_at: new Date().toISOString(), updated_at: "", last_polled_at: null, finished_at: null,
  } as unknown as GenerationJobRow;
  const svc = {
    from: () => {
      const q = { update: () => q, eq: () => q, in: () => q, select: () => q, maybeSingle: async () => ({ data: { ...job, status: "processing" }, error: null }) };
      return q;
    },
  };

  it("reserves the job's quote as credit-paid work with numbered attempts, before submitting", async () => {
    expect(generationReserveSpec(job)).toMatchObject({ provider: "higgsfield", estimateMicros: 357_000, creditsPaid: true, key: `generation_job:${job.id}`, attempts: 60 });
    expect(generationReserveKey(job.id)).toBe(`reserve:generation_job:${job.id}`);
    await submitGenerationJob(svc, job);
    expect(h.log).toEqual([`reserve:higgsfield:357000:reserve:generation_job:${job.id}#0`, "provider"]);
  });

  it("releases a busy submission, and a second submission of an open attempt never reaches Higgsfield in enforce", async () => {
    h.submit = async () => { throw new GenerationError("busy", "busy", true); };
    await submitGenerationJob(svc, job);
    expect(h.log.at(-1)).toBe("release");
    h.log = [];
    h.submit = null;
    vi.stubEnv("COST_GUARD_MODE", "enforce");
    h.answers = [{ ok: true, id: "first", created: false, status: "reserved", wouldRefuse: null, periodMicros: null, ceilingMicros: null }];
    const out = await submitGenerationJob(svc, job);
    expect(out.status).toBe("queued");
    expect(h.log).not.toContain("provider");
  });
});
