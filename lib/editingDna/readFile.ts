// Reads one video's file and measures it (brief section 7), with the tools the
// existing Reels read already uses: the ffmpeg shipped with the route
// (lib/nicheScan/frames.ts), the scene filter's cut log (lib/videoStyle.ts
// cutTimes) and the level of the sound (lib/audio/features.ts). No model is
// asked anything, so reading a file costs compute and transfer only, which is
// what the cost record holds: seconds of work and bytes fetched. Server only.
//
// What it measures: the content fingerprint, the length, the frame's size and
// rate, where the picture cuts, and the share of the sound that is silence.
// What it does not: whether someone speaks and whether music plays. The
// existing estimates of those (lib/voiceRead.ts, lib/audio/features.ts
// musicLikely) are likelihoods, not measurements, so they are not written
// into the measured numbers here.
//
// Limits, all said in the reading itself when they bite: a file larger than
// MAX_BYTES is not read; the scan and the listen each stop at their time
// limit; sound longer than LISTEN_MAX_SEC is not measured in part.

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeAudio } from "@/lib/audio/features";
import { ffmpeg, readableVideo } from "@/lib/nicheScan/frames";
import { cutTimes } from "@/lib/videoStyle";
import { fingerprintBytes } from "./fingerprint";
import { measurementsFrom, type RawMeasure } from "./measure";
import { probeFrom } from "./probe";
import type { ReadingInput } from "./store";
import type { Cost, Measurements } from "./types";

export const READ_LIMITS = { maxBytes: 40_000_000, fetchMs: 20_000, scanMs: 60_000, listenMs: 30_000, listenMaxSec: 300, rate: 16_000 } as const;

export const READ_NOTES = {
  noSound: "The file has no sound track.",
  soundNotRead: "The sound could not be read, so nothing about it was measured.",
  soundTooLong: (sec: number) => `Only the first ${sec} seconds of sound can be measured at once and this video is longer, so no share of silence was measured.`,
  scanStopped: "The scan of the picture did not finish in time, so no cut or shot length was measured.",
  noSpeechOrMusic: "Whether someone speaks and whether music plays are not measured here.",
} as const;

/** The version of this reader. Raised when it measures more or measures differently, so rows read by an older one can be found. */
export const READER_VERSION = 1;

export type FileReading = {
  /** completed: everything this reader measures was measured. partial: the file was read, and the cuts or the sound could not be. */
  status: "completed" | "partial";
  fingerprint: string;
  measurements: Measurements;
  limitations: string[];
  /** What SOCIA really had of the file. */
  had: { footage: boolean; audio: boolean };
  /** Measured, never estimated: wall-clock seconds of work and bytes fetched. */
  cost: Cost;
};

export type ReadFailure = { ok: false; reason: "not_allowed" | "no_ffmpeg" | "fetch_failed" | "too_large" | "not_a_video"; detail: string };
export type ReadResult = { ok: true; data: FileReading } | ReadFailure;

export type ReadDeps = {
  /** Which addresses may be fetched; null refuses. Default: Instagram's own hosts (lib/nicheScan/frames.ts readableVideo). */
  allowed?: (url: string) => URL | null;
  fetchImpl?: typeof fetch;
  /** The ffmpeg binary; default the one shipped with the route. */
  bin?: string | null;
  now?: () => number;
  /** Runs the tool; default the real one. For tests of what happens when it is stopped part way. */
  exec?: (bin: string, args: string[], timeout: number, maxBuffer: number) => Promise<Ran>;
  /** Tighter limits than READ_LIMITS, for a caller with less time or room. */
  limits?: Partial<Record<Exclude<keyof typeof READ_LIMITS, "rate">, number>>;
};

/** What one run of the tool gave: its output, its log, and whether it was stopped before it finished (time or size). */
export type Ran = { out: Buffer; err: string; stopped: boolean };
const run = (bin: string, args: string[], timeout: number, maxBuffer: number) =>
  new Promise<Ran>((resolve) => {
    execFile(bin, args, { encoding: "buffer", timeout, maxBuffer }, (error, stdout, stderr) => {
      const killed = Boolean(error && ((error as { killed?: boolean }).killed || (error as { code?: unknown }).code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"));
      resolve({ out: stdout as Buffer, err: String(stderr ?? ""), stopped: killed });
    });
  });

const fail = (reason: ReadFailure["reason"], detail: string): ReadFailure => ({ ok: false, reason, detail });

/** The body, or null as soon as it passes `max` bytes: an oversized file is never held whole. */
async function bodyUpTo(res: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  const reader = res.body?.getReader();
  if (!reader) { const all = new Uint8Array(await res.arrayBuffer()); return all.byteLength > max ? null : all; }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.byteLength; }
  return all;
}

/**
 * Fetches a video file and measures it. The file is kept only for the length
 * of this call, in a private temporary folder that is removed before it
 * returns, whatever happens. Never throws.
 */
export async function readVideoFile(url: string, deps: ReadDeps = {}): Promise<ReadResult> {
  const now = deps.now ?? Date.now;
  const exec = deps.exec ?? run;
  // A caller can only tighten: a limit that is larger than the reader's own, or not a positive number, is ignored.
  const L: Record<keyof typeof READ_LIMITS, number> = { ...READ_LIMITS };
  for (const [k, v] of Object.entries(deps.limits ?? {}) as [Exclude<keyof typeof READ_LIMITS, "rate">, number][]) if (k in READ_LIMITS && k !== ("rate" as string) && typeof v === "number" && v > 0 && v < READ_LIMITS[k]) L[k] = v;
  const started = now();
  const target = (deps.allowed ?? readableVideo)(url);
  if (!target) return fail("not_allowed", "SOCIA may not fetch a file from this address.");
  const bin = deps.bin === undefined ? await ffmpeg() : deps.bin;
  if (!bin) return fail("no_ffmpeg", "The tool that reads video files is not available here.");

  let bytes: Uint8Array | null;
  try {
    // A redirect is refused, so the file comes from the address that was checked and no other.
    const res = await (deps.fetchImpl ?? fetch)(target, { signal: AbortSignal.timeout(L.fetchMs), redirect: "error" });
    if (!res.ok) return fail("fetch_failed", `The file could not be fetched (status ${res.status}).`);
    bytes = await bodyUpTo(res, L.maxBytes);
  } catch {
    return fail("fetch_failed", "The file could not be fetched.");
  }
  if (!bytes) return fail("too_large", `The file is larger than ${Math.round(L.maxBytes / 1_000_000)} MB, which is the most SOCIA reads.`);
  if (!bytes.byteLength) return fail("fetch_failed", "The file came back empty.");

  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(tmpdir(), "dna-read-"));
    const file = join(dir, "video");
    await writeFile(file, bytes);
    const limitations: string[] = [];

    // Length, size, rate and cuts in one pass: ffmpeg prints what it opened, and the scene filter logs each cut.
    const scan = await exec(bin, ["-hide_banner", "-nostdin", "-i", file, "-an", "-vf", "select='gt(scene,0.3)',showinfo", "-f", "null", "-"], L.scanMs, 30_000_000);
    const probe = probeFrom(scan.err);
    if (!probe.hasVideo) return fail("not_a_video", "The file holds no picture SOCIA can read.");
    const scanned = !scan.stopped;
    if (!scanned) limitations.push(READ_NOTES.scanStopped);

    const raw: RawMeasure = { durationSec: probe.durationSec, width: probe.width, height: probe.height, fps: probe.fps, cutTimes: scanned ? cutTimes(scan.err) : null, hasAudio: probe.hasAudio };

    let heard = false;
    let soundWhole = true;
    if (probe.hasAudio) {
      const pcm = await exec(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-t", String(L.listenMaxSec), "-i", file, "-vn", "-ac", "1", "-ar", String(L.rate), "-f", "f32le", "pipe:1"], L.listenMs, L.listenMaxSec * L.rate * 4 + 1_000_000);
      const n = Math.floor(pcm.out.length / 4);
      if (pcm.stopped || n < L.rate / 2) { soundWhole = false; limitations.push(READ_NOTES.soundNotRead); }
      else {
        heard = true;
        const seconds = n / L.rate;
        // The whole sound or nothing: a share measured over the first minutes is not the video's share.
        // Also when the length is unknown and the listen ran to its limit: there may be more that was not heard.
        const cutShort = probe.durationSec != null ? probe.durationSec > L.listenMaxSec + 1 : seconds >= L.listenMaxSec - 1;
        if (cutShort) { soundWhole = false; limitations.push(READ_NOTES.soundTooLong(L.listenMaxSec)); }
        else {
          // Copied so the samples start on a 4-byte boundary.
          const samples = new Float32Array(pcm.out.buffer.slice(pcm.out.byteOffset, pcm.out.byteOffset + n * 4));
          const audible = analyzeAudio(samples, L.rate).audibleRatio;
          if (Number.isFinite(audible) && seconds > 0) raw.silenceShare = Math.min(1, Math.max(0, 1 - audible));
        }
      }
    } else if (probe.hasAudio === false) limitations.push(READ_NOTES.noSound);

    const measured = measurementsFrom(raw);
    limitations.push(...measured.limitations, READ_NOTES.noSpeechOrMusic);
    return {
      ok: true,
      data: {
        status: scanned && soundWhole ? "completed" : "partial",
        fingerprint: fingerprintBytes(bytes),
        measurements: measured.measurements,
        limitations: Array.from(new Set(limitations)).slice(0, 20),
        had: { footage: true, audio: heard },
        cost: { seconds: Math.max(0, Math.round((now() - started) / 10) / 100), bytes: bytes.byteLength },
      },
    };
  } catch {
    return fail("not_a_video", "The file could not be read as a video.");
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** A reading as the store keeps it (./store.ts saveReading). `at` is when the file was read. Pure. */
export function readingInput(r: FileReading, at: string): ReadingInput {
  return { status: r.status, fingerprint: r.fingerprint, had: r.had, measurements: r.measurements, limitations: r.limitations, cost: r.cost, analysisVersion: READER_VERSION, at };
}
