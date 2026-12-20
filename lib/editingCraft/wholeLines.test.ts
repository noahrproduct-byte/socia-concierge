// A shot starts and ends on whole sentences when the model's time lands on a neighbour's word (wholeLines.ts).
import { describe, expect, it } from "vitest";
import type { TranscriptWord } from "@/lib/studioClips/types";
import { wholeLines } from "./wholeLines";

const word = (text: string, start: number, end: number): TranscriptWord => ({ text, startMs: Math.round(start * 1000), endMs: Math.round(end * 1000), confidence: 1 });
// As heard in the real clip of 2026-12-18.
const WORDS = [word("monthly", 5.14, 5.42), word("revenue?", 5.42, 5.88), word("Well,", 6.58, 6.8), word("my", 6.9, 7), word("name", 7, 7.14), word("is", 7.14, 7.36), word("Sam.", 7.36, 7.8), word("This", 8.4, 8.6), word("is", 8.6, 8.7), word("day", 8.7, 9), word("one.", 9, 9.4)];
const cut = (a: number, b: number, x: object = {}) => wholeLines([{ clipId: "a", in: a, out: b, ...x }], () => WORDS)[0];

describe("a shot of somebody talking", () => {
  it("opens on its own sentence, not on the last word of the one before", () => {
    expect(cut(5.5, 9.4)).toMatchObject({ in: 6.5, out: 9.4 });
    expect(cut(5.42, 9.4).in).toBe(6.5);
  });
  it("ends with its own sentence, not on the first word of the one after", () => {
    expect(cut(6.5, 8.5)).toMatchObject({ in: 6.5, out: 7.88 });
  });
  it("keeps more than one word of a sentence: that was chosen", () => {
    expect(cut(5.1, 9.4).in).toBe(5.1);
    expect(cut(6.5, 8.95).out).toBe(8.95);
  });
  it("keeps a one-word sentence, a shot with no words, and the point a take plays on through", () => {
    const yes = [word("Ready?", 0, 0.4), word("Yes.", 1, 1.3), word("Go", 2, 2.2), word("now.", 2.2, 2.6)];
    expect(wholeLines([{ clipId: "a", in: 1, out: 2.6 }], () => yes)[0].in).toBe(1);
    const same = { clipId: "a", in: 5.5, out: 9.4 };
    expect(wholeLines([same], () => null)[0]).toBe(same);
    expect(cut(5.5, 9.4, { playsOn: true }).in).toBe(5.5);
    expect(wholeLines([{ clipId: "a", in: 6.5, out: 8.5 }, { clipId: "a", in: 8.5, out: 9.4, playsOn: true }], () => WORDS)[0].out).toBe(8.5);
  });
  it("knows a shortened word from the end of a sentence, and a word said on its own from a stray one", () => {
    const dr = [word("with", 0, 0.3), word("Dr.", 0.35, 0.6), word("Smith", 0.65, 1), word("who", 1.05, 1.2), word("fixed", 1.2, 1.5), word("it.", 1.5, 1.7)];
    expect(wholeLines([{ clipId: "a", in: 0, out: 0.98 }], () => dr)[0].out).toBe(0.98);
    expect(wholeLines([{ clipId: "a", in: 0.36, out: 1.7 }], () => dr)[0].in).toBe(0.36);
    const bye = [word("for", 0, 0.3), word("watching.", 0.35, 0.9), word("Bye", 1.2, 1.5)];
    expect(wholeLines([{ clipId: "a", in: 0, out: 1.5 }], () => bye)[0].out).toBe(1.5);
    expect(wholeLines([{ clipId: "a", in: 0, out: 1.5 }], () => [...bye, word("now", 4, 4.3)])[0].out).toBe(1.5);
  });
  it("leaves a sentence that runs across two heard shots of one take whole, but not one that runs into a silent shot", () => {
    const two = (at: number, x: object = {}, y: object = {}) => wholeLines([{ clipId: "a", in: 5.1, out: at, ...x }, { clipId: "a", in: at, out: 9.4, ...y }], () => WORDS).map((s) => [s.in, s.out]);
    expect(two(8.6)).toEqual([[5.1, 8.6], [8.6, 9.4]]);
    expect(two(5.42)).toEqual([[5.1, 5.42], [5.42, 9.4]]);
    expect(two(8.6, {}, { volume: 0 })[0]).toEqual([5.1, 7.88]);
    expect(two(5.42, { volume: 0 })[1]).toEqual([6.5, 9.4]);
  });
  it("never makes a shot too short to be kept: it would take the whole shot out of the video", () => {
    expect(cut(5.42, 7.2)).toMatchObject({ in: 5.42, out: 7.2 });
    expect(cut(7.14, 8.5)).toMatchObject({ in: 7.14, out: 8.5 });
    // One short already is left as it is.
    expect(cut(7.4, 8.5)).toMatchObject({ in: 7.4, out: 8.5 });
  });
  it("never empties a shot that is only that word", () => {
    expect(cut(5.42, 5.9)).toMatchObject({ in: 5.42, out: 5.9 });
  });
});
