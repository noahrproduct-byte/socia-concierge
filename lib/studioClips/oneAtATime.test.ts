import { describe, expect, it } from "vitest";
import { oneAtATime } from "./oneAtATime";
import type { EdlText } from "./types";

const line = (id: string, at: number, end: number, more: Partial<EdlText> = {}): EdlText => ({ id, at, end, text: id, role: "mid", presetId: "hook_pair", ...more });
const times = (ls: EdlText[]) => ls.map((l) => [l.id, l.at, l.end]);
const place = (l: EdlText) => l.slot ?? (l.presetId === "hook_pair" ? "top" : l.presetId === "step_label" ? "middle" : "bottom");
/** Pairs of lines still on screen together in the same place. */
const clashes = (ls: EdlText[]) => ls.flatMap((a, i) => ls.slice(i + 1).filter((b) => place(a) === place(b) && Math.min(a.end, b.end) - Math.max(a.at, b.at) > 0.005).map((b) => [a.id, b.id]));

describe("oneAtATime", () => {
  it("ends a line where the next one in the same place comes on", () => {
    expect(times(oneAtATime([line("a", 0, 4), line("b", 3, 6)]))).toEqual([["a", 0, 3], ["b", 3, 6]]);
  });
  it("leaves lines that do not meet, and lines in different places, alone", () => {
    const apart = [line("a", 0, 3), line("b", 3, 6)];
    expect(oneAtATime(apart)).toEqual(apart);
    const places = [line("a", 0, 4), line("b", 2, 6, { presetId: "caption_bar" }), line("c", 1, 5, { presetId: "step_label" })];
    expect(oneAtATime(places)).toEqual(places);
  });
  it("goes by the place a line is moved to, not only its look's own", () => {
    expect(times(oneAtATime([line("a", 0, 4), line("b", 2, 6, { presetId: "caption_bar", slot: "top" })]))).toEqual([["a", 0, 2], ["b", 2, 6]]);
    const moved = [line("a", 0, 4), line("b", 2, 6, { slot: "bottom" })];
    expect(oneAtATime(moved)).toEqual(moved);
  });
  it("starts the later line after the earlier one when the earlier would be left under half a second", () => {
    expect(times(oneAtATime([line("a", 0, 3), line("b", 0.2, 5)]))).toEqual([["a", 0, 3], ["b", 3, 5]]);
  });
  it("never moves a line the person gave a time: the other one makes way", () => {
    expect(times(oneAtATime([line("a", 0, 4, { byPerson: true }), line("b", 3, 6)]))).toEqual([["a", 0, 4], ["b", 4, 6]]);
    expect(times(oneAtATime([line("a", 0, 4), line("b", 3, 6, { byPerson: true })]))).toEqual([["a", 0, 3], ["b", 3, 6]]);
    const both = [line("a", 0, 4, { byPerson: true }), line("b", 3, 6, { byPerson: true })];
    expect(oneAtATime(both)).toEqual(both);
  });
  it("keeps the lines in the order they were given, and three in a row each make way", () => {
    const got = oneAtATime([line("c", 5, 9), line("a", 0, 4), line("b", 3, 6)]);
    expect(times(got)).toEqual([["c", 5, 9], ["a", 0, 3], ["b", 3, 5]]);
  });
  it("does not change its input", () => {
    const ls = [line("a", 0, 4), line("b", 3, 6)];
    oneAtATime(ls);
    expect(times(ls)).toEqual([["a", 0, 4], ["b", 3, 6]]);
  });
  it("shares the time between two lines that come on together, earlier in the list first", () => {
    expect(times(oneAtATime([line("a", 0, 3), line("b", 0, 3)]))).toEqual([["a", 0, 1.5], ["b", 1.5, 3]]);
    expect(times(oneAtATime([line("a", 1, 4), line("b", 1.3, 4)]))).toEqual([["a", 1, 2.5], ["b", 2.5, 4]]);
    expect(times(oneAtATime([line("a", 0, 3), line("b", 0, 3), line("c", 0, 3)]))).toEqual([["a", 0, 1.5], ["b", 1.5, 2.25], ["c", 2.25, 3]]);
  });
  it("takes the pairs again after a line is moved (qa round 1: a moved line was compared in its old order)", () => {
    const got = oneAtATime([line("a", 7, 9), line("b", 5, 9), line("c", 5, 10), line("d", 7.5, 9.5)]);
    expect(clashes(got)).toEqual([]);
    expect(got.map((l) => l.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("leaves two lines whose time together is under a second, and a line inside one the person timed", () => {
    const tiny = [line("a", 0, 0.6), line("b", 0.2, 0.8)];
    expect(oneAtATime(tiny)).toEqual(tiny);
    const inside = [line("a", 0, 4, { byPerson: true }), line("b", 1, 4.2)];
    expect(oneAtATime(inside)).toEqual(inside);
  });
  it("on any set of lines: nothing left that it could have fixed, no person's line moved, no line made a sliver or moved outside its time", () => {
    // A small fixed generator, so the cases are the same on every run.
    let seed = 20261223;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const SLOTS = ["hook_pair", "caption_bar", "step_label"] as const;
    for (let run = 0; run < 600; run++) {
      const n = 2 + Math.floor(rnd() * 5);
      const ls = Array.from({ length: n }, (_, i) => {
        const at = Math.round(rnd() * 100) / 10, len = 0.5 + Math.round(rnd() * 40) / 10;
        return line(`l${i}`, at, Math.round((at + len) * 100) / 100, { presetId: SLOTS[Math.floor(rnd() * (run % 3 === 0 ? 1 : 3))], ...(rnd() < 0.15 ? { byPerson: true as const } : {}) });
      });
      const got = oneAtATime(ls);
      const lo = Math.min(...ls.map((l) => l.at)), hi = Math.max(...ls.map((l) => l.end));
      got.forEach((g, i) => {
        const was = ls[i];
        expect(g.id).toBe(was.id);
        if (was.byPerson) expect([g.at, g.end], `run ${run}`).toEqual([was.at, was.end]);
        expect(g.end - g.at, `run ${run} ${g.id}`).toBeGreaterThanOrEqual(0.5 - 0.011);
        expect(g.at, `run ${run}`).toBeGreaterThanOrEqual(lo);
        expect(g.end, `run ${run}`).toBeLessThanOrEqual(hi);
        expect(g.at, `run ${run} ${g.id}`).toBeGreaterThanOrEqual(was.at);
      });
      for (const [x, y] of clashes(got)) {
        const a = got.find((l) => l.id === x)!, b = got.find((l) => l.id === y)!;
        const together = Math.max(a.end, b.end) - Math.min(a.at, b.at);
        expect(a.byPerson || b.byPerson || together < 1, `run ${run}: ${x} [${a.at}, ${a.end}] and ${y} [${b.at}, ${b.end}]`).toBe(true);
      }
      // Run again on its own result: nothing more to do.
      expect(oneAtATime(got)).toEqual(got);
    }
  });
});
