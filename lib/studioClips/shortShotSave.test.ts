// A short phrase between two pauses is its own shot once the pauses are out. Until 2026-12-16 a save dropped every shot
// under 0.8 s, the rule for a new cut, so the first save of a finished video took the phrase out of it, words and all.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { revalidateEdl, type ClipForEdl } from "./edl";
import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { shaped, withDefaultTheme } from "./server";
import type { Edl } from "./types";

type Clip = ClipForEdl & InstructClip;
const clip = (words: { text: string; startMs: number; endMs: number }[]) => ({ id: "a", position: 0, durationSec: 30, words, pauses: [], silences: [], facts: null, hasSpeech: true, moments: [], shows: null }) as unknown as Clip;
const make = (c: Clip, from: number, to: number) => withDefaultTheme(shaped({ targetSec: { min: 5, max: 30 }, segments: [{ clipId: "a", in: from, out: to }], text: [] }, [c], {} as never, null, "talking" as never, null), [c]);
const at = (e: Edl) => e.segments.map((s) => [s.in, s.out]);
const save = (e: Edl, c: Clip) => revalidateEdl(e, [c]).edl;

describe("a save keeps the short shots a cut has", () => {
  it("a short phrase between two pauses is still in the video after it is saved", () => {
    const say = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ text: `w${from}x${i}`, startMs: from * 1000 + i * 400, endMs: from * 1000 + i * 400 + 400 }));
    const c = clip([...say(8, 0.2), { text: "Wow.", startMs: 5000, endMs: 5250 }, ...say(8, 7)]), cut = make(c, 0, 11);
    const short = cut.segments.find((s) => s.in <= 5 && s.out >= 5.2)!;
    expect(short.out - short.in).toBeLessThan(0.8);
    expect(at(save(cut, c))).toEqual(at(cut));
    expect(at(save(save(cut, c), c))).toEqual(at(cut));
  });
  it("in 500 talking videos no save takes a shot out", () => {
    let seed = 5, short = 0;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const lost: number[] = [];
    for (let n = 0; n < 500; n++) {
      const words = [];
      for (let t = rnd() * 600; t < 29000;) { const l = 150 + rnd() * 400; words.push({ text: `w${words.length}`, startMs: Math.round(t), endMs: Math.round(t + l) }); t += l + (rnd() < 0.12 ? 900 + rnd() * 2000 : 0); }
      const c = clip(words), from = rnd() * 8, cut = make(c, from, from + 8 + rnd() * 12);
      if (cut.segments.some((s) => s.out - s.in < 0.8)) short++;
      if (save(cut, c).segments.length < cut.segments.length) lost.push(n);
    }
    expect(short).toBeGreaterThan(20);
    expect(lost).toEqual([]);
  });
  it("a shot the person asked to make half a second long stays", () => {
    const c = { ...clip([]), words: null } as Clip, cut = make(c, 0, 4);
    const two = { ...cut, segments: [cut.segments[0], { ...cut.segments[0], id: "s2", in: 10, out: 14, role: "body" as const }, { ...cut.segments[0], id: "s3", in: 20, out: 24, role: "ending" as const }] };
    const asked = applyOps(two, [{ op: "trim_cut", index: 2, lengthSec: 0.5 }] as EditOp[], [c]).edl;
    expect(at(save(asked, c))).toContainEqual([10, 10.5]);
  });
  it("a pause beside a short shot never shortens it out of the video", () => {
    const c = { ...clip([]), words: null, silences: [{ start: 9.8, end: 10.2 }] } as Clip, cut = make(c, 0, 4);
    const two = { ...cut, segments: [cut.segments[0], { ...cut.segments[0], id: "s2", in: 10, out: 10.45, role: "body" as const }] };
    expect(at(save(two, c))).toContainEqual([10, 10.45]);
  });
  it("a sliver no one can see still goes, and a new cut's shots are still at least 0.8 s", () => {
    const c = { ...clip([]), words: null } as Clip, cut = make(c, 0, 4);
    expect(save({ ...cut, segments: [...cut.segments, { ...cut.segments[0], id: "s2", in: 10, out: 10.2 }] }, c).segments).toHaveLength(1);
    expect(shaped({ targetSec: { min: 5, max: 30 }, segments: [{ clipId: "a", in: 0, out: 4 }, { clipId: "a", in: 10, out: 10.6 }], text: [] }, [c], {} as never, null, "process" as never, null).segments).toHaveLength(1);
  });
});
