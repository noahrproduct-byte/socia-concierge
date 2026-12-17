// Until 2026-12-16 saving a video again and again moved its cuts: words often touch, their times are in thousandths and a
// cut's in hundredths, so a cut on a word's edge read as inside the word beside it, and each save took that word in too.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { revalidateEdl, snapTime, type ClipForEdl } from "./edl";
import { shaped, withDefaultTheme } from "./server";

const clip = (words: { text: string; startMs: number; endMs: number }[], silences: { start: number; end: number }[] = []) => ({ id: "a", position: 0, durationSec: 40, words, pauses: [], silences, facts: null, hasSpeech: true }) as unknown as ClipForEdl;

describe("a saved cut stays where it is", () => {
  it("a point on a word's edge is on the edge, and one inside a word still moves off it", () => {
    const c = clip([{ text: "one", startMs: 1003, endMs: 1503 }, { text: "two", startMs: 1503, endMs: 1996 }, { text: "three", startMs: 1996, endMs: 2400 }]);
    expect([snapTime(1.5, c, "in", true), snapTime(1.5, c, "out", true), snapTime(2, c, "in", true), snapTime(2, c, "out", true)]).toEqual([1.5, 1.5, 2, 2]);
    expect([snapTime(1.7, c, "in", true), snapTime(1.7, c, "out", true)]).toEqual([1.5, 2]);
    // A new cut is made as it always was: only a save stays put.
    expect([snapTime(1.5, c, "in"), snapTime(2, c, "out")]).toEqual([1, 2.4]);
  });
  it("stays on a word's end when the next word's time starts before it", () => {
    expect(snapTime(1.5, clip([{ text: "one", startMs: 1000, endMs: 1503 }, { text: "two", startMs: 1480, endMs: 2000 }]), "out", true)).toBe(1.5);
  });
  it("in 500 talking videos a second save, and a fifth, moves nothing", () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, moved: number[] = [];
    for (let n = 0; n < 500; n++) {
      const words = [], silences = [];
      for (let t = rnd() * 600; t < 38000;) { const l = 150 + rnd() * 400; words.push({ text: `w${words.length}`, startMs: Math.round(t), endMs: Math.round(t + l) }); t += l; if (rnd() < 0.1) { const g = 500 + rnd() * 1500; silences.push({ start: Math.round(t) / 1000, end: Math.round(t + g) / 1000 }); t += g; } }
      const c = [clip(words, n % 2 ? silences : [])], a = rnd() * 8, b = a + 12 + rnd() * 4;
      const cut = withDefaultTheme(shaped({ targetSec: { min: 5, max: 40 }, segments: [{ clipId: "a", in: a, out: a + 4 + rnd() * 6 }, { clipId: "a", in: b, out: b + 4 + rnd() * 6 }], text: [] }, c, {} as never, null, "talking" as never, null), c);
      const once = revalidateEdl(cut, c).edl;
      let more = once;
      for (let k = 0; k < 4; k++) more = revalidateEdl(more, c).edl;
      if (JSON.stringify(more.segments.map((s) => [s.in, s.out])) !== JSON.stringify(once.segments.map((s) => [s.in, s.out]))) moved.push(n);
    }
    expect(moved).toEqual([]);
  });
});
