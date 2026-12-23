import { describe, expect, it } from "vitest";
import { cheerOf, secondsWords, shotShares, tipsOf, zoneOf } from "./filmGuide";

describe("the filming tips", () => {
  it("splits the plan's How to film sentence into phone, light and move", () => {
    const t = tipsOf({ show: "You at the counter", how: "Phone upright at chest height, an arm's length away; hold still for 5 seconds; light from your brightest window, behind you or to the side; keep clutter out of frame." });
    expect(t).toEqual({
      phone: "Upright at chest height, an arm's length away.",
      light: "Light from your brightest window, behind you or to the side.",
      move: "Hold still for 5 seconds.",
    });
  });

  it("leaves out a tip the words don't give, and falls back to the named move", () => {
    expect(tipsOf({ show: "Pan the camera from the croissant plate to the cup." })).toEqual({ phone: null, light: null, move: "Pan." });
    expect(tipsOf({ show: "The cup" })).toEqual({ phone: null, light: null, move: null });
  });
});

describe("the framing guide", () => {
  it("places the subject by the framing the words name", () => {
    expect(zoneOf({ show: "Close-up of the latte art" })).toBe("close");
    expect(zoneOf({ show: "Wide shot of the shop" })).toBe("wide");
    expect(zoneOf({ show: "Top-down shot of the plate" })).toBe("top");
    expect(zoneOf({ show: "You at the counter" })).toBe("medium");
  });
});

describe("shot lengths", () => {
  it("gives each shot its share of the video", () => {
    expect(shotShares([{ from: 0, to: 3 }, { from: 3, to: 9 }])).toEqual([1 / 3, 2 / 3]);
    expect(shotShares([{ from: 0, to: 0 }, { from: 0, to: 4 }])).toEqual([0.5, 0.5]);
  });
  it("says the length in words, or nothing", () => {
    expect(secondsWords({ from: 0, to: 1 })).toBe("1 second");
    expect(secondsWords({ from: 2, to: 5 })).toBe("3 seconds");
    expect(secondsWords({ from: 5, to: 5 })).toBeNull();
  });
  it("has a line for the first, middle and last shot", () => {
    expect(cheerOf(0, 5)).toMatch(/first/);
    expect(cheerOf(4, 5)).toMatch(/Last shot/);
    expect(cheerOf(2, 5)).toMatch(/simple/);
  });
});
