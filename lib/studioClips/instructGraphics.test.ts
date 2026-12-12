import { describe, expect, it } from "vitest";
import { applyOps, describeCut, parseOps } from "./instruct";
import { numberEachShot } from "./numberedPick";
import { validateEdl } from "./edl";
import { sanitizeScenes } from "./scenes";

// Noah, 2026-12-11: "don't make it counter just the number itself". Tell SOCIA answered that there was no counter on
// the cut: it was never told the graphics, and had no way to change one.
const clips = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, durationSec: 6, position: i, words: null }));
const edl = numberEachShot(validateEdl({ segments: clips.map((c) => ({ clipId: c.id, in: 0, out: 3 })) } as never, clips as never).edl, "a number on each clip 1 to 6 so they can comment");

describe("Tell SOCIA and the graphics on the cut", () => {
  it("numbered shots are drawn as the number on its own, and that survives saving", () => {
    expect(edl.scenes?.every((g) => g.plain && g.still)).toBe(true);
    expect(sanitizeScenes(edl.scenes, new Set(clips.map((c) => c.id)))?.every((g) => g.plain)).toBe(true);
  });
  it("describes every graphic, numbered in play order", () => {
    const d = describeCut(edl, clips as never);
    expect(d).toContain('graphic 1: counter "1" 0.0-');
    expect(d).toContain('graphic 6: counter "6"');
    expect(d).toContain("(the number on its own)");
  });
  it("puts numbers in or out of a card, and removes graphics", () => {
    const carded = applyOps(edl, [{ op: "graphic_edit", index: "all", look: "card" }], clips as never);
    expect(carded.edl.scenes?.some((g) => g.plain)).toBe(false);
    const plain = applyOps(carded.edl, [{ op: "graphic_edit", index: "all", look: "plain" }], clips as never);
    expect(plain.edl.scenes?.every((g) => g.plain)).toBe(true);
    expect(applyOps(edl, [{ op: "graphic_remove", index: 2 }], clips as never).edl.scenes?.map((g) => g.text)).toEqual(["1", "3", "4", "5", "6"]);
    expect(applyOps(edl, [{ op: "graphic_remove", index: 9 }], clips as never).skipped[0]).toMatch(/no graphic 9/);
  });
  it("the model's answer for these is accepted", () => {
    expect(parseOps([{ op: "graphic_edit", index: "all", look: "plain" }, { op: "graphic_remove", index: 1 }]).ops.length).toBe(2);
  });
});

describe("review fixes (PR #562) and the watched pasta cut", () => {
  it("graphic numbers stay the ones describeCut listed when an earlier op in the same request changes the cut", () => {
    const got = applyOps(edl, [{ op: "remove_cut", index: 2 }, { op: "graphic_remove", index: 6 }], clips as never);
    expect(got.skipped).toEqual([]);
    expect(got.edl.scenes?.some((g) => g.text === "6")).toBe(false);
  });
  it("numbers move to the lower half when an opening line is at the top, and the caption's ask names the right numbers", () => {
    const base = validateEdl({ segments: clips.map((c) => ({ clipId: c.id, in: 0, out: 3 })), text: [{ at: 0, end: 2.5, text: "Which one is your favorite?", role: "opening" }] } as never, clips as never).edl;
    const got = numberEachShot({ ...base, cta: "Comment 1, 2 or 3 for your favorite" }, "a number on each clip so they comment");
    expect(got.scenes?.every((g) => g.place === "lower")).toBe(true);
    expect(got.cta).toBe("Comment your favorite, 1 to 6");
    expect(numberEachShot(edl, "a number on each clip").scenes?.every((g) => !g.place)).toBe(true);
  });
});
