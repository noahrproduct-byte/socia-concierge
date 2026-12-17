// What a browser sends for a review of a video, checked before any paid call: shared by the editor's review
// (app/api/studio/builds/[id]/rendered-review) and the review of a made video (make-review). Pure.
import { RENDER, type SoundRead } from "./renderCheck";
import type { Edl } from "./types";

/** A frame is a JPEG FRAME_WIDTH wide: well under this many base64 characters. */
const MAX_FRAME_CHARS = 200_000;
const MAX_SEGMENTS = 80, MAX_LINES = 40, MAX_EDL_CHARS = 200_000;
/** The sound: one window per RENDER.windowSec, for at most five minutes. */
const MAX_WINDOWS = Math.ceil(300 / RENDER.windowSec);

/** Why this cut can't be reviewed, or null. The cut goes into a paid prompt: one a real editor sends is far inside these. */
export function cutRefusal(edl: Edl | undefined | null): string | null {
  if (!edl || !Array.isArray(edl.segments) || !Array.isArray(edl.text)) return "No cut to review.";
  if (!edl.segments.length || edl.segments.length > MAX_SEGMENTS || edl.text.length > MAX_LINES || JSON.stringify(edl).length > MAX_EDL_CHARS) return "That cut is too large to review.";
  return null;
}

/** A frame's JPEG without its data-URL prefix, or null. Its base64 starts "/9j/": anything else would be sent under the wrong type and refused after a paid try. */
export function jpegData(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const data = v.replace(/^data:image\/jpeg;base64,/, "");
  return data.startsWith("/9j/") && data.length <= MAX_FRAME_CHARS && /^[A-Za-z0-9+/=]+$/.test(data) ? data : null;
}

/** The measured sound, bounded; null when none was sent. */
export function soundIn(v: unknown): SoundRead | null {
  if (!Array.isArray(v)) return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(-120, Math.min(6, x)) : -120);
  return (v as unknown[]).slice(0, MAX_WINDOWS).map((w) => { const o = w as { rmsDb?: unknown; peakDb?: unknown } | null; return { rmsDb: n(o?.rmsDb), peakDb: n(o?.peakDb) }; });
}
