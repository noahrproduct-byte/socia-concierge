import { describe, expect, it } from "vitest";
import { settingsInForce, voiceLengthAsk, DEFAULT_CREATIVE, asksText, aspectSize, composeBrief, creativeSummary, recommend, themePatch, withRecommendation, wantsPictures, type Creative, type CreativeKey } from "./creative";
import { THEMES } from "./themes";
import { setThemeOverride, applyTheme, resolveTheme } from "./themes/apply";
import type { Edl } from "./types";

describe("recommend", () => {
  it("sets nothing without anything to go on", () => {
    expect(recommend({})).toEqual({ creative: {}, reasons: [] });
  });

  it("reads the pace and length from the reference's real cuts", () => {
    const r = recommend({ reference: { durationSec: 12, cuts: [1, 2, 3, 4, 5, 6, 7, 8], speech: false } });
    expect(r.creative.pace).toBe("fast");
    expect(r.creative.durationSec).toBe(15);
    expect(r.reasons.join(" ")).toMatch(/9 shots in 12 seconds/);
  });

  it("lets the prompt's words win over the reference", () => {
    const r = recommend({ prompt: "A calm, cinematic 30 second video, no captions", reference: { durationSec: 10, cuts: [1, 2, 3, 4, 5, 6, 7, 8, 9], speech: true } });
    expect(r.creative.pace).toBe("calm");
    expect(r.creative.colour).toBe("cinematic");
    expect(r.creative.captions).toBe("off");
    expect(r.creative.durationSec).toBe(30);
  });

  it("puts the person first for one talking clip", () => {
    expect(recommend({ clips: { count: 1 } }).creative.focus).toBe("person");
    expect(recommend({ clips: { count: 3 } }).creative.focus).toBeUndefined();
  });

  it("follows a style chosen in Ask SOCIA", () => {
    const r = recommend({ style: "fast_explainer" });
    expect(r.creative).toMatchObject({ pace: "fast", graphics: "lots", focus: "balanced" });
  });
});

describe("withRecommendation", () => {
  it("never moves a setting the person changed", () => {
    const current: Creative = { ...DEFAULT_CREATIVE, pace: "calm", aspect: "1:1" };
    const next = withRecommendation(current, { pace: "fast", colour: "bright" }, new Set<CreativeKey>(["pace"]));
    expect(next.pace).toBe("calm");
    expect(next.colour).toBe("bright");
    expect(next.aspect).toBe("1:1");
  });

  it("drops an old recommendation the new one doesn't make", () => {
    const current: Creative = { ...DEFAULT_CREATIVE, colour: "cinematic" };
    expect(withRecommendation(current, {}, new Set()).colour).toBe("style");
  });
});

describe("the brief", () => {
  it("says nothing when SOCIA decides everything", () => {
    expect(asksText(DEFAULT_CREATIVE)).toBe("");
    expect(composeBrief("Make a pizza ad", DEFAULT_CREATIVE)).toBe("Make a pizza ad");
  });

  it("keeps the asks whole when the prompt is long", () => {
    const c: Creative = { ...DEFAULT_CREATIVE, durationSec: 30, pace: "fast" };
    const out = composeBrief("word ".repeat(200), c, 300);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out).toMatch(/about 30 seconds long\. Fast pace/);
  });
});

describe("the look", () => {
  it("leaves the theme alone by default", () => {
    expect(themePatch(DEFAULT_CREATIVE)).toBeNull();
  });

  it("is a change the theme accepts, applied the way the editor applies it", () => {
    const theme = THEMES[0];
    const base: Edl = {
      version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 10, max: 30 },
      segments: [{ id: "a", clipId: "c", in: 0, out: 3, role: "opener", note: "" }, { id: "b", clipId: "c", in: 4, out: 7, role: "body", note: "" }],
      text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
    };
    const themed = applyTheme(base, theme);
    const patch = themePatch({ ...DEFAULT_CREATIVE, captions: "pop", captionAnim: "rise", transition: "fade", colour: "cinematic" })!;
    const out = setThemeOverride(themed, patch);
    expect(out.style?.captions.preset).toBe("pop");
    expect(out.style?.captions.animation).toBe("rise");
    expect(out.segments[1].transition).toBe("fade");
    expect(resolveTheme(out)?.color.grade.warmth).toBe(0.35);
    expect(out.theme?.id).toBe(theme.id);
  });

  it("turns captions off through the theme", () => {
    const patch = themePatch({ ...DEFAULT_CREATIVE, captions: "off", captionAnim: "pop" })!;
    expect(patch).toEqual({ typography: { captions: false } });
  });

  it("sizes the frame", () => {
    expect(aspectSize("4:5")).toEqual({ width: 1080, height: 1350 });
  });

  it("summarises only what isn't left to the style", () => {
    expect(creativeSummary(DEFAULT_CREATIVE, "Showroom")).toBe("Showroom");
    expect(creativeSummary({ ...DEFAULT_CREATIVE, pace: "fast", durationSec: 30 }, "Showroom")).toBe("Showroom · Fast pace · about 30 s");
  });
});

describe("settings in force (the 2026-11-25 crash on uploading a reference)", () => {
  it("a calm or steady reference sets no transition at all, so the default stays", () => {
    for (const cuts of [[4], [2, 5, 8]]) {
      const r = recommend({ reference: { durationSec: 12, cuts, speech: false } });
      expect("transition" in r.creative).toBe(false);
      const c = settingsInForce(r.creative, {});
      expect(c.transition).toBe("style");
      expect(() => creativeSummary(c, "Showroom")).not.toThrow();
    }
  });
  it("an undefined entry in either layer never wipes the setting under it", () => {
    const c = settingsInForce({ pace: "fast", transition: undefined }, { pace: undefined, colour: "warm" });
    expect(c).toMatchObject({ pace: "fast", transition: "style", colour: "warm" });
    expect(() => creativeSummary(c, "Showroom")).not.toThrow();
  });
  it("the person's choice sits on top of the recommendation", () => {
    expect(settingsInForce({ pace: "fast" }, { pace: "calm" }).pace).toBe("calm");
  });
});

describe("the voiceover's length in the brief (the 11 second cut under a 23 second script, 2026-11-26)", () => {
  const script = Array.from({ length: 57 }, (_, i) => `word${i}`).join(" ");
  it("asks for a video long enough for the whole script", () => {
    expect(voiceLengthAsk(script)).toMatch(/about 57 words .* at least 23 seconds long/);
  });
  it("says nothing when the person chose the length, or there is no real script", () => {
    expect(voiceLengthAsk(script, 15)).toBe("");
    expect(voiceLengthAsk("warm and calm")).toBe("");
  });
});

describe("graphics are never switched from words (Noah, 2026-11-30)", () => {
  const rec = (input: Parameters<typeof recommend>[0]) => recommend(input);
  const g = (input: Parameters<typeof recommend>[0], mine: Partial<Creative> = {}) => settingsInForce(recommend(input).creative, mine).graphics;
  const ON_WORDS = ["Add graphics.", "add some icons", "Add a chart of our sales.", "Add pictures of the places I mention.", "Add text and graphics.", "Some icons on the key points.", "Make it fast with animated graphics.", "Animate the numbers.", "Use motion graphics.", "Lots of motion graphics, fast."];
  const OFF_WORDS = ["No graphics.", "no graphics please", "Without any graphics.", "I don't want graphics.", "I don’t want any animations.", "Add captions, no graphics.", "Lots of graphics but no animations."];
  it("start off for a new cut", () => {
    expect(DEFAULT_CREATIVE.graphics).toBe("off");
    expect(g({})).toBe("off");
    expect(g({ prompt: "Make it fun." })).toBe("off");
    expect(wantsPictures({ graphics: g({ prompt: "Make it fun." }) }, true)).toBe(false);
  });
  it("words that ask for graphics never turn them on, in the person's prompt or SOCIA's", () => {
    for (const ask of ON_WORDS) {
      for (const promptBy of ["person", "socia"] as const) {
        const r = rec({ prompt: ask, promptBy });
        expect(r.creative.graphics, ask).toBeUndefined();
        expect(r.reasons.join(" "), ask).not.toMatch(/graphics/i);
        expect(g({ prompt: ask, promptBy }), ask).toBe("off");
      }
    }
    expect(wantsPictures({ graphics: g({ prompt: "Add graphics.", promptBy: "person" }) }, true)).toBe(false);
  });
  it("words that refuse graphics never turn them off: the control and a chosen style stand", () => {
    for (const ask of OFF_WORDS) {
      const r = rec({ prompt: ask, promptBy: "person" });
      expect(r.creative.graphics, ask).toBeUndefined();
      expect(r.reasons.join(" "), ask).not.toMatch(/graphics/i);
      expect(g({ prompt: ask, promptBy: "person" }, { graphics: "some" }), ask).toBe("some");
      expect(g({ prompt: ask, promptBy: "person", style: "fast_explainer" }), ask).toBe("lots");
    }
  });
  it("the graphics control turns them on, and off, whatever the words say", () => {
    expect(g({ prompt: "Make it fun." }, { graphics: "some" })).toBe("some");
    expect(g({ prompt: "Make it fun." }, { graphics: "lots" })).toBe("lots");
    expect(g({ prompt: "Lots of motion graphics, fast." }, { graphics: "off" })).toBe("off");
    expect(wantsPictures({ graphics: g({}, { graphics: "some" }) }, true)).toBe(true);
  });
  it("a chosen style or direction with graphics turns them on; one without leaves them off", () => {
    // fast_explainer and talking_head_graphics animate lots, tutorial subtly, talking_head_story and pov_sketch not at all (editDirection.ts BY_STYLE).
    expect(g({ style: "fast_explainer" })).toBe("lots");
    expect(g({ style: "talking_head_graphics" })).toBe("lots");
    expect(g({ style: "tutorial" })).toBe("some");
    expect(g({ style: "talking_head_story", prompt: "Add graphics.", promptBy: "person" })).toBe("off");
    expect(g({ style: "pov_sketch" })).toBe("off");
    expect(rec({ style: "fast_explainer" }).reasons).toContain("Pace, focus and graphics from the style you chose in Ask SOCIA.");
    // The person's own control still wins over the style.
    expect(g({ style: "fast_explainer" }, { graphics: "off" })).toBe("off");
  });
  it("the other word rules still read the prompt", () => {
    const r = rec({ prompt: "Fast, cinematic, no captions, add graphics.", promptBy: "person" });
    expect(r.creative).toMatchObject({ pace: "fast", colour: "cinematic", captions: "off" });
    expect(r.creative.graphics).toBeUndefined();
    expect(r.reasons).toEqual(["From your prompt: a fast pace, a cinematic look, no captions."]);
  });
});

// Sentinel, 2026-12-23: "1. 0 to 5s" at the head of a script was read as "about 15 seconds", which then stood in for
// the script's own 38 and was told to the editor as the person's choice.
describe("a timed script's beat times are not a length for the video", () => {
  const script = (firstEnd: number) => `Holiday script\n\n1. 0 to ${firstEnd}s\nFilm: the oven.\nOn screen: "Fresh today"\n\n2. ${firstEnd} to 38s\nFilm: the counter.\nOn screen: "Come by"`;
  it("recommends no length from a script, whatever its first beat", () => {
    for (const end of [4, 5, 8, 15]) expect(recommend({ prompt: script(end), promptBy: "socia" }).creative.durationSec, `first beat to ${end}s`).toBeUndefined();
  });
  it("still reads a length someone wrote in plain words", () => {
    expect(recommend({ prompt: "a 30 second video of the oven" }).creative.durationSec).toBe(30);
  });
  // Sentinel round 3: a length typed above a script ("Make it 30 seconds.") was no longer read, so the editor was told 38.
  it("reads a length the person typed above the beats, and none from a script SOCIA wrote", () => {
    for (const end of [4, 5, 15]) expect(recommend({ prompt: `Make it 30 seconds.\n\n${script(end)}`, promptBy: "person" }).creative.durationSec, `first beat to ${end}s`).toBe(30);
    expect(recommend({ prompt: `Make it 30 seconds.\n\n${script(5)}` }).creative.durationSec).toBe(30);
    expect(recommend({ prompt: `A 30-second holiday promo\n\n${script(5)}`, promptBy: "socia" }).creative.durationSec).toBeUndefined();
  });
});

