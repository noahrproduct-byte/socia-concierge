import { describe, expect, it } from "vitest";
import { formatNumber, isSupporter, progressOf, spotsLeftText } from "./launch";

describe("the road to 100", () => {
  it("formats numbers and knows the first 100", () => {
    expect(formatNumber(68)).toBe("#068");
    expect(formatNumber(1234)).toBe("#1234");
    expect([0, 1, 100, 101, null, 2.5].map(isSupporter)).toEqual([false, true, true, false, false, false]);
  });
  it("measures progress from the real count and stops at 100", () => {
    expect(progressOf(0)).toEqual({ claimed: 0, left: 100, percent: 0, reached: false });
    expect(progressOf(67)).toEqual({ claimed: 67, left: 33, percent: 67, reached: false });
    expect(progressOf(100)).toMatchObject({ claimed: 100, left: 0, percent: 100, reached: true });
    expect(progressOf(250)).toMatchObject({ claimed: 100, left: 0, percent: 100, reached: true });
    expect(spotsLeftText(33)).toBe("Only 33 early-access spots remaining.");
    expect(spotsLeftText(1)).toBe("Only 1 early-access spot remaining.");
  });
});
