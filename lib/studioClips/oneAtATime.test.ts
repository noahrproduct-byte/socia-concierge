import { describe, expect, it } from "vitest";
import { linesOneAtATime, oneAtATime } from "./oneAtATime";
import type { Edl, EdlText } from "./types";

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
    for (let run = 0; run < 3000; run++) {
      const n = 2 + Math.floor(rnd() * 5);
      const ls = Array.from({ length: n }, (_, i) => {
        const at = Math.round(rnd() * 100) / 10, len = 0.5 + Math.round(rnd() * 40) / 10;
        return line(`l${i}`, at, Math.round((at + len) * 100) / 100, { presetId: SLOTS[Math.floor(rnd() * (run % 3 === 0 ? 1 : 3))], ...(rnd() < (run % 2 ? 0.4 : 0.15) ? { byPerson: true as const } : {}) });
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
        // Only the three cases the function names may be left (oneAtATime.ts): two person-timed lines; two of SOCIA's
        // under a second together; one of SOCIA's with under half a second clear of the person's line on both sides.
        const s1 = a.byPerson ? b : a, p1 = a.byPerson ? a : b;
        const allowed = a.byPerson && b.byPerson ? true : !a.byPerson && !b.byPerson ? together < 1 : p1.at - s1.at < 0.5 - 1e-9 && s1.end - p1.end < 0.5 - 1e-9;
        expect(allowed, `run ${run}: ${x} [${a.at}, ${a.end}]${a.byPerson ? " (person)" : ""} and ${y} [${b.at}, ${b.end}]${b.byPerson ? " (person)" : ""}`).toBe(true);
      }
      // Run again on its own result: nothing more to do.
      expect(oneAtATime(got)).toEqual(got);
    }
  });
  it("makes way for a line the person timed when it comes on just before it and runs on past it (qa and sentinel round 2)", () => {
    // qa: SOCIA [2, 8], the person's [2.2, 4], in either order in the list.
    expect(times(oneAtATime([line("s", 2, 8), line("p", 2.2, 4, { byPerson: true })]))).toEqual([["s", 4, 8], ["p", 2.2, 4]]);
    expect(times(oneAtATime([line("p", 2.2, 4, { byPerson: true }), line("s", 2, 8)]))).toEqual([["p", 2.2, 4], ["s", 4, 8]]);
    // sentinel: SOCIA [0.8, 5], the person's [1, 2].
    expect(times(oneAtATime([line("s", 0.8, 5), line("p", 1, 2, { byPerson: true })]))).toEqual([["s", 2, 5], ["p", 1, 2]]);
    // Both come on together.
    expect(times(oneAtATime([line("s", 1, 5), line("p", 1, 2, { byPerson: true })]))).toEqual([["s", 2, 5], ["p", 1, 2]]);
    // Two of the person's in the way: after the first, then up to the second.
    expect(times(oneAtATime([line("s", 2, 8), line("p1", 2.2, 4, { byPerson: true }), line("p2", 5, 6, { byPerson: true })]))).toEqual([["s", 4, 5], ["p1", 2.2, 4], ["p2", 5, 6]]);
  });
  it("leaves one of SOCIA's with under half a second clear of the person's line on both sides", () => {
    const stuck = [line("s", 0.8, 2.3), line("p", 1, 2, { byPerson: true })];
    expect(oneAtATime(stuck)).toEqual(stuck);
  });
  it("asks where a line is drawn when it is told (live type under captions is drawn at the top)", () => {
    const ls = [line("a", 0, 3, { presetId: "hook_pair" }), line("b", 2, 5, { presetId: "caption_bar" })];
    expect(oneAtATime(ls)).toEqual(ls);
    expect(times(oneAtATime(ls, () => "top"))).toEqual([["a", 0, 2], ["b", 2, 5]]);
    const edl = { text: ls, segments: [], captions: null } as unknown as Edl;
    expect(linesOneAtATime(edl, {})).toBe(edl);
    const same = { ...edl, text: [line("a", 0, 3), line("b", 2, 5)] } as Edl;
    expect(linesOneAtATime(same, {}).text.map((t) => [t.at, t.end])).toEqual([[0, 2], [2, 5]]);
    expect(linesOneAtATime({ ...same, text: [line("a", 0, 3)] } as Edl, {}).text).toHaveLength(1);
  });
});
