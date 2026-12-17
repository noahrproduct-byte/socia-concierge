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
export type HeadClip = { clipId: string; width: number | null; height: number | null; heads?: ClipHead[]; /** readings sent only so a cut SOCIA placed is still drawn right once it no longer directs: no step works from them */ drawHeads?: ClipHead[] };

/** A look with the shot it is of: where two shots play at once (a blend), each has its own. */
export type ShotLook = Look & { shot: string };

export const MAX_HEADS = 40;
/** Kept for a clip: its stills, and what was measured since in the footage its cuts show (measureHeads.ts measureShown). */
const MAX_KEPT = 240;
/** A reading speaks for this much of the clip either side of it. */
const NEAR_SEC = 2.5;
const STEP_SEC = 0.1;
/** A shot is spoken for as a whole when this share of what it shows was measured. */
const ENOUGH = 0.9;

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Readings as they may be stored: in time order, inside the clip and the frame. Anything else is left out. */
export function cleanHeads(v: unknown, durationSec: number): ClipHead[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.flatMap((x): ClipHead[] => {
    const o = x as { t?: unknown; head?: { top?: unknown; bottom?: unknown } | null } | null;
    if (!o || !num(o.t) || o.t < 0 || o.t > durationSec + 1) return [];
    if (o.head === null) return [{ t: r3(o.t), head: null }];
    const top = o.head?.top, bottom = o.head?.bottom;
    return num(top) && num(bottom) && top >= 0 && bottom <= 1 && bottom - top >= 0.03 ? [{ t: r3(o.t), head: { top: r3(top), bottom: r3(bottom) } }] : [];
  }).sort((a, b) => a.t - b.t);
  // More than are kept: thinned evenly, so every part of the clip still has some.
  if (out.length > MAX_KEPT) return Array.from({ length: MAX_KEPT }, (_, i) => out[Math.round((i * (out.length - 1)) / (MAX_KEPT - 1))]);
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

/** Where the head is at a second of the clip: the readings either side of it together, so a move between them is covered. null: nobody there. undefined: not measured there. With the part of the clip a shot shows, a reading from footage the cut leaves out counts only where it is nearer than the shot's own. */
export function headAtClip(heads: ClipHead[] | undefined, sec: number, shot?: { from: number; to: number }): Band | null | undefined {
  if (heads?.length && heads.every((h) => !h.head)) return null;
  const inIt = (h: ClipHead) => !shot || (h.t >= shot.from && h.t <= shot.to), off = (h: ClipHead) => Math.abs(h.t - sec);
  const own = shot ? (heads ?? []).filter(inIt).reduce((n, h) => Math.min(n, off(h)), Infinity) : Infinity;
  const near = (heads ?? []).filter((h) => off(h) <= NEAR_SEC && (inIt(h) || off(h) < own));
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

/** Every tenth of a second of the cut whose footage shows (covered footage is left out): the clip on screen, b-roll over its shot included, and where in it. */
function* shown(edl: Edl): Generator<{ sec: number; s: TimelineSegment; i: number; frame: number; clipId: string; clipSec: number; part: { from: number; to: number }; broll: boolean }> {
  const tl = timeline(edl), hidden = coverSpans(edl, tl);
  for (const [i, s] of tl.segments.entries()) {
    const n = Math.max(1, Math.ceil(s.durationFrames / FPS / STEP_SEC));
    for (let k = 0; k < n; k++) {
      const frame = Math.min(s.durationFrames - 1, Math.floor((s.durationFrames * (k + 0.5)) / n)), sec = s.startSec + frame / FPS;
      if (hidden.some((c) => sec >= c.at && sec < c.end)) continue;
      const b = edl.broll?.findLast((x) => sec >= x.at && sec < x.at + x.out - x.in);
      yield { sec, s, i, frame, clipId: b?.clipId ?? s.clipId, clipSec: b ? b.in + sec - b.at : clipSecAt(s, frame), part: b ? { from: b.in, to: b.out } : { from: s.in, to: s.out }, broll: Boolean(b) };
    }
  }
}

/**
 * The head through the cut as the viewer sees it, wherever it was measured. With `near`, a moment too far from any
 * reading takes the ones either side of it in its clip, however far: for where things are drawn, where the nearest
 * reading is better than none. What SOCIA is told is never guessed.
 */
export function looksOf(edl: Edl, clips: HeadClip[], near = false): ShotLook[] {
  const byId = new Map(clips.map((c) => [c.clipId, c]));
  const out: ShotLook[] = [];
  for (const x of shown(edl)) {
    const clip = byId.get(x.clipId), heads = clip?.heads;
    let head = headAtClip(heads, x.clipSec, x.part);
    if (head === undefined && near && heads?.length) head = both(heads.findLast((h) => h.t <= x.clipSec)?.head ?? null, heads.find((h) => h.t > x.clipSec)?.head ?? null);
    if (!clip || head === undefined) continue;
    // B-roll fills the frame and doesn't move (ClipComposition BrollLayer).
    const s = x.broll ? { ...x.s, frame: undefined, motion: undefined, punches: undefined } : x.s;
    out.push({ sec: r3(x.sec), shot: x.s.id, head: head && shownAt(head, s, x.i, x.frame, clip, edl) });
  }
  return out;
}

/** The same; null when nothing that shows was measured. */
export function looksFrom(edl: Edl, clips: HeadClip[], near = false): ShotLook[] | null {
  const looks = looksOf(edl, clips, near);
  return looks.length || clips.some((c) => c.heads?.length) && !unmeasured(edl, clips).size ? looks : null;
}

/** The seconds of each clip that the cut shows and no reading speaks for, far enough apart to speak for all of them. */
export function unmeasured(edl: Edl, clips: HeadClip[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const x of shown(edl)) {
    const heads = clips.find((c) => c.clipId === x.clipId)?.heads;
    if (headAtClip(heads, x.clipSec) !== undefined) continue;
    const had = out.get(x.clipId) ?? [];
    if (!had.some((t) => Math.abs(t - x.clipSec) < NEAR_SEC * 0.8)) out.set(x.clipId, [...had, r3(x.clipSec)]);
  }
  return out;
}

/** Where the head goes in each shot, all of it together, in the order of the cut: null for a shot nobody is in or that was not measured throughout. [] when nothing was. */
export function headByShot(edl: Edl, clips: HeadClip[]): (Band | null)[] {
  const looks = looksFrom(edl, clips), shows = new Map<string, number>();
  if (!looks) return [];
  for (const x of shown(edl)) shows.set(x.s.id, (shows.get(x.s.id) ?? 0) + 1);
  return edl.segments.map((s) => {
    const own = looks.filter((l) => l.shot === s.id);
    return own.length >= (shows.get(s.id) ?? 0) * ENOUGH ? own.reduce<Band | null>((b, l) => both(b, l.head), null) : null;
  });
}

/** The same with the times it was measured for, shot by shot, for the designed moments (lib/motionSpec ExploreInput.heads). undefined when not measured. */
export function headSpans(edl: Edl, clips: HeadClip[]): { at: number; end: number; head: Band }[] | undefined {
  const looks = looksFrom(edl, clips);
  return looks ? timeline(edl).segments.flatMap((s) => {
    const own = looks.filter((l) => l.shot === s.id), end = s.startSec + s.durationFrames / FPS, runs: ShotLook[][] = [];
    for (const l of own) { const last = runs.at(-1); if (last && l.sec - last.at(-1)!.sec <= 2.5 * STEP_SEC) last.push(l); else runs.push([l]); }
    return runs.flatMap((r) => {
      const head = r.reduce<Band | null>((b, l) => both(b, l.head), null), a = r[0].sec, z = r.at(-1)!.sec;
      return head ? [{ at: r3(a - s.startSec <= 2 * STEP_SEC ? s.startSec : a), end: r3(end - z <= 2 * STEP_SEC ? end : z), head }] : [];
    });
  }) : undefined;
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
    if (open && last && h.t - last.to <= 2 * NEAR_SEC && Math.abs(last.head.top - h.head.top) < 0.08 && Math.abs(last.head.bottom - h.head.bottom) < 0.08) { last.to = h.t; last.head = both(last.head, h.head)!; } else runs.push({ from: h.t, to: h.t, head: h.head });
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
