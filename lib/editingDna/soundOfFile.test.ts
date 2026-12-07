// The sound of a file that was already read (./readFile.ts soundOfFile), for a transcript: taken only from the very
// file that was read, refused when it does not cover the video. Files are made here with the ffmpeg the app ships;
// nothing is fetched from the network.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ffmpegPath from "ffmpeg-static";
import { fingerprintBytes } from "./fingerprint";
import { SOUND_AGAIN, SOUND_AGAIN_MAX_MS, READ_LIMITS, soundOfFile, stillsOfFile, wavHeader } from "./readFile";
import { isExpectedWav, wavSeconds } from "@/lib/transcribe/limits";

const bin = (ffmpegPath as unknown as string | null) || null;
const withFfmpeg = it.skipIf(!bin);
const URL_OK = "https://scontent.cdninstagram.com/v/TEST.mp4";
const TEMP_BEFORE = process.env.TMPDIR;
const OWN_TEMP = mkdtempSync(join(tmpdir(), "dna-sound-temp-"));
process.env.TMPDIR = OWN_TEMP;
const made: Record<string, Uint8Array> = {};
let dir = "";
const serve = (body: Uint8Array | null, init: { status?: number } = {}) => (async () => new Response(body as BodyInit | null, { status: init.status ?? 200 })) as unknown as typeof fetch;
const tempFolders = () => readdirSync(tmpdir()).filter((n) => n.startsWith("dna-read-")).length;

beforeAll(() => {
  if (!bin) return;
  dir = mkdtempSync(join(tmpdir(), "dna-sound-test-"));
  const make = (name: string, args: string[]) => { execFileSync(bin, ["-hide_banner", "-loglevel", "error", ...args, "-y", join(dir, name)]); made[name] = new Uint8Array(readFileSync(join(dir, name))); };
  // Three seconds of picture under three seconds of tone.
  make("tone.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=160x120:d=3:r=10", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-map", "0:v", "-map", "1:a", "-t", "3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // The same picture with no sound.
  make("silent.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=160x120:d=3:r=10", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  // Four seconds of picture under one second of sound.
  make("short.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=160x120:d=4:r=10", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
}, 60_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  if (TEMP_BEFORE === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = TEMP_BEFORE;
  rmSync(OWN_TEMP, { recursive: true, force: true });
});

describe("the header of the sound sent", () => {
  it("is the format the editor uploads, and its length is its size", () => {
    const data = 3 * SOUND_AGAIN.rate * 2;
    const wav = new Uint8Array(44 + data);
    wav.set(wavHeader(data), 0);
    expect(isExpectedWav(wav.subarray(0, 64))).toBe(true);
    expect(wavSeconds(wav.byteLength)).toBe(3);
    expect(new DataView(wav.buffer).getUint32(40, true)).toBe(data);
  });
});

describe("the sound of a file that was already read (soundOfFile)", () => {
  withFfmpeg("is taken from the very file that was read: one channel at 16 kHz, its length its own, and no folder is left behind", async () => {
    const before = tempFolders();
    const r = await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(made["tone.mp4"]) }, { fetchImpl: serve(made["tone.mp4"]), bin });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(isExpectedWav(r.wav.subarray(0, 64))).toBe(true);
    expect(r.seconds).toBe(wavSeconds(r.wav.byteLength));
    expect(Math.abs(r.seconds - 3)).toBeLessThan(0.2);
    expect(Math.abs(r.videoSec - 3)).toBeLessThan(0.2);
    expect(tempFolders()).toBe(before);
  });

  withFfmpeg("changed bytes at the address: nothing is taken, and nothing is even opened", async () => {
    const runs: string[][] = [];
    const r = await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(made["silent.mp4"]) }, { fetchImpl: serve(made["tone.mp4"]), bin, exec: async (b, args) => { runs.push(args); return { out: Buffer.alloc(0), err: "", code: 0, stopped: false }; } });
    expect(r).toMatchObject({ ok: false, reason: "changed", detail: "The file at this address is not the file that was read, so no sound was taken from it." });
    expect(runs).toEqual([]);
  });

  withFfmpeg("a file with no sound track, and sound that stops short of the video, are refused", async () => {
    expect(await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(made["silent.mp4"]) }, { fetchImpl: serve(made["silent.mp4"]), bin })).toMatchObject({ ok: false, reason: "no_sound" });
    const short = await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(made["short.mp4"]) }, { fetchImpl: serve(made["short.mp4"]), bin });
    expect(short).toMatchObject({ ok: false, reason: "not_covered" });
  });

  withFfmpeg("a video over the most SOCIA hears at once is refused before any sound is decoded; a caller can only lower that", async () => {
    const runs: string[][] = [];
    const bytes = made["tone.mp4"];
    const exec = async (_b: string, args: string[]) => { runs.push(args); return { out: Buffer.alloc(0), err: "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'video':\n  Duration: 00:05:01.00, start: 0.000000, bitrate: 1 kb/s\n  Stream #0:0: Video: h264, yuv420p, 160x120, 10 fps\n  Stream #0:1: Audio: aac, 44100 Hz, mono\n", code: 1, stopped: false }; };
    expect(await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes) }, { fetchImpl: serve(bytes), bin: "/TEST/fake", exec })).toMatchObject({ ok: false, reason: "too_long" });
    expect(runs.length).toBe(1);
    expect(SOUND_AGAIN.maxSec).toBe(READ_LIMITS.listenMaxSec);
    expect(await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes), maxSec: 2 }, { fetchImpl: serve(bytes), bin })).toMatchObject({ ok: false, reason: "too_long" });
    expect(await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes), maxSec: 9999 }, { fetchImpl: serve(bytes), bin })).toMatchObject({ ok: true });
  });

  it("the reader's own rules for the fetch: an address it may not read, a failed fetch, an empty body, no tool", async () => {
    let fetched = 0;
    const counting = (async () => { fetched++; return new Response(new Uint8Array(10)); }) as unknown as typeof fetch;
    expect(await soundOfFile("https://example.com/TEST.mp4", { fingerprint: "TEST" }, { fetchImpl: counting, bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "not_allowed" });
    expect(fetched).toBe(0);
    expect(await soundOfFile(URL_OK, { fingerprint: "TEST" }, { fetchImpl: serve(null, { status: 404 }), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed", detail: "The file could not be fetched (status 404)." });
    expect(await soundOfFile(URL_OK, { fingerprint: "TEST" }, { fetchImpl: serve(new Uint8Array(0)), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed", detail: "The file came back empty." });
    expect(await soundOfFile(URL_OK, { fingerprint: "TEST" }, { fetchImpl: counting, bin: null })).toMatchObject({ ok: false, reason: "no_ffmpeg" });
    // A redirect is refused, as for a read.
    const asked: RequestInit[] = [];
    await soundOfFile(URL_OK, { fingerprint: "TEST" }, { fetchImpl: (async (_u: unknown, init: RequestInit) => { asked.push(init); return new Response(new Uint8Array(10)); }) as unknown as typeof fetch, bin: "/TEST/none" });
    expect(asked[0].redirect).toBe("error");
  });

  it("decoding stopped for time is this server's trouble, not the file's; a decode that fails is the file's", async () => {
    const bytes = new Uint8Array(4000).fill(7);
    const opened = { out: Buffer.alloc(0), err: "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'video':\n  Duration: 00:00:03.00, start: 0.000000, bitrate: 1 kb/s\n  Stream #0:0: Video: h264, yuv420p, 160x120, 10 fps\n  Stream #0:1: Audio: aac, 44100 Hz, mono\n", code: 1, stopped: false };
    let n = 0;
    const stopped = async () => (n++ === 0 ? opened : { out: Buffer.alloc(0), err: "", code: null, stopped: true });
    expect(await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes) }, { fetchImpl: serve(bytes), bin: "/TEST/fake", exec: stopped })).toMatchObject({ ok: false, reason: "no_time" });
    n = 0;
    const broken = async () => (n++ === 0 ? opened : { out: Buffer.alloc(0), err: "TEST", code: 1, stopped: false });
    expect(await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes) }, { fetchImpl: serve(bytes), bin: "/TEST/fake", exec: broken })).toMatchObject({ ok: false, reason: "read_failed" });
    // Exactly three seconds decoded, built into a WAV whose length is its size.
    n = 0;
    const good = async () => (n++ === 0 ? opened : { out: Buffer.alloc(3 * SOUND_AGAIN.rate * 2), err: "", code: 0, stopped: false });
    expect(await soundOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes) }, { fetchImpl: serve(bytes), bin: "/TEST/fake", exec: good })).toMatchObject({ ok: true, seconds: 3, videoSec: 3 });
    expect(SOUND_AGAIN_MAX_MS).toBe(READ_LIMITS.fetchMs + READ_LIMITS.extentMs + READ_LIMITS.listenMs);
  });

  it("the stills from a file that changed still say so in their own words", async () => {
    const bytes = new Uint8Array(4000).fill(9);
    expect(await stillsOfFile(URL_OK, { fingerprint: "0".repeat(64), times: [1] }, { fetchImpl: serve(bytes), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "changed", detail: "The file at this address is not the file that was read, so no still was taken from it.", cost: { bytes: 4000 } });
  });
});
