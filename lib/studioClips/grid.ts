// A grid of clips playing at once (Umar, 2026-11-28: a reference built as a 3x3 wall of nine moving clips came
// back as two ordinary shots, because the editor had no way to show more than one clip at a time). When a
// reference is laid out as a grid, the cut carries one too: `cols` by `rows` tiles, each a clip from its own
// in point, muted, over the cut's first `sec` seconds; the cut underneath keeps the sound and the length.
// Pure. Nothing here invents footage: a tile is always one of the project's own clips, inside its length.
import type { ClipMoment } from "./types";

export const GRID_MAX = 4;
export type EdlGrid = { cols: number; rows: number; /** seconds the grid stays up, from the first frame */ sec: number; tiles: { clipId: string; in: number }[] };
export type GridLayout = { kind: "single" | "grid"; cols: number; rows: number; /** seconds of the video the grid is on screen */ sec: number };

const int = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The reference's layout as the model read it, bounded. A grid is at least two tiles and at most 4 by 4. */
export function cleanLayout(v: unknown, durationSec: number): GridLayout | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (o.kind !== "grid") return null;
  const cols = int(o.cols, 1, GRID_MAX), rows = int(o.rows, 1, GRID_MAX);
  if (!cols || !rows || cols * rows < 2) return null;
  const sec = typeof o.sec === "number" && Number.isFinite(o.sec) && o.sec > 0.5 ? Math.min(o.sec, durationSec) : durationSec;
  return { kind: "grid", cols, rows, sec: r1(sec) };
}

export type GridClip = { id: string; position: number; durationSec: number; moments: ClipMoment[] };
const RANK = { strong: 0, good: 1, weak: 2 } as const;

/**
 * Tiles for a grid from the project's clips: each clip's best moments first, one clip after another, so every
 * clip is on the wall before any repeats; a clip seen twice starts somewhere else the second time. Null when
 * there is nothing to show.
 */
export function gridFromClips(layout: GridLayout, clips: GridClip[], cutSec: number): EdlGrid | null {
  const usable = clips.filter((c) => c.durationSec > 0.5).sort((a, b) => a.position - b.position);
  if (!usable.length) return null;
  const sec = r1(Math.max(1, Math.min(layout.sec, cutSec)));
  const starts = usable.map((c) => {
    const best = [...c.moments].sort((a, b) => RANK[a.strength] - RANK[b.strength] || a.start - b.start).map((m) => m.start);
    // Spread the remaining starts over the clip, so a clip reused many times never shows the same second twice in a row.
    const spread = [0, 0.5, 0.25, 0.75, 0.12, 0.62, 0.37, 0.87].map((f) => f * c.durationSec);
    return [...best, ...spread].map((t) => r1(Math.max(0, Math.min(t, Math.max(0, c.durationSec - Math.min(sec, c.durationSec)))))).filter((t, i, all) => all.indexOf(t) === i);
  });
  const n = layout.cols * layout.rows;
  const tiles = Array.from({ length: n }, (_, i) => {
    const k = i % usable.length, round = Math.floor(i / usable.length);
    return { clipId: usable[k].id, in: starts[k][round % starts[k].length] ?? 0 };
  });
  return { cols: layout.cols, rows: layout.rows, sec, tiles };
}

/** A stored grid, bounded: only clips still in the project, inside their length. */
export function sanitizeGrid(v: unknown, durations: Map<string, number>, cutSec: number): EdlGrid | null {
  const o = (v && typeof v === "object" ? v : null) as Record<string, unknown> | null;
  if (!o) return null;
  const cols = int(o.cols, 1, GRID_MAX), rows = int(o.rows, 1, GRID_MAX);
  if (!cols || !rows || cols * rows < 2 || !Array.isArray(o.tiles)) return null;
  const tiles = o.tiles.flatMap((t) => {
    const x = t as Record<string, unknown>;
    const d = typeof x.clipId === "string" ? durations.get(x.clipId) : undefined;
    if (d == null || typeof x.in !== "number" || !Number.isFinite(x.in)) return [];
    return [{ clipId: x.clipId as string, in: r1(Math.max(0, Math.min(x.in, Math.max(0, d - 0.3)))) }];
  }).slice(0, cols * rows);
  if (tiles.length < cols * rows) return null;
  const sec = typeof o.sec === "number" && Number.isFinite(o.sec) ? r1(Math.max(1, Math.min(o.sec, cutSec))) : null;
  return sec ? { cols, rows, sec, tiles } : null;
}
