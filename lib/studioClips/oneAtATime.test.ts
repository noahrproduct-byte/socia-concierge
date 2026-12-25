import { describe, expect, it } from "vitest";
import { linePlace } from "./lineClear";
import { checkedAnswer, linesOneAtATime, oneAtATime } from "./oneAtATime";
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
        // Half the runs on a grid of hundredths that lands on the exact boundaries (0.70 s, 1.40 s).
        const fine = run % 4 < 2, at = fine ? Math.round(rnd() * 300) / 100 : Math.round(rnd() * 100) / 10, len = fine ? [0.5, 0.69, 0.7, 0.71, 1, 1.39, 1.4, 2.5, 3][Math.floor(rnd() * 9)] : 0.5 + Math.round(rnd() * 40) / 10;
        return line(`l${i}`, at, at + len, { presetId: SLOTS[Math.floor(rnd() * (run % 3 === 0 ? 1 : 3))], ...(rnd() < (run % 2 ? 0.4 : 0.15) ? { byPerson: true as const } : {}) });
      });
      const got = oneAtATime(ls);
      const lo = Math.min(...ls.map((l) => l.at)), hi = Math.max(...ls.map((l) => l.end));
      got.forEach((g, i) => {
        const was = ls[i];
        expect(g.id).toBe(was.id);
        if (was.byPerson) expect([g.at, g.end], `run ${run}`).toEqual([was.at, was.end]);
        // Never shorter than 0.7 s, unless it came that short.
        expect(Math.round((g.end - g.at) * 100), `run ${run} ${g.id}`).toBeGreaterThanOrEqual(Math.min(70, Math.round((was.end - was.at) * 100)));
        expect(Math.round(g.at * 100), `run ${run}`).toBeGreaterThanOrEqual(Math.round(lo * 100));
        expect(Math.round(g.end * 100), `run ${run}`).toBeLessThanOrEqual(Math.round(hi * 100));
        expect(Math.round(g.at * 100), `run ${run} ${g.id}`).toBeGreaterThanOrEqual(Math.round(was.at * 100));
      });
      for (const [x, y] of clashes(got)) {
        const a = got.find((l) => l.id === x)!, b = got.find((l) => l.id === y)!;
        // Only the three cases the function names may be left (oneAtATime.ts): two person-timed lines; two of SOCIA's
        // under 1.4 s together; one of SOCIA's with under 0.7 s clear of the person's line on both sides.
        // Compared in whole hundredths, as the function does.
        const c = (n: number) => Math.round(n * 100);
        const s1 = a.byPerson ? b : a, p1 = a.byPerson ? a : b;
        const allowed = a.byPerson && b.byPerson ? true : !a.byPerson && !b.byPerson ? c(Math.max(a.end, b.end)) - c(Math.min(a.at, b.at)) < 140 : c(p1.at) - c(s1.at) < 70 && c(s1.end) - c(p1.end) < 70;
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
  it("compares in hundredths, so a time exactly on a boundary is on it (qa round 3: 4.02 - 3.52 is not quite 0.5)", () => {
    // Two of SOCIA's exactly 1.4 s together are shared; a hundredth under, left.
    expect(times(oneAtATime([line("a", 0.13, 1.53), line("b", 0.13, 1.53)]))).toEqual([["a", 0.13, 0.83], ["b", 0.83, 1.53]]);
    const under = [line("a", 0.13, 1.52), line("b", 0.13, 1.52)];
    expect(oneAtATime(under)).toEqual(under);
    // SOCIA's line runs exactly 0.7 s past the person's: it comes on after it. Exactly 0.7 s before it: it ends there.
    expect(times(oneAtATime([line("p", 1.02, 3.52, { byPerson: true }), line("s", 1.02, 4.22)]))).toEqual([["p", 1.02, 3.52], ["s", 3.52, 4.22]]);
    expect(times(oneAtATime([line("s", 0.07, 3.07), line("p", 0.77, 3.07, { byPerson: true })]))).toEqual([["s", 0.07, 0.77], ["p", 0.77, 3.07]]);
    for (let k = 0; k < 1000; k++) {
      const t = k / 100;
      const got = oneAtATime([line("p", t, t + 2.5, { byPerson: true }), line("s", t, t + 3.2)]);
      expect(times(got), `start ${t}`).toEqual([["p", t, t + 2.5], ["s", Math.round((t + 2.5) * 100) / 100, t + 3.2]]);
      const two = oneAtATime([line("a", t, t + 1.4), line("b", t, t + 1.4)]);
      expect(Math.round((two[0].end - two[0].at) * 100), `start ${t}`).toBe(70);
    }
  });
  it("leaves a line that does not move with the time it was given, to the last digit", () => {
    const ls = [line("a", 0.123456, 1.987654), line("b", 5.000001, 6.5)];
    expect(oneAtATime(ls)).toEqual(ls);
  });
  it("counts captions over a voiceover as drawn, so live type under them is at the top (qa round 3)", () => {
    const text = [line("a", 0, 4, { presetId: "hook_title" }), line("b", 2, 6, { presetId: "caption_bar" })];
    const base = { text, segments: [{ id: "s1", clipId: "c1", in: 0, out: 6, volume: 0 }], theme: { id: "showroom" } } as unknown as Edl;
    const voiced = { ...base, captions: { source: "transcript" }, voiceover: { on: true } } as unknown as Edl;
    const drawnTop = linePlace(voiced, true);
    // Only where this theme draws live type at the top under captions is there anything to part.
    if (drawnTop(text[0]) === drawnTop(text[1])) expect(linesOneAtATime(voiced, {}).text.map((t) => [t.at, t.end])).toEqual([[0, 2], [2, 6]]);
    else expect(linesOneAtATime(voiced, {})).toBe(voiced);
    expect(drawnTop(text[0])).toBe(drawnTop(text[1]));
    // No voiceover, captions off, or the voiceover switched off: as the lines' own places say.
    expect(linesOneAtATime(base, {})).toBe(base);
    const hidden = { ...voiced, captionsOff: true } as Edl;
    expect(linesOneAtATime(hidden, {})).toBe(hidden);
    const off = { ...voiced, voiceover: { on: false } } as unknown as Edl;
    expect(linesOneAtATime(off, {})).toBe(off);
  });
  it("the make screen's check answers with the parted cut when only that pass moved a line", () => {
    const edl = { text: [line("a", 0, 3)] } as unknown as Edl, parted = { ...edl }, fixed = { ...edl };
    const checked = { edl, changed: false, notes: ["n"], items: [1] };
    expect(checkedAnswer(checked, edl, null)).toBe(checked);
    expect(checkedAnswer(checked, parted, null)).toEqual({ ...checked, edl: parted, changed: true });
    expect(checkedAnswer(checked, parted, { edl: fixed, notes: ["fixed"] })).toEqual({ ...checked, edl: fixed, changed: true, notes: ["n", "fixed"] });
    expect(checkedAnswer({ ...checked, changed: true }, edl, { edl, notes: [] }).changed).toBe(true);
  });
});
