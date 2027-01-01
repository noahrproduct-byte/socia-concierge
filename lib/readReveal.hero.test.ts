import { describe, expect, it } from "vitest";
import { revealHero } from "./readReveal";
import { SETUP_STEPS, STEPS, setupStep } from "./onboarding";

const s = (multiple: number, text = "Sunday dough") => ({ text, format: "Reel", multiple, metric: "views", value: 5300 });

describe("the reveal's big number", () => {
  it("leads with the best post when it really stood out", () => {
    const h = revealHero({ followers: 20, postsSampled: 12, standouts: [s(2.1), s(6.4)] }, "Instagram");
    expect(h.value).toBe("6.4x");
    expect(h.label).toBe("your usual views on Instagram, from one reel");
    expect(h.detail).toContain("5,300 views");
  });
  it("falls back to followers, then posts read, and never stretches a weak result", () => {
    expect(revealHero({ followers: 1, postsSampled: 12, standouts: [s(1.9)] }, "Instagram")).toEqual({ value: "1", label: "follower on Instagram", detail: null });
    expect(revealHero({ followers: null, postsSampled: 9 }, "YouTube").value).toBe("9");
  });
  it("does not quote a post with no caption", () => {
    expect(revealHero({ followers: 5, postsSampled: 9, standouts: [s(3, "(no caption)")] }, "Instagram").detail).toBe("5,300 views");
  });
});

it("setup opens on step 2, because the account is already made, and ends on the last", () => {
  expect(setupStep(STEPS[0])).toBe(2);
  expect(setupStep(STEPS[STEPS.length - 1])).toBe(SETUP_STEPS);
});
