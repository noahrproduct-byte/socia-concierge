// Motion cards are asked for only with STUDIO_MOTION_CARDS exactly "1": with it unset the visuals prompt is the one
// main sent before cards existed (checked against main by hand at review), and no card reaches a cut.
import { afterEach, describe, expect, it } from "vitest";
import { SYSTEM_WITHOUT_CARDS, motionCardsOn } from "./visualsModel";


describe("motion cards are off unless switched on", () => {
  afterEach(() => { delete process.env.STUDIO_MOTION_CARDS; });
  it("reads the setting exactly", () => {
    expect(motionCardsOn()).toBe(false);
    process.env.STUDIO_MOTION_CARDS = "true";
    expect(motionCardsOn()).toBe(false);
    process.env.STUDIO_MOTION_CARDS = "1";
    expect(motionCardsOn()).toBe(true);
  });
  it("the prompt without cards asks for no cards", () => {
    expect(SYSTEM_WITHOUT_CARDS).not.toMatch(/motion cards/);
    expect(SYSTEM_WITHOUT_CARDS).not.toMatch(/"cards"/);
  });
});
