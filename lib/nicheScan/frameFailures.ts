// The reasons a frame read can fail (research plan R0.2). Pure, so the sealed scan state can check them.

/**
 * Why no frame could be read from a video (research plan R0.2), so a cover-only study or a failed watch says why:
 * - no_file: no video file was given (Instagram leaves it out for Reels with licensed audio or downloads turned off);
 * - bad_host: the file is not on a host SOCIA reads from;
 * - no_ffmpeg: this server has no ffmpeg;
 * - link_expired: the signed link was refused (403, 410), as Instagram's links are after a while;
 * - not_found: the file is gone (404);
 * - timeout: the read took too long;
 * - unreadable: anything else ffmpeg could not decode;
 * - no_id / no_thumbs: a YouTube link without an id, or with no published frames.
 */
export const FRAME_FAILURES = ["no_file", "bad_host", "no_ffmpeg", "link_expired", "not_found", "timeout", "unreadable", "no_id", "no_thumbs"] as const;
export type FrameFailure = (typeof FRAME_FAILURES)[number];
export const isFrameFailure = (v: unknown): v is FrameFailure => FRAME_FAILURES.includes(v as FrameFailure);

/** The text a failed watch keeps, with its reason in a form frameFailureOf reads back. Pure. */
export const framesFailedText = (f: FrameFailure | null): string => `Video frames couldn't be read (${f ?? "unreadable"}).`;

/** The reason in a failed watch's text; "unknown" for texts kept before reasons were (R0.2), null when it isn't a frame failure. Pure. */
export function frameFailureOf(error: string | null | undefined): FrameFailure | "unknown" | null {
  if (!error || !error.startsWith("Video frames couldn't be read")) return null;
  const m = /\(([a-z_]+)\)\.?$/.exec(error);
  return m && isFrameFailure(m[1]) ? m[1] : "unknown";
}
