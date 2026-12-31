import { describe, expect, it } from "vitest";
import { CLAIM_MS, OFFER_TERMS, OFFER_WINDOW_MS, SIGNUP_GRACE_MS, claimUntil, clockText, couponProblems, msLeft, offerAtCheckout, offerCheckoutExpiresAt, offerPriceCents, qualifies, trialOfferTerms, windowOpen, type CouponFacts } from "./visitOffer";

const START = Date.parse("2027-01-04T18:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const MIN = 60_000;

describe("the visitor's five minutes", () => {
  it("are five minutes, then over", () => {
    expect(OFFER_WINDOW_MS).toBe(5 * MIN);
    expect(windowOpen(START, START)).toBe(true);
    expect(windowOpen(START, START + 5 * MIN - 1)).toBe(true);
    expect(windowOpen(START, START + 5 * MIN)).toBe(false);
  });
  it("take in an account created inside them, plus a minute for the form to send, and no other", () => {
    expect(qualifies(iso(START + 1), START)).toBe(true);
    expect(qualifies(iso(START + 5 * MIN + SIGNUP_GRACE_MS), START)).toBe(true);
    expect(qualifies(iso(START + 5 * MIN + SIGNUP_GRACE_MS + 1), START)).toBe(false);
    expect(qualifies(iso(START - 1), START)).toBe(false);
    expect(qualifies(null, START)).toBe(false);
    expect(qualifies("not a date", START)).toBe(false);
  });
  it("count down from the server's times and the time passed, never below zero or up", () => {
    const v = { status: "open", now: START, endsAt: START + 5 * MIN } as const;
    expect(msLeft(v, 0)).toBe(5 * MIN);
    expect(msLeft(v, 28_000)).toBe(272_000);
    expect(msLeft(v, 10 * MIN)).toBe(0);
    expect(msLeft(v, -MIN)).toBe(5 * MIN);
    expect([300, 272, 7, 0, -3].map(clockText)).toEqual(["5:00", "4:32", "0:07", "0:00", "0:00"]);
  });
});

describe("redeeming", () => {
  const until = START + CLAIM_MS;
  const live = { interval: "month", claim: { state: "claimed", until }, now: START, firstSubscription: true, couponReady: true } as const;
  it("ends an hour after the account was created", () => {
    expect(claimUntil(iso(START))).toBe(START + 60 * MIN);
    expect(claimUntil(undefined)).toBeNull();
  });
  it("gives the offer to a live claim, monthly, on a first subscription", () => {
    expect(offerAtCheckout(live)).toEqual({ use: "offer", until });
  });
  it("gives nothing, at the standard price, without a claim, after it, yearly, or on a second subscription", () => {
    for (const x of [{ claim: { state: "none" } }, { claim: { state: "expired" } }, { now: until }, { interval: "year" }, { firstSubscription: false }] as const) {
      expect(offerAtCheckout({ ...live, ...x })).toEqual({ use: "none" });
    }
  });
  it("refuses, never the standard price in silence, when it can't be given or checked", () => {
    expect(offerAtCheckout({ ...live, couponReady: false })).toEqual({ use: "refuse", why: "coupon" });
    expect(offerAtCheckout({ ...live, firstSubscription: null })).toEqual({ use: "refuse", why: "history" });
    expect(offerAtCheckout({ ...live, claim: { state: "unknown" } })).toEqual({ use: "refuse", why: "claim" });
  });
  it("closes the Checkout page with the claim, or at Stripe's 30-minute minimum when that is later", () => {
    expect(offerCheckoutExpiresAt(until, START)).toBe(until / 1000);
    expect(offerCheckoutExpiresAt(until, until - MIN)).toBe((until - MIN) / 1000 + 31 * 60);
  });
});

describe("what the page says", () => {
  it("prices at half the standard price", () => {
    expect((["starter", "growth", "pro", "scale"] as const).map(offerPriceCents)).toEqual([1999, 3499, 4999, 7999]);
  });
  it("states Noah's terms", () => {
    expect(OFFER_TERMS.join(" ")).toBe("Create your free account before the time runs out and choose a paid monthly plan as you sign up, within the hour. 50% off your first 3 months, then the standard price. One offer per visitor. When the time runs out, it does not come back.");
  });
  it("puts a trial with the offer in order: free, half price, standard price", () => {
    expect(trialOfferTerms()).toBe("3 days free, with 800 AI credits to try it. Then $34.99 a month for your first 3 months, with the full 3,300 credits a month. After that, $69.99 a month. Cancel in the first 3 days and nothing is charged.");
  });
});

describe("the coupon", () => {
  const right: CouponFacts = { valid: true, percentOff: 50, amountOff: null, duration: "repeating", durationMonths: 3, appliesTo: [], redeemBy: null, maxRedemptions: null };
  it("must be valid, 50% off, repeating for 3 months, on every plan", () => {
    expect(couponProblems(right)).toEqual([]);
    for (const x of [{ valid: false }, { percentOff: 25 }, { percentOff: null, amountOff: 2000 }, { duration: "once", durationMonths: null }, { durationMonths: 2 }, { appliesTo: ["prod_x"] }]) {
      expect(couponProblems({ ...right, ...x })).toHaveLength(1);
    }
  });
});
