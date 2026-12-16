// Measures where the person's head is in a clip's stored stills, in the browser, with the person finder the cut-out
// already loads (matte.ts). One reading a still, of the raw footage (heads.ts turns it into what the viewer sees).
// Nothing leaves the computer but the numbers. null when it could not be measured: never a reading that says
// "nobody" because the finder or a still did not load.
import type { ImageSegmenter } from "@mediapipe/tasks-vision";
import { headToChin, MAX_HEADS, unmeasured, type ClipHead, type HeadClip } from "./heads";
import { personIn, seek } from "./lookAtCut";
import { loadSegmenter, MATTE_WIDTH } from "./matte";
import { headOf, type Band } from "./placement";
import type { Edl } from "./types";

/** The head in what is drawn on the canvas, which is as wide as the finder takes. */
function headIn(seg: ImageSegmenter, canvas: HTMLCanvasElement): Band | null {
  const { head, body, widths } = personIn(seg, canvas);
  return body && (headToChin(widths) ?? head ?? headOf(body));
}

/** `until` is when to give up (performance.now()), whatever it is waiting for; a clip not finished by then is not measured at all. */
export async function measureHeads(stills: { t: number; url: string }[], until = Infinity, most = MAX_HEADS): Promise<ClipHead[] | null> {
  if (until === Infinity) return read(stills, until, most);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), Math.max(0, until - performance.now())); });
  return Promise.race([read(stills, until, most), late]).finally(() => clearTimeout(timer));
}

async function read(stills: { t: number; url: string }[], until: number, most: number): Promise<ClipHead[] | null> {
  if (!stills.length || typeof document === "undefined") return null;
  try {
    const seg = await loadSegmenter();
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!seg || !ctx) return null;
    const out: ClipHead[] = [];
    for (const s of stills.slice(0, most)) {
      if (performance.now() > until) return null;
      const img = new Image();
      img.crossOrigin = "anonymous"; img.src = s.url;
      await img.decode();
      canvas.width = MATTE_WIDTH; canvas.height = Math.max(1, Math.round((MATTE_WIDTH * img.naturalHeight) / Math.max(1, img.naturalWidth)));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      out.push({ t: s.t, head: headIn(seg, canvas) });
    }
    return out;
  } catch {
    return null;
  }
}

/** At most this many moments of footage are looked at for one cut, and a file that doesn't open in this long is left. */
const MOST_MOMENTS = 80, OPEN_MS = 6000;

/**
 * What the cut shows and the stills don't speak for (a long clip, whose stills are far apart, or one never measured),
 * measured in the footage itself. Each clip with something new, with all its readings. Whatever was read by `until` counts.
 */
export async function measureShown(edl: Edl, clips: (HeadClip & { url: string })[], until: number, signal?: AbortSignal): Promise<Record<string, ClipHead[]>> {
  const todo = [...unmeasured(edl, clips)], found: Record<string, ClipHead[]> = {};
  if (!todo.length || typeof document === "undefined") return found;
  const within = <T,>(p: Promise<T>, ms: number) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([p, new Promise<null>((done) => { timer = setTimeout(() => done(null), Math.max(0, ms)); })]).finally(() => clearTimeout(timer));
  };
  const over = () => Boolean(signal?.aborted) || performance.now() > until;
  const work = async () => {
    const seg = await loadSegmenter();
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!seg || !ctx) return;
    let left = MOST_MOMENTS;
    for (const [clipId, secs] of todo) {
      const url = clips.find((c) => c.clipId === clipId)?.url;
      if (!url || over()) continue;
      const v = document.createElement("video");
      v.crossOrigin = "anonymous"; v.muted = true; v.playsInline = true; v.preload = "auto";
      try {
        const open = new Promise<true>((ok, bad) => { v.onloadeddata = () => ok(true); v.onerror = () => bad(new Error("load")); });
        v.src = url;
        if (!await within(open, OPEN_MS)) continue;
        canvas.width = MATTE_WIDTH; canvas.height = Math.max(1, Math.round((MATTE_WIDTH * v.videoHeight) / Math.max(1, v.videoWidth)));
        for (const t of secs) {
          if (over() || left-- <= 0) return;
          if (await within(seek(v, Math.min(t, Math.max(0, v.duration - 0.05))).then(() => true), OPEN_MS) === null) break;
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          (found[clipId] ??= [...(clips.find((c) => c.clipId === clipId)?.heads ?? [])]).push({ t, head: headIn(seg, canvas) });
        }
      } catch { /* this clip could not be read here: left as it is */ } finally { v.removeAttribute("src"); v.load(); }
    }
  };
  await within(work().catch(() => undefined), until - performance.now());
  return Object.fromEntries(Object.entries(found).map(([id, h]) => [id, [...h].sort((a, b) => a.t - b.t)]));
}
