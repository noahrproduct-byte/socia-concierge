// Takes stills from a video file at the moments that were chosen for it
// (lib/editingDna/framePlan.ts), with the ffmpeg the product already ships
// (Phase 3, part 14c). The file is one SOCIA already holds on its own disk for
// the length of a read; nothing is fetched here, and nothing is kept: a still
// lives in memory until the model has been asked, and is not stored.
//
// One short run of the tool for each still, each with its own time limit, and
// one limit for all of them together: a file that is slow to seek in gives
// fewer stills, never a call that runs on. A still that could not be taken is
// left out, and the caller is told how many were (lib/videoObservations/
// look.ts says so on the observation).

import type { Ran } from "@/lib/editingDna/readFile";
import { FRAME_SIZE } from "./cost";
import type { TakenFrame } from "./look";

export type Exec = (bin: string, args: string[], timeout: number, maxBuffer: number) => Promise<Ran>;

export const STILL_LIMITS = {
  /** The longest one still may take. */
  eachMs: 4_000,
  /** The longest all of a video's stills may take together. */
  allMs: 25_000,
  /** The most stills one call takes, whatever is asked for. */
  max: 60,
  /** The most one still may weigh; a larger one is not a still of this size. */
  maxBytes: 600_000,
  /** JPEG quality as ffmpeg counts it (2 best, 31 worst): enough for small text to stay readable. */
  quality: 4,
} as const;

const JPEG_START = [0xff, 0xd8];
const JPEG_END = [0xff, 0xd9];
/** Whether the bytes are one whole JPEG picture: it starts and ends as one does. */
export function wholeJpeg(b: Uint8Array): boolean {
  return b.byteLength > 200 && b[0] === JPEG_START[0] && b[1] === JPEG_START[1] && b[b.byteLength - 2] === JPEG_END[0] && b[b.byteLength - 1] === JPEG_END[1];
}

/**
 * The arguments for one still at `atSec`: the picture in its own shape, as large as fits inside `width` pixels by
 * the height that goes with it for a 9:16 video (720 by 1280 by default). So a still is never larger than the size
 * the cost is estimated at (./cost.ts FRAME_SIZE), whatever the video's shape: a taller video gives a narrower
 * still, a wider one a shorter still.
 */
export function stillArgs(file: string, atSec: number, width: number = FRAME_SIZE.width, picture: string = "0:v:0"): string[] {
  const w = Math.round(width);
  const h = Math.round((w * FRAME_SIZE.height) / FRAME_SIZE.width);
  return [
    "-hide_banner", "-nostdin", "-loglevel", "error",
    // Before the input: the tool goes straight to that moment and decodes from the nearest earlier key frame.
    "-ss", atSec.toFixed(2), "-i", file,
    // The picture the measurements are of. A file can hold more than one (lib/editingDna/readFile.ts picks the one
    // it measures and says which); a caller that measured another passes it.
    "-map", /^\d+:(v:)?\d+$/.test(picture) ? picture : "0:v:0",
    "-frames:v", "1", "-an",
    "-vf", `scale=w=${w}:h=${h}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
    "-c:v", "mjpeg", "-q:v", String(STILL_LIMITS.quality), "-f", "image2pipe", "pipe:1",
  ];
}

/**
 * The stills that could be taken, in the order asked for, each with the moment it was asked at. `times` are seconds
 * from the start, as the plan gives them. Never throws.
 */
export async function takeStills(bin: string, file: string, times: number[], exec: Exec, opts: { now?: () => number; width?: number; /** Which picture of the file, as ffmpeg names it ("0:v:0", "0:1"); default the first. */ picture?: string; limits?: { eachMs?: number; allMs?: number } } = {}): Promise<TakenFrame[]> {
  const now = opts.now ?? Date.now;
  // A caller can only tighten.
  const tighter = (k: "eachMs" | "allMs") => { const v = opts.limits?.[k]; return typeof v === "number" && v > 0 && v < STILL_LIMITS[k] ? v : STILL_LIMITS[k]; };
  const [eachMs, allMs] = [tighter("eachMs"), tighter("allMs")];
  const started = now();
  const out: TakenFrame[] = [];
  for (const atSec of times.slice(0, STILL_LIMITS.max)) {
    if (!Number.isFinite(atSec) || atSec < 0) continue;
    const left = allMs - (now() - started);
    if (left <= 0) break;
    let ran: Ran;
    try { ran = await exec(bin, stillArgs(file, atSec, opts.width, opts.picture), Math.min(eachMs, left), STILL_LIMITS.maxBytes + 1); } catch { continue; }
    // A clean finish and one whole picture, or nothing: a run that was stopped part way has no still.
    if (ran.code !== 0 || ran.stopped || ran.out.byteLength > STILL_LIMITS.maxBytes || !wholeJpeg(ran.out)) continue;
    out.push({ atSec, media_type: "image/jpeg", data: ran.out.toString("base64") });
  }
  return out;
}
