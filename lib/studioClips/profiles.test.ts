import { describe, expect, it } from "vitest";
import { asHookPair } from "@/lib/textPresets";
import { EDIT_STYLES, askedSeconds, pickStyle, speechShare, styleNote, styleOf, talkShare, textForStyle, TALKING_SHARE } from "./profiles";
import { PICTURE_BRIEF } from "./quickEdit";
import { PACING, pacingRules } from "./pacing";
import { decideJoins } from "./joins";
import { classifyPauses } from "./speech";
import type { TranscriptWord } from "./types";

const w = (text: string, a: number, b: number): TranscriptWord => ({ text, startMs: a * 1000, endMs: b * 1000, confidence: 1 });

describe("which style a cut is edited in", () => {
  it("follows the prompt first", () => {
    expect(pickStyle({ brief: "a quick tutorial on booking", niche: "pizza restaurant", speechShare: 0 }).id).toBe("demo");
    expect(pickStyle({ brief: "hype montage of game day", niche: null, speechShare: 0.9 }).id).toBe("energetic");
    expect(pickStyle({ brief: "something calm and luxurious", niche: "gym", speechShare: 0 }).id).toBe("calm");
    expect(pickStyle({ brief: "show the double crust being made", niche: "gym", speechShare: 0.8 })).toEqual({ id: "process", why: "your prompt asked for it" });
  });
  it("then whether the footage is mostly someone talking", () => {
    expect(pickStyle({ brief: "", niche: "pizza restaurant", speechShare: TALKING_SHARE }).id).toBe("talking");
    expect(pickStyle({ brief: null, niche: "social media app", speechShare: 0.7 }).id).toBe("demo");
  });
  it("then the account's niche, then food and process", () => {
    expect(pickStyle({ niche: "CrossFit gym in Austin", speechShare: 0.1 }).id).toBe("energetic");
    expect(pickStyle({ niche: "luxury real estate", speechShare: 0 }).id).toBe("calm");
    expect(pickStyle({ niche: "barbershop", speechShare: 0 }).id).toBe("process");
    expect(pickStyle({ niche: null, speechShare: 0 })).toEqual({ id: "process", why: "it suits footage of something being made or served" });
  });
  it("measures how much of the footage is talk from the word timings", () => {
    expect(speechShare([{ durationSec: 10, words: [w("hi", 0, 2), w("there", 2, 4)] }, { durationSec: 10, words: null }])).toBeCloseTo(0.2);
    expect(speechShare([])).toBe(0);
  });
  it("explains itself in the cut's notes, without em dashes", () => {
    const note = styleNote({ id: "talking", why: "someone is talking in most of the footage" });
    expect(note).toMatch(/^SOCIA edited this as talking to camera because someone is talking in most of the footage: the words carry it/);
    for (const s of Object.values(EDIT_STYLES)) expect(`${s.label} ${s.summary} ${s.prompt}`).not.toMatch(/—/);
  });
});

describe("what a style changes", () => {
  it("sets the pacing numbers, and the food default matches the rules SOCIA had", () => {
    expect(pacingRules({}).averageCutSec).toEqual(PACING.averageCutSec);
    expect(pacingRules({ editStyle: "process" }).silentMaxSec).toBe(PACING.silentMaxSec);
    expect(pacingRules({ editStyle: "talking" }).speechMaxSec).toBe(15);
    expect(pacingRules({ editStyle: "energetic" }).openerMaxSec).toBe(3);
    expect(styleOf("nonsense").id).toBe("process");
  });
  it("joins with hard cuts where the style does, and still dissolves food", () => {
    const segs = [{ clipId: "a", in: 0, out: 3 }, { clipId: "b", in: 0, out: 3 }];
    expect(decideJoins(segs, [], null, "cut").segments[1]).not.toHaveProperty("transition");
    expect(decideJoins(segs, [], null, "cut").joins[0].why).toBe("style");
    expect(decideJoins(segs, [], null, styleOf("process").joins).segments[1]).toHaveProperty("transition", "fade");
  });
  it("keeps more of each pause in a natural-paced style", () => {
    const words = [w("Then", 0, 0.3), w("press", 0.3, 0.7), w("save.", 0.7, 1.1), w("Now", 3, 3.2), w("it", 3.2, 3.3), w("syncs", 3.3, 3.7), w("to", 3.7, 3.8), w("everything.", 3.8, 4.5)];
    const tight = classifyPauses(words)[0], natural = classifyPauses(words, "natural")[0];
    expect(tight.end - tight.start).toBeGreaterThan(natural.end - natural.start);
  });
});

describe("on-screen words by style (Noah's caption taste, 2026-11-12)", () => {
  const text = [
    { id: "t1", at: 0, end: 2, text: "tossed in\nthe pan", role: "opening" as const, presetId: "hook_pair" as const },
    { id: "t3", at: 9, end: 11, text: "Come before 10", role: "cta" as const, presetId: "callout_box" as const },
  ];
  it("keeps the designed hook on every style, food and calm included", () => {
    for (const id of ["process", "calm", "talking", "demo", "energetic"] as const) expect(textForStyle({ editStyle: id, text }).text).toEqual(text);
  });
  it("sets a one-line opening title as a Hook Pair in the clean look, never in the outline look", () => {
    // Build 9d78cf7f (2026-11-12): "fresh out of the oven" came out as a plain title.
    const plain = [{ id: "t1", at: 0, end: 2.5, text: "fresh out of the oven", role: "opening" as const, presetId: "hook_title" as const }];
    expect(textForStyle({ editStyle: "process", text: plain, style: { textBox: "none" } }).text[0]).toMatchObject({ text: "fresh out of the\noven", presetId: "hook_pair" });
    expect(textForStyle({ editStyle: "process", text: plain, style: { textBox: "outline" } }).text).toEqual(plain);
    expect(asHookPair("the first slice of the day")).toBe("the first slice of the\nday");
    expect(asHookPair("wait for it")).toBe("wait\nfor it");
    expect(asHookPair("hot")).toBeNull();
  });
  it("tells the model at most two text moments on food, never a label on every shot", () => {
    expect(EDIT_STYLES.process.prompt).toMatch(/at most two text moments/);
    expect(EDIT_STYLES.process.prompt).toMatch(/never a label on every shot/);
    expect(EDIT_STYLES.process.prompt).toMatch(/finished thing for 1 to 2 seconds/);
    expect(EDIT_STYLES.process.prompt).not.toMatch(/\u2014/);
  });
});

describe("a talking video labelled food and process (Noah's day 1 of 30 video, 2026-11-29)", () => {
  // His own words, shortened; the footage: one 26.7 s clip of him talking to camera (18.8 s of speech) and two silent clips at a laptop.
  const own = 'Make a 14 second vertical video from the three clips. Open on the talking clip at 0:19. Then play the second take of "day 1 of 30". Over that line show the side laptop clip of me typing. Captions on.';
  const words = (sec: number) => [{ startMs: 0, endMs: sec * 1000 }];
  const footage = [{ durationSec: 26.7, words: words(18.8) }, { durationSec: 17, words: [] }, { durationSec: 22.6, words: null }];

  it("was caused by SOCIA's own guide being read as the person's words", () => {
    // The guide the one-screen editor adds for the model names "the making". Read as the brief, it asks for food and process.
    expect(PICTURE_BRIEF).toMatch(/show the making/);
    expect(pickStyle({ brief: `${own}\n\n${PICTURE_BRIEF}`, niche: null, speechShare: 0.9 })).toEqual({ id: "process", why: "your prompt asked for it" });
    // His words alone ask for no style.
    expect(pickStyle({ brief: own, niche: null, speechShare: 0.9 }).why).not.toBe("your prompt asked for it");
  });

  it("and by silent clips diluting the speech: against all the footage it is 28%, against the video it carries it", () => {
    expect(speechShare(footage)).toBeCloseTo(0.284, 2);
    expect(speechShare(footage)).toBeLessThan(TALKING_SHARE);
    expect(talkShare(footage, askedSeconds(own))).toBe(1);
    expect(pickStyle({ brief: own, niche: null, speechShare: talkShare(footage, askedSeconds(own)) })).toEqual({ id: "talking", why: "someone is talking in most of the footage" });
  });

  it("still calls a making video with one spoken line a making video", () => {
    const making = [{ durationSec: 6, words: words(4) }, ...Array.from({ length: 6 }, () => ({ durationSec: 10, words: [] }))];
    expect(talkShare(making, null)).toBeCloseTo(0.2, 2);
    expect(pickStyle({ brief: "", niche: "pizza restaurant", speechShare: talkShare(making, null) }).id).toBe("process");
  });

  it("measures one talking clip on its own as before", () => {
    const one = [{ durationSec: 10, words: words(6) }];
    expect(talkShare(one, null)).toBeCloseTo(speechShare(one), 5);
    expect(talkShare([], null)).toBe(0);
  });

  it("reads the length the person asked for", () => {
    expect(askedSeconds(own)).toBe(14);
    expect(askedSeconds("a 15 to 20 second reel")).toBe(20);
    expect(askedSeconds("make it 30s")).toBe(30);
    expect(askedSeconds("day 1 of 30")).toBeNull();
    expect(askedSeconds(null)).toBeNull();
  });
});
