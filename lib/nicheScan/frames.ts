// Frames from inside a Reel or Short, so the niche scan reads the words that
// appear after the cover ("send this to someone you'd ___ with" usually lands
// a second or two in). Only from what official data gives us: the video file
// Instagram's Business Discovery returns for a Reel, read on the server with
// ffmpeg at a few moments; and for a YouTube Short, the frames YouTube itself
// publishes at a quarter, half and three quarters of the video. Anything that
// fails gives no frames, and the Reel is studied from its cover and caption as
// before. Server only.
import { execFile } from "node:child_process";
import { coverImage } from "./study";

export type Frame = { media_type: "image/jpeg" | "image/png" | "image/webp"; data: string; at: string };

/** Hosts a Reel's video file may come from: Instagram's own CDNs. */
const VIDEO_HOSTS = [/(^|\.)cdninstagram\.com$/, /(^|\.)fbcdn\.net$/];
/** Where in a Reel the frames are read, seconds: past the cover, where the on-screen line and the ask usually are. */
export const FRAME_TIMES = [1.5, 3.5, 6] as const;
const FRAME_TIMEOUT_MS = 15_000;
const MAX_FRAME_BYTES = 600_000;

/** The YouTube video id from a watch, shorts or youtu.be link; null otherwise. */
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$/.test(u.hostname)) {
      const v = u.searchParams.get("v");
      if (v && /^[\w-]{6,20}$/.test(v)) return v;
      const m = u.pathname.match(/^\/shorts\/([\w-]{6,20})/);
      return m ? m[1] : null;
    }
    if (u.hostname === "youtu.be") {
      const id = u.pathname.slice(1);
      return /^[\w-]{6,20}$/.test(id) ? id : null;
    }
  } catch {
    // not a URL
  }
  return null;
}

/** A video link the scan may read: https and on an Instagram CDN. */
export function readableVideo(url: string | null | undefined): URL | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && VIDEO_HOSTS.some((re) => re.test(u.hostname)) ? u : null;
  } catch {
    return null;
  }
}

let ffmpegPath: string | null | undefined;
/** The ffmpeg binary shipped with the route, or null where there isn't one. */
export async function ffmpeg(): Promise<string | null> {
  if (ffmpegPath !== undefined) return ffmpegPath;
  try {
    const mod = (await import("ffmpeg-static")) as unknown as { default?: string | null } | string;
    ffmpegPath = (typeof mod === "string" ? mod : mod.default) ?? null;
  } catch {
    ffmpegPath = null;
  }
  return ffmpegPath;
}

export { FRAME_FAILURES, isFrameFailure, type FrameFailure } from "./frameFailures";
import { FRAME_FAILURES, isFrameFailure, type FrameFailure } from "./frameFailures";

export type FrameRead = {
  frames: Frame[];
  /** Why no frame was read; null when at least one was. */
  failure: FrameFailure | null;
  /** True when the first link had expired and a fresh one was read. */
  refreshed: boolean;
};

/** What one failed ffmpeg read means, from its error and what it wrote to stderr. Pure. */
export function failureFromFfmpeg(err: { killed?: boolean; signal?: string | null; code?: unknown } | null, stderr: string): FrameFailure {
  if (err?.killed || err?.signal === "SIGTERM" || /timed? ?out/i.test(stderr)) return "timeout";
  if (/\b(?:403|410)\b|forbidden|URL signature expired|expired/i.test(stderr)) return "link_expired";
  if (/\b404\b|not found/i.test(stderr)) return "not_found";
  return "unreadable";
}

/** The most common failure of several reads; ties go to the earlier one in FRAME_FAILURES. Pure. */
export function commonFailure(fs: FrameFailure[]): FrameFailure | null {
  if (!fs.length) return null;
  const n = new Map<FrameFailure, number>();
  for (const f of fs) n.set(f, (n.get(f) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || FRAME_FAILURES.indexOf(a[0]) - FRAME_FAILURES.indexOf(b[0]))[0][0];
}

/** The text a failed watch keeps, with its reason in a form frameFailureOf reads back. Pure. */
export const framesFailedText = (f: FrameFailure | null): string => `Video frames couldn't be read (${f ?? "unreadable"}).`;

/** The reason in a failed watch's text; "unknown" for texts kept before reasons were (R0.2), null when it isn't a frame failure. Pure. */
export function frameFailureOf(error: string | null | undefined): FrameFailure | "unknown" | null {
  if (!error || !error.startsWith("Video frames couldn't be read")) return null;
  const m = /\(([a-z_]+)\)\.?$/.exec(error);
  return m && isFrameFailure(m[1]) ? m[1] : "unknown";
}

type Grab = { buf: Buffer | null; failure: FrameFailure | null };

/** One frame at `at` seconds as a small JPEG, or why not. */
function grab(bin: string, url: string, at: number): Promise<Grab> {
  return new Promise((resolve) => {
    execFile(
      bin,
      ["-hide_banner", "-loglevel", "error", "-ss", String(at), "-i", url, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "6", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"],
      { encoding: "buffer", timeout: FRAME_TIMEOUT_MS, maxBuffer: MAX_FRAME_BYTES * 2 },
      (err, stdout, stderr) => {
        const buf = stdout as unknown as Buffer;
        if (!err && buf && buf.length > 0 && buf.length <= MAX_FRAME_BYTES) return resolve({ buf, failure: null });
        const said = Buffer.isBuffer(stderr) ? stderr.toString("utf8").slice(0, 2000) : String(stderr ?? "");
        resolve({ buf: null, failure: err ? failureFromFfmpeg(err as { killed?: boolean; signal?: string | null }, said) : "unreadable" });
      },
    );
  });
}

async function readFile(video: URL, times: readonly number[]): Promise<{ frames: Frame[]; failure: FrameFailure | null }> {
  const bin = await ffmpeg();
  if (!bin) return { frames: [], failure: "no_ffmpeg" };
  const grabs = await Promise.all(times.map((t) => grab(bin, video.toString(), t)));
  const frames = grabs.flatMap((g, i) => (g.buf ? [{ media_type: "image/jpeg" as const, data: g.buf.toString("base64"), at: `${times[i]} s` }] : []));
  return { frames, failure: frames.length ? null : commonFailure(grabs.map((g) => g.failure ?? "unreadable")) };
}

/**
 * Frames from inside one Reel or Short, in order, and why none could be read when that is so.
 * Instagram: read from the video file at `times` (FRAME_TIMES unless given). When its link has expired and `fresh`
 * is given, it is asked once for a fresh link (a Business Discovery read: a quota cost, no fee) and the read is tried
 * once more. YouTube: the three frames YouTube publishes (hq1, hq2, hq3).
 */
export async function readReelFrames(
  r: { platform: string; url: string; video?: string | null },
  times: readonly number[] = FRAME_TIMES,
  opts: { fresh?: () => Promise<string | null> } = {},
): Promise<FrameRead> {
  if (r.platform === "youtube") {
    const id = youtubeId(r.url);
    if (!id) return { frames: [], failure: "no_id", refreshed: false };
    const imgs = await Promise.all(["hq1", "hq2", "hq3"].map((n) => coverImage(`https://i.ytimg.com/vi/${id}/${n}.jpg`)));
    const frames = imgs.flatMap((img, i) => (img ? [{ ...img, at: ["a quarter in", "halfway", "three quarters in"][i] }] : []));
    return { frames, failure: frames.length ? null : "no_thumbs", refreshed: false };
  }
  if (!r.video) return { frames: [], failure: "no_file", refreshed: false };
  const video = readableVideo(r.video);
  if (!video) return { frames: [], failure: "bad_host", refreshed: false };
  const first = await readFile(video, times);
  if (first.failure !== "link_expired" || !opts.fresh) return { ...first, refreshed: false };
  const again = readableVideo(await opts.fresh().catch(() => null));
  if (!again || again.toString() === video.toString()) return { ...first, refreshed: false };
  return { ...(await readFile(again, times)), refreshed: true };
}

/** Frames from inside one Reel or Short, in order; [] when none can be read (readReelFrames says why). */
export async function reelFrames(r: { platform: string; url: string; video?: string | null }, times: readonly number[] = FRAME_TIMES): Promise<Frame[]> {
  return (await readReelFrames(r, times)).frames;
}
