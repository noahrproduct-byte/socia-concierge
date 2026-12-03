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
import { box, join as glue, moov, openBox, wholeMp4, wholeMp4DescribedLast, zeros } from "./mp4Fixture";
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
  // The same picture with a sound track that stops after 0.3 s.
  make("shortsound.mp4", [...picture, "-f", "lavfi", "-i", "sine=frequency=440:duration=0.3", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // Two pictures in one file: a wide grey one first, then the red-to-blue one, which is the one marked as the default.
  make("twopics.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=320x180:d=4:r=25", ...picture, "-filter_complex", "[1:v][2:v]concat=n=2:v=1:a=0[v]", "-map", "0:v", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-disposition:v:0", "0", "-disposition:v:1", "default"]);
  // Two seconds of picture under four seconds of sound.
  make("longsound.mp4", ["-f", "lavfi", "-i", "color=c=red:s=180x320:d=2:r=30", "-f", "lavfi", "-i", "sine=frequency=440:duration=4", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // Five frames a second: three seconds of red, three of blue.
  make("slow.mp4", ["-f", "lavfi", "-i", "color=c=red:s=180x320:d=3:r=5", "-f", "lavfi", "-i", "color=c=blue:s=180x320:d=3:r=5", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  // The same picture as a stream format, which does not state its length apart from its data.
  make("stream.ts", [...picture, "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-f", "mpegts"]);
  // The same picture written in fragments, whole, and cut off just before its second fragment (which every tool reads as a shorter, whole video).
  make("fragments.mp4", ["-f", "lavfi", "-i", "testsrc2=s=180x320:d=6:r=30", "-c:v", "libx264", "-g", "30", "-pix_fmt", "yuv420p", "-movflags", "+frag_keyframe+empty_moov"]);
  const second = (() => { const b = Buffer.from(made["fragments.mp4"]); const a = b.indexOf("moof"); return b.indexOf("moof", a + 4) - 4; })();
  made["fragments-cut.mp4"] = made["fragments.mp4"].slice(0, second);
  // Fragments the usual way: the description holds the first samples and a mark that fragments follow. Whole, and
  // cut just before its first fragment, where no fragment box is left in the file at all.
  make("fragments-usual.mp4", ["-f", "lavfi", "-i", "testsrc2=s=180x320:d=6:r=30", "-c:v", "libx264", "-g", "30", "-pix_fmt", "yuv420p", "-movflags", "+frag_keyframe"]);
  made["fragments-usual-cut.mp4"] = made["fragments-usual.mp4"].slice(0, Buffer.from(made["fragments-usual.mp4"]).indexOf("moof") - 4);
  // A larger file with its index at the front, then cut off part way, and one whose picture data is blanked.
  make("big.mp4", ["-f", "lavfi", "-i", "testsrc2=s=180x320:d=6:r=30", "-vf", "noise=alls=40:allf=t", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]);
  made["cutoff.mp4"] = made["big.mp4"].slice(0, Math.floor(made["big.mp4"].byteLength * 0.45));
  // The same file cut exactly after its description: every box that is left fits, and there is no media at all.
  made["headeronly.mp4"] = made["big.mp4"].slice(0, Buffer.from(made["big.mp4"]).indexOf("mdat") - 4);
  const blank = new Uint8Array(made["big.mp4"]);
  const at = Buffer.from(blank).indexOf("mdat");
  blank.fill(0, at + 8);
  made["blank.mp4"] = blank;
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
    // What arrived before it was refused is counted; nothing arrived for the one refused by its stated size.
    if (!streamed.ok) expect(streamed.cost.bytes).toBeGreaterThan(READ_LIMITS.maxBytes);
    if (!stated.ok) expect("bytes" in stated.cost).toBe(false);
    expect(sent).toBeLessThanOrEqual(READ_LIMITS.maxBytes + 16_000_000);
  });

  withFfmpeg("a file whose picture cannot be decoded to the end is refused, with what the try cost: nothing is said about a picture not seen whole", async () => {
    const before = tempFolders();
    for (const name of ["cutoff.mp4", "headeronly.mp4", "blank.mp4"]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(made[name]), bin });
      expect(r.ok, name).toBe(false);
      if (!r.ok) {
        expect(r.reason, name).toBe("undecodable");
        expect(r.cost.bytes, name).toBe(made[name].byteLength);
        expect(r.cost.seconds, name).toBeGreaterThanOrEqual(0);
      }
    }
    // The whole file it was cut from reads to the end.
    const whole = await readVideoFile(URL_OK, { fetchImpl: serve(made["big.mp4"]), bin });
    expect(whole.ok && [whole.data.status, whole.data.measurements.durationSec, whole.data.measurements.hasAudio]).toEqual(["completed", 6, false]);
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("a sound track that does not cover the video gives no share of silence, and says how much there was", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["shortsound.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect("silenceShare" in r.data.measurements).toBe(false);
    expect(r.data.limitations.some((l) => /^The sound that could be read is 0\.\d+ seconds and the video is 4(\.\d+)?, so no share of silence was measured\.$/.test(l))).toBe(true);
    expect(r.data.limitations).not.toContain(READ_NOTES.soundNotRead);
    // The sound was read: it is short, not unreadable.
    expect([r.data.status, r.data.had, r.data.measurements.cuts]).toEqual(["partial", { footage: true, audio: true }, 1]);
  }, 60_000);

  withFfmpeg("with two pictures in a file, the size, the rate, the cuts and the end are all the first one's", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["twopics.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    // The first picture is grey from start to end: no cut. The red-to-blue one, though marked default, is not read at all.
    expect(r.data.measurements).toMatchObject({ width: 320, height: 180, aspect: "16:9", fps: 25, cuts: 0, cutTimes: [], openingShotSec: 4, hasAudio: false });
    expect(r.data.status).toBe("completed");
  }, 60_000);

  withFfmpeg("a picture shorter than the file is measured to where it ends, and the reading says so", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["longsound.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect(r.data.measurements.durationSec).toBeGreaterThan(3.9);
    expect(r.data.measurements).toMatchObject({ cuts: 0, cutScanSec: 2, openingShotSec: 2, avgShotSec: 2 });
    expect(r.data.limitations).toContain(MEASURE_LIMITS.partial(2));
    expect(r.data.status).toBe("partial");
  }, 60_000);

  withFfmpeg("a slow frame rate is read like any other: the whole picture, to its real end", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["slow.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect(r.data.measurements).toMatchObject({ durationSec: 6, fps: 5, cutTimes: [3], cuts: 1, openingShotSec: 3, avgShotSec: 3, medianShotSec: 3 });
    expect("cutScanSec" in r.data.measurements).toBe(false);
    expect(r.data.limitations.some((l) => /measured over the first/.test(l))).toBe(false);
    expect(r.data.status).toBe("completed");
  }, 60_000);

  withFfmpeg("only MP4 and MOV are read: a stream format is refused, since cut off part way it would only look shorter", async () => {
    for (const body of [made["stream.ts"], made["stream.ts"].slice(0, Math.floor(made["stream.ts"].byteLength / 2 / 188) * 188)]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(body), bin });
      expect(r.ok).toBe(false);
      if (!r.ok) expect([r.reason, r.cost.bytes]).toEqual(["unsupported", body.byteLength]);
    }
  }, 60_000);

  withFfmpeg("a file written in fragments is not read, whole or cut between two fragments: the two cannot be told apart", async () => {
    for (const name of ["fragments.mp4", "fragments-cut.mp4", "fragments-usual.mp4", "fragments-usual-cut.mp4"]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(made[name]), bin });
      expect(!r.ok && [r.reason, r.cost.bytes], name).toEqual(["unsupported", made[name].byteLength]);
    }
  }, 60_000);

  describe("what the tool reports decides what is said", () => {
    type Exec = NonNullable<NonNullable<Parameters<typeof readVideoFile>[1]>["exec"]>;
    type Step = Partial<{ out: Buffer; err: string; code: number | null; stopped: boolean }>;
    const header = (duration: string) => `Input #0, mov,mp4, from 'TEST':\n  Duration: ${duration}, start: 0.0\n  Stream #0:0: Video: h264, yuv420p, 1080x1920, 30 fps, 30 tbr\n  Stream #0:1: Audio: aac, 44100 Hz, mono\n`;
    const CUTS = "[Parsed_showinfo_1 @ 0x1] n:0 pts:1 pts_time:2.5 duration:1\n[Parsed_showinfo_1 @ 0x1] n:1 pts:2 pts_time:6 duration:1\n";
    const tone = (sec: number) => { const f = new Float32Array(Math.round(sec * READ_LIMITS.rate)); for (let i = 0; i < f.length; i++) f[i] = 0.3 * Math.sin(i / 6); return Buffer.from(f.buffer); };
    const seen: string[][] = [];
    /** A packet list for a picture that ends at `sec` seconds, with its frames stored out of order. */
    const packets = (sec: number) => `#tb 0: 1/1000\n0, -66, 0, 33, 100, 0x1\n0, -33, ${Math.round(sec * 1000) - 33}, 33, 100, 0x2\n0, 0, 33, 33, 100, 0x3\n`;
    /** A tool that answers the opening of the file, the scan, the packet list and the listen as told. */
    const tool = (o: { duration?: string; open?: Step; scan?: Step; extent?: Step; listen?: Step }): Exec => async (_bin, args) => {
      seen.push(args);
      const step = (s: Step | undefined, d: Step) => ({ out: Buffer.alloc(0), err: "", code: 0, stopped: false, ...d, ...(s ?? {}) });
      if (args.includes("f32le")) return step(o.listen, { out: tone(10) });
      if (args.includes("framecrc")) return step(o.extent, { out: Buffer.from(packets(10)) });
      if (args.includes("-vf")) return step(o.scan, { err: header(o.duration ?? "00:00:10.00") + CUTS });
      // Opening a file with no output to write always ends with a failure code; the header is what counts.
      return step(o.open, { err: header(o.duration ?? "00:00:10.00"), code: 1 });
    };
    /** 5,000 bytes laid out as a whole MP4 (./mp4Fixture.ts). Nothing in it is read as media here. */
    const mp4 = wholeMp4(5000);
    const read = (o: Parameters<typeof tool>[0]) => readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec: tool(o), limits: { listenMaxSec: 20 } });

    it("a file whose own layout says it is not all there, or cannot say, is refused before anything is measured", async () => {
      const calls = () => seen.filter((a) => a.includes("-vf") || a.includes("framecrc") || a.includes("f32le")).length;
      const FTYP = box("ftyp", zeros(8));
      const last = wholeMp4DescribedLast(5000);
      for (const [what, body, reason] of [
        ["cut inside the media", mp4.slice(0, 3000), "undecodable"],
        ["cut inside a box's header", mp4.slice(0, 20), "undecodable"],
        ["cut exactly after the description: no media at all", mp4.slice(0, mp4.length - (5000 - FTYP.byteLength - moov([[0, 0]]).byteLength)), "undecodable"],
        ["cut exactly before the description", last.slice(0, last.length - moov([[0, 0]]).byteLength), "undecodable"],
        ["the description points at media that is not there", glue(FTYP, moov([[200], [9000]]), box("mdat", zeros(1000))), "undecodable"],
        ["bytes after the last box", glue(mp4, zeros(16)), "undecodable"],
        ["written in fragments", glue(FTYP, moov([[200]]), box("moof", zeros(40)), box("mdat", zeros(1000))), "unsupported"],
        ["written in fragments, cut before the first one", glue(FTYP, moov([[200]], box("mvex", zeros(24))), box("mdat", zeros(1000))), "unsupported"],
        ["media that runs to the end of the file", glue(FTYP, moov([[200]]), openBox("mdat", zeros(1000))), "unsupported"],
        ["not boxes at all", zeros(5000), "unsupported"],
      ] as const) {
        seen.length = 0;
        const r = await readVideoFile(URL_OK, { fetchImpl: serve(body), bin: "/TEST/fake", exec: tool({}) });
        expect(!r.ok && [r.reason, r.cost.bytes], what).toEqual([reason, body.byteLength]);
        // The tool said the file was fine each time; it was not asked to measure anything.
        expect(calls(), what).toBe(0);
      }
    });

    it("a file with no picture data in it is refused, not returned as a reading with nothing in it", async () => {
      for (const out of [Buffer.alloc(0), Buffer.from("#software: Lavf\n#tb 0: 1/1000\n#media_type 0: video\n")]) {
        const r = await read({ extent: { out } });
        expect(!r.ok && [r.reason, r.detail]).toEqual(["undecodable", "The file holds no picture data, so it was not measured."]);
      }
    });
    const ok = async (o: Parameters<typeof tool>[0]) => { const r = await read(o); if (!r.ok) throw new Error(`${r.reason}: ${r.detail}`); return r.data; };

    it("everything finished and covers the video: a whole reading", async () => {
      seen.length = 0;
      const r = await ok({});
      expect(r.status).toBe("completed");
      expect(r.measurements).toMatchObject({ durationSec: 10, cutTimes: [2.5, 6], cuts: 2, openingShotSec: 2.5, avgShotSec: 3.33, silenceShare: 0, hasAudio: true });
      expect("cutScanSec" in r.measurements).toBe(false);
      expect(new Set(r.limitations).size).toBe(r.limitations.length);
      // The listen is told to stop at the most it may hear, and listens to the first sound stream.
      expect(seen.some((a) => a.includes("f32le") && a[a.indexOf("-t") + 1] === "20" && a[a.indexOf("-map") + 1] === "0:a:0")).toBe(true);
      // The scan and the packet list are both of the picture the size and rate were read from.
      expect(seen.filter((a) => a.includes("-vf") || a.includes("framecrc")).map((a) => a[a.indexOf("-map") + 1])).toEqual(["0:0", "0:0"]);
    });

    it("a file whose picture is not its first stream is still read as one picture: the one the file lists first", async () => {
      const second = header("00:00:10.00").replace("Stream #0:0: Video", "Stream #0:2: Video");
      seen.length = 0;
      const r = await ok({ open: { err: second, code: 1 } });
      expect(r.status).toBe("completed");
      expect(seen.filter((a) => a.includes("-vf") || a.includes("framecrc")).map((a) => a[a.indexOf("-map") + 1])).toEqual(["0:2", "0:2"]);
    });

    it("a file that will not open in time, or a tool that cannot be run, is said to be that, not 'no picture'", async () => {
      const slow = await read({ open: { stopped: true, code: null } });
      expect(!slow.ok && [slow.reason, slow.detail]).toEqual(["read_failed", "The file could not be opened in time."]);
      const none = await read({ open: { code: null } });
      expect(!none.ok && [none.reason, none.detail]).toEqual(["read_failed", "The tool that reads video files could not be run."]);
      const garbage = await read({ open: { err: "TEST: Invalid data found when processing input\n", code: 1 } });
      expect(!garbage.ok && garbage.reason).toBe("not_a_video");
      const stream = await read({ open: { err: header("00:00:10.00").replace("mov,mp4", "mpegts"), code: 1 } });
      expect(!stream.ok && stream.reason).toBe("unsupported");
    });

    it("a scan that ends in an error is a refusal, whatever its log already holds", async () => {
      for (const code of [1, 69, null]) {
        const r = await read({ scan: { err: CUTS, code } });
        expect(r.ok, String(code)).toBe(false);
        if (!r.ok) expect([r.reason, r.cost.bytes], String(code)).toEqual(["undecodable", 5000]);
      }
    });

    it("a scan stopped for time gives no cut, though its log already holds some", async () => {
      const r = await ok({ scan: { err: CUTS, code: null, stopped: true } });
      expect(r.status).toBe("partial");
      expect("cuts" in r.measurements || "cutTimes" in r.measurements || "avgShotSec" in r.measurements).toBe(false);
      expect(r.limitations).toEqual(expect.arrayContaining([READ_NOTES.scanStopped, MEASURE_LIMITS.noPicture]));
      expect(r.measurements).toMatchObject({ width: 1080, height: 1920, fps: 30, silenceShare: 0 });
    });

    it("a picture that stops well short of the stated length is measured as far as it goes, and says so", async () => {
      const r = await ok({ extent: { out: Buffer.from(packets(4)) } });
      expect(r.status).toBe("partial");
      expect(r.measurements).toMatchObject({ cutTimes: [2.5], cuts: 1, cutScanSec: 4, openingShotSec: 2.5, avgShotSec: 2 });
      expect(r.limitations).toContain(MEASURE_LIMITS.partial(4));
    });

    it("shot lengths end where the picture ends, to the frame, not at the file's stated length", async () => {
      // The picture ends half a second before the file does: still the whole video, and the last shot is not stretched.
      const near = await ok({ extent: { out: Buffer.from(packets(9.5)) } });
      expect(near.status).toBe("completed");
      expect(near.measurements).toMatchObject({ cuts: 2, avgShotSec: 3.17, medianShotSec: 3.5 });
      expect("cutScanSec" in near.measurements).toBe(false);
      // A little more than that, and it is said to stop short.
      const short = await ok({ extent: { out: Buffer.from(packets(9.4)) } });
      expect([short.status, short.measurements.cutScanSec]).toEqual(["partial", 9.4]);
    });

    it("when where the picture ends cannot be read, no cut is given", async () => {
      // The pass failed, was stopped, or listed packets without the time base that places them.
      // The last one failed with nothing listed: that is a pass that did not work, not a file with no picture.
      for (const extent of [{ out: Buffer.from("0, 0, 0, 33, 1, 0x1\n") }, { code: 1 }, { stopped: true, code: null }, { code: 1, out: Buffer.alloc(0) }] as Step[]) {
        const r = await ok({ extent });
        expect(r.status, JSON.stringify(extent)).toBe("partial");
        expect("cuts" in r.measurements || "avgShotSec" in r.measurements, JSON.stringify(extent)).toBe(false);
        expect(r.limitations, JSON.stringify(extent)).toEqual(expect.arrayContaining([READ_NOTES.extentUnknown, MEASURE_LIMITS.noPicture]));
        // What the file states about itself is still given.
        expect(r.measurements).toMatchObject({ durationSec: 10, width: 1080, height: 1920, fps: 30 });
      }
    });

    it("a file that does not state its length keeps its cuts over the picture it holds and gives no share of silence", async () => {
      const r = await ok({ duration: "N/A" });
      expect(r.status).toBe("partial");
      expect(r.measurements).toMatchObject({ cutTimes: [2.5, 6], cuts: 2, cutScanSec: 10 });
      expect("durationSec" in r.measurements || "silenceShare" in r.measurements).toBe(false);
      expect(r.limitations).toEqual(expect.arrayContaining([READ_NOTES.noLengthForSound, MEASURE_LIMITS.partial(10)]));
    });

    it("sound that does not cover the video, that failed, or that was stopped part way gives no share of silence", async () => {
      const short = await ok({ listen: { out: tone(3) } });
      expect([short.status, short.had.audio, "silenceShare" in short.measurements]).toEqual(["partial", true, false]);
      expect(short.limitations).toContain(READ_NOTES.soundShort(3, 10));
      // Stopped with most of the sound already out, and ended in an error with all of it out: neither is trusted.
      for (const listen of [{ out: tone(9.9), stopped: true, code: null }, { out: tone(10), code: 1 }] as Step[]) {
        const r = await ok({ listen });
        expect([r.status, r.had.audio, "silenceShare" in r.measurements], JSON.stringify({ ...listen, out: undefined })).toEqual(["partial", false, false]);
        expect(r.limitations).toContain(READ_NOTES.soundNotRead);
        expect(r.measurements.cuts).toBe(2);
      }
      const long = await ok({ duration: "00:00:30.00", extent: { out: Buffer.from(packets(30)) }, listen: { out: tone(20) } });
      expect(long.limitations).toContain(READ_NOTES.soundTooLong(20));
      expect("silenceShare" in long.measurements).toBe(false);
      // Sound may stop short of the video by half a second and still cover it; a little more and it does not.
      const near = await ok({ listen: { out: tone(9.5) } });
      expect([near.status, near.measurements.silenceShare]).toEqual(["completed", 0]);
      const under = await ok({ listen: { out: tone(9.4) } });
      expect(under.limitations).toContain(READ_NOTES.soundShort(9.4, 10));
      // A video only just longer than can be heard at once is over the limit, not rounded under it.
      const over = await ok({ duration: "00:00:20.40", extent: { out: Buffer.from(packets(20.4)) }, listen: { out: tone(20) } });
      expect(over.limitations).toContain(READ_NOTES.soundTooLong(20));
    });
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
    // A tool that cannot be run is said to be that.
    expect(await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(10)), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "read_failed", detail: "The tool that reads video files could not be run." });
  });
});
