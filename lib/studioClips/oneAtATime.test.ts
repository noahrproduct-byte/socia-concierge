import { describe, expect, it } from "vitest";
import { oneAtATime } from "./oneAtATime";
import type { EdlText } from "./types";

const line = (id: string, at: number, end: number, more: Partial<EdlText> = {}): EdlText => ({ id, at, end, text: id, role: "mid", presetId: "hook_pair", ...more });
const times = (ls: EdlText[]) => ls.map((l) => [l.id, l.at, l.end]);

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
});
