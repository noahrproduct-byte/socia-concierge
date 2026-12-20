// White captions on a bright picture. A soft shadow carries white words over most footage, never over a white shirt or a
// window (a finished video of 2026-12-18: white words on a white hoodie). SOCIA looks at the picture right where the
// words sit, and where it is bright the captions get the dark edge the editor already has. One edge for the whole video,
// so the look never changes halfway. Only where the kind of video was read (STUDIO_CRAFT).
import { seek } from "./lookAtCut";
import { luminance } from "./captionContrast";
import { clipSecAt } from "./motion";
import { coverSpans } from "./oneClip";
import { placeOf } from "./placement";
import { captionBands, clearOfCards, heldPlaces } from "./placeShots";
import type { HeadClip } from "./heads";
import { captionEdgeDrawn, captionStyle, type CaptionPosition } from "./style";
import { captionPages, FPS, timeline } from "./timeline";
import type { BuildSource, Edl, TranscriptWord } from "./types";

/** White on anything lighter than this has less than 2.5 to 1 of contrast: the shadow is all there is to read it by. */
const BRIGHT = 0.37;
/** From this much of the band being bright, its words are hard to read. */
const BAND_SHARE = 0.35;
/** From this share of the captions looked at (two at least), the whole video gets the edge. */
const PAGES_SHARE = 0.2;
const LOOKS = 10, WIDTH = 160, BUDGET_MS = 8000;

export type LightSample = { clipId: string; clipSec: number; /** where that caption is drawn: SOCIA may have moved it off a face */ place: CaptionPosition };

/** Whether these captions are white words with only a soft shadow around them: the ones a bright picture hides. "Plain" is somebody's choice and stays, and so does a soft shadow the brand saved (edgeChosen). */
export function bareWhite(edl: Edl): boolean {
  const st = edl.style;
  return Boolean(edl.captions && st && !edl.edgeChosen && captionStyle(st.captions.preset).mark !== "motion" && st.captions.preset !== "boxed" && captionEdgeDrawn(st) === "shadow");
}

/** The moments to look at: the middle of captions spread over the video, where footage of the cut is what shows behind them. */
export function lightSamples(edl: Edl, words: Record<string, TranscriptWord[] | null | undefined>, heads: HeadClip[] = []): LightSample[] {
  if (!edl.read || !bareWhite(edl)) return [];
  const spec = captionStyle(edl.style!.captions.preset);
  // The wall of clips over the opening hides the footage under it, as covers do.
  const over = [...(edl.grid ? [[0, edl.grid.sec]] : []), ...coverSpans(edl).map((c) => [c.at, c.end]), ...(edl.broll ?? []).map((b) => [b.at, b.at + (b.out - b.in)]), ...(edl.scenes ?? []).filter((s) => s.atSec != null).map((s) => [s.atSec!, s.atSec! + s.dur])];
  const track = edl.style!.captions.position;
  const mids = clearOfCards(captionPages(edl, words, FPS, spec.pageMs, spec.maxWords), edl, words, heldPlaces(edl, heads, words)).map((p) => ({ t: (p.from + p.durationInFrames / 2) / FPS, place: p.place ?? placeOf(edl, p.key) ?? track })).filter(({ t }) => !over.some(([a, b]) => t >= a && t <= b));
  const step = Math.max(1, mids.length / LOOKS), tl = timeline(edl);
  return Array.from({ length: Math.min(LOOKS, mids.length) }, (_, i) => mids[Math.floor(i * step)]).flatMap(({ t: sec, place }) => {
    const s = tl.segments.find((x) => sec >= x.startSec && sec < x.startSec + x.durationFrames / FPS);
    return s ? [{ clipId: s.clipId, clipSec: clipSecAt(s, Math.round((sec - s.startSec) * FPS)), place }] : [];
  });
}

/** The share of a band's pixels (RGBA) that white words would be lost on. */
export function brightShare(rgba: ArrayLike<number>): number {
  let n = 0;
  const hex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
  for (let i = 0; i + 3 < rgba.length; i += 4) if ((luminance(`#${hex(rgba[i])}${hex(rgba[i + 1])}${hex(rgba[i + 2])}`) ?? 0) > BRIGHT) n++;
  return rgba.length ? n / Math.floor(rgba.length / 4) : 0;
}

export const LIGHT_NOTE = "Gave the captions a dark edge, because the picture behind them is bright.";
/** The cut with a dark edge on its captions when the picture behind enough of them is bright; null when it isn't. */
export function edgedForLight(edl: Edl, shares: number[]): Edl | null {
  const hard = shares.filter((s) => s >= BAND_SHARE).length;
  if (!edl.read || !bareWhite(edl) || hard < 2 || hard < shares.length * PAGES_SHARE) return null;
  return { ...edl, style: { ...edl.style!, captions: { ...edl.style!.captions, textBox: "outline" } } };
}

/** Looks at the footage behind the captions, in the browser; null when nothing needed changing or it couldn't be seen. */
export async function edgeWhereBright(edl: Edl, sources: (Pick<BuildSource, "clipId" | "url" | "words"> & HeadClip)[], signal?: AbortSignal): Promise<{ edl: Edl; note: string } | null> {
  const samples = lightSamples(edl, Object.fromEntries(sources.map((s) => [s.clipId, s.words])), sources);
  if (!samples.length || typeof document === "undefined") return null;
  const bands = captionBands(edl), until = performance.now() + BUDGET_MS;
  const canvas = document.createElement("canvas"), W = WIDTH, H = Math.round((WIDTH * edl.height) / edl.width);
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }), shares: number[] = [];
  if (!ctx) return null;
  for (const clipId of [...new Set(samples.map((s) => s.clipId))]) {
    const src = sources.find((s) => s.clipId === clipId);
    if (!src) continue;
    const v = document.createElement("video");
    v.crossOrigin = "anonymous"; v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = src.url;
    try {
      await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error("load")); setTimeout(() => bad(new Error("slow")), Math.max(0, until - performance.now())); });
      const k = Math.max(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
      for (const s of samples.filter((x) => x.clipId === clipId)) {
        if (signal?.aborted || performance.now() > until) break;
        await seek(v, Math.min(s.clipSec, Math.max(0, v.duration - 0.05)));
        ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
        const band = bands[s.place], top = Math.max(0, Math.floor(band.top * H)), tall = Math.max(1, Math.min(H - top, Math.ceil((band.bottom - band.top) * H)));
        shares.push(brightShare(ctx.getImageData(Math.round(W * 0.15), top, Math.round(W * 0.7), tall).data));
      }
    } catch { /* this clip could not be read here: not looked at */ } finally { v.removeAttribute("src"); v.load(); }
  }
  const edged = edgedForLight(edl, shares);
  return edged ? { edl: edged, note: LIGHT_NOTE } : null;
}
