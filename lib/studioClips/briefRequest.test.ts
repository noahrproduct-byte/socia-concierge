import { describe, expect, it } from "vitest";
import { panelBrief, quickEditBrief } from "./briefRequest";
import { askedOf } from "./briefParts";
import { briefIntent } from "./briefIntent";
import { DEFAULT_CREATIVE } from "./creative";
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
    const p = panelBrief({ typed, directionText: direction, directionTouched: false });
    expect(p).toEqual({ prompt: typed, expanded: null, chosen: null, guide: direction });
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 0.9 })).toMatchObject({ id: "talking", basis: "footage" });
    // As it was sent before: the default direction joined to the prompt chose "calm because your prompt asked for it".
    expect(pickStyle({ brief: `${typed}\n\n${direction}`, niche: null, speechShare: 0.9 })).toMatchObject({ id: "calm", why: "your prompt asked for it" });
  });

  it("the default direction's \"hard cuts\" is not the person asking for hard cuts", () => {
    const untouched = panelBrief({ typed, directionText: direction, directionTouched: false });
    const touched = panelBrief({ typed, directionText: direction, directionTouched: true });
    const segs = [{ id: "a", clipId: "c1", in: 0, out: 3, role: "opener" as const, note: "" }, { id: "b", clipId: "c2", in: 0, out: 3, role: "body" as const, note: "" }];
    const clips = [{ id: "c1", position: 0, durationSec: 5, card: null, facts: null, words: [] }, { id: "c2", position: 1, durationSec: 5, card: null, facts: null, words: [] }];
    expect(decideJoins(segs, clips as never, askedOf(untouched), "dissolve").joins.some((j) => j.why === "asked")).toBe(false);
    expect(decideJoins(segs, clips as never, askedOf(touched), "dissolve").joins.some((j) => j.why === "asked")).toBe(true);
  });

  it("a direction the person changed, and the pause setting they ticked, are theirs and stay in force", () => {
    const p = panelBrief({ typed, directionText: direction, directionTouched: true, cutPausesLine: "Cut every pause longer than 0.1 seconds." });
    expect(p.guide).toBeNull();
    expect(p.chosen).toBe(`Cut every pause longer than 0.1 seconds.\n\n${direction}`);
    expect(paceAsked(askedOf(p), "natural")).toBe("jump");
    // A style word in the direction still does not name the editing style: only typed words do.
    expect(pickStyle({ brief: p.prompt, niche: null, speechShare: 0.9 }).id).toBe("talking");
  });

  it("the improver's text is SOCIA's version; the words the person typed are theirs", () => {
    const p = panelBrief({ typed: "A 20 second video showing the making of the crust, slow and close.", improved: { before: "crust video" }, directionText: direction, directionTouched: false });
    expect(p.prompt).toBe("crust video");
    expect(p.expanded).toBe("A 20 second video showing the making of the crust, slow and close.");
  });
});
