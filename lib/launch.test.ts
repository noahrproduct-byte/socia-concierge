import { describe, expect, it } from "vitest";
import { LAUNCH_ENDS_AT, checkoutExpiresAt, LAUNCH_PERCENT_OFF, LAUNCH_PRICE, STANDARD_PRICE, isLaunchPrice, launchFullPrice, launchOn, launchSaving, priceNow, priceNowCents } from "./launch";
import { PLANS } from "./plans";

const PAID = ["starter", "growth", "pro", "scale"] as const;
const during = Date.parse("2027-01-10T12:00:00-06:00");

describe("the 50% launch offer (Noah, 2026-12-20)", () => {
  it("runs to the end of January 20, 2027, Central time", () => {
    expect(launchOn(Date.parse("2027-01-20T23:59:59-06:00"))).toBe(true);
    expect(launchOn(Date.parse("2027-01-21T00:00:00-06:00"))).toBe(false);
    expect(new Date(LAUNCH_ENDS_AT).toISOString()).toBe("2027-01-21T06:00:00.000Z");
  });

  it("charges the approved amounts: launch prices now, standard prices after", () => {
    expect(PAID.map((p) => priceNow(p, during))).toEqual([19.99, 34.99, 49.99, 79.99]);
    expect(PAID.map((p) => priceNow(p, LAUNCH_ENDS_AT))).toEqual([39.99, 69.99, 99.99, 159.99]);
    expect(priceNow("free", during)).toBe(0);
    expect(priceNowCents("growth", during)).toBe(3499);
  });

  it("is a real 50% off: every saving is at least half the standard price", () => {
    for (const p of PAID) {
      const save = Math.round(STANDARD_PRICE[p] * 100) - Math.round(LAUNCH_PRICE[p] * 100);
      expect(save * 100).toBeGreaterThanOrEqual(LAUNCH_PERCENT_OFF * Math.round(STANDARD_PRICE[p] * 100));
      expect(launchSaving(p)).toBe(save / 100);
    }
    expect(PAID.map(launchSaving)).toEqual([20, 35, 50, 80]);
  });

  it("crosses out the standard price only while the offer runs, never on Free", () => {
    expect(launchFullPrice("starter", during)).toBe(39.99);
    expect(launchFullPrice("free", during)).toBeNull();
    expect(launchFullPrice("starter", LAUNCH_ENDS_AT)).toBeNull();
  });

  it("the plans' price is the one a new member pays at that moment", () => {
    for (const p of PAID) expect(PLANS[p].priceMonthly).toBe(priceNow(p));
    expect(PLANS.free.priceMonthly).toBe(0);
  });

  it("knows a launch price when a subscription pays it", () => {
    expect(isLaunchPrice("pro", 4999)).toBe(true);
    expect(isLaunchPrice("pro", 7999)).toBe(false);
    expect(isLaunchPrice("pro", null)).toBe(false);
    expect(isLaunchPrice("free", 0)).toBe(false);
  });
});

describe("checkout pages opened during the offer", () => {
  const end = Date.parse("2027-01-21T00:00:00-06:00") / 1000;
  it("stop taking payment when the offer ends, within Stripe's 30 minutes to 24 hours", () => {
    const early = Date.parse("2027-01-05T12:00:00-06:00");
    expect(checkoutExpiresAt(early)).toBe(early / 1000 + 24 * 3600 - 60);
    const evening = Date.parse("2027-01-20T18:00:00-06:00");
    expect(checkoutExpiresAt(evening)).toBe(end);
    const lastMinutes = Date.parse("2027-01-20T23:50:00-06:00");
    expect(checkoutExpiresAt(lastMinutes)).toBe(lastMinutes / 1000 + 31 * 60);
  });
  it("keep Stripe's default after the offer", () => {
    expect(checkoutExpiresAt(Date.parse("2027-01-21T00:00:00-06:00"))).toBeNull();
  });
});
