import { describe, expect, it } from "vitest";
import { myStyleLabel, styleInForceLine, type StyleInForce } from "./styleInForce";

const none: StyleInForce = { template: null, sheet: null, auto: false, profileGoverns: false };

describe("the sentence about which style a new cut is made in", () => {
  it("says the first thing that is in force, in the order the cut uses", () => {
    const all: StyleInForce = { template: "Clean", sheet: { sources: 3 }, auto: true, profileGoverns: true };
    expect(styleInForceLine(all)).toBe("Clean style is on for this device.");
    expect(styleInForceLine({ ...all, template: null })).toBe("Your approved sheet is on, learned from 3 videos.");
    expect(styleInForceLine({ ...all, template: null, sheet: null })).toBe("Your own style is on: read from your Reels and the best-edited Reels in your niche.");
    expect(styleInForceLine({ ...all, template: null, sheet: null, auto: false })).toBe("Your confirmed editing style is on.");
    expect(styleInForceLine(none)).toBe("SOCIA reads your Reels and your competitors' to learn your style. Until then it uses its own.");
    expect([styleInForceLine({ ...none, sheet: { sources: 1 } }), styleInForceLine({ ...none, sheet: { sources: 0 } })]).toEqual(["Your approved sheet is on, learned from 1 video.", "Your approved sheet is on, learned from your videos."]);
  });

  it("never says SOCIA is still learning the style, or uses its own, while the customer's confirmed profile governs", () => {
    for (const template of [null, "Clean"]) for (const sheet of [null, { sources: 2 }]) for (const auto of [false, true]) {
      const line = styleInForceLine({ template, sheet, auto, profileGoverns: true });
      expect(line, JSON.stringify({ template, sheet, auto })).not.toMatch(/to learn your style|uses its own/);
    }
  });

  it("points to no screen: the sentence names nothing a person could go looking for", () => {
    for (const s of [none, { ...none, profileGoverns: true }, { ...none, auto: true }, { ...none, sheet: { sources: 2 } }, { ...none, template: "Clean" }]) {
      expect(styleInForceLine(s)).not.toMatch(/Settings|My editing style/);
    }
  });

  it("the label under My style follows the same order", () => {
    expect(myStyleLabel({ sheet: { sources: 2 }, auto: true, profileGoverns: true })).toBe("Your approved sheet");
    expect(myStyleLabel({ sheet: null, auto: true, profileGoverns: true })).toBe("From your account");
    expect(myStyleLabel({ sheet: null, auto: false, profileGoverns: true })).toBe("Your confirmed editing style");
    expect(myStyleLabel({ sheet: null, auto: false, profileGoverns: false })).toBe("From your account");
  });
});
