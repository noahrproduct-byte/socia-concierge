import { describe, expect, it } from "vitest";
import { directionOwners, panelBrief, quickEditBrief, sociaText, typedBefore } from "./briefRequest";
import { askedOf } from "./briefParts";
import { briefIntent, wholeAsk } from "./briefIntent";
import { DEFAULT_CREATIVE, recommend, settingsInForce, styleSettings } from "./creative";
import { templateById } from "./styleTemplates";
import { DEFAULT_DIRECTION, directionText, styleDirection, type DirectionKey, type EditDirection } from "./editDirection";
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

});

describe("what the prompt panel (Build from clips) sends", () => {
  const typed = "Make a reel from my clips";
  const D = DEFAULT_DIRECTION;
  const all = Object.keys(D) as DirectionKey[];
  const direction = directionText(D);

  it("the direction nobody chose is SOCIA's: its \"slow push-in\" no longer makes every cut calm", () => {
    expect(direction).toMatch(/slow push-in/);
    const p = panelBrief({ typed, direction: D, theirs: [] });
    expect(p).toEqual({ prompt: typed, expanded: null, chosen: null, guide: direction });
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 0.9 })).toMatchObject({ id: "talking", basis: "footage" });
    // As it was sent before: the default direction joined to the prompt chose "calm because your prompt asked for it".
    expect(pickStyle({ brief: `${typed}\n\n${direction}`, niche: null, speechShare: 0.9 })).toMatchObject({ id: "calm", why: "your prompt asked for it" });
  });

  it("the default direction's \"hard cuts\" is not the person asking for hard cuts; the same setting chosen by them is", () => {
    const untouched = panelBrief({ typed, direction: D, theirs: [] });
    const chose = panelBrief({ typed, direction: D, theirs: ["transitions"] });
    const segs = [{ id: "a", clipId: "c1", in: 0, out: 3, role: "opener" as const, note: "" }, { id: "b", clipId: "c2", in: 0, out: 3, role: "body" as const, note: "" }];
    const clips = [{ id: "c1", position: 0, durationSec: 5, card: null, facts: null, words: [] }, { id: "c2", position: 1, durationSec: 5, card: null, facts: null, words: [] }];
    expect(decideJoins(segs, clips as never, askedOf(untouched), "dissolve").joins.some((j) => j.why === "asked")).toBe(false);
    expect(decideJoins(segs, clips as never, askedOf(chose), "dissolve").joins.some((j) => j.why === "asked")).toBe(true);
  });

  it("each setting goes with whoever set it: one changed by hand is theirs, the rest stay SOCIA's", () => {
    const p = panelBrief({ typed, direction: { ...D, pace: "fast" }, theirs: ["pace"], cutPausesLine: "Cut every pause longer than 0.1 seconds." });
    expect(p.chosen).toBe("Cut every pause longer than 0.1 seconds.\n\nCreative direction: Fast pace: a cut every one to two seconds, no dead air.");
    // The untouched defaults, the slow push-in among them, are not said to be the person's.
    expect(p.guide).toMatch(/^Creative direction: Captions with the key word bold/);
    expect(p.guide).toMatch(/slow push-in/);
    expect(p.chosen).not.toMatch(/push-in|Hard cuts/);
    expect(paceAsked(askedOf(p), "natural")).toBe("jump");
    // Every setting theirs: nothing is left as guidance.
    expect(panelBrief({ typed, direction: D, theirs: all })).toMatchObject({ chosen: direction, guide: null });
    // A style word in the direction still does not name the editing style: only typed words do.
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 0.9 }).id).toBe("talking");
  });

  it("the improver's text is SOCIA's version; the words the person typed are theirs", () => {
    const p = panelBrief({ typed: "A 20 second video showing the making of the crust, slow and close.", improved: { before: "crust video" }, direction: D, theirs: [] });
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
    const p = panelBrief({ typed: handed, improved: sociaText({ box: handed, handed }), direction: DEFAULT_DIRECTION, theirs: [] });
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

describe("whose each setting of the direction is", () => {
  const D = DEFAULT_DIRECTION;
  const simple = templateById("simple")!;

  it("is SOCIA's when nobody chose it: the values the panel starts with", () => {
    expect(directionOwners({ direction: D, touched: {}, sources: [null, undefined, {}] })).toEqual([]);
  });

  it("is the person's for every setting of a ready-made style they picked", () => {
    const owners = directionOwners({ direction: simple.direction, touched: {}, sources: [simple.direction] });
    expect(owners).toEqual(Object.keys(D));
    const p = panelBrief({ typed: "Make a reel from my clips", direction: simple.direction, theirs: owners });
    expect(p.guide).toBeNull();
    // Its hard cuts count as asked for again, as they did before the parts were split.
    expect(askedOf(p)).toContain("Hard cuts between shots.");
  });

  it("is the person's only for the settings an approved sheet or an Ask SOCIA style really sets", () => {
    const sheet = { pace: "fast", transitions: "punchy" };
    const direction = { ...D, ...sheet } as EditDirection;
    expect(directionOwners({ direction, touched: {}, sources: [null, sheet, {}] })).toEqual(["pace", "transitions"]);
    const ask = styleDirection("talking_head_story");
    expect(Object.keys(ask).length).toBeGreaterThan(0);
    expect(directionOwners({ direction: { ...D, ...ask } as EditDirection, touched: {}, sources: [ask] }).sort()).toEqual(Object.keys(ask).sort());
  });

  it("a setting SOCIA changed from a reference is SOCIA's, and the sheet's other settings stay the person's", () => {
    const sheet = { pace: "calm", transitions: "smooth" };
    // The reference made the pace fast; the sheet's transitions were left alone.
    const direction = { ...D, ...sheet, pace: "fast" } as EditDirection;
    expect(directionOwners({ direction, touched: {}, sources: [sheet] })).toEqual(["transitions"]);
    // Set by hand to that value, it is theirs.
    expect(directionOwners({ direction, touched: { pace: "fast" }, sources: [sheet] })).toEqual(["pace", "transitions"]);
  });

  it("a setting they changed by hand and that was since overwritten is no longer theirs", () => {
    // Pace set to fast by hand; a ready-made style picked; then "My style", whose pace SOCIA read from the account's videos.
    const autoRead = { ...D, pace: "calm" } as EditDirection;
    expect(directionOwners({ direction: autoRead, touched: { pace: "fast" }, sources: [null, null, {}] })).toEqual([]);
    const p = panelBrief({ typed: "Make a reel from my clips", direction: autoRead, theirs: [] });
    expect(p.chosen).toBeNull();
    expect(p.guide).toMatch(/Calm pace/);
  });
});

describe("a style chosen in Ask SOCIA, on the one-screen editor", () => {
  it("its settings are the person's choice, not SOCIA's suggestion", () => {
    const chose = styleSettings("talking_head_story");
    const creative = settingsInForce(recommend({ prompt: "Make a reel", style: "talking_head_story" }).creative, {});
    const p = quickEditBrief({ typed: "Make a reel", creative, mine: {}, chose, guide: PICTURE_BRIEF });
    expect(p.chosen).toBeTruthy();
    expect(p.guide).not.toMatch(/Settings SOCIA suggests/);
    // Without the style, the same settings are only SOCIA's suggestion.
    const without = quickEditBrief({ typed: "Make a reel", creative, mine: {}, guide: PICTURE_BRIEF });
    expect(without.chosen).toBeNull();
    expect(without.guide).toMatch(/Settings SOCIA suggests/);
  });

  it("a setting the prompt moved away from the style is no longer the style's", () => {
    const chose = styleSettings("talking_head_story");
    const creative = { ...settingsInForce(recommend({ prompt: "Make a reel", style: "talking_head_story" }).creative, {}), pace: "fast" as const };
    expect(chose.pace).not.toBe("fast");
    const p = quickEditBrief({ typed: "Make a reel", creative, mine: {}, chose, guide: PICTURE_BRIEF });
    expect(p.chosen).not.toMatch(/Fast pace/);
    expect(p.guide).toMatch(/Fast pace/);
  });
});

describe("a finishing-only request", () => {
  it("keeps the whole video when the prompt came with nothing else", () => {
    expect(wholeAsk({ prompt: "add captions" })).toMatchObject({ keepWhole: true });
    expect(wholeAsk({ prompt: "add captions", chosen: "  ", guide: null }).keepWhole).toBe(true);
    expect(wholeAsk({ prompt: "add captions", hasReference: true }).keepWhole).toBe(false);
  });

  it("is a cut from either screen, as before the parts were split: nothing that came with it is dropped", () => {
    const quick = quickEditBrief({ typed: "add captions", creative: DEFAULT_CREATIVE, mine: {}, guide: PICTURE_BRIEF });
    expect(briefIntent(quick.prompt).keepWhole).toBe(true);
    expect(wholeAsk(quick).keepWhole).toBe(false);
    const panel = panelBrief({ typed: "add captions", direction: DEFAULT_DIRECTION, theirs: [] });
    expect(wholeAsk(panel).keepWhole).toBe(false);
    // With the prompt helper's text or a length set by hand: a cut each time.
    expect(wholeAsk({ prompt: "add captions", expanded: "Add clean captions and open on the oven." }).keepWhole).toBe(false);
    expect(wholeAsk({ prompt: "add captions", chosen: "Make it about 15 seconds long." }).keepWhole).toBe(false);
    // What the two screens send always carries a guide or a direction, whatever is set on them.
    expect(Boolean(quick.guide) && Boolean(panel.guide ?? panel.chosen)).toBe(true);
  });
});
