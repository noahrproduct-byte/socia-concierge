import { describe, expect, it } from "vitest";
import { asksNumberEach, numberEachShot, numbersEveryShot, realignNumbers, COMMENT_LINE } from "./numberedPick";
import { sanitizeScenes, sceneSpans } from "./scenes";
import { validateEdl } from "./edl";
import type { Edl } from "./types";

// Noah's pasta and pizza cut (2026-12-11): he asked for a number on each clip so viewers comment their favourite.
// SOCIA's first cut grouped the clips by dish (1, 1, 2, 3 over four pizzas) as small text, and moved the comment
// ask into the caption.
const NOAH = "use these clips to make a video that basically illustrates all of them and the hook will be well which one is your favorite and then also clip I should clip short clips of each clip I'll go and there should be an animation number of one to three for each clip so they can comment below and illustrate each clip and just showcase and then it will call it to actually comment which one is your favorite";

function cut(n: number, shot = 3): Edl {
  const clips = Array.from({ length: n }, (_, i) => ({ id: `c${i}`, durationSec: 6, position: i }));
  const edl = validateEdl({ segments: clips.map((c) => ({ clipId: c.id, in: 0, out: shot })), text: [{ at: 0, end: 2, text: "Which one is your favorite?", role: "opening" }, { at: 0, end: 3, text: "1", role: "mid" }, { at: 3, end: 6, text: "1", role: "mid" }, { at: 6, end: 9, text: "2", role: "mid" }], notes: ["Number key: 1 = pastas, 2 = chicken parmesan, 3 = pizzas."] } as never, clips as never).edl;
  return edl;
}

describe("a number on each clip", () => {
  it("reads the ask in Noah's words and in the usual ways, not in other requests", () => {
    expect(asksNumberEach(NOAH)).toBe(true);
    expect(asksNumberEach("number out each clips 1 through 6 and then make a comment")).toBe(true);
    expect(asksNumberEach("number each shot 1-6")).toBe(true);
    expect(asksNumberEach("show the 3 best dishes")).toBe(false);
    expect(asksNumberEach("put the phone number at the end")).toBe(false);
  });

  it("numbers every shot 1 to 6 in order, one each, replacing the grouped text numbers, and puts the comment ask on screen", () => {
    const got = numberEachShot(cut(6), NOAH);
    expect(got.scenes?.map((s) => [s.kind, s.text, s.atSec])).toEqual([1, 2, 3, 4, 5, 6].map((n) => ["counter", String(n), (n - 1) * 3]));
    expect(got.text.map((t) => t.text)).toEqual(["Which one is your favorite?", COMMENT_LINE]);
    expect(got.text.find((t) => t.text === COMMENT_LINE)?.at).toBeGreaterThanOrEqual(15);
    expect(got.notes.some((n) => /number key/i.test(n))).toBe(false);
    expect(numbersEveryShot(got)).toBe(true);
  });

  it("every number survives saving and is drawn, each gone before the next shot", () => {
    const got = numberEachShot(cut(6, 2), NOAH);
    const saved = sanitizeScenes(got.scenes, new Set(got.segments.map((s) => s.clipId)));
    expect(saved?.map((s) => s.text)).toEqual(["1", "2", "3", "4", "5", "6"]);
    const spans = sceneSpans({ ...got, scenes: saved }, {});
    expect(spans.map((s) => s.scene.text)).toEqual(["1", "2", "3", "4", "5", "6"]);
    spans.slice(0, -1).forEach((s, i) => expect(s.from + s.durationInFrames).toBeLessThanOrEqual(spans[i + 1].from));
  });

  it("leaves a cut alone when nothing was asked, and moves the numbers with their shots when the joins change", () => {
    const plain = cut(6);
    expect(numberEachShot(plain, "make it fast")).toBe(plain);
    const numbered = numberEachShot(cut(6), NOAH);
    const dissolved = realignNumbers({ ...numbered, segments: numbered.segments.map((s, i) => (i ? { ...s, transition: "fade" as const } : s)) });
    expect(dissolved.scenes?.length).toBe(6);
    expect(dissolved.scenes?.[1].atSec).toBeLessThan(3);
  });
});
