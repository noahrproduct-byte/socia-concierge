import { describe, expect, it } from "vitest";
import { directionIsTheirs, panelBrief, quickEditBrief, sociaText, typedBefore } from "./briefRequest";
import { askedOf } from "./briefParts";
import { briefIntent, wholeAsk } from "./briefIntent";
import { DEFAULT_CREATIVE, recommend } from "./creative";
import { templateById } from "./styleTemplates";
import { DEFAULT_DIRECTION, directionText } from "./editDirection";
import { decideJoins } from "./joins";
import { pickStyle } from "./profiles";
import { PICTURE_BRIEF } from "./quickEdit";
import { paceAsked } from "./speech";

// The review of PR #441 found the same fault on the other screen and in the settings SOCIA only recommends: each case
// below is one of its findings, pinned on what the screens actually send.
describe("what the one-screen editor sends", () => {
  const typed = "Make a reel from my clips. Open on the question.";

  it("sends the typed words alone as the person's, and SOCIA's guide as SOCIA's", () => {
    const p = quickEditBrief({ typed, creative: DEFAULT_CREATIVE, mine: {}, guide: PICTURE_BRIEF });
    expect(p).toEqual({ prompt: typed, expanded: null, chosen: null, guide: PICTURE_BRIEF });
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 1 })).toMatchObject({ id: "talking", basis: "footage" });
  });

  it("a setting SOCIA only recommended is SOCIA's: a calm pace read from a slow reference is not the person asking for calm", () => {
    const recommended = { ...DEFAULT_CREATIVE, pace: "calm" as const, durationSec: 15 };
    const p = quickEditBrief({ typed, creative: recommended, mine: {}, guide: PICTURE_BRIEF });
    expect(p.chosen).toBeNull();
    expect(p.guide).toContain("Settings SOCIA suggests for this footage: Make it about 15 seconds long. Calm pace");
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 1 }).id).toBe("talking");
    // Read as their words, as it used to be, it chose the style.
    expect(pickStyle({ brief: `${typed}\n\nCalm pace: let shots breathe, cut on full sentences.`, niche: null, speechShare: 1 })).toMatchObject({ id: "calm", basis: "asked" });
  });

  it("a setting the person set themselves is theirs, and stays in force", () => {
    const p = quickEditBrief({ typed, creative: { ...DEFAULT_CREATIVE, pace: "calm", durationSec: 30 }, mine: { durationSec: 30 }, guide: PICTURE_BRIEF });
    expect(p.chosen).toBe("Make it about 30 seconds long.");
    expect(p.guide).toContain("Settings SOCIA suggests for this footage: Calm pace");
    expect(askedOf(p)).toBe(`${typed}\n\nMake it about 30 seconds long.`);
  });

  it("text the prompt helper wrote is SOCIA's version; what the person typed before it is theirs", () => {
    const helped = "Open on the most finished shot, then show the making of the dough in order, slow and calm.";
    const p = quickEditBrief({ typed: helped, helper: { before: "pizza video" }, creative: DEFAULT_CREATIVE, mine: {}, guide: PICTURE_BRIEF });
    expect(p.prompt).toBe("pizza video");
    expect(p.expanded).toBe(helped);
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 1 }).basis).toBe("footage");
    // Nothing typed before the helper wrote it: the person has no words of their own.
    expect(quickEditBrief({ typed: helped, helper: { before: " " }, creative: DEFAULT_CREATIVE, mine: {}, guide: PICTURE_BRIEF }).prompt).toBeNull();
  });

  it("a finishing-only request is read from the person's words (a change: SOCIA's guide used to hide it)", () => {
    const p = quickEditBrief({ typed: "add captions", creative: DEFAULT_CREATIVE, mine: {}, guide: PICTURE_BRIEF });
    expect(briefIntent(p.prompt).keepWhole).toBe(true);
    expect(briefIntent(`add captions\n\n${PICTURE_BRIEF}`).keepWhole).toBe(false);
  });
});

describe("what the prompt panel (Build from clips) sends", () => {
  const typed = "Make a reel from my clips";
  const direction = directionText(DEFAULT_DIRECTION);

  it("the direction nobody touched is SOCIA's: its \"slow push-in\" no longer makes every cut calm", () => {
    expect(direction).toMatch(/slow push-in/);
    const p = panelBrief({ typed, directionText: direction, directionTheirs: false });
    expect(p).toEqual({ prompt: typed, expanded: null, chosen: null, guide: direction });
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 0.9 })).toMatchObject({ id: "talking", basis: "footage" });
    // As it was sent before: the default direction joined to the prompt chose "calm because your prompt asked for it".
    expect(pickStyle({ brief: `${typed}\n\n${direction}`, niche: null, speechShare: 0.9 })).toMatchObject({ id: "calm", why: "your prompt asked for it" });
  });

  it("the default direction's \"hard cuts\" is not the person asking for hard cuts", () => {
    const untouched = panelBrief({ typed, directionText: direction, directionTheirs: false });
    const touched = panelBrief({ typed, directionText: direction, directionTheirs: true });
    const segs = [{ id: "a", clipId: "c1", in: 0, out: 3, role: "opener" as const, note: "" }, { id: "b", clipId: "c2", in: 0, out: 3, role: "body" as const, note: "" }];
    const clips = [{ id: "c1", position: 0, durationSec: 5, card: null, facts: null, words: [] }, { id: "c2", position: 1, durationSec: 5, card: null, facts: null, words: [] }];
    expect(decideJoins(segs, clips as never, askedOf(untouched), "dissolve").joins.some((j) => j.why === "asked")).toBe(false);
    expect(decideJoins(segs, clips as never, askedOf(touched), "dissolve").joins.some((j) => j.why === "asked")).toBe(true);
  });

  it("a direction the person changed, and the pause setting they ticked, are theirs and stay in force", () => {
    const p = panelBrief({ typed, directionText: direction, directionTheirs: true, cutPausesLine: "Cut every pause longer than 0.1 seconds." });
    expect(p.guide).toBeNull();
    expect(p.chosen).toBe(`Cut every pause longer than 0.1 seconds.\n\n${direction}`);
    expect(paceAsked(askedOf(p), "natural")).toBe("jump");
    // A style word in the direction still does not name the editing style: only typed words do.
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 0.9 }).id).toBe("talking");
  });

  it("the improver's text is SOCIA's version; the words the person typed are theirs", () => {
    const p = panelBrief({ typed: "A 20 second video showing the making of the crust, slow and close.", improved: { before: "crust video" }, directionText: direction, directionTheirs: false });
    expect(p.prompt).toBe("crust video");
    expect(p.expanded).toBe("A 20 second video showing the making of the crust, slow and close.");
  });
});

// The second review of PR #441: the parts were kept apart, but the screens still decided wrongly whose a text or a
// direction was, and a finishing-only request dropped what the person had chosen. Each case is one of its findings.
describe("whose the text in the prompt box is", () => {
  const helperText = "A calm 20 second video: open on the finished pizza, then the making of the dough.";

  it("the helper's text, unchanged, is SOCIA's; what the person typed before it is theirs", () => {
    expect(sociaText({ box: helperText, helped: { before: "pizza video", after: helperText } })).toEqual({ before: "pizza video" });
    expect(sociaText({ box: "my own words" })).toBeNull();
    expect(sociaText({ box: "  " })).toBeNull();
  });

  it("asking the helper again over its own text does not turn that text into the person's words", () => {
    const first = { before: "pizza video", after: helperText };
    // The second run starts from the box, which still holds SOCIA's first text.
    expect(typedBefore({ box: helperText, helped: first })).toBe("pizza video");
    const second = { before: typedBefore({ box: helperText, helped: first }), after: "A slower, calmer cut of the same pizza." };
    const p = quickEditBrief({ typed: second.after, helper: sociaText({ box: second.after, helped: second }), creative: DEFAULT_CREATIVE, mine: {}, guide: PICTURE_BRIEF });
    expect(p.prompt).toBe("pizza video");
    expect(p.expanded).toBe(second.after);
    // The style word SOCIA wrote ("calm") names no style: the person never typed it.
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 0.9 }).id).toBe("talking");
  });

  it("once the person changes SOCIA's text, it is theirs", () => {
    expect(sociaText({ box: `${helperText} Make it fast.`, helped: { before: "pizza video", after: helperText } })).toBeNull();
    expect(typedBefore({ box: "new words", helped: { before: "pizza video", after: helperText } })).toBe("new words");
  });

  it("a brief handed over from another screen is SOCIA's, and the person typed nothing", () => {
    const handed = "Behind the scenes of the Friday dough: slow, calm, close on the hands.";
    expect(sociaText({ box: handed, handed })).toEqual({ before: "" });
    const p = panelBrief({ typed: handed, improved: sociaText({ box: handed, handed }), directionText: null, directionTheirs: false });
    expect(p.prompt).toBeNull();
    expect(p.expanded).toBe(handed);
    // Improved from there, what the person typed is still nothing.
    expect(typedBefore({ box: handed, handed })).toBe("");
    // Changed by the person, it is their own text.
    expect(sociaText({ box: `${handed} Use the oven shot first.`, handed })).toBeNull();
  });

  it("the settings SOCIA reads from its own text are not said to come from the person's prompt", () => {
    expect(recommend({ prompt: helperText, promptBy: "socia" }).reasons.join(" ")).toMatch(/^From the prompt SOCIA wrote: a calm pace/);
    expect(recommend({ prompt: "a calm video" }).reasons.join(" ")).toMatch(/^From your prompt: a calm pace/);
  });
});

describe("whose the direction on the prompt panel is", () => {
  const none = { touched: false, template: false, sheet: false, askStyle: false, setFromReference: false };

  it("is SOCIA's when nobody chose it: the one the panel starts with, and one set from a reference", () => {
    expect(directionIsTheirs(none)).toBe(false);
    expect(directionIsTheirs({ ...none, template: true, setFromReference: true })).toBe(false);
  });

  it("is the person's when they picked a ready-made style, approved a sheet, chose a style in Ask SOCIA, or changed a setting", () => {
    expect(directionIsTheirs({ ...none, template: true })).toBe(true);
    expect(directionIsTheirs({ ...none, sheet: true })).toBe(true);
    expect(directionIsTheirs({ ...none, askStyle: true })).toBe(true);
    expect(directionIsTheirs({ ...none, touched: true, setFromReference: true })).toBe(true);
  });

  it("a ready-made style's hard cuts count as asked for again, as they did before the parts were split", () => {
    const simple = templateById("simple")!;
    const text = directionText({ ...DEFAULT_DIRECTION, ...simple.direction } as typeof DEFAULT_DIRECTION);
    const theirs = panelBrief({ typed: "Make a reel from my clips", directionText: text, directionTheirs: directionIsTheirs({ ...none, template: true }) });
    expect(theirs.guide).toBeNull();
    expect(theirs.chosen).toBe(text);
    expect(askedOf(theirs)).toContain(text);
  });
});

describe("a finishing-only request and what the person chose", () => {
  const pauses = "Cut every pause longer than 0.1 seconds.";

  it("keeps the whole video when nothing they chose needs a cut", () => {
    expect(wholeAsk({ prompt: "add captions" })).toMatchObject({ keepWhole: true, tighten: false });
    expect(wholeAsk({ prompt: "add captions", chosen: "  " }).keepWhole).toBe(true);
  });

  it("is a cut, with their settings followed, when they set a length, a pace or a direction", () => {
    const quick = quickEditBrief({ typed: "add captions", creative: { ...DEFAULT_CREATIVE, durationSec: 15 }, mine: { durationSec: 15 }, guide: PICTURE_BRIEF });
    expect(briefIntent(quick.prompt).keepWhole).toBe(true);
    expect(wholeAsk({ prompt: quick.prompt, chosen: quick.chosen }).keepWhole).toBe(false);
    const panel = panelBrief({ typed: "add captions", directionText: directionText(DEFAULT_DIRECTION), directionTheirs: true, cutPausesLine: pauses });
    expect(wholeAsk({ prompt: panel.prompt, chosen: panel.chosen }).keepWhole).toBe(false);
  });

  it("is a cut when they picked a ready-made style", () => {
    expect(wholeAsk({ prompt: "add captions", pickedStyle: true }).keepWhole).toBe(false);
  });

  it("keeps the whole video with the pauses out when cutting every pause is all they chose", () => {
    const panel = panelBrief({ typed: "add captions", directionText: directionText(DEFAULT_DIRECTION), directionTheirs: false, cutPausesLine: pauses });
    expect(panel.chosen).toBe(pauses);
    expect(wholeAsk({ prompt: panel.prompt, chosen: panel.chosen })).toMatchObject({ keepWhole: true, tighten: true });
    // The whole-video path reads the pace from their words and that choice together.
    expect(paceAsked(askedOf({ prompt: panel.prompt, chosen: panel.chosen }), "natural")).toBe("jump");
    // The approved style sheet's own "cut every pause" is followed too.
    expect(wholeAsk({ prompt: "add captions", sheetCutsPauses: true })).toMatchObject({ keepWhole: true, tighten: true });
  });

  it("a prompt that asks for more than a finish is a cut whatever was chosen", () => {
    expect(wholeAsk({ prompt: "a 20 second highlight with captions", chosen: pauses }).keepWhole).toBe(false);
    expect(wholeAsk({ prompt: "add captions", hasReference: true }).keepWhole).toBe(false);
  });
});
