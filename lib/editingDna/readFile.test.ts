// Reads real files with the real ffmpeg the product ships (ffmpeg-static),
// made here from test patterns: nothing is fetched from anywhere. Where the
// binary is not installed, the tests that need it are skipped and say so.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ffmpegPath from "ffmpeg-static";
import { fingerprintBytes } from "./fingerprint";
import { MEASURE_LIMITS } from "./measure";
import { READER_VERSION, READ_LIMITS, READ_NOTES, readVideoFile, readingInput } from "./readFile";
import { dnaVideoInput } from "./types";
import { measurements } from "./types";

const bin = (ffmpegPath as unknown as string | null) || null;
const withFfmpeg = it.skipIf(!bin);
const URL_OK = "https://scontent.cdninstagram.com/v/TEST.mp4";
let dir = "";
const made: Record<string, Uint8Array> = {};

const serve = (body: Uint8Array | null, init: { status?: number; headers?: Record<string, string> } = {}) =>
  (async () => new Response(body as BodyInit | null, { status: init.status ?? 200, headers: init.headers })) as unknown as typeof fetch;
const tempFolders = () => readdirSync(tmpdir()).filter((n) => n.startsWith("dna-read-")).length;

beforeAll(() => {
  if (!bin) return;
  dir = mkdtempSync(join(tmpdir(), "dna-test-"));
  const make = (name: string, args: string[]) => { execFileSync(bin, ["-hide_banner", "-loglevel", "error", ...args, "-y", join(dir, name)]); made[name] = new Uint8Array(readFileSync(join(dir, name))); };
  const picture = ["-f", "lavfi", "-i", "color=c=red:s=180x320:d=2:r=30", "-f", "lavfi", "-i", "color=c=blue:s=180x320:d=2:r=30"];
  // Red for two seconds, then blue for two: one cut at 2 s. A tone for the first second, then three of silence.
  make("cut.mp4", [...picture, "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v];[2:a]apad=whole_dur=4[a]", "-map", "[v]", "-map", "[a]", "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  make("silent.mp4", [...picture, "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  make("tone.m4a", ["-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "aac"]);
}, 60_000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

describe("reading a video's file", () => {
  withFfmpeg("measures a real file: its length, frame, rate, cut, silence and fingerprint", async () => {
    const before = tempFolders();
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    const m = r.data.measurements;
    expect(measurements.safeParse(m).success).toBe(true);
    expect(m).toMatchObject({ width: 180, height: 320, aspect: "9:16", fps: 30, cuts: 1, cutTimes: [2], openingShotSec: 2, hasAudio: true });
    expect(m.durationSec).toBeGreaterThanOrEqual(4);
    expect(m.durationSec).toBeLessThan(4.2);
    // Three of four seconds are silent.
    expect(m.silenceShare).toBeGreaterThan(0.65);
    expect(m.silenceShare).toBeLessThan(0.85);
    // Not measured here, so absent: never a guess.
    expect("speechShare" in m || "musicPresent" in m).toBe(false);
    expect(r.data.limitations).toEqual(expect.arrayContaining([MEASURE_LIMITS.joins, READ_NOTES.noSpeechOrMusic]));
    expect(r.data.had).toEqual({ footage: true, audio: true });
    expect(r.data.status).toBe("completed");
    expect(r.data.fingerprint).toBe(fingerprintBytes(made["cut.mp4"]));
    // As the store keeps it: a row holding this reading passes the store's own schema.
    const input = readingInput(r.data, "2026-12-02T15:00:00.000Z");
    expect(input).toMatchObject({ status: "completed", analysisVersion: READER_VERSION, at: "2026-12-02T15:00:00.000Z", fingerprint: r.data.fingerprint });
    expect(dnaVideoInput.safeParse({ origin: "connected", platform: "instagram", sourceRef: "TEST-1", availability: { metadata: true, thumbnail: false, footage: true, audio: true, transcript: false }, fingerprint: input.fingerprint, analysisStatus: input.status, analysisVersion: input.analysisVersion, analyzedAt: input.at, measurements: input.measurements, limitations: input.limitations, cost: input.cost }).success).toBe(true);
    expect(r.data.cost.bytes).toBe(made["cut.mp4"].byteLength);
    expect(Object.keys(r.data.cost).sort()).toEqual(["bytes", "seconds"]);
    // The file is gone when the call returns.
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("a file with no sound track says so and measures nothing heard", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["silent.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect(r.data.measurements).toMatchObject({ hasAudio: false, cuts: 1 });
    expect("silenceShare" in r.data.measurements).toBe(false);
    expect(r.data.had).toEqual({ footage: true, audio: false });
    expect(r.data.limitations).toContain(READ_NOTES.noSound);
    // Nothing was left unmeasured that this file has, so the reading is whole.
    expect(r.data.status).toBe("completed");
  }, 60_000);

  withFfmpeg("what could not be measured in time or in full is left out, said, and makes the reading partial", async () => {
    // The scan of the picture is stopped at once: no cut, no shot length, and the reason.
    const noScan = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin, limits: { scanMs: 1 } });
    if (noScan.ok) {
      expect(noScan.data.status).toBe("partial");
      expect("cuts" in noScan.data.measurements || "avgShotSec" in noScan.data.measurements).toBe(false);
      expect(noScan.data.limitations).toEqual(expect.arrayContaining([READ_NOTES.scanStopped, MEASURE_LIMITS.noPicture]));
    } else expect(noScan.reason).toBe("not_a_video"); // stopped before it had even opened the file
    // Sound longer than can be heard at once: no share of silence, never one for the first seconds only.
    const long = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin, limits: { listenMaxSec: 2 } });
    if (!long.ok) throw new Error(long.detail);
    expect(long.data.status).toBe("partial");
    expect("silenceShare" in long.data.measurements).toBe(false);
    expect(long.data.limitations).toContain(READ_NOTES.soundTooLong(2));
    expect(long.data.measurements.cuts).toBe(1);
    // The listen is stopped at once: the picture's numbers are kept, nothing about the sound is.
    const deaf = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin, limits: { listenMs: 1 } });
    if (!deaf.ok) throw new Error(deaf.detail);
    expect([deaf.data.status, deaf.data.had]).toEqual(["partial", { footage: true, audio: false }]);
    expect("silenceShare" in deaf.data.measurements).toBe(false);
    expect(deaf.data.limitations).toContain(READ_NOTES.soundNotRead);
    expect(deaf.data.measurements).toMatchObject({ cuts: 1, hasAudio: true });
  }, 60_000);

  withFfmpeg("a file with no picture, or that is not a video at all, is refused and nothing is left behind", async () => {
    const before = tempFolders();
    for (const body of [made["tone.m4a"], new TextEncoder().encode("TEST this is not a video"), new Uint8Array(2000)]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(body), bin });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe("not_a_video");
    }
    expect(tempFolders()).toBe(before);
  }, 60_000);

  it("fetches only from an address it may read, and never follows a redirect", async () => {
    let calls = 0;
    const counting = (async () => { calls++; return new Response(new Uint8Array(10)); }) as unknown as typeof fetch;
    for (const url of ["https://example.com/TEST.mp4", "http://scontent.cdninstagram.com/TEST.mp4", "file:///etc/passwd", "https://cdninstagram.com.example.com/TEST.mp4", "not a url", ""]) {
      const r = await readVideoFile(url, { fetchImpl: counting, bin: "/TEST/none" });
      expect(r.ok, url).toBe(false);
      if (!r.ok) expect(r.reason, url).toBe("not_allowed");
    }
    expect(calls).toBe(0);
    let seen: RequestInit | undefined;
    const spy = (async (_u: unknown, init?: RequestInit) => { seen = init; return new Response(null, { status: 404 }); }) as unknown as typeof fetch;
    const r = await readVideoFile(URL_OK, { fetchImpl: spy, bin: "/TEST/none" });
    expect(seen?.redirect).toBe("error");
    expect(!r.ok && r.reason).toBe("fetch_failed");
  });

  it("refuses a file larger than it reads, by its stated size or as it arrives, without holding it", async () => {
    const stated = await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(10), { headers: { "content-length": String(READ_LIMITS.maxBytes + 1) } }), bin: "/TEST/none" });
    expect(!stated.ok && stated.reason).toBe("too_large");
    let sent = 0;
    const endless = (async () => new Response(new ReadableStream<Uint8Array>({ pull(c) { sent += 8_000_000; c.enqueue(new Uint8Array(8_000_000)); } }))) as unknown as typeof fetch;
    const streamed = await readVideoFile(URL_OK, { fetchImpl: endless, bin: "/TEST/none" });
    expect(!streamed.ok && streamed.reason).toBe("too_large");
    expect(sent).toBeLessThanOrEqual(READ_LIMITS.maxBytes + 16_000_000);
  });

  it("a scan stopped part way gives no cut, though the log already holds some, and sound cut off at the limit gives no share", async () => {
    const LOG = "Input #0, mov,mp4, from 'TEST':\n  Duration: N/A, start: 0.0\n  Stream #0:0: Video: h264, yuv420p, 1080x1920, 30 fps, 30 tbr\n  Stream #0:1: Audio: aac, 44100 Hz, mono\n[Parsed_showinfo_1 @ 0x1] n:0 pts:1 pts_time:2.5 duration:1\n[Parsed_showinfo_1 @ 0x1] n:1 pts:2 pts_time:6 duration:1\n";
    // A steady tone for exactly as long as the reader listens: with no known length there may be more it did not hear.
    const tone = (sec: number) => { const f = new Float32Array(sec * READ_LIMITS.rate); for (let i = 0; i < f.length; i++) f[i] = 0.3 * Math.sin(i / 6); return Buffer.from(f.buffer); };
    const fake = (scanStopped: boolean, soundSec: number): NonNullable<Parameters<typeof readVideoFile>[1]>["exec"] =>
      async (_bin, args) => (args.includes("f32le") ? { out: tone(soundSec), err: "", stopped: false } : { out: Buffer.alloc(0), err: LOG, stopped: scanStopped });
    const body = serve(new Uint8Array(5000));
    const stopped = await readVideoFile(URL_OK, { fetchImpl: body, bin: "/TEST/fake", exec: fake(true, 4), limits: { listenMaxSec: 10 } });
    if (!stopped.ok) throw new Error(stopped.detail);
    expect(stopped.data.status).toBe("partial");
    expect("cuts" in stopped.data.measurements || "cutTimes" in stopped.data.measurements).toBe(false);
    expect(stopped.data.limitations).toEqual(expect.arrayContaining([READ_NOTES.scanStopped, MEASURE_LIMITS.noPicture]));
    expect(stopped.data.measurements).toMatchObject({ width: 1080, height: 1920, fps: 30, hasAudio: true, silenceShare: 0 });
    // The same file scanned to the end keeps its cuts; its length is unknown, so no shot length.
    const whole = await readVideoFile(URL_OK, { fetchImpl: body, bin: "/TEST/fake", exec: fake(false, 4), limits: { listenMaxSec: 10 } });
    if (!whole.ok) throw new Error(whole.detail);
    expect([whole.data.status, whole.data.measurements.cutTimes, whole.data.measurements.cuts]).toEqual(["completed", [2.5, 6], 2]);
    expect(whole.data.limitations).toContain(MEASURE_LIMITS.noLength);
    // Sound that ran to the listening limit, in a file of unknown length: no share, and the reading is partial.
    const cut = await readVideoFile(URL_OK, { fetchImpl: body, bin: "/TEST/fake", exec: fake(false, 10), limits: { listenMaxSec: 10 } });
    if (!cut.ok) throw new Error(cut.detail);
    expect(cut.data.status).toBe("partial");
    expect("silenceShare" in cut.data.measurements).toBe(false);
    expect(cut.data.limitations).toContain(READ_NOTES.soundTooLong(10));
  });

  it("a caller can tighten the reader's limits and never loosen them", async () => {
    const big = serve(new Uint8Array(10), { headers: { "content-length": String(READ_LIMITS.maxBytes + 1) } });
    for (const maxBytes of [READ_LIMITS.maxBytes * 10, Number.POSITIVE_INFINITY, Number.NaN, -1, 0]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: big, bin: "/TEST/none", limits: { maxBytes } });
      expect(!r.ok && r.reason, String(maxBytes)).toBe("too_large");
    }
    const small = await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(2000)), bin: "/TEST/none", limits: { maxBytes: 1000 } });
    expect(!small.ok && small.reason).toBe("too_large");
  });

  it("never throws: a failed fetch, an empty file and a missing tool are each a plain refusal", async () => {
    const boom = (async () => { throw new Error("TEST network down"); }) as unknown as typeof fetch;
    expect(await readVideoFile(URL_OK, { fetchImpl: boom, bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed" });
    expect(await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(0)), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed" });
    expect(await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(10)), bin: null })).toMatchObject({ ok: false, reason: "no_ffmpeg" });
    // A tool that cannot be run reads nothing, so there is no picture to speak of.
    expect(await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(10)), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "not_a_video" });
  });
});
