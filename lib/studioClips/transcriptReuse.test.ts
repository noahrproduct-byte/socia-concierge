import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeClipsTable } from "./fakeClips.testkit";

const recorded: { owner: string; seconds: number }[] = [];
const events: { name: string; props: Record<string, unknown> }[] = [];
vi.mock("@/lib/aiUsage", () => ({ recordTranscription: (owner: string, _p: string, seconds: number) => { if (seconds > 0) recorded.push({ owner, seconds }); }, recordAiUsage: () => undefined }));
vi.mock("@/lib/events", () => ({ trackEvent: async (_c: unknown, _u: string, name: string, props: Record<string, unknown>) => { events.push({ name, props }); } }));
vi.mock("./storage", () => ({ signUrls: async (_c: unknown, paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://signed.example/${p}`])), clipOwnsPath: () => true }));

import { transcribeClips } from "./job";
import { factsFromBrowser, heldTranscript, pendingJob, pickReuse, reuseForNewClip, withSttNote } from "./transcriptReuse";
import type { TranscriptionProvider } from "@/lib/transcribe";
import type { ClipFacts, Transcript } from "./types";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const FP = "a".repeat(64);
const FACTS = { method: "mediabunny", visual: null, audio: { hasAudio: true, rmsDb: -20, peakDb: -3, audibleRatio: 0.8, silences: [], level: "ok" } } as unknown as ClipFacts;
const words: Transcript = { provider: "assemblyai", language: "en", text: "hello there", words: [{ text: "hello", startMs: 0, endMs: 400, confidence: 0.9 }, { text: "there", startMs: 400, endMs: 800, confidence: 0.9 }], durationMs: 5000, createdAt: "2026-12-07T00:00:00Z" };

const clip = (id: string, over: Record<string, unknown> = {}) => ({
  id, project_id: "p1", user_id: OWNER, workspace_id: null, position: 1, fingerprint: FP, name: `${id}.mp4`, mime: "video/mp4", bytes: 1000, duration_s: 5,
  width: 1080, height: 1920, recorded_at: null, source_path: `${OWNER}/p1/${id}/source.mp4`, frames: [], audio_path: `${OWNER}/p1/${id}/audio.wav`,
  facts: FACTS, transcript: null, card: null, status: "uploaded", error: null, expires_at: null, purged_at: null, created_at: `2026-12-0${id.length}T00:00:00Z`, updated_at: "2026-12-07T00:00:00Z",
  ...over,
});

function provider(poll: TranscriptionProvider["poll"] = async () => ({ status: "done", transcript: words })) {
  const p = { name: "assemblyai", configured: () => true, submit: vi.fn(async () => ({ provider: "assemblyai", id: `job-${p.submit.mock.calls.length}` })), poll: vi.fn(poll) };
  return p;
}

/** Runs transcribeClips through its poll waits. */
async function run(client: unknown, prov: ReturnType<typeof provider>, rows: ReturnType<typeof clip>[], deadlineMs = 60_000) {
  const done = transcribeClips(client as never, prov as never, rows as never, Date.now() + deadlineMs, async () => undefined);
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(3000);
  await done;
}

describe("transcripts are made once per file, per owner", () => {
  beforeEach(() => { recorded.length = 0; events.length = 0; vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-07T12:00:00Z")); vi.spyOn(console, "error").mockImplementation(() => undefined); });
  afterEach(() => { vi.useRealTimers(); });

  it("a clip only transcribed at the editor (no card) lends its transcript to a new copy", async () => {
    const t = fakeClipsTable([clip("old", { transcript: words, card: null, project_id: "p0" })]);
    const reuse = await reuseForNewClip(t.client as never, OWNER, FP);
    expect(reuse?.transcript).toEqual(words);
    expect(reuse?.card).toBeNull();
    // Another owner's copy of the same file lends nothing.
    expect(await reuseForNewClip(t.client as never, OTHER, FP)).toBeNull();
  });

  it("pickReuse keeps the newest transcript and the newest current card, wherever each is", () => {
    const card = { detail: 2, subject: "s" } as never;
    const stale = { detail: 1, subject: "old" } as never;
    expect(pickReuse([{ facts: null, transcript: null, card }, { facts: FACTS, transcript: words, card: stale }])).toEqual({ facts: FACTS, transcript: words, card });
    expect(pickReuse([{ facts: FACTS, transcript: null, card: stale }])).toBeNull();
  });

  it("the second clip of the same file in another project is not transcribed again", async () => {
    const t = fakeClipsTable([clip("a1")]);
    const prov = provider();
    await run(t.client, prov, [clip("a1")]);
    expect(prov.submit).toHaveBeenCalledTimes(1);
    expect(t.rows[0].transcript).toEqual(words);

    t.rows.push(clip("b22", { project_id: "p2" }));
    const prov2 = provider();
    await run(t.client, prov2, [clip("b22", { project_id: "p2" })]);
    expect(prov2.submit).not.toHaveBeenCalled();
    expect(prov2.poll).not.toHaveBeenCalled();
    expect(t.rows[1].transcript).toEqual(words);
    expect(recorded).toHaveLength(1);
    expect(events.some((e) => e.name === "analysis_reused" && e.props.reused === true && e.props.feature === "transcribe")).toBe(true);
  });

  it("another owner's file with the same fingerprint is transcribed and paid for on its own", async () => {
    const t = fakeClipsTable([clip("a1", { transcript: words }), clip("x99", { user_id: OTHER })]);
    const prov = provider();
    await run(t.client, prov, [clip("x99", { user_id: OTHER })]);
    expect(prov.submit).toHaveBeenCalledTimes(1);
    expect(recorded).toEqual([{ owner: OTHER, seconds: 5 }]);
  });

  it("a job dropped at the deadline is collected next time, not sent and paid for again", async () => {
    const t = fakeClipsTable([clip("a1")]);
    const slow = provider(async () => ({ status: "processing" }));
    await run(t.client, slow, [clip("a1")], 0);
    expect(slow.submit).toHaveBeenCalledTimes(1);
    expect(t.rows[0].transcript).toBeNull();
    expect(pendingJob(t.rows[0].facts as ClipFacts)).toEqual({ provider: "assemblyai", id: "job-1" });

    const prov = provider();
    await run(t.client, prov, [t.rows[0] as never]);
    expect(prov.submit).not.toHaveBeenCalled();
    expect(prov.poll).toHaveBeenCalledWith({ provider: "assemblyai", id: "job-1" });
    expect(t.rows[0].transcript).toEqual(words);
    // The note goes once the words are in; only the first sending was counted.
    expect(pendingJob(t.rows[0].facts as ClipFacts)).toBeNull();
    expect(recorded).toEqual([{ owner: OWNER, seconds: 5 }]);
  });

  it("a failed transcription keeps nothing, so the next run sends the sound again and works", async () => {
    const t = fakeClipsTable([clip("a1")]);
    const bad = provider(async () => ({ status: "error", error: "audio unreadable" }));
    await run(t.client, bad, [clip("a1")]);
    expect(t.rows[0].transcript).toBeNull();
    expect(pendingJob(t.rows[0].facts as ClipFacts)).toBeNull();

    const prov = provider();
    await run(t.client, prov, [t.rows[0] as never]);
    expect(prov.submit).toHaveBeenCalledTimes(1);
    expect(t.rows[0].transcript).toEqual(words);
  });

  it("a job the provider no longer knows is forgotten, and sent again next time", async () => {
    const t = fakeClipsTable([clip("a1", { facts: withSttNote(FACTS, { provider: "assemblyai", id: "gone" }, new Date("2026-12-07T11:00:00Z")) })]);
    const lost = provider(async () => { throw new Error("AssemblyAI 404: Transcript not found"); });
    await run(t.client, lost, [t.rows[0] as never]);
    expect(lost.submit).not.toHaveBeenCalled();
    expect(pendingJob(t.rows[0].facts as ClipFacts)).toBeNull();
  });

  it("a note older than a week, or one the browser sent, is not trusted", () => {
    const old = withSttNote(FACTS, { provider: "assemblyai", id: "j" }, new Date("2026-11-20T00:00:00Z"));
    expect(pendingJob(old, new Date("2026-12-07T12:00:00Z"))).toBeNull();
    const sent = { ...FACTS, stt: { provider: "assemblyai", id: "someone-elses", at: "2026-12-07T11:00:00Z" } } as ClipFacts;
    expect(pendingJob(factsFromBrowser(sent, FACTS))).toBeNull();
    // The server's own note on the clip survives the browser's measurements.
    const mine = withSttNote(FACTS, { provider: "assemblyai", id: "mine" }, new Date("2026-12-07T11:00:00Z"));
    expect(pendingJob(factsFromBrowser(sent, mine), new Date("2026-12-07T12:00:00Z"))).toEqual({ provider: "assemblyai", id: "mine" });
  });

  it("quick transcribe's lookup reads only the owner's footage", async () => {
    const t = fakeClipsTable([clip("a1", { transcript: words })]);
    expect(await heldTranscript(t.client as never, OWNER, FP)).toEqual(words);
    expect(await heldTranscript(t.client as never, OTHER, FP)).toBeNull();
    expect(await heldTranscript(t.client as never, OWNER, "not-a-fingerprint")).toBeNull();
    expect(await heldTranscript(t.client as never, OWNER, "b".repeat(64))).toBeNull();
  });
});
