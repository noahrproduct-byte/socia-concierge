import { beforeEach, describe, expect, it, vi } from "vitest";

// ffmpeg stubbed: each call answers from `answer(url)`, so no file is opened and no network is touched.
type Answer = { err: { killed?: boolean; signal?: string | null; code?: number } | null; stdout?: Buffer; stderr?: string };
let answer: (url: string) => Answer = () => ({ err: null, stdout: Buffer.from("jpeg") });
const calls: string[] = [];
vi.mock("node:child_process", () => ({
  execFile: (_bin: string, args: string[], _opts: unknown, cb: (err: unknown, stdout: Buffer, stderr: Buffer) => void) => {
    const url = args[args.indexOf("-i") + 1];
    calls.push(url);
    const a = answer(url);
    setTimeout(() => cb(a.err, a.stdout ?? Buffer.alloc(0), Buffer.from(a.stderr ?? "")), 0);
  },
}));
vi.mock("ffmpeg-static", () => ({ default: "/usr/bin/ffmpeg" }));

const OLD = "https://scontent.cdninstagram.com/o1/v/old.mp4?oe=1";
const NEW = "https://scontent.cdninstagram.com/o1/v/new.mp4?oe=2";
const reel = (video: string | null) => ({ platform: "instagram", url: "https://www.instagram.com/reel/DfoXo1psPkH/", video });

beforeEach(() => { calls.length = 0; answer = () => ({ err: null, stdout: Buffer.from("jpeg") }); });

describe("frame reads say why they failed (R0.2)", () => {
  it("names ffmpeg's failures", async () => {
    const { failureFromFfmpeg } = await import("./frames");
    expect(failureFromFfmpeg({ code: 1 }, "Server returned 403 Forbidden (access denied)")).toBe("link_expired");
    expect(failureFromFfmpeg({ code: 1 }, "HTTP error 410 Gone")).toBe("link_expired");
    expect(failureFromFfmpeg({ code: 1 }, "Server returned 404 Not Found")).toBe("not_found");
    expect(failureFromFfmpeg({ killed: true, signal: "SIGTERM" }, "")).toBe("timeout");
    expect(failureFromFfmpeg({ code: 1 }, "Invalid data found when processing input")).toBe("unreadable");
  });
  it("picks the most common reason of several reads", async () => {
    const { commonFailure } = await import("./frames");
    expect(commonFailure(["timeout", "link_expired", "link_expired"])).toBe("link_expired");
    expect(commonFailure(["timeout", "unreadable"])).toBe("timeout");
    expect(commonFailure([])).toBeNull();
  });
  it("says there was no file, or a file SOCIA doesn't read from", async () => {
    const { readReelFrames } = await import("./frames");
    expect(await readReelFrames(reel(null))).toEqual({ frames: [], failure: "no_file", refreshed: false });
    expect((await readReelFrames(reel("https://evil.example.com/x.mp4"))).failure).toBe("bad_host");
    expect(calls).toEqual([]);
  });
  it("reads frames and has no failure when it can", async () => {
    const { readReelFrames } = await import("./frames");
    const r = await readReelFrames(reel(OLD));
    expect(r.failure).toBeNull();
    expect(r.frames).toHaveLength(3);
  });
  it("asks once for a fresh link when the first has expired, and reads that", async () => {
    const { readReelFrames } = await import("./frames");
    answer = (url) => (url === OLD ? { err: { code: 1 }, stderr: "Server returned 403 Forbidden" } : { err: null, stdout: Buffer.from("jpeg") });
    const fresh = vi.fn(async () => NEW);
    const r = await readReelFrames(reel(OLD), [1.5, 3.5], { fresh });
    expect(fresh).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ failure: null, refreshed: true });
    expect(r.frames).toHaveLength(2);
  });
  it("does not ask for a fresh link for other failures, nor more than once", async () => {
    const { readReelFrames } = await import("./frames");
    answer = () => ({ err: { killed: true, signal: "SIGTERM" } });
    const fresh = vi.fn(async () => NEW);
    expect((await readReelFrames(reel(OLD), [1], { fresh })).failure).toBe("timeout");
    expect(fresh).not.toHaveBeenCalled();
    answer = () => ({ err: { code: 1 }, stderr: "403 Forbidden" });
    const r = await readReelFrames(reel(OLD), [1], { fresh });
    expect(fresh).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ failure: "link_expired", refreshed: true });
    const none = vi.fn(async () => null);
    expect(await readReelFrames(reel(OLD), [1], { fresh: none })).toMatchObject({ failure: "link_expired", refreshed: false });
  });
  it("keeps the reason in a watch's error text and reads it back", async () => {
    const { framesFailedText, frameFailureOf } = await import("./frames");
    expect(frameFailureOf(framesFailedText("link_expired"))).toBe("link_expired");
    expect(frameFailureOf("Video frames couldn't be read.")).toBe("unknown");
    expect(frameFailureOf("The answer was cut off.")).toBeNull();
    expect(frameFailureOf(null)).toBeNull();
  });
  it("counts studied Reels without frames by reason", async () => {
    const { frameFailureCounts } = await import("./plan");
    expect(frameFailureCounts([{ frameFailure: "no_file" }, { frameFailure: "no_file" }, { frameFailure: null }, {}, { frameFailure: "timeout" }])).toEqual({ no_file: 2, timeout: 1 });
  });
});
