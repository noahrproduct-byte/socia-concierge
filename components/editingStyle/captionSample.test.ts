// The page a caption sample shows (./captionSample.ts): the editor's own paging of the sample line, the page with the
// key word, and a frame where the page has come in and has not started to leave.

import { describe, expect, it } from "vitest";
import { CAPTION_MOTIONS, fitPhases } from "@/lib/studioClips/captionMotion";
import { DEFAULT_STYLE, captionStyle, withCaptionStyle, type EdlStyle } from "@/lib/studioClips/style";
import { sampleFrame } from "./captionSample";

const LINE = "This is a sample caption line";
const words = (s: ReturnType<typeof sampleFrame>) => s!.span.page.tokens.map((t) => t.text.trim()).filter(Boolean);

describe("caption sample page", () => {
  it("in the editor's starting captions: the page with the key word, at its last frame", () => {
    const s = sampleFrame(LINE, DEFAULT_STYLE, ["sample"], ["sample"]);
    expect(words(s)).toContain("sample");
    expect(words(s).length).toBeLessThanOrEqual(captionStyle(DEFAULT_STYLE.captions.preset).maxWords);
    expect(s!.frame).toBe(s!.span.durationInFrames - 1);
  });

  it("one word at a time: the page is the key word alone", () => {
    const pop: EdlStyle = withCaptionStyle(DEFAULT_STYLE, "pop");
    expect(captionStyle(pop.captions.preset).maxWords).toBe(1);
    expect(words(sampleFrame(LINE, pop, ["sample"], ["sample"]))).toEqual(["sample"]);
  });

  it("a motion caption is shown before its exit starts", () => {
    const motion = CAPTION_MOTIONS[0];
    const style = withCaptionStyle(DEFAULT_STYLE, motion.id);
    const s = sampleFrame(LINE, style, ["sample"], ["sample"])!;
    expect(s.frame).toBe(Math.max(0, s.span.durationInFrames - 1 - fitPhases(s.span.durationInFrames, motion.timing).out));
    expect(s.frame).toBeLessThan(s.span.durationInFrames - 1);
  });

  it("no key word on any page: the first page; no words: nothing", () => {
    const s = sampleFrame(LINE, DEFAULT_STYLE, [], [])!;
    expect(s.span.from).toBe(0);
    expect(sampleFrame("  ", DEFAULT_STYLE, [], [])).toBeNull();
  });
});
