import { describe, expect, it } from "vitest";
import { asHookPair } from "@/lib/textPresets";
import { EDIT_STYLES, askedSeconds, pickStyle, speechShare, styleDisagreement, styleForFootage, styleNote, styleOf, talkShare, textForStyle, usableSpeechSec, TALKING_SHARE } from "./profiles";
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
    expect(pickStyle({ brief: "show the double crust being made", niche: "gym", speechShare: 0.8 })).toEqual({ id: "process", why: "your prompt asked for it", basis: "asked" });
  });
  it("then whether the footage is mostly someone talking", () => {
    expect(pickStyle({ brief: "", niche: "pizza restaurant", speechShare: TALKING_SHARE }).id).toBe("talking");
    // The footage decides before the kind of business: a tech account's talking video is a talking video.
    expect(pickStyle({ brief: null, niche: "social media app", speechShare: 0.7 })).toMatchObject({ id: "talking", basis: "footage" });
  });
  it("then the account's niche, then food and process", () => {
    expect(pickStyle({ niche: "CrossFit gym in Austin", speechShare: 0.1 }).id).toBe("energetic");
    expect(pickStyle({ niche: "luxury real estate", speechShare: 0 }).id).toBe("calm");
    expect(pickStyle({ niche: "barbershop", speechShare: 0 }).id).toBe("process");
    // Neither is a reading of the footage, and each says so.
    expect(pickStyle({ niche: "barbershop", speechShare: 0 })).toMatchObject({ basis: "niche", why: "of the kind of business this is; the footage itself did not decide it" });
    expect(pickStyle({ niche: null, speechShare: 0 })).toMatchObject({ id: "process", basis: "default" });
    expect(pickStyle({ niche: null, speechShare: 0 }).why).not.toMatch(/footage of something being made/);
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
    expect(pickStyle({ brief: `${own}\n\n${PICTURE_BRIEF}`, niche: null, speechShare: 0.9 })).toMatchObject({ id: "process", why: "your prompt asked for it" });
    // His words alone ask for no style.
    expect(pickStyle({ brief: own, niche: null, speechShare: 0.9 }).why).not.toBe("your prompt asked for it");
  });

  it("and by silent clips diluting the speech: against all the footage it is 28%, against the video it carries it", () => {
    expect(speechShare(footage)).toBeCloseTo(0.284, 2);
    expect(speechShare(footage)).toBeLessThan(TALKING_SHARE);
    expect(talkShare(footage, askedSeconds(own))).toBe(1);
    expect(pickStyle({ brief: own, niche: null, speechShare: talkShare(footage, askedSeconds(own)) })).toEqual({ id: "talking", why: "someone is talking in most of the footage", basis: "footage" });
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

// ---------------------------------------------------------------------------------------------------------------
// Regression cover Noah asked for on 2026-11-29: the system never silently substitutes an unrelated editing style.
// Each case goes through styleForFootage, the one way the server picks a style.
// ---------------------------------------------------------------------------------------------------------------
describe("the editing style is not silently substituted", () => {
  /** A line of speech as words, about 2.7 words a second, each sentence closed with a full stop. */
  const say = (line: string, from: number): TranscriptWord[] => {
    const parts = line.split(" ");
    return parts.map((text, i) => w(text, from + i * 0.37, from + i * 0.37 + 0.3));
  };
  const clip = (id: string, position: number, durationSec: number, words: TranscriptWord[] | null) => ({ id, position, durationSec, words });
  const DAY1 = "Day 1 of 30 of trying to scale my app to thirty thousand in monthly revenue starting from scratch.";
  const ASK = "Is it possible for a sixteen year old from high school to build grow and scale an app that far?";
  const silent = (id: string, position: number, sec: number) => clip(id, position, sec, []);

  it("1. talking-head footage with silent B-roll is a talking video", () => {
    const clips = [clip("talk", 0, 14, [...say(ASK, 0.5), ...say("Well we are about to find out together.", 8)]), silent("b1", 1, 17), silent("b2", 2, 22.6)];
    expect(styleForFootage({ asked: "Make a 14 second video from the three clips", niche: null, clips })).toMatchObject({ id: "talking", basis: "footage" });
  });

  it("2. alternative takes of one line count once: retakes never make footage look more spoken than it is", () => {
    // The same 6.5 second line three times in one clip, then 60 seconds of silent making footage.
    const takes = clip("takes", 0, 24, [...say(DAY1, 0.5), ...say(DAY1, 8), ...say(DAY1, 15.5)]);
    const once = clip("once", 0, 24, say(DAY1, 15.5));
    expect(usableSpeechSec([takes])).toBeLessThan(usableSpeechSec([once]) * 1.6);
    const making = [takes, silent("m1", 1, 20), silent("m2", 2, 20), silent("m3", 3, 20)];
    // One 6.5 second line cannot carry a 30 second video: it stays a making video, though 19 seconds were "spoken".
    expect(styleForFootage({ asked: "a 30 second reel", niche: "bakery", clips: making }).id).toBe("process");
  });

  it("3. food preparation footage with a brief spoken line stays a making video", () => {
    const clips = [clip("hello", 0, 6, say("Fresh out of the oven today.", 1)), silent("p1", 1, 12), silent("p2", 2, 10), silent("p3", 3, 14)];
    expect(styleForFootage({ asked: null, niche: "pizza restaurant", clips }).id).toBe("process");
  });

  it("4. a restaurant founder's interview is a talking video, not a food video", () => {
    const interview = clip("founder", 0, 40, [...say("We opened this place eleven years ago with one oven and my mother's recipes.", 0.5), ...say("People drive an hour for the square pie and I still make the dough myself every morning.", 7), ...say("If you come in on a Tuesday you will probably see me behind the counter.", 15), ...say("That is the whole secret of this restaurant honestly.", 22)]);
    expect(styleForFootage({ asked: null, niche: "pizza restaurant", clips: [interview] })).toMatchObject({ id: "talking", basis: "footage" });
  });

  it("5. a software product demonstration is a demo when the person asks for one, never because the account is a tech company", () => {
    const narrated = clip("screen", 0, 30, [...say("Here is the dashboard and this button builds your whole week of posts.", 0.5), ...say("Pick a day and SOCIA writes the idea the hook and the caption for it.", 8), ...say("Then you press schedule and you are done for the week.", 16)]);
    expect(styleForFootage({ asked: "a quick walkthrough of the planner", niche: "software app", clips: [narrated] })).toMatchObject({ id: "demo", basis: "asked" });
    expect(styleForFootage({ asked: "make a reel from this", niche: "software app", clips: [narrated] })).toMatchObject({ id: "talking", basis: "footage" });
  });

  it("6. the person's own creative direction beats whatever would be inferred", () => {
    const talk = clip("talk", 0, 20, [...say(ASK, 0.5), ...say(DAY1, 9)]);
    expect(styleForFootage({ asked: "keep it calm and luxurious", niche: "gym", clips: [talk] })).toMatchObject({ id: "calm", basis: "asked" });
  });

  it("7. SOCIA's own guidance is never an input: only the person's words are read as a request", () => {
    const talk = clip("talk", 0, 20, [...say(ASK, 0.5), ...say(DAY1, 9)]);
    const own = "Make a 14 second video. Open on the question.";
    // What used to be joined on: the guide (it names "the making") and the account's style lines (they can name any style).
    const internal = `${PICTURE_BRIEF} Follow this account's style: fast-paced montage, calm luxury looks, behind the scenes of the process.`;
    expect(styleForFootage({ asked: own, niche: null, clips: [talk] })).toMatchObject({ id: "talking", basis: "footage" });
    // The same words read as a request would have chosen something else, which is why they are not passed.
    expect(pickStyle({ brief: `${own}\n\n${internal}`, niche: null, speechShare: 1 }).basis).toBe("asked");
    expect(pickStyle({ brief: `${own}\n\n${internal}`, niche: null, speechShare: 1 }).id).not.toBe("talking");
  });

  it("8. the kind of business never outranks the footage, and when it is all there is, it says it is a guess", () => {
    const interview = clip("talk", 0, 20, [...say(ASK, 0.5), ...say(DAY1, 9)]);
    for (const niche of ["pizza restaurant", "luxury real estate", "CrossFit gym", "software app"]) expect(styleForFootage({ asked: null, niche, clips: [interview] }).id).toBe("talking");
    const quiet = [silent("a", 0, 12), silent("b", 1, 9)];
    const guess = styleForFootage({ asked: null, niche: "software app", clips: quiet });
    expect(guess).toMatchObject({ id: "demo", basis: "niche" });
    expect(styleNote(guess)).toMatch(/because of the kind of business this is; the footage itself did not decide it/);
  });

  it("9. footage whose speech has not been read is unknown, not silent, and the cut's notes say so", () => {
    const clips = [clip("unread", 0, 20, null), silent("b", 1, 10)];
    const pick = styleForFootage({ asked: null, niche: null, clips });
    expect(pick).toMatchObject({ basis: "default", unread: 1 });
    expect(styleNote(pick)).toMatch(/The speech in 1 clip had not been read when this was chosen\./);
    // An explicit request needs no caveat.
    expect(styleForFootage({ asked: "a calm aesthetic video", niche: null, clips }).unread).toBeUndefined();
  });

  it("10. when the style choice and SOCIA's read of the footage disagree, the cut says so", () => {
    const guess = { id: "demo" as const, why: "of the kind of business this is; the footage itself did not decide it", basis: "niche" as const };
    expect(styleDisagreement(guess, "talking_head_reel")).toBe("SOCIA's read of the footage and its editing style disagree: the footage looks like talking to camera, and it was edited as product demo or how-to because of the kind of business this is; the footage itself did not decide it. If that is wrong, make it again in another style.");
    // Agreement, a genre with no style of its own, or the person's own request: nothing to say.
    expect(styleDisagreement({ id: "talking", why: "x", basis: "footage" }, "talking_head_reel")).toBeNull();
    expect(styleDisagreement(guess, "one_take_skit")).toBeNull();
    expect(styleDisagreement({ id: "process", why: "your prompt asked for it", basis: "asked" }, "talking_head_reel")).toBeNull();
    expect(styleDisagreement(guess, null)).toBeNull();
  });
});
