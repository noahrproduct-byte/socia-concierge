import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLANS } from "./plans";
import { YEARLY_ON_SALE, YEARLY_PER_MONTH, bestYearlyPercent, money, monthlyForAYear, yearlyPercent, yearlySaving, yearlyTotal, yearlyTotalCents } from "./yearly";

describe("yearly plans", () => {
  it("charge twelve months of the yearly monthly price, as entered in Stripe", () => {
    expect(yearlyTotal("starter")).toBe(239.88);
    expect(yearlyTotal("growth")).toBe(419.88);
    expect(yearlyTotal("pro")).toBe(599.88);
    expect(yearlyTotal("scale")).toBe(959.88);
    expect(yearlyTotalCents("scale")).toBe(95988);
  });
  it("are closed to new members while monthly launch members pay the same each month (Noah, 2026-12-20)", () => {
    expect(YEARLY_ON_SALE).toBe(false);
  });
  describe("once yearly is back, after the launch offer", () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2027-02-01T12:00:00-06:00")); });
    afterEach(() => { vi.useRealTimers(); });
    it("save against a year of the standard monthly price", () => {
      expect(monthlyForAYear("starter")).toBe(479.88);
      expect([yearlySaving("starter"), yearlySaving("growth"), yearlySaving("pro"), yearlySaving("scale")]).toEqual([240, 420, 600, 960]);
    });
    it("round the percent down, so it is never overstated", () => {
      expect(yearlyPercent("starter")).toBe(50);
      expect(bestYearlyPercent(["starter", "growth", "pro", "scale"])).toBe(50);
    });
    it("are cheaper each month than the monthly plan", () => {
      for (const p of ["starter", "growth", "pro", "scale"] as const) expect(YEARLY_PER_MONTH[p]).toBeLessThan(PLANS[p].priceMonthly);
    });
  });
  it("never claim a saving against a monthly launch price that is the same", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try { vi.setSystemTime(Date.parse("2027-01-05T12:00:00-06:00")); expect(yearlySaving("starter")).toBe(0); expect(yearlyPercent("pro")).toBe(0); } finally { vi.useRealTimers(); }
  });
  it("write money plainly", () => {
    expect(money(120)).toBe("$120");
    expect(money(239.88)).toBe("$239.88");
    expect(money(1439.88)).toBe("$1,439.88");
  });
});
