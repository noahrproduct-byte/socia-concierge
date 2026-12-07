// A video's transcript and a reading of how it is told (lib/videoObservations/listen.ts transcribeVideo,
// tell.ts tellStory) on the real migrations (PGlite) with the real store. The sound, the bucket, the recogniser
// and the model are stand-ins ("TEST"): nothing is fetched, sent or paid for.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { claudeMicros, transcriptionMicros } from "@/lib/aiSpend";
import { estimateTranscript } from "@/lib/videoObservations/cost";
import { OBSERVATION_LIMITS, fileKey, igKey } from "@/lib/videoObservations/keys";
import { LISTEN_NOTES, TRANSCRIBE, soundPath, transcribeVideo, type ListenDeps, type Recogniser, type SoundFor, type TranscriptMode } from "@/lib/videoObservations/listen";
import { claimObservation, noteTry, readObservation } from "@/lib/videoObservations/store";
import { copyToRemove, noteOf, soundLeft } from "@/lib/videoObservations/listen";
import { STORY, STORY_TRY_NOTES, estimateStory, storyBudget, storyPrompt, tellStory, type StoryAsk, type TellDeps } from "@/lib/videoObservations/tell";
import { STORY_REFUSALS } from "@/lib/videoObservations/story";
import type { Transcript } from "@/lib/videoObservations/transcript";
import type { TranscriptionPoll } from "@/lib/transcribe/types";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = Date.parse("2026-12-06T10:00:00.000Z");
const MODEL = "claude-sonnet-5-5";
const SIGNED = "https://storage.test/signed/TEST-sound";
let n = 0;
const fp = () => (++n).toString(16).padStart(64, "a");
const OWNER = U.O;
const keyOf = (f: string) => fileKey(OWNER, f)!;
const VIDEO_SEC = 12;

/** What the recogniser gives back, in the app's shape (lib/transcribe/types.ts): `count` words over 10 s, a full stop every five. */
const raw = (count: number, heardSec = VIDEO_SEC, provider = "assemblyai") => ({
  provider, language: "en", text: "TEST", createdAt: new Date(T0).toISOString(), durationMs: heardSec * 1000,
  words: Array.from({ length: count }, (_, i) => ({ text: `TESTWORD${i}${i % 5 === 4 ? "." : ""}`, startMs: i * 400, endMs: i * 400 + 300, confidence: 0.9 })),
});
const WAV = new Uint8Array(44 + VIDEO_SEC * 32_000);

type Made = { addSpend: ReturnType<typeof vi.fn>; deps: ListenDeps; put: ReturnType<typeof vi.fn>; sign: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; submit: ReturnType<typeof vi.fn>; poll: ReturnType<typeof vi.fn>; drop: ReturnType<typeof vi.fn>; sound: ReturnType<typeof vi.fn>; held: ReturnType<typeof vi.fn>; clock: { at: number } };
const make = (over: { mode?: TranscriptMode; held?: unknown; sound?: () => Promise<SoundFor>; poll?: (job: { id: string }) => Promise<TranscriptionPoll>; submit?: () => Promise<{ provider: string; id: string }>; put?: () => Promise<void>; drop?: (job: { id: string }) => Promise<{ ok: boolean }>; leftMs?: () => number; at?: number } = {}): Made => {
  const clock = { at: over.at ?? T0 };
  const put = vi.fn(over.put ?? (async () => undefined));
  const sign = vi.fn(async (_path: string, _sec: number) => SIGNED);
  const remove = vi.fn(async (_path: string) => undefined);
  const submit = vi.fn(over.submit ?? (async (_url: string, _o?: { timeoutMs: number }) => ({ provider: "assemblyai", id: "TEST-job-1" })));
  const poll = vi.fn(over.poll ?? (async () => ({ status: "done", transcript: raw(20) }) as TranscriptionPoll));
  // The recogniser's delete of its copy: "drop", to keep it apart from the bucket's remove.
  const drop = vi.fn(over.drop ?? (async (_job: { id: string }) => ({ ok: true })));
  const sound = vi.fn(over.sound ?? (async (): Promise<SoundFor> => ({ ok: true, wav: WAV, seconds: VIDEO_SEC })));
  const held = vi.fn(async (_o: string, _f: string) => over.held ?? null);
  const addSpend = vi.fn(async (_m: number) => undefined);
  const provider: Recogniser = { name: "assemblyai", submit, poll, remove: drop };
  const deps: ListenDeps = { svc, now: () => new Date(clock.at), mode: () => over.mode ?? "pay", held, sound, bucket: { put, sign, remove }, provider: () => provider, addSpend, sleep: async (ms) => { clock.at += ms; }, leftMs: over.leftMs ?? (() => 200_000) };
  return { deps, put, sign, remove, submit, poll, drop, sound, held, clock, addSpend };
};
const row = async (key: string, kind = "transcript", version = 1) => { const r = await readObservation(svc, key, kind as "transcript", version); if (!r.ok) throw new Error(r.error); return r.data; };
const listen = (m: Made, f: string, over: object = {}) => transcribeVideo(m.deps, { key: keyOf(f), ownerId: OWNER, fingerprint: f, videoSec: VIDEO_SEC, ...over });

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("with the setting off", () => {
  it("nothing happens: nothing is read from the editor, no sound is taken, nothing is put, sent or claimed", async () => {
    const f = fp();
    const m = make({ mode: "off", held: raw(20) });
    expect(await listen(m, f)).toEqual({ status: "off", costMicros: 0, spendMicros: 0 });
    expect([m.held, m.sound, m.put, m.sign, m.submit, m.poll, m.remove].map((x) => x.mock.calls.length)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(await row(keyOf(f))).toBeNull();
  });

  it("reuse: only an editor clip's transcript is copied, at no cost; without one nothing is taken, sent or claimed", async () => {
    const f = fp();
    const none = make({ mode: "reuse" });
    expect((await listen(none, f)).status).toBe("nothing_held");
    expect([none.sound, none.put, none.submit].map((x) => x.mock.calls.length)).toEqual([0, 0, 0]);
    expect(await row(keyOf(f))).toBeNull();
    const m = make({ mode: "reuse", held: raw(20) });
    const r = await listen(m, f);
    expect([r.status, r.costMicros, r.spendMicros, r.transcript?.source, r.transcript?.words.length]).toEqual(["copied", 0, 0, "editor_clip", 20]);
    // Asked for this customer's own clips, by the file.
    expect(m.held.mock.calls).toEqual([[OWNER.toLowerCase(), f]]);
    expect([m.sound, m.put, m.submit].map((x) => x.mock.calls.length)).toEqual([0, 0, 0]);
    expect(await row(keyOf(f))).toMatchObject({ status: "ok", costMicros: 0, frames: { from: "editor_clip" }, observations: { source: "editor_clip" } });
  });

  it("an editor clip's transcript whose length does not cover the video is not copied", async () => {
    const f = fp();
    const m = make({ mode: "reuse", held: raw(20, 30) });
    expect((await listen(m, f)).status).toBe("nothing_held");
    expect(await row(keyOf(f))).toBeNull();
    // Paying is allowed: then the video's own sound is sent instead.
    const p = make({ held: raw(20, 30) });
    expect((await listen(p, f)).status).toBe("transcribed");
    expect(p.submit).toHaveBeenCalledTimes(1);
  });
});

describe("paying the recogniser, once", () => {
  it("the sound goes to the private bucket under the customer's folder, the recogniser gets only its signed address, and the sound is removed", async () => {
    const f = fp();
    const m = make();
    const r = await listen(m, f);
    const cost = transcriptionMicros(VIDEO_SEC);
    expect([r.status, r.costMicros, r.spendMicros, r.transcript?.source]).toEqual(["transcribed", cost, cost, "transcribed"]);
    expect(m.put.mock.calls.map((c) => c[0])).toEqual([`${OWNER.toLowerCase()}/dna/${f}.wav`]);
    expect(m.put.mock.calls[0][0]).toBe(soundPath(OWNER.toLowerCase(), f));
    expect(m.sign.mock.calls).toEqual([[soundPath(OWNER.toLowerCase(), f), 600]]);
    // The recogniser is given the bucket's signed address and nothing else: never the Instagram address.
    expect(m.submit.mock.calls).toEqual([[SIGNED, { timeoutMs: TRANSCRIBE.submitMs }]]);
    expect(JSON.stringify(m.submit.mock.calls)).not.toContain("cdninstagram");
    expect(m.remove.mock.calls).toEqual([[soundPath(OWNER.toLowerCase(), f)]]);
    // What it was made from is kept with it: the sound by its length and the job; the sound itself is gone.
    expect(await row(keyOf(f))).toMatchObject({ status: "ok", attempts: 1, costMicros: cost, model: "assemblyai", frames: { sound: { seconds: VIDEO_SEC }, job: { provider: "assemblyai", id: "TEST-job-1", ended: "answered" } } });
    expect(JSON.stringify((await row(keyOf(f)))!.frames)).not.toContain("wavPath");
  });

  it("a transcript on record is never asked for again, and the claim comes before any paid call", async () => {
    const f = fp();
    await listen(make(), f);
    const again = make();
    const r = await listen(again, f);
    expect([r.status, r.costMicros, r.spendMicros]).toEqual(["already", 0, 0]);
    expect([again.held, again.sound, again.put, again.submit].map((x) => x.mock.calls.length)).toEqual([0, 0, 0, 0]);
    // A video another try holds: nothing is sent.
    const g = fp();
    expect((await claimObservation(svc, keyOf(g), "transcript", 1, new Date(T0))).claimed).toBe(true);
    const busy = make();
    expect(await listen(busy, g)).toMatchObject({ status: "not_now", why: "busy" });
    expect([busy.put, busy.submit].map((x) => x.mock.calls.length)).toEqual([0, 0]);
  });

  it("two requests at once: one is sent", async () => {
    const f = fp();
    const slow = async (): Promise<SoundFor> => { await new Promise((r) => setTimeout(r, 5)); return { ok: true, wav: WAV, seconds: VIDEO_SEC }; };
    const [a, b] = [make({ sound: slow }), make({ sound: slow })];
    const both = await Promise.all([listen(a, f), listen(b, f)]);
    // Which one waits depends on timing: the other is told the video is taken, or, if it is late, that it is done.
    expect(both.map((r) => r.status).filter((x) => x === "transcribed")).toHaveLength(1);
    expect(both.every((r) => ["transcribed", "not_now", "already"].includes(r.status))).toBe(true);
    expect(a.submit.mock.calls.length + b.submit.mock.calls.length).toBe(1);
    expect(a.put.mock.calls.length + b.put.mock.calls.length).toBe(1);
  });

  it("an abandoned try whose job was sent is collected: the job is asked about, nothing is sent again, and its sound is removed", async () => {
    const f = fp();
    const k = keyOf(f);
    const c = await claimObservation(svc, k, "transcript", 1, new Date(T0));
    if (!c.claimed) throw new Error("not claimed");
    await noteTry(svc, k, "transcript", 1, c, { sound: { seconds: VIDEO_SEC }, wavPath: soundPath(OWNER.toLowerCase(), f), counted: estimateTranscript(VIDEO_SEC).micros, job: { provider: "assemblyai", id: "TEST-job-old", sentAt: new Date(T0).toISOString() } });
    const m = make({ at: T0 + (OBSERVATION_LIMITS.staleClaimMinutes + 1) * 60_000 });
    const r = await listen(m, f);
    expect([r.status, r.costMicros]).toEqual(["transcribed", transcriptionMicros(VIDEO_SEC)]);
    expect([m.submit.mock.calls.length, m.sound.mock.calls.length, m.put.mock.calls.length]).toEqual([0, 0, 0]);
    expect(m.poll.mock.calls[0][0]).toEqual({ provider: "assemblyai", id: "TEST-job-old" });
    expect(m.remove.mock.calls).toEqual([[soundPath(OWNER.toLowerCase(), f)]]);
    expect(await row(k)).toMatchObject({ status: "ok", attempts: 2, costMicros: transcriptionMicros(VIDEO_SEC) });
  });

  it("not answered in time: a failed try at no cost on the row, its estimate on the day's total once, and the next try collects the same job", async () => {
    const f = fp();
    const k = keyOf(f);
    const waiting = make({ poll: async () => ({ status: "processing" }) });
    const r = await listen(waiting, f);
    const estimate = estimateTranscript(VIDEO_SEC).micros;
    expect([r.status, r.note, r.costMicros, r.spendMicros]).toEqual(["failed", LISTEN_NOTES.notAnswered, 0, estimate]);
    expect(waiting.remove).toHaveBeenCalledTimes(1);
    // Waited no longer than a try may, well inside the time after which it would count as abandoned.
    expect(waiting.clock.at - T0).toBeLessThanOrEqual(TRANSCRIBE.maxWaitMs + TRANSCRIBE.longestWaitMs);
    expect(TRANSCRIBE.maxWaitMs).toBeLessThan(OBSERVATION_LIMITS.staleClaimMinutes * 60_000 / 2);
    expect(await row(k)).toMatchObject({ status: "failed", costMicros: 0, frames: { job: { id: "TEST-job-1" }, counted: estimate } });
    const later = make({ at: T0 + (OBSERVATION_LIMITS.retryAfterHours * 60 + 1) * 60_000 });
    const done = await listen(later, f);
    // Collected, never sent again; the day's total already has the estimate, which is more than it cost.
    expect([done.status, done.costMicros, done.spendMicros, later.submit.mock.calls.length]).toEqual(["transcribed", transcriptionMicros(VIDEO_SEC), 0, 0]);
    expect(await row(k)).toMatchObject({ status: "ok", attempts: 2, costMicros: transcriptionMicros(VIDEO_SEC) });
  });

  it("the recogniser's own error: a failed try at no cost, its words not kept, the sound removed; the next try may send a new job", async () => {
    const f = fp();
    const k = keyOf(f);
    const m = make({ poll: async () => ({ status: "error", error: `TEST Download error, unable to download ${SIGNED}` }) });
    const r = await listen(m, f);
    // Its estimate went to the day's total before the send (the total only adds, so it is not taken back).
    expect([r.status, r.note, r.costMicros, r.spendMicros]).toEqual(["failed", LISTEN_NOTES.recogniserError, 0, estimateTranscript(VIDEO_SEC).micros]);
    expect(m.remove).toHaveBeenCalledTimes(1);
    const after = (await row(k))!;
    expect(after).toMatchObject({ status: "failed", error: LISTEN_NOTES.recogniserError, frames: { job: { ended: "error" } } });
    expect(JSON.stringify(after)).not.toContain("storage.test");
    const next = make({ at: T0 + (OBSERVATION_LIMITS.retryAfterHours * 60 + 1) * 60_000 });
    expect((await listen(next, f)).status).toBe("transcribed");
    expect(next.submit).toHaveBeenCalledTimes(1);
  });

  it("the sound is removed whatever happens: a send that throws, a put that fails", async () => {
    const f = fp();
    const throws = make({ submit: async () => { throw new Error(`TEST ${SIGNED}`); } });
    const r = await listen(throws, f);
    expect([r.status, r.note, r.costMicros, r.spendMicros]).toEqual(["failed", LISTEN_NOTES.notSent, 0, estimateTranscript(VIDEO_SEC).micros]);
    expect(throws.remove).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(await row(keyOf(f)))).not.toContain("storage.test");
    const g = fp();
    const noPut = make({ put: async () => { throw new Error("TEST bucket down"); } });
    expect(await listen(noPut, g)).toMatchObject({ status: "failed", note: LISTEN_NOTES.notPut, costMicros: 0, spendMicros: 0 });
    expect([noPut.remove.mock.calls.length, noPut.submit.mock.calls.length]).toEqual([1, 0]);
  });

  it("an answer whose length is not the sound sent is refused; it was paid for, so its cost is counted, and it is never sent again", async () => {
    const f = fp();
    const k = keyOf(f);
    const m = make({ poll: async () => ({ status: "done", transcript: raw(20, 20) }) });
    const r = await listen(m, f);
    expect(r.status).toBe("failed");
    expect(r.note).toMatch(/is not (of the sound that was sent|this video's sound)/);
    expect([r.costMicros, r.spendMicros]).toEqual([transcriptionMicros(20), transcriptionMicros(20)]);
    expect(m.remove).toHaveBeenCalledTimes(1);
    const next = make({ at: T0 + (OBSERVATION_LIMITS.retryAfterHours * 60 + 1) * 60_000, poll: async () => ({ status: "done", transcript: raw(20, 20) }) });
    const again = await listen(next, f);
    // A job that answered is never asked about again, nothing is sent again, and nothing more is counted.
    expect([again.status, again.note, next.poll.mock.calls.length, next.submit.mock.calls.length, next.sound.mock.calls.length, again.costMicros, again.spendMicros]).toEqual(["failed", LISTEN_NOTES.refusedBefore, 0, 0, 0, 0, 0]);
    expect((await row(k))!.costMicros).toBe(transcriptionMicros(20));
  });

  it("the recogniser reports whole seconds: a length a second off the sound sent is still this sound", async () => {
    const f = fp();
    const m = make({ sound: async () => ({ ok: true, wav: WAV, seconds: 12.4 }), poll: async () => ({ status: "done", transcript: raw(20, 12) }) });
    expect((await transcribeVideo(m.deps, { key: keyOf(f), ownerId: OWNER, fingerprint: f, videoSec: 12.4 })).status).toBe("transcribed");
    expect(TRANSCRIBE.heardStepSec).toBe(1);
  });

  it("a late try closing counts its cost once and keeps nothing", async () => {
    const f = fp();
    const k = keyOf(f);
    const m = make({
      poll: async () => {
        // Another try takes the video over while this one waits.
        await claimObservation(svc, k, "transcript", 1, new Date(T0 + (OBSERVATION_LIMITS.staleClaimMinutes + 1) * 60_000));
        return { status: "done", transcript: raw(20) };
      },
    });
    const r = await listen(m, f);
    expect([r.status, r.note, r.costMicros]).toEqual(["failed", LISTEN_NOTES.lateWrite, transcriptionMicros(VIDEO_SEC)]);
    expect(await row(k)).toMatchObject({ status: "pending", attempts: 2, costMicros: transcriptionMicros(VIDEO_SEC), observations: null });
  });
});

describe("the wrong file and the wrong sound are never used", () => {
  it("changed bytes at the address: a failed try at no cost, nothing put or sent", async () => {
    const f = fp();
    const m = make({ sound: async () => ({ ok: false, why: "unavailable", note: "TEST the file at this address is not the file that was read" }) });
    expect(await listen(m, f)).toMatchObject({ status: "no_sound", costMicros: 0, spendMicros: 0 });
    expect([m.put.mock.calls.length, m.submit.mock.calls.length]).toEqual([0, 0]);
    expect(await row(keyOf(f))).toMatchObject({ status: "failed", costMicros: 0, attempts: 1 });
  });

  it("sound short of the video is not sent; a video over 300 s is not even fetched", async () => {
    const f = fp();
    const short = make({ sound: async () => ({ ok: true, wav: WAV, seconds: 6 }) });
    expect(await listen(short, f)).toMatchObject({ status: "no_sound", note: LISTEN_NOTES.soundNotVideo(6, VIDEO_SEC) });
    expect([short.put.mock.calls.length, short.submit.mock.calls.length]).toEqual([0, 0]);
    const g = fp();
    const long = make();
    expect((await transcribeVideo(long.deps, { key: keyOf(g), ownerId: OWNER, fingerprint: g, videoSec: 301 })).status).toBe("not_possible");
    expect([long.sound.mock.calls.length, long.held.mock.calls.length]).toEqual([0, 0]);
    expect(await row(keyOf(g))).toBeNull();
  });

  it("media that could not be loaded, or a fault of this server, writes nothing", async () => {
    for (const why of ["no_media", "server"] as const) {
      const f = fp();
      const m = make({ sound: async () => ({ ok: false, why, note: "TEST" }) });
      expect((await listen(m, f)).status).toBe(why);
      expect(await row(keyOf(f))).toBeNull();
    }
  });

  it("a key that is not the customer's own file is refused: a public post's, or another customer's", async () => {
    const f = fp();
    const m = make({ held: raw(20) });
    expect((await transcribeVideo(m.deps, { key: igKey("TESTreel0001")!, ownerId: OWNER, fingerprint: f, videoSec: VIDEO_SEC })).status).toBe("no_key");
    expect((await transcribeVideo(m.deps, { key: fileKey(U.A, f)!, ownerId: OWNER, fingerprint: f, videoSec: VIDEO_SEC })).status).toBe("no_key");
    expect([m.held, m.sound, m.submit].map((x) => x.mock.calls.length)).toEqual([0, 0, 0]);
  });
});

describe("the recogniser's copy is deleted once the answer is final", () => {
  const later = T0 + (OBSERVATION_LIMITS.retryAfterHours * 60 + 1) * 60_000;

  it("after a stored transcript: exactly once, and only after the transcript is on the row", async () => {
    const f = fp();
    const k = keyOf(f);
    let storedWhenDeleted: unknown = "not asked";
    const m = make({ drop: async () => { storedWhenDeleted = (await row(k))?.status; return { ok: true }; } });
    expect((await listen(m, f)).status).toBe("transcribed");
    expect(m.drop.mock.calls).toEqual([[{ provider: "assemblyai", id: "TEST-job-1" }]]);
    expect(storedWhenDeleted).toBe("ok");
    expect(await row(k)).toMatchObject({ status: "ok", frames: { job: { ended: "answered", removed: "yes", removeTries: 1 } } });
    // Asked again: on record, nothing to delete, nothing polled or sent.
    const again = make();
    expect((await listen(again, f)).status).toBe("already");
    expect([again.drop, again.poll, again.submit].map((x) => x.mock.calls.length)).toEqual([0, 0, 0]);
  });

  it("after a refused answer: exactly once, noted with the try; the job is never polled again and nothing is sent again", async () => {
    const f = fp();
    const k = keyOf(f);
    const m = make({ poll: async () => ({ status: "done", transcript: raw(20, 20) }) });
    expect((await listen(m, f)).status).toBe("failed");
    expect(m.drop).toHaveBeenCalledTimes(1);
    expect(await row(k)).toMatchObject({ status: "failed", frames: { job: { ended: "answered", removed: "yes", removeTries: 1 } } });
    const next = make({ at: later });
    expect((await listen(next, f)).status).toBe("failed");
    expect([next.drop, next.poll, next.submit, next.sound].map((x) => x.mock.calls.length)).toEqual([0, 0, 0, 0]);
  });

  it("never when the try timed out waiting: the job may still answer and is collected next time, then deleted", async () => {
    const f = fp();
    const m = make({ poll: async () => ({ status: "processing" }) });
    expect((await listen(m, f)).status).toBe("failed");
    expect(m.drop).not.toHaveBeenCalled();
    const next = make({ at: later });
    expect((await listen(next, f)).status).toBe("transcribed");
    expect([next.drop.mock.calls.length, next.submit.mock.calls.length]).toEqual([1, 0]);
  });

  it("nor after the recogniser's own error, nor when a try was taken over before it could keep its transcript", async () => {
    const f = fp();
    const e = make({ poll: async () => ({ status: "error", error: "TEST" }) });
    await listen(e, f);
    expect(e.drop).not.toHaveBeenCalled();
    const g = fp();
    const k = keyOf(g);
    const late = make({ poll: async () => { await claimObservation(svc, k, "transcript", 1, new Date(T0 + (OBSERVATION_LIMITS.staleClaimMinutes + 1) * 60_000)); return { status: "done", transcript: raw(20) }; } });
    expect((await listen(late, g)).note).toBe(LISTEN_NOTES.lateWrite);
    expect(late.drop).not.toHaveBeenCalled();
  });

  it("a delete that fails: the stored transcript stays, nothing is counted, it is noted and logged with no content, and a later try asks once more", async () => {
    const f = fp();
    const k = keyOf(f);
    const logs: unknown[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logs.push(a); });
    let r;
    try {
      r = await listen(make({ drop: async () => ({ ok: false }) }), f);
    } finally { spy.mockRestore(); }
    expect([r.status, r.costMicros, r.spendMicros]).toEqual(["transcribed", transcriptionMicros(VIDEO_SEC), transcriptionMicros(VIDEO_SEC)]);
    const stored = (await row(k))!;
    expect(stored).toMatchObject({ status: "ok", costMicros: transcriptionMicros(VIDEO_SEC), observations: { words: expect.any(Array) }, frames: { job: { removed: "failed", removeTries: 1 } } });
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toMatch(/TESTWORD|storage\.test|TEST-job|[0-9a-f]{32}/);
    expect(copyToRemove(stored.frames)).toBe(true);
    // A later try: one more delete, no poll, no send, no cost; the transcript is untouched.
    const next = make({ at: later });
    expect(await listen(next, f)).toMatchObject({ status: "already", costMicros: 0, spendMicros: 0 });
    expect([next.drop, next.poll, next.submit].map((x) => x.mock.calls.length)).toEqual([1, 0, 0]);
    expect(await row(k)).toMatchObject({ status: "ok", attempts: 1, costMicros: transcriptionMicros(VIDEO_SEC), observations: stored.observations, frames: { job: { removed: "yes", removeTries: 2 } } });
    expect((await listen(make({ at: later }), f)).status).toBe("already");
  });

  it("asked at most three times in all, and a delete that keeps failing never leads to a second send", async () => {
    const f = fp();
    const k = keyOf(f);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const drops: number[] = [];
    try {
      await listen(make({ drop: async () => ({ ok: false }) }), f);
      for (let i = 1; i <= 4; i++) {
        const m = make({ at: later * i, drop: async () => ({ ok: false }) });
        await listen(m, f);
        drops.push(m.drop.mock.calls.length);
        expect([m.submit.mock.calls.length, m.poll.mock.calls.length]).toEqual([0, 0]);
      }
      // A refused answer whose delete keeps failing: polled never, sent never.
      const g = fp();
      await listen(make({ poll: async () => ({ status: "done", transcript: raw(20, 20) }), drop: async () => ({ ok: false }) }), g);
      for (let i = 1; i <= 3; i++) {
        const m = make({ at: T0 + later * i, drop: async () => ({ ok: false }) });
        await listen(m, g);
        expect([m.submit.mock.calls.length, m.poll.mock.calls.length, m.sound.mock.calls.length]).toEqual([0, 0, 0]);
      }
    } finally { spy.mockRestore(); }
    expect(drops).toEqual([1, 1, 0, 0]);
    expect(await row(k)).toMatchObject({ status: "ok", frames: { job: { removed: "failed", removeTries: 3 } } });
  });

  it("a delete that throws is caught like one that fails", async () => {
    const f = fp();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect((await listen(make({ drop: async () => { throw new Error("TEST down"); } }), f)).status).toBe("transcribed");
    } finally { spy.mockRestore(); }
    expect(await row(keyOf(f))).toMatchObject({ status: "ok", frames: { job: { removed: "failed" } } });
  });
});

describe("a job already sent is followed to an end (review findings S1 to S3, P4)", () => {
  const H = 3_600_000;

  it("S1: a job left noted when the row runs out of tries is still collected, its real cost reaches the row once, and its copy is deleted", async () => {
    const f = fp();
    const k = keyOf(f);
    // Try 1: the send throws. Try 2, 7 h later: J1 sent, not answered. Try 3, 7 h later: J1 collected, still not answered.
    await listen(make({ submit: async () => { throw new Error("TEST"); } }), f);
    await listen(make({ at: T0 + 7 * H, poll: async () => ({ status: "processing" }) }), f);
    const t3 = make({ at: T0 + 14 * H, poll: async () => ({ status: "processing" }) });
    expect((await listen(t3, f)).status).toBe("failed");
    expect([t3.submit.mock.calls.length, t3.poll.mock.calls.length > 0]).toEqual([0, true]);
    expect(await row(k)).toMatchObject({ status: "failed", attempts: 3, frames: { job: { id: "TEST-job-1" } } });
    // A fourth call: out of tries for sending, but the job is collected; nothing is sent.
    const t4 = make({ at: T0 + 21 * H });
    const r = await listen(t4, f);
    expect([r.status, r.costMicros, t4.submit.mock.calls.length, t4.drop.mock.calls.length]).toEqual(["transcribed", transcriptionMicros(VIDEO_SEC), 0, 1]);
    expect(await row(k)).toMatchObject({ status: "ok", attempts: 4, costMicros: transcriptionMicros(VIDEO_SEC), frames: { job: { id: "TEST-job-1", ended: "answered", removed: "yes" } } });
  });

  it("S1: a job the recogniser never finishes is collected every two hours at most, given up on a day after it was sent, deleted, and noted as such", async () => {
    const f = fp();
    const k = keyOf(f);
    await listen(make({ poll: async () => ({ status: "processing" }) }), f);
    // Too soon to collect again.
    const soon = make({ at: T0 + H, poll: async () => ({ status: "processing" }) });
    expect(await listen(soon, f)).toMatchObject({ status: "not_now", why: "failed_recently" });
    expect(soon.poll).not.toHaveBeenCalled();
    let at = T0;
    let collections = 0;
    for (;;) {
      at += TRANSCRIBE.collectEveryMs + 60_000;
      const m = make({ at, poll: async () => ({ status: "processing" }) });
      const r = await listen(m, f);
      if (r.status === "abandoned") {
        expect([m.poll.mock.calls.length, m.drop.mock.calls.length, m.submit.mock.calls.length]).toEqual([0, 1, 0]);
        break;
      }
      collections++;
      expect([r.status, m.submit.mock.calls.length]).toEqual(["failed", 0]);
    }
    expect(at - T0).toBeGreaterThanOrEqual(TRANSCRIBE.collectForMs);
    expect(collections).toBeLessThan(TRANSCRIBE.collectAttempts);
    const after = (await row(k))!;
    expect(after).toMatchObject({ status: "failed", costMicros: 0, frames: { job: { ended: "abandoned", removed: "yes" } } });
    expect(after.attempts).toBeLessThanOrEqual(TRANSCRIBE.collectAttempts);
    // Given up on, and out of tries for sending: nothing more happens.
    const later = make({ at: at + 7 * H });
    expect((await listen(later, f)).status).toBe("not_now");
    expect([later.submit, later.poll, later.drop].map((x) => x.mock.calls.length)).toEqual([0, 0, 0]);
  });

  it("S2: under reuse, a job already sent is collected and deleted at no new cost, and an editor clip's transcript does not erase it", async () => {
    const f = fp();
    const k = keyOf(f);
    await listen(make({ poll: async () => ({ status: "processing" }) }), f);
    const reuse = make({ mode: "reuse", held: raw(20), at: T0 + 7 * H });
    const r = await listen(reuse, f);
    expect([r.status, r.transcript?.source, reuse.poll.mock.calls.length, reuse.drop.mock.calls.length, reuse.submit.mock.calls.length, reuse.held.mock.calls.length]).toEqual(["transcribed", "transcribed", 1, 1, 0, 0]);
    expect(await row(k)).toMatchObject({ status: "ok", costMicros: transcriptionMicros(VIDEO_SEC), frames: { job: { id: "TEST-job-1", ended: "answered", removed: "yes" } } });
    // An editor copy made after a job that ended keeps that job on the row.
    const g = fp();
    await listen(make({ poll: async () => ({ status: "error", error: "TEST" }) }), g);
    expect((await listen(make({ mode: "reuse", held: raw(20), at: T0 + 7 * H }), g)).status).toBe("copied");
    expect(noteOf((await row(keyOf(g)))!.frames).job).toMatchObject({ id: "TEST-job-1", ended: "error" });
  });

  it("S3: a refused answer whose delete fails on the last try is still asked to delete, up to three times in all, whatever the row's tries", async () => {
    const f = fp();
    const k = keyOf(f);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      // Tries 1 and 2: the send throws. Try 3: refused, and the delete fails.
      await listen(make({ submit: async () => { throw new Error("TEST"); } }), f);
      await listen(make({ at: T0 + 7 * H, submit: async () => { throw new Error("TEST"); } }), f);
      await listen(make({ at: T0 + 14 * H, poll: async () => ({ status: "done", transcript: raw(20, 20) }), drop: async () => ({ ok: false }) }), f);
      expect(await row(k)).toMatchObject({ status: "failed", attempts: 3, frames: { job: { ended: "answered", removed: "failed", removeTries: 1 } } });
      const next = make({ at: T0 + 21 * H, drop: async () => ({ ok: false }) });
      await listen(next, f);
      expect([next.drop.mock.calls.length, next.poll.mock.calls.length, next.submit.mock.calls.length]).toEqual([1, 0, 0]);
      const last = make({ at: T0 + 28 * H });
      await listen(last, f);
      expect(last.drop).toHaveBeenCalledTimes(1);
      expect(await row(k)).toMatchObject({ status: "failed", attempts: 3, frames: { job: { removed: "yes", removeTries: 3 } } });
      const done = make({ at: T0 + 35 * H });
      await listen(done, f);
      expect([done.drop, done.poll, done.submit].map((x) => x.mock.calls.length)).toEqual([0, 0, 0]);
    } finally { spy.mockRestore(); }
  });

  it("P4: the estimate reaches the day's total before the send, so a send never heard of again is counted; the real cost above it is added when known", async () => {
    const f = fp();
    const order: string[] = [];
    const m = make({ submit: async () => { order.push("send"); throw new Error("TEST"); } });
    m.addSpend.mockImplementation(async (n: number) => { order.push(`spend:${n}`); });
    expect((await listen(m, f)).spendMicros).toBe(estimateTranscript(VIDEO_SEC).micros);
    expect(order).toEqual([`spend:${estimateTranscript(VIDEO_SEC).micros}`, "send"]);
    // Heard as 12.9 s against 12 s sent: kept (within the second), and the day's total gets what the real cost is above the estimate.
    const g = fp();
    const p = make({ poll: async () => ({ status: "done", transcript: raw(20, 12.9) }) });
    const r = await listen(p, g);
    expect([r.status, r.costMicros]).toEqual(["transcribed", transcriptionMicros(12.9)]);
    expect(p.addSpend.mock.calls.map((c) => c[0])).toEqual([estimateTranscript(VIDEO_SEC).micros, transcriptionMicros(12.9) - estimateTranscript(VIDEO_SEC).micros]);
  });

  it("P4: a send or an ask that hangs is stopped at its limit; the send counts as sent and unknown, and nothing is sent twice in the try", async () => {
    const f = fp();
    const hang = make({ submit: () => new Promise(() => undefined) });
    hang.deps.limits = { submitMs: 50 };
    expect(await listen(hang, f)).toMatchObject({ status: "failed", note: LISTEN_NOTES.notSent, spendMicros: estimateTranscript(VIDEO_SEC).micros });
    expect(hang.submit).toHaveBeenCalledTimes(1);
    const g = fp();
    let asks = 0;
    const slow = make({ poll: () => (++asks === 1 ? new Promise(() => undefined) : Promise.resolve({ status: "done", transcript: raw(20) })) });
    slow.deps.limits = { pollMs: 50 };
    expect((await listen(slow, g)).status).toBe("transcribed");
    expect(slow.submit).toHaveBeenCalledTimes(1);
  });

  it("P4: a job whose id cannot be noted is noted once more; if that fails too, the job is deleted at the recogniser at once and the try fails", async () => {
    const f = fp();
    const k = keyOf(f);
    // The note with the job's id is the third note of the try (the sound, the estimate together; then the job).
    let notes = 0;
    const real = svc.from.bind(svc);
    const m = make({ submit: async () => {
      // From here on, every note of this row fails.
      svc.from = (t: string) => { const q = real(t); const update = q.update.bind(q); q.update = (v: Record<string, unknown>) => (v.frames && typeof v.frames === "object" && (v.frames as { job?: unknown }).job ? (notes++, { eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ data: null, error: { message: "TEST down" } }) }) }) }) }) }) }) : update(v)); return q; };
      return { provider: "assemblyai", id: "TEST-job-lost" };
    } });
    let r;
    try { r = await listen(m, f); } finally { svc.from = real; }
    expect([r.status, r.note, notes, m.drop.mock.calls, m.poll.mock.calls.length]).toEqual(["failed", LISTEN_NOTES.jobNotNoted, 2, [[{ provider: "assemblyai", id: "TEST-job-lost" }]], 0]);
    expect(r.spendMicros).toBe(estimateTranscript(VIDEO_SEC).micros);
    expect(m.remove).toHaveBeenCalledTimes(1);
    expect(await row(k)).toMatchObject({ status: "failed" });
  });

  it("second check: a job whose id cannot be noted and whose delete fails is asked to be deleted three times in the try, since nothing on record could ask later", async () => {
    const f = fp();
    const real = svc.from.bind(svc);
    const m = make({ drop: async () => ({ ok: false }), submit: async () => {
      svc.from = (t: string) => { const q = real(t); const update = q.update.bind(q); q.update = (v: Record<string, unknown>) => (v.frames && typeof v.frames === "object" && (v.frames as { job?: unknown }).job ? { eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ data: null, error: { message: "TEST down" } }) }) }) }) }) }) } : update(v)); return q; };
      return { provider: "assemblyai", id: "TEST-job-lost-2" };
    } });
    let r;
    try { r = await listen(m, f); } finally { svc.from = real; }
    expect([r.status, r.note, m.drop.mock.calls.length]).toEqual(["failed", LISTEN_NOTES.jobNotNoted, TRANSCRIBE.removeTries]);
    // A delete that works the second time is not asked a third.
    const g = fp();
    let asked = 0;
    const n = make({ drop: async () => ({ ok: ++asked >= 2 }), submit: async () => {
      svc.from = (t: string) => { const q = real(t); const update = q.update.bind(q); q.update = (v: Record<string, unknown>) => (v.frames && typeof v.frames === "object" && (v.frames as { job?: unknown }).job ? { eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ data: null, error: { message: "TEST down" } }) }) }) }) }) }) } : update(v)); return q; };
      return { provider: "assemblyai", id: "TEST-job-lost-3" };
    } });
    try { await listen(n, g); } finally { svc.from = real; }
    expect(n.drop.mock.calls.length).toBe(2);
  });

  it("second check: a last try that stopped before it ended leaves no sound file behind: once its claim is old, the file is removed and the try closed, once", async () => {
    const f = fp();
    const k = keyOf(f);
    // Tries 1 and 2: the send throws. Try 3: claimed and never closed, as a call that died after putting the sound leaves it.
    await listen(make({ submit: async () => { throw new Error("TEST"); } }), f);
    await listen(make({ at: T0 + 7 * H, submit: async () => { throw new Error("TEST"); } }), f);
    expect((await claimObservation(svc, k, "transcript", 1, new Date(T0 + 14 * H))).claimed).toBe(true);
    expect(await row(k)).toMatchObject({ status: "pending", attempts: 3 });
    const stale = OBSERVATION_LIMITS.staleClaimMinutes * 60_000;
    // While that call could still be working, nothing is touched.
    const soon = make({ at: T0 + 14 * H + stale - 1000 });
    expect(soundLeft((await row(k))!, (await row(k))!.frames, new Date(T0 + 14 * H + stale - 1000))).toBe(false);
    expect([(await listen(soon, f)).why, soon.remove.mock.calls.length]).toEqual(["out_of_tries", 0]);
    expect(await row(k)).toMatchObject({ status: "pending", attempts: 3 });
    // Once it cannot be: the file is removed, the try is closed at no cost, nothing is sent.
    const later = make({ at: T0 + 14 * H + stale });
    const r = await listen(later, f);
    expect([r.status, r.why, later.remove.mock.calls, later.submit.mock.calls.length, later.put.mock.calls.length]).toEqual(["not_now", "out_of_tries", [[soundPath(OWNER, f)]], 0, 0]);
    expect(await row(k)).toMatchObject({ status: "failed", attempts: 3, error: LISTEN_NOTES.leftUnfinished, costMicros: 0 });
    // And never again.
    const again = make({ at: T0 + 40 * H });
    expect([(await listen(again, f)).why, again.remove.mock.calls.length, again.submit.mock.calls.length]).toEqual(["out_of_tries", 0, 0]);
    // The same where the dead try's job had answered and been refused before it died (its note is on the row): the
    // file is removed and the try closed, once, and the note is kept.
    const g = fp();
    const kg = keyOf(g);
    for (const at of [T0, T0 + 7 * H]) await listen(make({ at, submit: async () => { throw new Error("TEST"); } }), g);
    const c3 = await claimObservation(svc, kg, "transcript", 1, new Date(T0 + 14 * H));
    if (!c3.claimed) throw new Error("TEST: not claimed");
    await noteTry(svc, kg, "transcript", 1, c3, { sound: { seconds: 12 }, wavPath: soundPath(OWNER, g), job: { provider: "assemblyai", id: "TEST-answered", ended: "answered", removed: "yes" } });
    const swept = make({ at: T0 + 14 * H + stale });
    expect([(await listen(swept, g)).why, swept.remove.mock.calls, swept.submit.mock.calls.length, swept.poll.mock.calls.length]).toEqual(["out_of_tries", [[soundPath(OWNER, g)]], 0, 0]);
    expect(await row(kg)).toMatchObject({ status: "failed", attempts: 3, error: LISTEN_NOTES.leftUnfinished, frames: { job: { id: "TEST-answered", ended: "answered" } } });
    const after = make({ at: T0 + 40 * H });
    expect([(await listen(after, g)).status, after.remove.mock.calls.length, after.submit.mock.calls.length]).toEqual(["not_now", 0, 0]);
    // A job noted and still open is not this case (it is collected, step 2); a row with tries left is not either.
    expect(soundLeft({ status: "pending", attempts: 3, claimedAt: new Date(T0).toISOString() }, { job: { provider: "assemblyai", id: "J" } }, new Date(T0 + stale))).toBe(false);
    expect(soundLeft({ status: "pending", attempts: 2, claimedAt: new Date(T0).toISOString() }, null, new Date(T0 + stale))).toBe(false);
    expect(soundLeft({ status: "failed", attempts: 3, claimedAt: new Date(T0).toISOString() }, null, new Date(T0 + stale))).toBe(false);
  });
});

describe("spend", () => {
  it("an estimate over the ceiling does not start: nothing is fetched or claimed; a caller's ceiling can only lower it", async () => {
    const f = fp();
    const m = make();
    expect((await listen(m, f, { maxUsd: estimateTranscript(VIDEO_SEC).usd / 2 })).status).toBe("over_budget");
    expect([m.sound.mock.calls.length, m.submit.mock.calls.length]).toEqual([0, 0]);
    expect(await row(keyOf(f))).toBeNull();
    // The longest video SOCIA hears costs under the built-in ceiling.
    expect(estimateTranscript(TRANSCRIBE.maxSec).usd).toBeLessThan(TRANSCRIBE.maxUsdPerVideo);
    expect(TRANSCRIBE.maxUsdPerVideo).toBe(0.02);
  });

  it("nothing is logged, and nothing heard or the sound's address is put on the row's error", async () => {
    const logs: unknown[] = [];
    const spies = (["log", "info", "warn", "error"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logs.push(a); }));
    try {
      await listen(make(), fp());
      await listen(make({ poll: async () => ({ status: "error", error: SIGNED }) }), fp());
      await listen(make({ submit: async () => { throw new Error(SIGNED); } }), fp());
    } finally { spies.forEach((s) => s.mockRestore()); }
    expect(JSON.stringify(logs)).not.toMatch(/TESTWORD|storage\.test/);
  });
});

// ---------------------------------------------------------------------------------------------------------------

const said = (count: number): Transcript => ({ version: 1, source: "transcribed", provider: "assemblyai", language: "en", heardSec: VIDEO_SEC, videoSec: VIDEO_SEC, notes: [], words: raw(count).words.map((w) => ({ t: w.text, s: w.startMs / 1000, e: w.endMs / 1000, c: 0.9 })) });
const ANSWER = { hook: { endSegment: 1, angle: "curiosity", confidence: "medium" }, parts: [{ role: "hook", fromSegment: 1, toSegment: 1 }, { role: "main_points", fromSegment: 2, toSegment: 3 }, { role: "call_to_action", fromSegment: 4, toSegment: 4 }], ask: { said: "yes", segment: 4, kind: "follow", confidence: "high" } };
const USAGE = { input_tokens: 1200, output_tokens: 150 };
const teller = (over: Partial<TellDeps> & { answer?: unknown; usage?: typeof USAGE | null } = {}) => {
  const ask = vi.fn<StoryAsk>(async () => ({ answer: "answer" in over ? over.answer : ANSWER, model: MODEL, usage: "usage" in over ? over.usage ?? null : USAGE }));
  const askWithin = vi.fn((_ms: number) => ask);
  const deps: TellDeps = { svc, on: () => true, askWithin, model: MODEL, leftMs: () => 200_000, now: () => new Date(T0), ...over };
  return { deps, ask, askWithin };
};
const tell = (t: ReturnType<typeof teller>, f: string, over: object = {}) => tellStory(t.deps, { key: keyOf(f), transcript: said(20), speechLikely: true, ...over });

describe("a reading of how a video is told", () => {
  it("off: nothing is asked and nothing is claimed", async () => {
    const f = fp();
    const t = teller({ on: () => false });
    expect((await tell(t, f)).status).toBe("off");
    expect(t.ask).not.toHaveBeenCalled();
    expect(await row(keyOf(f), "storytelling")).toBeNull();
  });

  it("sung words are not read: fewer than 10 words, or speech not judged likely, is not possible and nothing is asked", async () => {
    const f = fp();
    const t = teller();
    for (const [transcript, speechLikely] of [[said(9), true], [said(20), false], [said(20), null], [said(20), undefined]] as const) {
      expect(await tellStory(t.deps, { key: keyOf(f), transcript, speechLikely })).toMatchObject({ status: "not_possible", note: STORY_TRY_NOTES.notSaid });
    }
    expect(t.ask).not.toHaveBeenCalled();
    expect(await row(keyOf(f), "storytelling")).toBeNull();
  });

  it("one call, with the transcript's numbered segments and nothing else; what is kept and what it cost are written", async () => {
    const f = fp();
    const t = teller();
    const r = await tell(t, f);
    expect(r.status).toBe("told");
    expect(t.ask).toHaveBeenCalledTimes(1);
    expect(t.ask.mock.calls[0]).toEqual([storyPrompt(said(20)), { maxOutputTokens: storyBudget(said(20), MODEL)!.outputTokens }]);
    expect(t.askWithin.mock.calls[0][0]).toBe(STORY.askMs);
    expect([r.costMicros, r.spendMicros]).toEqual([claudeMicros(MODEL, USAGE), claudeMicros(MODEL, USAGE)]);
    expect(r.story).toMatchObject({ hook: { angle: "curiosity", fromWord: 0, toWord: 4 }, ask: { said: "yes", kind: "follow", fromWord: 15, toWord: 19 } });
    expect(await row(keyOf(f), "storytelling")).toMatchObject({ status: "ok", costMicros: claudeMicros(MODEL, USAGE), model: MODEL, frames: { transcript: { version: 1, words: 20 } } });
    // Asked again: on record, nobody pays.
    const again = teller();
    expect((await tell(again, f)).status).toBe("already");
    expect(again.ask).not.toHaveBeenCalled();
  });

  it("an answer that was cut off or is not the shape asked for is a failed try, paid for, and nothing is asked a second time", async () => {
    for (const answer of [null, { ...ANSWER, quote: "TEST" }, { ...ANSWER, hook: { ...ANSWER.hook, endSegment: 1.5 } }]) {
      const f = fp();
      const t = teller({ answer });
      const r = await tell(t, f);
      expect([r.status, r.note, r.costMicros]).toEqual(["failed", STORY_REFUSALS.unreadable, claudeMicros(MODEL, USAGE)]);
      expect(t.ask).toHaveBeenCalledTimes(1);
      const soon = teller();
      expect(await tell(soon, f)).toMatchObject({ status: "not_now", why: "failed_recently" });
      expect(soon.ask).not.toHaveBeenCalled();
    }
  });

  it("a call that throws: a failed try at no cost on the row, its estimate on the day's total", async () => {
    const f = fp();
    const t = teller({ askWithin: () => async () => { throw new Error("TEST overloaded"); } });
    const r = await tell(t, f);
    expect([r.status, r.note, r.costMicros, r.spendMicros]).toEqual(["failed", STORY_TRY_NOTES.notAsked, 0, estimateStory(said(20), MODEL).micros]);
  });

  it("over the ceiling, or too little time: nothing is claimed or asked", async () => {
    const f = fp();
    const t = teller();
    expect((await tell(t, f, { maxUsd: 0.005 })).status).toBe("over_budget");
    const late = teller({ leftMs: () => STORY.minAskMs + STORY.afterMs - 1 });
    expect((await tell(late, f)).status).toBe("no_time");
    expect([t.ask.mock.calls.length, late.ask.mock.calls.length]).toEqual([0, 0]);
    expect(await row(keyOf(f), "storytelling")).toBeNull();
    // The room the answer is given is as much as the two-cent ceiling allows once the words sent are counted, and the
    // estimate at that room is still an upper bound under the ceiling.
    const b = storyBudget(said(20), MODEL)!;
    expect(b.outputTokens).toBeGreaterThanOrEqual(1500);
    expect(b.outputTokens).toBeLessThanOrEqual(STORY.maxOutputTokens);
    expect(b.estimate.usd).toBeLessThanOrEqual(STORY.maxUsdPerVideo);
    expect(storyBudget(said(20), MODEL, 0.03)!.outputTokens).toBe(b.outputTokens);
    // Speech not in plain Latin letters is counted at one token for each of its bytes, which a token is never shorter
    // than: the estimate cannot run low for it. Where the answer would then have too little room, nothing starts.
    const japanese = (words: number): Pick<Transcript, "words"> => ({ words: Array.from({ length: words }, (_, i) => ({ t: "\u3053\u3093\u306b\u3061\u306f\u4e16\u754c", s: i * 0.4, e: i * 0.4 + 0.3, c: 0.9 })) });
    const short = storyBudget(japanese(40), MODEL)!;
    expect(short.estimate.inputTokens).toBeGreaterThanOrEqual(40 * 7 * 3);
    expect(short.estimate.usd).toBeLessThanOrEqual(STORY.maxUsdPerVideo);
    expect(short.outputTokens).toBeGreaterThanOrEqual(STORY.minOutputTokens);
    expect(storyBudget(japanese(900), MODEL)).toBeNull();
  });

  it("two requests at once: one call; a public post's key is refused", async () => {
    const f = fp();
    const [a, b] = [teller(), teller()];
    const both = await Promise.all([tell(a, f), tell(b, f)]);
    expect(both.map((r) => r.status).filter((x) => x === "told")).toHaveLength(1);
    expect(both.every((r) => ["told", "not_now", "already"].includes(r.status))).toBe(true);
    expect(a.ask.mock.calls.length + b.ask.mock.calls.length).toBe(1);
    const t = teller();
    expect((await tellStory(t.deps, { key: igKey("TESTreel0002")!, transcript: said(20), speechLikely: true })).status).toBe("no_key");
    expect(t.ask).not.toHaveBeenCalled();
  });
});
