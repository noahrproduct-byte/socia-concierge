import { describe, expect, it } from "vitest";
import { storyboardInstruction } from "./storyboard";

describe("storyboardInstruction", () => {
  it("asks for nothing when every shot is kept", () => {
    expect(storyboardInstruction(["keep", "keep"], ["", ""])).toBeNull();
    expect(storyboardInstruction(["keep", "maybe"], ["", "  "])).toBeNull();
  });
  it("names the shots to remove and the changes asked for", () => {
    expect(storyboardInstruction(["keep", "drop", "maybe", "drop"], ["", "", "make it shorter", ""])).toBe("Remove shots 2, 4. Shot 3: make it shorter.");
    expect(storyboardInstruction(["drop", "keep"], ["", ""])).toBe("Remove shot 1.");
  });
});

import { CUT_PAUSES_LINE, mergeLearned, sheetBrief } from "./storyboard";
import { ASKS_EVERY_PAUSE, classifyPauses, paceAsked } from "./speech";
import { sanitizeSheet } from "./style";

describe("style sheet", () => {
  it("merges studied videos by what most share", () => {
    const m = mergeLearned([
      { name: "a.mp4", direction: { pace: "fast", captions: "word" }, notes: ["n1", "n2", "n3", "n4"] },
      { name: "b.mp4", direction: { pace: "fast", captions: "bold" }, notes: ["m1"] },
      { name: "c.mp4", direction: { pace: "calm", captions: "bold" }, notes: [] },
    ]);
    expect(m.direction).toEqual({ pace: "fast", captions: "bold" });
    expect(m.notes).toEqual(["Video 1: n1", "Video 1: n2", "Video 1: n3", "Video 2: m1"]);
    expect(m.sources).toEqual(["a.mp4", "b.mp4", "c.mp4"]);
  });
  it("goes into the brief, and survives a save in its own shape", () => {
    expect(sheetBrief(null)).toBe("");
    expect(sheetBrief({ notes: ["Fast cuts."], cutPauses: true })).toBe(`Follow my style sheet: Fast cuts. ${CUT_PAUSES_LINE}`);
    expect(sanitizeSheet({ direction: { pace: "fast", "bad key": "x" }, notes: ["ok", 3], cutPauses: true, sources: ["a"], at: "2026-11-28T00:00:00Z" })).toEqual({ direction: { pace: "fast" }, notes: ["ok"], cutPauses: true, sources: ["a"], at: "2026-11-28T00:00:00Z" });
    expect(sanitizeSheet({})).toBeNull();
  });
});

describe("cut every pause", () => {
  it("is read from the brief only when asked", () => {
    expect(ASKS_EVERY_PAUSE.test(CUT_PAUSES_LINE)).toBe(true);
    expect(paceAsked("make it fun", "tight")).toBe("tight");
    expect(paceAsked("no pauses please", "natural")).toBe("jump");
  });
  it("cuts each gap over 0.1 s down to 0.1 s", () => {
    const w = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs });
    const words = [w("So", 0, 200), w("here", 250, 500), w("is", 900, 1000), w("it.", 1600, 1900)];
    expect(classifyPauses(words as never, "tight")).toEqual([]);
    expect(classifyPauses(words as never, "jump").map((c) => [c.start, c.end])).toEqual([[0.55, 0.85], [1.05, 1.55]]);
  });
});
