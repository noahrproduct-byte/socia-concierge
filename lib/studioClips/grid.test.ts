import { describe, expect, it } from "vitest";
import { cleanLayout, clearGrid, gridFromClips, sanitizeGrid } from "./grid";

const clip = (id: string, position: number, durationSec: number, starts: number[] = []) => ({ id, position, durationSec, moments: starts.map((s) => ({ start: s, end: s + 2, label: "", strength: "strong" as const, why: "" })) });

describe("a reference laid out as a grid", () => {
  it("is read only when it really is one", () => {
    expect(cleanLayout({ kind: "grid", cols: 3, rows: 3, sec: 7.5 }, 8.2)).toEqual({ kind: "grid", cols: 3, rows: 3, sec: 7.5 });
    expect(cleanLayout({ kind: "single", cols: 1, rows: 1, sec: 8 }, 8)).toBeNull();
    expect(cleanLayout({ kind: "grid", cols: 1, rows: 1, sec: 8 }, 8)).toBeNull();
    expect(cleanLayout({ kind: "grid", cols: 9, rows: 2, sec: 99 }, 8)).toEqual({ kind: "grid", cols: 4, rows: 2, sec: 8 });
  });
  it("fills every tile from the project's clips, each clip once before any repeats", () => {
    const g = gridFromClips({ kind: "grid", cols: 3, rows: 3, sec: 7.5 }, [clip("a", 0, 20, [4]), clip("b", 1, 12), clip("c", 2, 30, [10, 2])], 9.5)!;
    expect(g.tiles).toHaveLength(9);
    expect(g.tiles.slice(0, 3).map((t) => t.clipId)).toEqual(["a", "b", "c"]);
    expect(g.tiles[0]).toEqual({ clipId: "a", in: 4 });
    // The same clip starts somewhere else the second time round.
    expect(g.tiles[3].clipId).toBe("a");
    expect(g.tiles[3].in).not.toBe(g.tiles[0].in);
    expect(g.sec).toBe(7.5);
    expect(gridFromClips({ kind: "grid", cols: 2, rows: 2, sec: 5 }, [], 9)).toBeNull();
  });
  it("survives a save only with clips still in the project", () => {
    const d = new Map([["a", 10]]);
    const ok = { cols: 2, rows: 1, sec: 4, tiles: [{ clipId: "a", in: 1 }, { clipId: "a", in: 99 }] };
    expect(sanitizeGrid(ok, d, 9)).toEqual({ cols: 2, rows: 1, sec: 4, tiles: [{ clipId: "a", in: 1 }, { clipId: "a", in: 9.7 }] });
    expect(sanitizeGrid({ ...ok, tiles: [{ clipId: "gone", in: 0 }, { clipId: "a", in: 0 }] }, d, 9)).toBeNull();
  });
  it("never shows what is hidden in a tile", () => {
    const hidden = (id: string, from: number, to: number) => id === "a" && from < 10 && to > 4, d = [{ id: "a", durationSec: 14 }, { id: "b", durationSec: 9 }];
    const g = { cols: 2, rows: 2, sec: 4, tiles: [4, 0, 7, 3.5].map((t) => ({ clipId: "a", in: t })) };
    const out = clearGrid(g, d, hidden)!;
    expect(out.tiles[1]).toEqual({ clipId: "a", in: 0 });
    for (const t of out.tiles) expect([t, hidden(t.clipId, t.in, t.in + 4)]).toEqual([t, false]);
    // Hidden all through one clip: the other is shown. Hidden everywhere: no wall.
    expect(clearGrid(g, d, (id) => id === "a")!.tiles.every((t) => t.clipId === "b")).toBe(true);
    expect(clearGrid(g, d, () => true)).toBeNull();
    expect(clearGrid(g, d, () => false)).toBe(g);
  });
});
