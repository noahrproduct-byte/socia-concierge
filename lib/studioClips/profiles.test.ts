import { describe, expect, it } from "vitest";
import { asHookPair } from "@/lib/textPresets";
import { EDIT_STYLES, GENRE_STYLE, askedSeconds, pickStyle, speechShare, styleDisagreement, styleForFootage, styleNote, styleOf, textForStyle, usableSpeechSec, TALKING_SHARE } from "./profiles";
import { HOUSE_GENRE_IDS } from "./houseStyle";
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
    expect(pickStyle({ niche: "barbershop", speechShare: 0 })).toMatchObject({ basis: "niche", why: "of the kind of business this is (the footage did not decide it)" });
    expect(pickStyle({ niche: null, speechShare: 0 })).toMatchObject({ id: "process", basis: "default" });
    expect(pickStyle({ niche: null, speechShare: 0 }).why).not.toMatch(/footage of something being made/);
  });
  it("measures how much of the footage is talk from the word timings", () => {
    expect(speechShare([{ durationSec: 10, words: [w("hi", 0, 2), w("there", 2, 4)] }, { durationSec: 10, words: null }])).toBeCloseTo(0.2);
    expect(speechShare([])).toBe(0);
  });
  it("explains itself in the cut's notes, without em dashes", () => {
    const note = styleNote({ id: "talking", why: "the speech in your clips can carry the video" });
    expect(note).toMatch(/^SOCIA edited this as talking to camera because the speech in your clips can carry the video\. That style goes for: the words carry it/);
    expect(note).not.toMatch(/—/);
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
  it("leaves a one-line opening title as written: no Hook Pair split by default (2026-11-29)", () => {
    // Until 2026-11-29 "fresh out of the oven" became "fresh out of the / oven" in a big italic serif on every new cut.
    const plain = [{ id: "t1", at: 0, end: 2.5, text: "fresh out of the oven", role: "opening" as const, presetId: "hook_title" as const }];
    expect(textForStyle({ editStyle: "process", text: plain, style: { textBox: "none" } }).text).toEqual(plain);
    expect(textForStyle({ editStyle: "process", text: plain, style: { textBox: "outline" } }).text).toEqual(plain);
    // The Hook Pair is still there for a person or a theme to pick.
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
  const spoken = (sec: number) => Array.from({ length: Math.round(sec / 0.4) }, (_, i) => w(`word${i}`, 1 + i * 0.4, 1 + i * 0.4 + 0.4));
  const footage = [{ id: "talk", position: 0, durationSec: 26.7, words: spoken(18.8) }, { id: "side", position: 1, durationSec: 17, words: [] }, { id: "close", position: 2, durationSec: 22.6, words: null }];

  it("was caused by SOCIA's own guide being read as the person's words", () => {
    // The guide the one-screen editor adds for the model names "the making". Read as the brief, it asks for food and process.
    expect(PICTURE_BRIEF).toMatch(/show the making/);
    expect(pickStyle({ brief: `${own}\n\n${PICTURE_BRIEF}`, niche: null, speechShare: 0.9 })).toMatchObject({ id: "process", why: "your prompt asked for it" });
    // His words alone ask for no style.
    expect(pickStyle({ brief: own, niche: null, speechShare: 0.9 }).basis).toBe("footage");
  });

  it("and by silent clips diluting the speech: 28% of the footage, but enough to carry a 14 second video", () => {
    expect(speechShare(footage)).toBeCloseTo(0.284, 2);
    expect(speechShare(footage)).toBeLessThan(TALKING_SHARE);
    expect(styleForFootage({ typed: own, videoSec: askedSeconds(own), niche: null, clips: footage })).toEqual({ id: "talking", why: "the speech in your clips can carry the video", basis: "footage" });
  });

  it("says why in words that are true of the measure: not 'most of the footage'", () => {
    const note = styleNote(styleForFootage({ typed: own, videoSec: 14, niche: null, clips: footage }));
    expect(note).toMatch(/^SOCIA edited this as talking to camera because the speech in your clips can carry the video\. That style goes for: the words carry it/);
    expect(note).not.toMatch(/most of the footage/);
    // His silent clips have no transcript and never will: they are not "unread".
    expect(note).not.toMatch(/had not been transcribed/);
  });

  it("reads a length, and only a length", () => {
    expect(askedSeconds(own)).toBe(14);
    expect(askedSeconds("a 15 to 20 second reel")).toBe(20);
    expect(askedSeconds("make it 30s")).toBe(30);
    expect(askedSeconds("a 1 minute video")).toBe(60);
    expect(askedSeconds("day 1 of 30")).toBeNull();
    expect(askedSeconds("show the logo at 5 seconds")).toBeNull();
    expect(askedSeconds("open on the first 3 seconds, then a 20 second video")).toBe(20);
    expect(askedSeconds(null)).toBeNull();
    // Plain and capped lengths are read; a rule about pauses or shots is not a length.
    expect(askedSeconds("30 seconds")).toBe(30);
    expect(askedSeconds("15-20 seconds")).toBe(20);
    expect(askedSeconds("keep it under 30 seconds")).toBe(30);
    expect(askedSeconds("a 1.5 minute video")).toBe(90);
    expect(askedSeconds("1 min 30 sec")).toBe(90);
    expect(askedSeconds("30 seconds in total")).toBe(30);
    expect(askedSeconds("10s intro then 30s total")).toBe(30);
    expect(askedSeconds("Cut every pause longer than 0.1 seconds.")).toBeNull();
    expect(askedSeconds("no shot longer than 3 seconds")).toBeNull();
    expect(askedSeconds("hold 3 seconds on the logo")).toBeNull();
    expect(askedSeconds("0:30")).toBeNull();
    expect(askedSeconds("vertical 9:16")).toBeNull();
    expect(askedSeconds("Make a reel.\n\nCut every pause longer than 0.1 seconds.\n\nMake it about 15 seconds long.")).toBe(15);
    // It reads words, not meaning: the length of a part is taken for the video's. The next test is why that is safe.
    expect(askedSeconds("a 7 second clip of the pour")).toBe(7);
    expect(askedSeconds("the video is 2 min long but I want 30 seconds")).toBe(120);
  });

  it("a length read from words can only make the style choice more cautious, never less", () => {
    // 60 seconds of footage with 4 seconds of speech: not a talking video, whatever the prompt says about seconds.
    const quiet = [{ id: "a", position: 0, durationSec: 30, words: [w("welcome", 0, 2), w("in", 2, 4)] }, { id: "b", position: 1, durationSec: 30, words: null }];
    const usual = styleForFootage({ typed: "make a reel", videoSec: null, niche: null, clips: quiet });
    expect(usual.id).not.toBe("talking");
    for (const prompt of [
      "show about 5 seconds of the sunset", "about 6 seconds per clip", "each clip about 5 seconds", "start with a 5 second clip of the sign", "a 7 second clip of the pour",
      "use the 6 second clip", "a quick 6 second cut of the logo", "the 10s video at the end", "make the intro 5 seconds long", "keep the first clip about 10 seconds long",
      "show each dish for about 5 seconds", "about 10 seconds in, add the logo", "around 12s mark show the product", "max 8 seconds per shot", "keep it under 10 seconds per shot",
      "make it 5 seconds slower", "I want 10 seconds of the sunset", "show the logo for 10 seconds", "5 second clips",
      "A voiceover of about 20 words is read over this video, which takes about 9 seconds aloud: make the video at least 9 seconds long so every line is heard.",
    ]) expect(styleForFootage({ typed: prompt, videoSec: askedSeconds(prompt), niche: null, clips: quiet }).id, prompt).not.toBe("talking");
    // For any length at all, the speech share is no higher than against the usual length, and no lower than against all the footage.
    const talky = [{ id: "a", position: 0, durationSec: 30, words: [w("a", 0, 5), w("b", 5, 10)] }, { id: "b", position: 1, durationSec: 30, words: null }];
    expect(styleForFootage({ typed: null, videoSec: null, niche: null, clips: talky }).id).toBe("talking");
    for (const sec of [1, 5, 9, 19, 20]) expect(styleForFootage({ typed: null, videoSec: sec, niche: null, clips: talky }).id, String(sec)).toBe("talking");
    // A real longer length is honoured: 10 seconds of speech cannot carry a 60 second video.
    expect(styleForFootage({ typed: null, videoSec: 60, niche: null, clips: talky }).id).not.toBe("talking");
    expect(styleForFootage({ typed: null, videoSec: 600, niche: null, clips: talky }).id).toBe(styleForFootage({ typed: null, videoSec: 60, niche: null, clips: talky }).id);
  });

  it("reads a length for the ten cases below", () => {
    expect(askedSeconds(own)).toBe(14);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Regression cover Noah asked for on 2026-11-29: the system never silently substitutes an unrelated editing style.
// Each case goes through styleForFootage, the one way the server picks a style. What the screens send, and what
// the model is told, are covered in briefRequest.test.ts and briefParts.test.ts.
// ---------------------------------------------------------------------------------------------------------------
describe("the editing style is not silently substituted", () => {
  /** A line of speech as words, about 2.7 words a second. */
  const say = (line: string, from: number): TranscriptWord[] => line.split(" ").map((text, i) => w(text, from + i * 0.37, from + i * 0.37 + 0.3));
  const clip = (id: string, position: number, durationSec: number, words: TranscriptWord[] | null, unread = false) => ({ id, position, durationSec, words, unread });
  const DAY1 = "Day 1 of 30 of trying to scale my app to thirty thousand in monthly revenue starting from scratch.";
  const ASK = "Is it possible for a sixteen year old from high school to build grow and scale an app that far?";
  const silent = (id: string, position: number, sec: number) => clip(id, position, sec, []);

  it("1. talking-head footage with silent B-roll is a talking video", () => {
    const clips = [clip("talk", 0, 14, [...say(ASK, 0.5), ...say("Well we are about to find out together.", 8)]), silent("b1", 1, 17), clip("b2", 2, 22.6, null)];
    expect(styleForFootage({ typed: "Make a 14 second video from the three clips", videoSec: 14, niche: null, clips })).toMatchObject({ id: "talking", basis: "footage" });
  });

  it("2. alternative takes of one line count once: retakes never make footage look more spoken than it is", () => {
    // The same 6.5 second line three times in one clip, then 60 seconds of silent making footage.
    const takes = clip("takes", 0, 24, [...say(DAY1, 0.5), ...say(DAY1, 8), ...say(DAY1, 15.5)]);
    const once = clip("once", 0, 24, say(DAY1, 15.5));
    expect(usableSpeechSec([takes])).toBeCloseTo(usableSpeechSec([once]), 1);
    const making = [takes, silent("m1", 1, 20), silent("m2", 2, 20), silent("m3", 3, 20)];
    // One 6.5 second line cannot carry a 30 second video: it stays a making video, though 19 seconds were "spoken".
    expect(styleForFootage({ typed: "a 30 second reel", videoSec: 30, niche: "bakery", clips: making }).id).toBe("process");
  });

  it("3. food preparation footage with a brief spoken line stays a making video", () => {
    const clips = [clip("hello", 0, 6, say("Fresh out of the oven today.", 1)), silent("p1", 1, 12), silent("p2", 2, 10), silent("p3", 3, 14)];
    expect(styleForFootage({ typed: null, niche: "pizza restaurant", clips }).id).toBe("process");
  });

  it("4. a restaurant founder's interview is a talking video, not a food video", () => {
    const interview = clip("founder", 0, 40, [...say("We opened this place eleven years ago with one oven and my mother's recipes.", 0.5), ...say("People drive an hour for the square pie and I still make the dough myself every morning.", 7), ...say("If you come in on a Tuesday you will probably see me behind the counter.", 15), ...say("That is the whole secret of this restaurant honestly.", 22)]);
    expect(styleForFootage({ typed: null, niche: "pizza restaurant", clips: [interview] })).toMatchObject({ id: "talking", basis: "footage" });
  });

  it("5. a software product demonstration is a demo when the person asks for one, never because the account is a tech company", () => {
    const narrated = clip("screen", 0, 30, [...say("Here is the dashboard and this button builds your whole week of posts.", 0.5), ...say("Pick a day and SOCIA writes the idea the hook and the caption for it.", 8), ...say("Then you press schedule and you are done for the week.", 16)]);
    expect(styleForFootage({ typed: "a quick walkthrough of the planner", niche: "software app", clips: [narrated] })).toMatchObject({ id: "demo", basis: "asked" });
    // Known limit, kept visible here rather than hidden: with no request, narrated footage is edited as speech-led
    // ("talking to camera"). This step measures speech; it cannot tell a screen recording from a face. Telling them
    // apart needs SOCIA's read of the clips, which is the roadmap's phase 6 (docs/editor/CREATIVE_DECISIONS.md).
    expect(styleForFootage({ typed: "make a reel from this", niche: "software app", clips: [narrated] })).toMatchObject({ id: "talking", basis: "footage" });
  });

  it("6. the person's own creative direction beats whatever would be inferred", () => {
    const talk = clip("talk", 0, 20, [...say(ASK, 0.5), ...say(DAY1, 9)]);
    expect(styleForFootage({ typed: "keep it calm and luxurious", niche: "gym", clips: [talk] })).toMatchObject({ id: "calm", basis: "asked" });
  });

  it("7. SOCIA's own guidance is never an input: only what the person typed can name a style", () => {
    const talk = clip("talk", 0, 20, [...say(ASK, 0.5), ...say(DAY1, 9)]);
    const own = "Make a 14 second video. Open on the question.";
    // What used to be joined on: the guide (it names "the making") and the account's style lines (they can name any style).
    const internal = `${PICTURE_BRIEF} The style SOCIA read from this account's videos: fast-paced montage, calm luxury looks, behind the scenes of the process.`;
    expect(styleForFootage({ typed: own, videoSec: 14, niche: null, clips: [talk] })).toMatchObject({ id: "talking", basis: "footage" });
    // The same words read as a request would have chosen something else, which is why they are not passed.
    expect(pickStyle({ brief: `${own}\n\n${internal}`, niche: null, speechShare: 1 }).basis).toBe("asked");
    expect(pickStyle({ brief: `${own}\n\n${internal}`, niche: null, speechShare: 1 }).id).not.toBe("talking");
  });

  it("8. the kind of business never outranks the footage, and when it is all there is, it says it is a guess", () => {
    const interview = clip("talk", 0, 20, [...say(ASK, 0.5), ...say(DAY1, 9)]);
    for (const niche of ["pizza restaurant", "luxury real estate", "CrossFit gym", "software app"]) expect(styleForFootage({ typed: null, niche, clips: [interview] }).id).toBe("talking");
    const quiet = [silent("a", 0, 12), silent("b", 1, 9)];
    const guess = styleForFootage({ typed: null, niche: "software app", clips: quiet });
    expect(guess).toMatchObject({ id: "demo", basis: "niche" });
    expect(styleNote(guess)).toMatch(/because of the kind of business this is \(the footage did not decide it\)\. That style goes for: /);
  });

  it("9. footage whose sound has not been transcribed is unknown, not silent; a clip with no sound is simply silent", () => {
    const pending = [clip("pending", 0, 20, null, true), silent("b", 1, 10)];
    const pick = styleForFootage({ typed: null, niche: null, clips: pending });
    expect(pick).toMatchObject({ basis: "default", unread: 1 });
    expect(styleNote(pick)).toMatch(/The sound of 1 clip had not been transcribed when this was chosen\./);
    // A clip that has no sound is never transcribed (its transcript stays empty for good): it is not "unread".
    const noSound = [clip("mute", 0, 20, null, false), silent("b", 1, 10)];
    expect(styleForFootage({ typed: null, niche: null, clips: noSound }).unread).toBeUndefined();
    expect(styleNote(styleForFootage({ typed: null, niche: null, clips: noSound }))).not.toMatch(/transcribed/);
    // An explicit request needs no caveat.
    expect(styleForFootage({ typed: "a calm aesthetic video", niche: null, clips: pending }).unread).toBeUndefined();
  });

  it("10. when the style choice and SOCIA's read of the footage disagree, the cut says so, unless the style was the person's own choice", () => {
    const guess = { id: "demo" as const, why: "of the kind of business this is (the footage did not decide it)", basis: "niche" as const };
    expect(styleDisagreement(guess, "talking_head_reel")).toBe("SOCIA's read of the footage and its editing style disagree: the footage looks like talking to camera, and it was edited as product demo or how-to because of the kind of business this is (the footage did not decide it). If that is wrong, make it again in another style.");
    // Agreement, a genre with no style of its own, an unknown genre: nothing to say.
    expect(styleDisagreement({ id: "talking", why: "x", basis: "footage" }, "talking_head_reel")).toBeNull();
    expect(styleDisagreement(guess, "one_take_skit")).toBeNull();
    expect(styleDisagreement(guess, "constructor")).toBeNull();
    expect(styleDisagreement(guess, null)).toBeNull();
    // The person's own request, and a style they picked when making it again ("you chose it"): never argued with.
    expect(styleDisagreement({ id: "process", why: "your prompt asked for it", basis: "asked" }, "talking_head_reel")).toBeNull();
    expect(styleDisagreement({ id: "energetic", why: "you chose it", basis: "asked" }, "talking_head_reel")).toBeNull();
    // Every genre it speaks for is a real genre.
    for (const g of Object.keys(GENRE_STYLE)) expect(HOUSE_GENRE_IDS).toContain(g);
  });
});
