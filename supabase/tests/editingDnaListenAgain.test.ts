// Hearing videos that were already read (lib/editingDna/listenAgain.ts, and its pass in the job, runJob.ts
// pickUpListens), on the real migrations (PGlite) with the real store. The sound, the bucket, the recogniser and the
// model are stand-ins ("TEST"): no file is fetched, nothing is sent and no model is called.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { claudeMicros, transcriptionMicros } from "@/lib/aiSpend";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { LISTEN_AGAIN, listenToReadVideos, type HeardDeps, type ListenAgainDeps } from "@/lib/editingDna/listenAgain";
import type { FileReading, ReadResult, SoundAgain } from "@/lib/editingDna/readFile";
import { instagramFiles, runSlice, startRun, type RunDeps } from "@/lib/editingDna/run";
import { JOB, pickUpListens, type JobDeps } from "@/lib/editingDna/runJob";
import { listVideos } from "@/lib/editingDna/store";
import { fileKey } from "@/lib/videoObservations/keys";
import { soundPath, type TranscriptMode } from "@/lib/videoObservations/listen";
import type { StoryAsk } from "@/lib/videoObservations/tell";
import type { TranscriptionPoll } from "@/lib/transcribe/types";

vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn(async () => { throw new Error("TEST the model is never called in a test"); }) } }, createOnce: vi.fn(async () => { throw new Error("TEST the model is never called in a test"); }), FAST_MODEL: "claude-sonnet-5-5", effortFor: () => ({}) }));

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = Date.parse("2026-12-06T09:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms);
const MODEL = "claude-sonnet-5-5";
const USAGE = { input_tokens: 1200, output_tokens: 150 };
const SIGNED = "https://storage.test/signed/TEST";
const SEC = 12;
const FILE = (id: string) => `https://scontent.cdninstagram.com/v/${id}.mp4`;
const media = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}${String(i).padStart(2, "0")}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: new Date(Date.UTC(2026, 10, 1) - i * 86_400_000).toISOString(),
  media_url: FILE(`${prefix}${String(i).padStart(2, "0")}`), like_count: 10 + i, comments_count: 1, insights: { views: 500 + i * 10 },
}));
/** A reading with sound over the whole video; speech judged likely, unless the file's name says it is sung. */
const measured = (url: string) => ({ durationSec: SEC, cutTimes: [3, 7], cuts: 2, avgShotSec: 4, medianShotSec: 4, openingShotSec: 3, hasAudio: true, silenceShare: 0.2, ...(url.includes("SUNG") ? { speechLikely: false, speechGlideShare: 0.02, musicLikely: true, musicScore: 0.8 } : { speechLikely: true, speechGlideShare: 0.3, musicLikely: false, musicScore: 0.1 }) });
const fingerprintOf = (url: string) => Buffer.from(url).toString("hex").padEnd(64, "0").slice(-64);
const read: RunDeps["read"] = async (url) => ({ ok: true, data: { status: "completed", fingerprint: fingerprintOf(url), had: { footage: true, audio: true }, measurements: measured(url), limitations: ["TEST"], cost: { seconds: 1.5, bytes: 1000 } } as FileReading } as ReadResult);
const raw = (count = 20) => ({ provider: "assemblyai", language: "en", text: "TEST", createdAt: new Date(T0).toISOString(), durationMs: SEC * 1000, words: Array.from({ length: count }, (_, i) => ({ text: `TESTWORD${i}${i % 5 === 4 ? "." : ""}`, startMs: i * 400, endMs: i * 400 + 300, confidence: 0.9 })) });
const ANSWER = { hook: { endSegment: 1, angle: "problem", confidence: "medium" }, parts: [{ role: "hook", fromSegment: 1, toSegment: 1 }, { role: "main_points", fromSegment: 2, toSegment: 4 }], ask: { said: "no", segment: null, kind: "cannot_tell", confidence: "medium" } };
const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
let made = 0;
const studied = async (owner: string, n: number, prefix: string) => {
  const id = `99999999-6666-4000-8000-${String(++made).padStart(12, "0")}`;
  await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST listen again', false)`, [id, owner]);
  const b = brand(owner, id);
  const s = await startRun(b, { instagram: { media: media(n, prefix), collectedAt: new Date(T0 - 60_000).toISOString() } }, { now: at(0) });
  if (!s.ok) throw new Error(s.error);
  for (let i = 1; i < 12; i++) {
    const r = await runSlice(b, { read, fileFor: instagramFiles(media(n, prefix)), now: () => at(i * 300_000) });
    if (!r.ok) throw new Error(r.error);
    if (r.data.ran && r.data.ended) return b;
  }
  throw new Error("the study did not end");
};

type Over = { drop?: (job: { id: string }) => Promise<{ ok: boolean }>; mode?: TranscriptMode; story?: boolean; held?: unknown; spent?: () => Promise<boolean>; leftMs?: () => number; sound?: ListenAgainDeps["sound"]; fileFor?: ListenAgainDeps["fileFor"]; poll?: (job: { id: string }, o?: { timeoutMs: number }) => Promise<TranscriptionPoll> };
const again = (n: number, prefix: string, over: Over = {}) => {
  const clock = { at: T0 + 3_600_000 };
  const submit = vi.fn(async (_url: string, _o?: { timeoutMs: number }) => ({ provider: "assemblyai", id: `TEST-job-${submit.mock.calls.length}` }));
  const poll = vi.fn(over.poll ?? (async (_job: { id: string }, _o?: { timeoutMs: number }) => ({ status: "done", transcript: raw() }) as TranscriptionPoll));
  const put = vi.fn(async (_p: string, _w: Uint8Array) => undefined);
  const remove = vi.fn(async (_p: string) => undefined);
  const held = vi.fn(async (_o: string, _f: string) => over.held ?? null);
  const ask = vi.fn<StoryAsk>(async () => ({ answer: ANSWER, model: MODEL, usage: USAGE }));
  const addSpend = vi.fn(async (_m: number) => undefined);
  const drop = vi.fn(over.drop ?? (async (_job: { id: string }) => ({ ok: true })));
  const sound = vi.fn(over.sound ?? (async (_url: string, _a: { fingerprint: string }): Promise<SoundAgain> => ({ ok: true, wav: new Uint8Array(44 + SEC * 32_000), seconds: SEC, videoSec: SEC, cost: {} })));
  const heard: HeardDeps = {
    svc, transcriptMode: () => over.mode ?? "pay", storyOn: () => over.story ?? true, spent: over.spent ?? (async () => false), addSpend, leftMs: over.leftMs ?? (() => 250_000), now: () => new Date(clock.at),
    held, bucket: { put, sign: async () => SIGNED, remove }, provider: () => ({ name: "assemblyai", submit, poll, remove: drop }), sleep: async (ms) => { clock.at += ms; },
    askWithin: () => ask, model: MODEL,
  };
  const deps: ListenAgainDeps = { heard, sound, fileFor: over.fileFor ?? instagramFiles(media(n, prefix)) };
  return { deps, submit, poll, put, remove, held, ask, addSpend, sound, drop };
};
const run = async (b: BrandCtx, deps: ListenAgainDeps, opts: Parameters<typeof listenToReadVideos>[2] = {}) => { const r = await listenToReadVideos(b, deps, opts); if (!r.ok) throw new Error(r.error); return r.data; };
const kept = async (owner: string, prefix: string, n: number) => {
  const out: Record<string, string[]> = {};
  for (let i = 0; i < n; i++) {
    const key = fileKey(owner, fingerprintOf(FILE(`${prefix}${String(i).padStart(2, "0")}`)))!;
    out[`${prefix}${String(i).padStart(2, "0")}`] = (await db.query<{ kind: string; status: string; attempts: number; cost_micros: string }>(`select kind, status, attempts, cost_micros from public.video_observations where video_key = $1 order by kind`, [key])).rows.map((r) => `${r.kind}:${r.status}:${r.attempts}:${r.cost_micros}`);
  }
  return out;
};

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("videos that were read before anything was heard", () => {
  it("are transcribed and then read for how they are told, a few at a time, from the very file that was read", async () => {
    const b = await studied(U.B, 4, "TEST-ha");
    const A = again(4, "TEST-ha");
    const first = await run(b, A.deps);
    expect([first.needed, first.stopped, first.heard.map((h) => `${h.kind}:${h.status}`)]).toEqual([4, "enough", ["transcript:transcribed", "storytelling:told", "transcript:transcribed", "storytelling:told", "transcript:transcribed", "storytelling:told"]]);
    expect(LISTEN_AGAIN.videosPerBrand).toBe(3);
    // The sound is asked for by the file that was read; the recogniser is given only the bucket's address.
    expect(A.sound.mock.calls.every(([url, a]) => fingerprintOf(url) === a.fingerprint)).toBe(true);
    expect(A.submit.mock.calls.map((c) => c[0])).toEqual([SIGNED, SIGNED, SIGNED]);
    expect(A.put.mock.calls.every(([p]) => p.startsWith(`${U.B.toLowerCase()}/dna/`) && p.endsWith(".wav"))).toBe(true);
    expect(A.remove).toHaveBeenCalledTimes(3);
    expect(A.ask).toHaveBeenCalledTimes(3);
    // What each step really cost goes to the day's total for automatic jobs, and nowhere else.
    expect(A.addSpend.mock.calls.map((c) => c[0])).toEqual([transcriptionMicros(SEC), claudeMicros(MODEL, USAGE), transcriptionMicros(SEC), claudeMicros(MODEL, USAGE), transcriptionMicros(SEC), claudeMicros(MODEL, USAGE)]);
    const B = again(4, "TEST-ha");
    const second = await run(b, B.deps);
    expect([second.needed, second.heard.map((h) => h.status)]).toEqual([1, ["transcribed", "told"]]);
    const C = again(4, "TEST-ha");
    expect([await run(b, C.deps), C.sound.mock.calls.length, C.submit.mock.calls.length, C.ask.mock.calls.length]).toEqual([{ heard: [], needed: 0 }, 0, 0, 0]);
    expect(Object.values(await kept(U.B, "TEST-ha", 4)).every((r) => r.length === 2 && r[0].startsWith("storytelling:ok:1:") && r[1].startsWith("transcript:ok:1:"))).toBe(true);
  });

  it("a second brand of the same customer with the same files finds them done; another customer's are their own", async () => {
    const mine = await studied(U.B, 4, "TEST-ha");
    const A = again(4, "TEST-ha");
    expect([await run(mine, A.deps), A.sound.mock.calls.length, A.held.mock.calls.length]).toEqual([{ heard: [], needed: 0 }, 0, 0]);
    const theirs = await studied(U.A, 1, "TEST-ha");
    const T = again(1, "TEST-ha");
    const r = await run(theirs, T.deps);
    expect([r.needed, r.heard.map((h) => h.status), T.submit.mock.calls.length]).toEqual([1, ["transcribed", "told"], 1]);
    expect(T.put.mock.calls[0][0].startsWith(`${U.A.toLowerCase()}/dna/`)).toBe(true);
  });

  it("sung words: the transcript is made, and no reading is asked for", async () => {
    const b = await studied(U.B, 1, "TEST-SUNG");
    const A = again(1, "TEST-SUNG");
    const r = await run(b, A.deps);
    expect(r.heard.map((h) => `${h.kind}:${h.status}`)).toEqual(["transcript:transcribed"]);
    expect(A.ask).not.toHaveBeenCalled();
    // And never later: nothing is needed for it.
    const B = again(1, "TEST-SUNG");
    expect(await run(b, B.deps)).toEqual({ heard: [], needed: 0 });
  });
});

describe("the recogniser's copy", () => {
  it("is deleted after each stored transcript; one whose delete failed is asked again by the next call, without taking a place, sending or polling", async () => {
    const b = await studied(U.B, 2, "TEST-hm");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const A = again(2, "TEST-hm", { story: false, drop: async () => ({ ok: false }) });
      expect((await run(b, A.deps)).heard.map((h) => h.status)).toEqual(["transcribed", "transcribed"]);
      expect(A.drop).toHaveBeenCalledTimes(2);
      const B = again(2, "TEST-hm", { story: false });
      const r = await run(b, B.deps, { max: 1 });
      expect([r.heard.map((h) => h.status), B.drop.mock.calls.length, B.submit.mock.calls.length, B.poll.mock.calls.length, B.sound.mock.calls.length]).toEqual([["already", "already"], 2, 0, 0, 0]);
      const C = again(2, "TEST-hm", { story: false });
      expect([await run(b, C.deps), C.drop.mock.calls.length]).toEqual([{ heard: [], needed: 0 }, 0]);
    } finally { spy.mockRestore(); }
  });
});

describe("work left behind is followed up whatever the row's tries (review S1, S3)", () => {
  it("a row out of tries that still holds a job not collected is collected; one with a refused answer whose copy was not deleted is asked to delete it; nothing is sent", async () => {
    const b = await studied(U.B, 2, "TEST-hn");
    const [k0, k1] = [0, 1].map((i) => fileKey(U.B, fingerprintOf(FILE(`TEST-hn0${i}`)))!);
    const claimed = new Date(T0 + 3_600_000 - 3 * 3_600_000).toISOString();
    const put = (key: string, frames: object) => db.query(`insert into public.video_observations (video_key, kind, version, owner_id, status, attempts, frames, error, claimed_at) values ($1, 'transcript', 1, $2, 'failed', 3, $3, 'TEST', $4)`, [key, U.B, JSON.stringify(frames), claimed]);
    await put(k0, { sound: { seconds: SEC }, counted: transcriptionMicros(SEC), job: { provider: "assemblyai", id: "TEST-open", sentAt: claimed } });
    await put(k1, { sound: { seconds: SEC }, job: { provider: "assemblyai", id: "TEST-refused", ended: "answered", removed: "failed", removeTries: 1 } });
    const A = again(2, "TEST-hn", { story: false });
    const r = await run(b, A.deps);
    expect(r.heard.map((h) => h.status).sort()).toEqual(["not_now:out_of_tries", "transcribed"]);
    expect([A.submit.mock.calls.length, A.sound.mock.calls.length, A.poll.mock.calls.map((c) => c[0].id), A.drop.mock.calls.map((c) => c[0].id).sort()]).toEqual([0, 0, ["TEST-open"], ["TEST-open", "TEST-refused"]]);
    expect(await kept(U.B, "TEST-hn", 2)).toEqual({ "TEST-hn00": [`transcript:ok:4:${transcriptionMicros(SEC)}`], "TEST-hn01": ["transcript:failed:3:0"] });
    // Nothing is left to follow up, so the next call does nothing.
    const B = again(2, "TEST-hn", { story: false });
    expect(await run(b, B.deps)).toEqual({ heard: [], needed: 0 });
  });

  it("second check: a last try that stopped before it ended is found by the pass: its sound file is removed, the try closed, and the next call does nothing", async () => {
    const b = await studied(U.B, 1, "TEST-ho");
    const fp = fingerprintOf(FILE("TEST-ho00"));
    const k = fileKey(U.B, fp)!;
    // Claimed for the third time three hours before the pass and never closed.
    await db.query(`insert into public.video_observations (video_key, kind, version, owner_id, status, attempts, frames, claimed_at) values ($1, 'transcript', 1, $2, 'pending', 3, $3, $4)`, [k, U.B, JSON.stringify({ sound: { seconds: SEC }, wavPath: soundPath(U.B, fp) }), new Date(T0 - 2 * 3_600_000).toISOString()]);
    const A = again(1, "TEST-ho", { story: false });
    const r = await run(b, A.deps);
    expect(r.heard.map((h) => h.status)).toEqual(["not_now:out_of_tries"]);
    expect([A.remove.mock.calls, A.submit.mock.calls.length, A.put.mock.calls.length, A.sound.mock.calls.length]).toEqual([[[soundPath(U.B, fp)]], 0, 0, 0]);
    expect(await kept(U.B, "TEST-ho", 1)).toEqual({ "TEST-ho00": ["transcript:failed:3:0"] });
    const B = again(1, "TEST-ho", { story: false });
    expect(await run(b, B.deps)).toEqual({ heard: [], needed: 0 });
    expect(B.remove.mock.calls.length).toBe(0);
  });
});

describe("the settings", () => {
  it("both off: nothing is read, fetched, sent or asked", async () => {
    const b = await studied(U.B, 1, "TEST-hb");
    const A = again(1, "TEST-hb", { mode: "off", story: false });
    expect(await run(b, A.deps)).toEqual({ heard: [], needed: 0, stopped: "off" });
    expect([A.held, A.sound, A.put, A.submit, A.ask].map((x) => x.mock.calls.length)).toEqual([0, 0, 0, 0, 0]);
    expect(await kept(U.B, "TEST-hb", 1)).toEqual({ "TEST-hb00": [] });
  });

  it("the transcript off: no transcript is made, and with none on record no reading is asked", async () => {
    const b = await studied(U.B, 1, "TEST-hc");
    const A = again(1, "TEST-hc", { mode: "off", story: true });
    expect(await run(b, A.deps)).toEqual({ heard: [], needed: 0 });
    expect([A.sound, A.submit, A.ask].map((x) => x.mock.calls.length)).toEqual([0, 0, 0]);
  });

  it("reuse: an editor clip's transcript is copied without fetching the file; without one nothing is fetched or sent", async () => {
    const b = await studied(U.B, 2, "TEST-hd");
    const none = again(2, "TEST-hd", { mode: "reuse", story: false });
    const r0 = await run(b, none.deps);
    expect([r0.heard.map((h) => h.status), none.sound.mock.calls.length, none.submit.mock.calls.length]).toEqual([["nothing_held", "nothing_held"], 0, 0]);
    expect(await kept(U.B, "TEST-hd", 2)).toEqual({ "TEST-hd00": [], "TEST-hd01": [] });
    const A = again(2, "TEST-hd", { mode: "reuse", story: false, held: raw() });
    const r = await run(b, A.deps);
    expect([r.heard.map((h) => h.status), A.sound.mock.calls.length, A.submit.mock.calls.length, A.addSpend.mock.calls.length]).toEqual([["copied", "copied"], 0, 0, 0]);
    expect(A.held.mock.calls.every(([o]) => o === U.B.toLowerCase())).toBe(true);
    expect(Object.values(await kept(U.B, "TEST-hd", 2))).toEqual([["transcript:ok:1:0"], ["transcript:ok:1:0"]]);
  });

  it("reuse: videos with no editor clip do not take the call's places, so the ones after them are reached", async () => {
    const b = await studied(U.B, 5, "TEST-hk");
    let n = 0;
    const A = again(5, "TEST-hk", { mode: "reuse", story: false });
    A.held.mockImplementation(async () => (++n > 4 ? raw() : null));
    const r = await run(b, A.deps);
    expect(r.heard.map((h) => h.status)).toEqual(["nothing_held", "nothing_held", "nothing_held", "nothing_held", "copied"]);
  });

  it("the day's ceiling reached or unreadable, or too little time: nothing is fetched, sent or asked", async () => {
    const b = await studied(U.B, 1, "TEST-he");
    for (const [why, over] of [["job_budget", { spent: async () => true }], ["job_budget", { spent: async () => { throw new Error("TEST unreadable"); } }], ["no_time", { leftMs: () => LISTEN_AGAIN.payMs - 1 }]] as [string, Over][]) {
      const A = again(1, "TEST-he", over);
      expect([why, await run(b, A.deps), A.sound.mock.calls.length, A.submit.mock.calls.length, A.ask.mock.calls.length]).toEqual([why, { heard: [], needed: 1, stopped: why }, 0, 0, 0]);
    }
    expect(await kept(U.B, "TEST-he", 1)).toEqual({ "TEST-he00": [] });
  });
});

describe("a file that cannot be had, and what is not the file's fault", () => {
  it("a file that changed, or one the media no longer holds: a failed try at no cost, nothing sent", async () => {
    const b = await studied(U.B, 2, "TEST-hf");
    const videos = await listVideos(b);
    if (!videos.ok) throw new Error(videos.error);
    const A = again(2, "TEST-hf", {
      fileFor: (v) => (v.sourceRef === "TEST-hf01" ? { none: "notHeld" } : FILE(v.sourceRef)),
      sound: async () => ({ ok: false, reason: "changed", detail: "The file at this address is not the file that was read, so no sound was taken from it.", cost: {} }),
    });
    const r = await run(b, A.deps);
    expect(r.heard.map((h) => h.status)).toEqual(["no_sound", "no_sound"]);
    expect([A.put.mock.calls.length, A.submit.mock.calls.length, A.ask.mock.calls.length, A.addSpend.mock.calls.length]).toEqual([0, 0, 0, 0]);
    expect(Object.values(await kept(U.B, "TEST-hf", 2))).toEqual([["transcript:failed:1:0"], ["transcript:failed:1:0"]]);
  });

  it("media that cannot be loaded, or a server with no tool to read video: nothing is written and the pass stops", async () => {
    const b = await studied(U.B, 2, "TEST-hg");
    const noMedia = again(2, "TEST-hg", { fileFor: () => { throw new Error("TEST media not loaded."); } });
    expect((await run(b, noMedia.deps)).stopped).toBe("no_media");
    const server = again(2, "TEST-hg", { sound: async () => ({ ok: false, reason: "no_ffmpeg", detail: "TEST no tool.", cost: {} }) });
    const r = await run(b, server.deps);
    expect([r.stopped, r.heard.length, server.sound.mock.calls.length]).toEqual(["server", 1, 1]);
    expect(await kept(U.B, "TEST-hg", 2)).toEqual({ "TEST-hg00": [], "TEST-hg01": [] });
  });
});

describe("the pass in the job", () => {
  const jobDeps = (A: ReturnType<typeof again>, n: number, prefix: string, over: Partial<JobDeps> = {}): JobDeps => ({
    svc, enabled: async () => true, instagram: async () => ({ media: media(n, prefix), collectedAt: null }), read, now: () => at(3_600_000),
    listenAgain: ({ leftMs }) => ({ heard: { ...A.deps.heard, leftMs }, sound: A.deps.sound }),
    ...over,
  });

  it("with no such pass handed in, or both settings off, nothing is read at all", async () => {
    const touched = vi.fn(() => { throw new Error("TEST nothing should be read"); });
    const none: JobDeps = { svc: { from: touched }, enabled: async () => true, instagram: async () => null, read };
    expect(await pickUpListens(none)).toEqual([]);
    const A = again(1, "TEST-x", { mode: "off", story: false });
    expect(await pickUpListens({ ...none, listenAgain: () => ({ heard: A.deps.heard, sound: A.deps.sound }) })).toEqual([]);
    expect(touched).not.toHaveBeenCalled();
  });

  it("hears a brand's videos with the time left of the whole call, passes over a brand that is switched off, and stops every brand at the day's ceiling", async () => {
    const b = await studied(U.B, 1, "TEST-hh");
    const A = again(1, "TEST-hh");
    const lefts: number[] = [];
    const deps = jobDeps(A, 1, "TEST-hh", { listenAgain: ({ leftMs }) => { lefts.push(leftMs()); return { heard: { ...A.deps.heard, leftMs }, sound: A.deps.sound }; } });
    const off = await pickUpListens({ ...deps, enabled: async (x) => x.wsId !== b.workspace!.id }, { began: at(3_600_000).getTime() });
    expect(off.find((x) => x.brand.wsId === b.workspace!.id)).toEqual({ brand: { ownerId: U.B, wsId: b.workspace!.id }, outcome: "off" });
    const done = await pickUpListens(deps, { began: at(3_600_000).getTime() - 100_000 });
    expect(lefts.at(-1)).toBe(JOB.limitMs - JOB.marginMs - 100_000);
    expect(done.find((x) => x.brand.wsId === b.workspace!.id)).toMatchObject({ outcome: "heard", needed: 1, heard: [{ kind: "transcript", status: "transcribed" }, { kind: "storytelling", status: "told" }] });
    await studied(U.B, 1, "TEST-hi");
    await studied(U.B, 1, "TEST-hj");
    const S = again(1, "TEST-hi", { spent: async () => true });
    const r = await pickUpListens(jobDeps(S, 1, "TEST-hi"), { began: at(3_600_000).getTime() });
    const withWork = r.filter((x) => x.needed);
    expect([withWork.length, withWork[0]?.stopped, r.at(-1)?.stopped, S.sound.mock.calls.length]).toEqual([1, "job_budget", "job_budget", 0]);
  });
});
