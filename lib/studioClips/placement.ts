// Where the graphics, the lines and the captions sit so they stay off the
// person's face. The cut is looked at where each of them shows
// (lib/studioClips/lookAtCut.ts finds the person in those frames, in the
// browser), and each one is given the place in the frame that clears the
// head: a card at the top, a little lower, or under the middle; a line in the
// top, middle or bottom slot; the captions lower when they would cross the
// face. Where no one is found, nothing is moved. Pure.
import { timeline, FPS } from "./timeline";
import { sceneSpans, type ScenePlace, type EdlScene } from "./scenes";
import { LEGACY_STYLE, captionLayout, captionStyle, type CaptionPosition } from "./style";
import { captionPages } from "./timeline";
import { coverSpans } from "./oneClip";
import type { Edl, TranscriptWord } from "./types";

/** A band of the frame, top to bottom, as shares of its height (0 = top edge, 1 = bottom edge). */
export type Band = { top: number; bottom: number };
/** One look at the cut: the output second it was taken at, and where the person's head is (null: no one found). */
export type Look = { sec: number; head: Band | null };
export type Sample = { sec: number; clipId: string; clipSec: number };

export const CARD: Record<ScenePlace, Band> = { top: { top: 0.12, bottom: 0.4 }, upper: { top: 0.27, bottom: 0.55 }, lower: { top: 0.5, bottom: 0.78 } };
export const SLOT: Record<"top" | "middle" | "bottom", Band> = { top: { top: 0.1, bottom: 0.24 }, middle: { top: 0.42, bottom: 0.58 }, bottom: { top: 0.68, bottom: 0.82 } };
const NEAR_SEC = 2.5;
export const MAX_SAMPLES = 20;
/** Shots looked at, at most: every shot of a cut up to this many. */
const MAX_SHOTS = 16;

const overlap = (a: Band, b: Band) => Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** The head of a person whose body fills `body`: about the top third of them, never less than a tenth of the frame. */
export function headOf(body: Band): Band {
  const h = Math.max(0.1, (body.bottom - body.top) * 0.34);
  return { top: Math.max(0, body.top - 0.01), bottom: Math.min(1, body.top + h) };
}

/**
 * The head from the person's outline, row by row (`widths`: the share of each row the person fills, top to bottom):
 * from the first row down to where the shoulders start, the first row at least 0.7 of the widest (the narrow part
 * above it is the head and neck), plus a little for the chin. Read from the outline, so a close framing, where the head
 * is half of what is seen, is not taken for the top third of a whole body (founder ad, 2026-12-13: captions on his
 * mouth and chin). Null when the outline shows no shoulders (headOf then).
 */
export function headFromRows(widths: number[], on = 0.02): Band | null {
  const first = widths.findIndex((w) => w >= on);
  if (first < 0) return null;
  const widest = Math.max(...widths);
  const shoulders = widths.findIndex((w, y) => y > first && w >= 0.7 * widest);
  if (shoulders < 0 || shoulders - first < widths.length * 0.12) return null;
  // Shoulders are clearly wider than the head; a close-up with none in frame (the face the widest part) reads nothing.
  // (the face, the head's upper four fifths, against the shoulders: about 3x in a head-and-shoulders framing)
  const face = Math.max(...widths.slice(first, first + Math.max(1, Math.floor((shoulders - first) * 0.8))));
  if (widest < 1.8 * face || face > 0.45) return null;
  const n = widths.length;
  return { top: Math.max(0, first / n - 0.01), bottom: Math.min(1, shoulders / n + 0.02) };
}

/** The first of `order` that clears the head; if none does, the one that covers least of it. */
export function clearest<K extends string>(bands: Record<K, Band>, order: K[], head: Band): K {
  let best = order[0], least = Infinity;
  for (const k of order) {
    const o = overlap(bands[k], head);
    if (o <= 0.005) return k;
    if (o < least) { least = o; best = k; }
  }
  return best;
}

/** The frames worth looking at: where each scene and each line shows, and the middle of each shot. */
export function samplesFor(edl: Edl, words: Record<string, TranscriptWord[] | null | undefined>): Sample[] {
  const tl = timeline(edl);
  const hidden = coverSpans(edl, tl);
  const shown = (sec: number) => !hidden.some((c) => sec >= c.at && sec < c.end);
  // Every shot the viewer sees first, spread over the whole cut (the captions are placed shot by shot), then where
  // each graphic and line shows. Covered footage is never looked at: it is not seen, and what is in it is no face.
  // The middle of the part of each shot that is seen (a shot half under a cover is looked at in its shown half).
  const mids = tl.segments.flatMap((s) => {
    let a = s.startSec, b = s.startSec + s.durationFrames / FPS;
    for (const c of hidden) { if (c.at <= a && c.end > a) a = Math.min(b, c.end); if (c.at < b && c.end >= b) b = Math.max(a, c.at); }
    return b - a > 0.2 ? [(a + b) / 2] : [];
  });
  const step = Math.max(1, Math.ceil(mids.length / MAX_SHOTS));
  const want: number[] = mids.filter((_, i) => i % step === 0);
  for (const sp of sceneSpans(edl, words)) want.push(sp.from / FPS + 0.5);
  for (const t of edl.text) if (t.text.trim()) want.push(t.at + 0.3);
  const out: Sample[] = [];
  for (const sec of want.filter(shown)) {
    if (out.length >= MAX_SAMPLES || out.some((o) => Math.abs(o.sec - sec) < 0.4)) continue;
    const s = tl.segments.find((x) => sec >= x.startSec && sec < x.startSec + x.durationFrames / FPS);
    if (s) out.push({ sec: Math.round(sec * 100) / 100, clipId: s.clipId, clipSec: Math.round((s.in + (sec - s.startSec) * (s.motion?.speed?.rate ?? 1)) * 100) / 100 });
  }
  return out;
}

const headAt = (looks: Look[], sec: number): Band | null => {
  let best: Look | null = null;
  for (const l of looks) if (Math.abs(l.sec - sec) <= NEAR_SEC && (!best || Math.abs(l.sec - sec) < Math.abs(best.sec - sec))) best = l;
  return best?.head ?? null;
};

/** The band captions in `position` fill as the renderer draws them (style.ts captionLayout): two lines of their size,
 *  from the top edge the layout sets, or up from the bottom edge it sets, on a frame of this shape. */
export function captionBand(position: CaptionPosition, size?: "s" | "m" | "l", frame: { width: number; height: number } = { width: 1080, height: 1920 }): Band {
  const l = captionLayout({ position, size: size ?? "m" });
  const h = (2 * 1.25 * l.fontSize * (frame.width / 1080)) / frame.height + 0.015;
  if (l.top) { const t = parseFloat(l.top) / 100; return { top: t - 0.005, bottom: t + h }; }
  const b = 1 - parseFloat(l.bottom ?? "27") / 100;
  return { top: b - h, bottom: b + 0.005 };
}

/** Where the caption with this key sits on its own, if SOCIA moved it and the track's place is still the one it was moved from. */
export const placeOf = (edl: Pick<Edl, "captionPlaces" | "style">, key: string): CaptionPosition | undefined =>
  edl.captionPlaces && edl.captionPlaces.from === (edl.style ?? LEGACY_STYLE).captions.position ? edl.captionPlaces.at[key] : undefined;

/** The head in the shot playing at `sec`: the nearest look in that shot, else the nearest within NEAR_SEC. */
const headIn = (looks: Look[], sec: number, tl: ReturnType<typeof timeline>): Band | null => {
  const s = tl.segments.find((x) => sec >= x.startSec && sec < x.startSec + x.durationFrames / FPS);
  const inShot = s ? looks.filter((l) => l.sec >= s.startSec && l.sec < s.startSec + s.durationFrames / FPS) : [];
  const pool = inShot.length ? inShot : looks.filter((l) => Math.abs(l.sec - sec) <= NEAR_SEC);
  const best = pool.reduce<Look | null>((b, l) => (!b || Math.abs(l.sec - sec) < Math.abs(b.sec - sec) ? l : b), null);
  return best?.head ?? null;
};

/** The cut with everything moved clear of the face, and how many things were moved. */
export function placeClear(edl: Edl, looks0: Look[], words: Record<string, TranscriptWord[] | null | undefined>): { edl: Edl; moved: { scenes: number; lines: number; captions: boolean } } {
  const moved = { scenes: 0, lines: 0, captions: false };
  // A look at covered footage sees what the viewer never does (a hand, a notebook read as a person): left out.
  const hidden = coverSpans(edl);
  const looks = looks0.filter((l) => !hidden.some((c) => l.sec >= c.at && l.sec < c.end));
  if (!looks.some((l) => l.head)) return { edl, moved };
  let out = edl;
  // A split screen keeps the face in the window under the field: the middle of the heads seen, a little below centre so the shoulders show.
  if (edl.scenesSplit && edl.scenes?.length) {
    const mids = looks.flatMap((l) => (l.head ? [(l.head.top + l.head.bottom) / 2] : [])).sort((a, b) => a - b);
    out = { ...out, scenesFocus: Math.round(Math.min(0.85, Math.max(0.15, mids[Math.floor(mids.length / 2)] + 0.04)) * 100) / 100 };
  }
  // Cards: not as a split screen (the picture moves out of the way) and not behind the person (they stay in front).
  if (edl.scenes?.length && !edl.scenesSplit && !edl.scenesBehind) {
    const spans = sceneSpans(edl, words);
    const low = (edl.style ?? LEGACY_STYLE).captions.position === "top";
    const scenes: EdlScene[] = edl.scenes.map((sc) => {
      const sp = spans.find((x) => x.scene.id === sc.id);
      const head = sp ? headAt(looks, sp.from / FPS + 0.5) : null;
      if (!head) return sc;
      const place = clearest(CARD, low ? ["upper", "lower", "top"] : ["top", "upper", "lower"], head);
      if (place !== (sc.place ?? (low ? "upper" : "top"))) moved.scenes += 1;
      return { ...sc, place };
    });
    out = { ...out, scenes };
  }
  // Lines on the video: the slot that clears the head while the line is up.
  const text = out.text.map((t) => {
    const head = t.text.trim() ? headAt(looks, t.at + 0.3) : null;
    const slot = (t as { slot?: string }).slot;
    if (!head || (slot !== "top" && slot !== "middle" && slot !== "bottom")) return t;
    const next = clearest(SLOT, [slot, ...(["top", "bottom", "middle"] as const).filter((s) => s !== slot)], head);
    if (next === slot) return t;
    moved.lines += 1;
    return { ...t, slot: next };
  });
  if (moved.lines) out = { ...out, text };
  // Captions: a place for the whole video, moved when they would cross the face in most of what was seen; then each
  // caption on a shot where they would still cross it is set below the chin, or at the top when the face is low.
  const style = out.style ?? LEGACY_STYLE;
  const size = style.captions.size;
  const frame = { width: out.width, height: out.height };
  const band = captionBand(style.captions.position, size, frame);
  const heads = looks.flatMap((l) => (l.head ? [l.head] : []));
  let track = style.captions.position;
  if (band && heads.filter((h) => overlap(band, h) > 0.02).length > heads.length / 2) {
    const next = (["lower", "bottom"] as const).find((p) => heads.filter((h) => overlap(captionBand(p, size, frame), h) > 0.02).length <= heads.length / 4) ?? "bottom";
    if (next !== track) { out = { ...out, style: { ...style, captions: { ...style.captions, position: next } } }; moved.captions = true; track = next; }
  }
  // Placed afresh each time, against the track's place now: a change to the track's place (the Position control, a
  // request) sets them aside (the renderer reads them only while `from` is still the track's place).
  const { captionPlaces: _old, ...rest } = out;
  out = rest;
  if (out.captions) {
    const spec = captionStyle(style.captions.preset);
    const tl = timeline(out);
    const shown = sceneSpans(out, words);
    const at: Record<string, CaptionPosition> = {};
    const bands = Object.fromEntries((["lower", "bottom", "top"] as const).map((k) => [k, captionBand(k, size, frame)])) as Record<"lower" | "bottom" | "top", Band>;
    for (const p of captionPages(out, words, FPS, spec.pageMs, spec.maxWords)) {
      const head = headIn(looks, p.from / FPS + 0.2, tl);
      if (!head || overlap(captionBand(track, size, frame), head) <= 0.02) continue;
      // Never up to the top while a graphic is on screen there: below the chin is the only way out then.
      const graphicUp = shown.some((sp) => sp.from < p.from + p.durationInFrames && p.from < sp.from + sp.durationInFrames);
      const order: ("lower" | "bottom" | "top")[] = graphicUp ? ["lower", "bottom"] : head.bottom > 0.7 ? ["top", "lower", "bottom"] : ["lower", "bottom", "top"];
      const next = clearest(bands, order, head);
      if (next !== track) at[p.key] = next;
    }
    if (Object.keys(at).length) { out = { ...out, captionPlaces: { from: track, at } }; moved.captions = true; }
  }
  return { edl: out, moved };
}

/** What was moved, in a sentence for the result screen; null when nothing was. */
export function placeNote(moved: { scenes: number; lines: number; captions: boolean }): string | null {
  const parts = [moved.scenes ? `${moved.scenes} graphic${moved.scenes === 1 ? "" : "s"}` : "", moved.lines ? `${moved.lines} line${moved.lines === 1 ? "" : "s"}` : "", moved.captions ? "the captions" : ""].filter(Boolean);
  return parts.length ? `SOCIA looked at the video and moved ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")} clear of the person's face.` : null;
}
