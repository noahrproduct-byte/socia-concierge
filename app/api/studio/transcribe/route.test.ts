import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeClipsTable } from "@/lib/studioClips/fakeClips.testkit";

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const FP = "c".repeat(64);
const words = { provider: "assemblyai", language: "en", text: "hi", words: [{ text: "hi", startMs: 0, endMs: 300, confidence: 1 }], durationMs: 4000, createdAt: "2026-12-07T00:00:00Z" };

const state = { table: fakeClipsTable(), ownerId: OWNER, removed: [] as string[] };
const transcribeUrl = vi.fn(async () => words);
const recorded: number[] = [];
const events: Record<string, unknown>[] = [];

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: MEMBER } } }) },
  }),
}));
vi.mock("@/lib/studioClips/storage", () => ({
  storageClient: () => ({ storage: { from: () => ({ remove: async (p: string[]) => { state.removed.push(...p); return {}; }, list: async () => ({ data: [{ metadata: { size: 44 + 32_000 * 4 } }] }) }) } }),
  signUrls: async (_c: unknown, paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://signed.example/${p}`])),
}));
vi.mock("@/lib/context", () => ({ resolveContext: async () => ({ client: state.table.client, ownerId: state.ownerId }) }));
vi.mock("@/lib/transcribe", () => ({ getTranscriptionProvider: () => ({ name: "assemblyai" }), transcribeUrl: (...a: unknown[]) => transcribeUrl(...(a as [])) }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({}), getUsage: async () => ({ content_studio: { remaining: 5 }, content_generation: { remaining: 5 } }) }));
vi.mock("@/lib/credits/usage", () => ({ withCredits: (u: unknown) => u }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/aiUsage", () => ({ recordTranscription: (_o: string, _p: string, s: number) => { recorded.push(s); } }));
vi.mock("@/lib/transcribe/limits", () => ({ MAX_TRANSCRIBE_SECONDS: 600, isExpectedWav: () => true, wavSeconds: () => 4 }));
vi.mock("@/lib/events", () => ({ trackEvent: async (_c: unknown, _u: string, name: string, props: Record<string, unknown>) => { events.push({ name, ...props }); } }));

import { POST } from "./route";

const call = (body: Record<string, unknown>) => POST(new Request("http://x/api/studio/transcribe", { method: "POST", body: JSON.stringify(body) }));

describe("quick transcribe reuses the owner's footage", () => {
  beforeEach(() => {
    transcribeUrl.mockClear(); recorded.length = 0; events.length = 0; state.removed.length = 0; state.ownerId = OWNER;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(256))));
  });

  it("a file the owner's footage has words for is answered with no provider call", async () => {
    state.table = fakeClipsTable([{ id: "k1", user_id: OWNER, fingerprint: FP, transcript: words, card: null, facts: null, created_at: "2026-12-01" }]);
    const res = await call({ path: `${MEMBER}/quick/x/audio.wav`, fingerprint: FP });
    const j = await res.json();
    expect(j).toEqual({ transcript: words, reused: true });
    expect(transcribeUrl).not.toHaveBeenCalled();
    expect(recorded).toEqual([]);
    expect(state.removed).toEqual([`${MEMBER}/quick/x/audio.wav`]);
    expect(events).toEqual([expect.objectContaining({ name: "analysis_reused", reused: true, feature: "transcribe" })]);
  });

  it("another owner's footage is never read: that request pays", async () => {
    state.table = fakeClipsTable([{ id: "k1", user_id: "44444444-4444-4444-8444-444444444444", fingerprint: FP, transcript: words, card: null, facts: null, created_at: "2026-12-01" }]);
    const res = await call({ path: `${MEMBER}/quick/x/audio.wav`, fingerprint: FP });
    expect((await res.json()).reused).toBeUndefined();
    expect(transcribeUrl).toHaveBeenCalledTimes(1);
    expect(recorded).toHaveLength(1);
  });

  it("without a fingerprint, or with none on record, it transcribes as before", async () => {
    state.table = fakeClipsTable([]);
    await call({ path: `${MEMBER}/quick/x/audio.wav` });
    await call({ path: `${MEMBER}/quick/y/audio.wav`, fingerprint: FP });
    expect(transcribeUrl).toHaveBeenCalledTimes(2);
  });
});
