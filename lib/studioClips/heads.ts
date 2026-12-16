// Where the person's head is in each clip, measured once from the clip's stored stills in the browser
// (measureHeads.ts) and kept with its other facts, so every step that makes the video works from the same reading: the
// cut, the graphics, the designed moments, the follow-up edits, and where graphics, lines and captions sit.
// A reading is of the raw footage; `shownAt` turns it into the frame the viewer gets (crop, reframe, slow move,
// punch-ins). Only clips measured while SOCIA directs (directorAsk.ts) carry one: without it nothing here runs.
// Pure: safe in the browser and on the server.
import { viewAt, viewBox } from "@/lib/clipper/reframe";
import { clipSecAt, motionAt } from "./motion";
import { coverSpans } from "./oneClip";
import type { Band, Look } from "./placement";
import { punchScaleAt } from "./punch";
import { FPS, timeline, videoBox, type TimelineSegment } from "./timeline";
import type { ClipCard, ClipFacts, Edl } from "./types";

/** One still: its second in the clip and where the head is in it, as shares of the footage's height (null: nobody found). */
export type ClipHead = { t: number; head: Band | null };
export type HeadClip = { clipId: string; width: number | null; height: number | null; heads?: ClipHead[] };

/** A look with the shot it is of: where two shots play at once (a blend), each has its own. */
export type ShotLook = Look & { shot: string };

export const MAX_HEADS = 40;
/** A reading speaks for this much of the clip either side of it. */
const NEAR_SEC = 2.5;
const STEP_SEC = 0.25;
/** Below this share of the visible cut measured, the readings don't speak for it and the cut is looked at instead. */
const ENOUGH = 0.9;

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Readings as they may be stored: in time order, inside the clip and the frame. Anything else is left out. */
export function cleanHeads(v: unknown, durationSec: number): ClipHead[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.slice(0, MAX_HEADS).flatMap((x): ClipHead[] => {
    const o = x as { t?: unknown; head?: { top?: unknown; bottom?: unknown } | null } | null;
    if (!o || !num(o.t) || o.t < 0 || o.t > durationSec + 1) return [];
    if (o.head === null) return [{ t: r3(o.t), head: null }];
    const top = o.head?.top, bottom = o.head?.bottom;
    return num(top) && num(bottom) && top >= 0 && bottom <= 1 && bottom - top >= 0.03 ? [{ t: r3(o.t), head: { top: r3(top), bottom: r3(bottom) } }] : [];
  }).sort((a, b) => a.t - b.t);
  return out.length ? out : undefined;
}

/** A clip's readings from its stored facts. In a clip SOCIA watched and saw nobody in there is no head, measured or not: what the finder takes for a person there (a hand, a page) is not one. */
export function headsOf(row: { facts: ClipFacts | null; card: ClipCard | null; duration_s?: number | null; durationSec?: number | null }): ClipHead[] | undefined {
  return row.card?.people === "none" ? [{ t: 0, head: null }] : cleanHeads(row.facts?.heads, row.duration_s ?? row.durationSec ?? 0);
}

/**
 * From the top of the hair to the chin, from the person's outline row by row (the share of each row they fill): under the
 * face the outline narrows to the neck and then widens again to the shoulders, and its narrowest row is level with the
 * chin (founder footage, 2026-12-16: 58% down where the chin is at 59%). Null where there is no such row: a face that
 * fills the frame, long hair over the shoulders, a hand beside the neck.
 */
export function headToChin(widths: number[], on = 0.06): Band | null {
  const n = widths.length, first = widths.findIndex((w) => w >= on);
  if (first < 0) return null;
  let widest = 0, neck = -1;
  for (let y = first; y < n; y++) {
    const w = widths[y];
    if (w > widest && neck < 0) widest = w;
    if (w <= 0.8 * widest && (neck < 0 || w <= widths[neck])) neck = y;
    else if (neck >= 0 && w >= 1.3 * widths[neck]) return neck - first >= 0.06 * n && widths[neck] >= on ? { top: Math.max(0, first / n - 0.01), bottom: Math.min(1, (neck + 1) / n + 0.02) } : null;
  }
  return null;
}

const both = (a: Band | null, b: Band | null): Band | null => (a && b ? { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) } : a ?? b);

/** Where the head is at a second of the clip: the readings either side of it together, so a move between them is covered. null: nobody there. undefined: not measured there. */
export function headAtClip(heads: ClipHead[] | undefined, sec: number): Band | null | undefined {
  if (heads?.length && heads.every((h) => !h.head)) return null;
  const near = (heads ?? []).filter((h) => Math.abs(h.t - sec) <= NEAR_SEC);
  const before = near.filter((h) => h.t <= sec).at(-1), after = near.find((h) => h.t > sec);
  if (!before && !after) return undefined;
  return both(before?.head ?? null, after?.head ?? null);
}

/** A band of the footage as the viewer sees it at a frame of its shot: cropped or reframed, then moved as the renderer moves it (ClipComposition SegmentLayer). */
export function shownAt(band: Band, s: TimelineSegment, index: number, frame: number, clip: Pick<HeadClip, "width" | "height">, out: { width: number; height: number }): Band {
  const path = s.frame?.path && clip.width && clip.height ? viewBox(clip.width, clip.height, out.width, out.height, viewAt(s.frame.path, frame / FPS)) : null;
  const box = path ?? videoBox(clip.width, clip.height, out.width, out.height, s.frame);
  const h = box ? parseFloat(box.height) / 100 : 1, top = box ? parseFloat(box.top) / 100 : 0;
  const at = clipSecAt(s, frame);
  const mo = motionAt(s.motion, frame, s.durationFrames, at, index);
  const scale = mo.scale * (s.punches?.length ? punchScaleAt(s, at) : 1);
  const y = (v: number) => r3(Math.min(1, Math.max(0, mo.oy + (top + v * h - mo.oy) * scale + mo.y)));
  return { top: y(band.top), bottom: y(band.bottom) };
}

/** The head through the cut as the viewer sees it, every quarter second of footage that shows (covered footage is left out), wherever it was measured; `want` is how many looks a cut measured throughout would have. */
export function looksOf(edl: Edl, clips: HeadClip[]): { looks: ShotLook[]; want: number } {
  const byId = new Map(clips.map((c) => [c.clipId, c]));
  const tl = timeline(edl), hidden = coverSpans(edl, tl);
  let want = 0;
  const looks = tl.segments.flatMap((s, i) => {
    const clip = byId.get(s.clipId), n = Math.max(1, Math.ceil(s.durationFrames / FPS / STEP_SEC));
    return Array.from({ length: n }, (_, k): ShotLook[] => {
      const frame = Math.min(s.durationFrames - 1, Math.floor((s.durationFrames * (k + 0.5)) / n)), sec = s.startSec + frame / FPS;
      if (hidden.some((c) => sec >= c.at && sec < c.end)) return [];
      want += 1;
      const head = headAtClip(clip?.heads, clipSecAt(s, frame));
      return !clip || head === undefined ? [] : [{ sec: r3(sec), shot: s.id, head: head && shownAt(head, s, i, frame, clip, edl) }];
    }).flat();
  });
  return { looks, want };
}

/** The same for a cut measured throughout; null when the readings don't speak for it: a clip never measured, or stills too far apart. */
export function looksFrom(edl: Edl, clips: HeadClip[]): ShotLook[] | null {
  if (!edl.segments.length || !edl.segments.every((s) => clips.some((c) => c.clipId === s.clipId && c.heads?.length))) return null;
  const { looks, want } = looksOf(edl, clips);
  return looks.length >= want * ENOUGH ? looks : null;
}

/** Where the head goes in each shot, all of it together, in the order of the cut. [] when the cut was not measured. */
export function headByShot(edl: Edl, clips: HeadClip[]): (Band | null)[] {
  const looks = looksFrom(edl, clips);
  return looks ? timeline(edl).segments.map((s) => looks.filter((l) => l.shot === s.id).reduce<Band | null>((b, l) => both(b, l.head), null)) : [];
}

/** The same with each shot's times, for the designed moments (lib/motionSpec ExploreInput.heads). undefined when not measured. */
export function headSpans(edl: Edl, clips: HeadClip[]): { at: number; end: number; head: Band }[] | undefined {
  const heads = headByShot(edl, clips);
  return heads.length ? timeline(edl).segments.flatMap((s, i) => (heads[i] ? [{ at: r3(s.startSec), end: r3(s.startSec + s.durationFrames / FPS), head: heads[i]! }] : [])) : undefined;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
/** A head band in words: where it is, and what fits over and under it. */
export const roomText = (h: Band): string => `head ${pct(h.top)} to ${pct(h.bottom)} down the frame, ${h.top >= 0.26 ? "room for a card over it" : h.top >= 0.18 ? "room for one line over it" : "no room over it"}, ${h.bottom <= 0.5 ? "room for a card under it" : h.bottom <= 0.7 ? "room for one line under it" : "no room under it"}`;

/** A clip's readings in words for the model that cuts it: "" when it was not measured or nobody is in it. */
export function headsText(heads: ClipHead[] | undefined): string {
  const runs: { from: number; to: number; head: Band }[] = [];
  let open = false;
  for (const h of heads ?? []) {
    const last = runs.at(-1);
    if (!h.head) { open = false; continue; }
    if (open && last && Math.abs(last.head.top - h.head.top) < 0.08 && Math.abs(last.head.bottom - h.head.bottom) < 0.08) { last.to = h.t; last.head = both(last.head, h.head)!; } else runs.push({ from: h.t, to: h.t, head: h.head });
    open = true;
  }
  return runs.slice(0, 8).map((r) => `${r.from.toFixed(1)}–${r.to.toFixed(1)}s ${roomText(r.head)}`).join("; ");
}

/** Where the person is in the finished video, for the graphics step (added to its prompt as coverNote is). "" when not measured. */
export function headNote(edl: Edl, clips: HeadClip[]): string {
  const spans = headSpans(edl, clips);
  if (!spans?.length) return "";
  return `\n\nWhere the person is in the finished video: ${spans.slice(0, 20).map((s) => `${s.at.toFixed(1)}s to ${s.end.toFixed(1)}s ${roomText(s.head)}`).join("; ")}. Nothing may cover the face. Where there is room for one line only, use a graphic of a few words, not a list or a card; where there is none, leave the person on their own.`;
}
