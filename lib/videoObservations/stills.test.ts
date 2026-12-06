// Stills taken from a video file (lib/videoObservations/stills.ts): with a stand-in for the tool for every way it
// can fail, and once with the real ffmpeg the product ships on a small file made here.

import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ffmpegPath from "ffmpeg-static";
import type { Ran } from "@/lib/editingDna/readFile";
import { FRAME_SIZE, imageTokens } from "./cost";
import { STILL_LIMITS, stillArgs, takeStills, wholeJpeg, type Exec } from "./stills";

const bin = (ffmpegPath as unknown as string | null) || null;
const withFfmpeg = it.skipIf(!bin);
const jpeg = (n = 400) => { const b = Buffer.alloc(n, 7); b[0] = 0xff; b[1] = 0xd8; b[n - 2] = 0xff; b[n - 1] = 0xd9; return b; };
const ran = (over: Partial<Ran> = {}): Ran => ({ out: jpeg(), err: "", code: 0, stopped: false, ...over });

describe("taking stills, with a stand-in for the tool", () => {
  it("asks for one still at each moment, at the size SOCIA sends, and gives them back in order with the moment each was asked at", async () => {
    const seen: string[][] = [];
    const exec: Exec = async (_b, args) => { seen.push(args); return ran(); };
    const got = await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [0.2, 2, 9.8], exec);
    expect(got.map((f) => [f.atSec, f.media_type])).toEqual([[0.2, "image/jpeg"], [2, "image/jpeg"], [9.8, "image/jpeg"]]);
    expect(got.every((f) => Buffer.from(f.data, "base64").equals(jpeg()))).toBe(true);
    expect(seen.map((a) => a[a.indexOf("-ss") + 1])).toEqual(["0.20", "2.00", "9.80"]);
    for (const a of seen) {
      // The moment is given before the file, the tool takes nothing from the keyboard, one frame, no sound, 720 wide.
      expect(a.indexOf("-ss")).toBeLessThan(a.indexOf("-i"));
      expect(a).toEqual(stillArgs("/TEST/video.mp4", Number(a[a.indexOf("-ss") + 1])));
      expect([a.includes("-nostdin"), a[a.indexOf("-frames:v") + 1], a.includes("-an"), a[a.indexOf("-vf") + 1], a.at(-1)]).toEqual([true, "1", true, "scale=w=720:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2", "pipe:1"]);
      // The first picture of the file unless the caller measured another.
      expect(a[a.indexOf("-map") + 1]).toBe("0:v:0");
    }
    // The picture the reader measured is the one stills are taken from; anything that is not a stream's name is not passed on.
    seen.length = 0;
    await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [1], exec, { picture: "0:1" });
    await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [1], exec, { picture: "-f lavfi" });
    expect(seen.map((a) => a[a.indexOf("-map") + 1])).toEqual(["0:1", "0:v:0"]);
  });

  it("a still that could not be taken is left out, and the rest still come back: an error, a stop for time, nothing printed, half a picture, a picture too large", async () => {
    const answers: (Ran | Error)[] = [ran(), ran({ code: 1 }), ran({ code: null, stopped: true }), ran({ out: Buffer.alloc(0) }), ran({ out: jpeg().subarray(0, 300) }), ran({ out: jpeg(STILL_LIMITS.maxBytes + 1) }), new Error("TEST no such tool"), ran()];
    let i = 0;
    const exec: Exec = async () => { const a = answers[i++]; if (a instanceof Error) throw a; return a; };
    const got = await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [1, 2, 3, 4, 5, 6, 7, 8], exec);
    expect(got.map((f) => f.atSec)).toEqual([1, 8]);
    expect([wholeJpeg(jpeg()), wholeJpeg(jpeg().subarray(0, 300)), wholeJpeg(Buffer.from("not a picture")), wholeJpeg(Buffer.alloc(0))]).toEqual([true, false, false, false]);
  });

  it("all the stills together have one time limit: when it is used up no more are started, and each is given only the time that is left", async () => {
    let clock = 0;
    const given: number[] = [];
    const exec: Exec = async (_b, _a, timeout) => { given.push(timeout); clock += 9_000; return ran(); };
    const got = await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [1, 2, 3, 4, 5], exec, { now: () => clock });
    // 25 seconds for all, 4 for each: three are started (at 0, 9 and 18 s), the fourth is not.
    expect([got.map((f) => f.atSec), given]).toEqual([[1, 2, 3], [4_000, 4_000, 4_000]]);
    // A caller can tighten the limits and never loosen them.
    clock = 0; given.length = 0;
    await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [1, 2], exec, { now: () => clock, limits: { eachMs: 1_000, allMs: 10_000 } });
    expect(given).toEqual([1_000, 1_000]);
    clock = 0; given.length = 0;
    await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [1], exec, { now: () => clock, limits: { eachMs: 999_999, allMs: 999_999 } });
    expect(given).toEqual([STILL_LIMITS.eachMs]);
  });

  it("a moment that is not one, and anything past the most stills a call takes, is not asked for", async () => {
    const asked: string[] = [];
    const exec: Exec = async (_b, args) => { asked.push(args[args.indexOf("-ss") + 1]); return ran(); };
    await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", [Number.NaN, -1, Infinity, 3], exec);
    expect(asked).toEqual(["3.00"]);
    asked.length = 0;
    const many = await takeStills("/TEST/ffmpeg", "/TEST/video.mp4", Array.from({ length: 80 }, (_, i) => i), exec);
    expect([many.length, asked.length]).toEqual([STILL_LIMITS.max, STILL_LIMITS.max]);
  });
});

describe("taking stills, with the real tool", () => {
  let dir = "";
  const real: Exec = (b, args, timeout, maxBuffer) => new Promise<Ran>((resolve) => {
    execFile(b, args, { encoding: "buffer", timeout, maxBuffer }, (error, stdout, stderr) => {
      const e = error as (Error & { killed?: boolean; code?: unknown }) | null;
      resolve({ out: stdout as Buffer, err: String(stderr ?? ""), code: e ? (typeof e.code === "number" ? e.code : null) : 0, stopped: Boolean(e && (e.killed || e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")) });
    });
  });
  /** A JPEG's width and height, read from its frame header. */
  const size = (b: Buffer): [number, number] | null => { for (let i = 2; i + 9 < b.length; ) { if (b[i] !== 0xff) return null; const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + len; } return null; };
  beforeAll(() => {
    if (!bin) return;
    dir = mkdtempSync(join(tmpdir(), "stills-test-"));
    // Three seconds, 180 by 320: red for the first half, blue for the second. A few tens of kilobytes.
    execFileSync(bin, ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=180x320:d=1.5:r=10", "-f", "lavfi", "-i", "color=c=blue:s=180x320:d=1.5:r=10", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", join(dir, "two.mp4")], { timeout: 30_000 });
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

  withFfmpeg("each still is one whole picture in the video's own shape, 720 by 1280 for a 9:16 video, of the moment asked for", async () => {
    const got = await takeStills(bin!, join(dir, "two.mp4"), [0.2, 1.2, 2.8], real);
    expect(got.map((f) => f.atSec)).toEqual([0.2, 1.2, 2.8]);
    const pics = got.map((f) => Buffer.from(f.data, "base64"));
    for (const p of pics) { expect(wholeJpeg(p)).toBe(true); expect(size(p)).toEqual([720, 1280]); expect(p.byteLength).toBeLessThan(STILL_LIMITS.maxBytes); }
    // The first two are of the red half and are the same picture; the last is of the blue half and is not.
    expect(pics[0].equals(pics[1])).toBe(true);
    expect(pics[0].equals(pics[2])).toBe(false);
  }, 60_000);

  withFfmpeg("a still is never larger than the size its cost is estimated at, whatever the video's shape", async () => {
    // The second review: 720 wide with the video's own shape made a 9:20 video's still 720 by 1600, which counts
    // for more than the 720 by 1280 the estimate is made at. A still now fits inside that size.
    const shapes: [string, string, [number, number]][] = [["tall.mp4", "180x400", [576, 1280]], ["wide.mp4", "320x180", [720, 406]], ["square.mp4", "200x200", [720, 720]], ["taller.mp4", "90x320", [360, 1280]]];
    const most = imageTokens(FRAME_SIZE.width, FRAME_SIZE.height);
    expect(most).toBe(1196);
    for (const [name, s, want] of shapes) {
      execFileSync(bin!, ["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=red:s=${s}:d=1:r=10`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", join(dir, name)]);
      const got = await takeStills(bin!, join(dir, name), [0.5], real);
      expect(got, name).toHaveLength(1);
      const [w, h] = size(Buffer.from(got[0].data, "base64"))!;
      expect([name, w, h]).toEqual([name, ...want]);
      expect(w <= FRAME_SIZE.width && h <= FRAME_SIZE.height, name).toBe(true);
      expect(imageTokens(w, h), name).toBeLessThanOrEqual(most);
    }
    // (An odd height is made even by going up one, which the even-sided box always has room for.)
    // A caller that asks for a smaller still gets one that fits the smaller size in the same way.
    const small = await takeStills(bin!, join(dir, "tall.mp4"), [0.5], real, { width: 360 });
    expect(size(Buffer.from(small[0].data, "base64"))).toEqual([288, 640]);
  }, 60_000);

  withFfmpeg("a moment past the end of the video, and a file that is not a video, give no still and no error", async () => {
    expect(await takeStills(bin!, join(dir, "two.mp4"), [30], real)).toEqual([]);
    expect(await takeStills(bin!, join(dir, "nothing-here.mp4"), [0.2], real)).toEqual([]);
  }, 60_000);
});
