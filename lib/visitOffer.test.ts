import { describe, expect, it } from "vitest";
import { CLAIM_MS, OFFER_CREDITS, OFFER_META, OFFER_TERMS, OFFER_WINDOW_MS, SIGNUP_GRACE_MS, claimUntil, clockText, couponProblems, firstFullPayment, halfPriceCents, halfPriceEnds, msLeft, offerAtCheckout, offerCheckoutExpiresAt, offerPageMayBeOpen, paysHalf, priceMoved, priceMovedText, qualifies, trialOfferTerms, windowOpen, type CouponFacts } from "./visitOffer";

// The offer starts when the launch offer ends (January 21, 2027).
const START = Date.parse("2027-01-25T18:00:00.000Z");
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
    const v = { status: "open", now: START, endsAt: START + 5 * MIN, prices: { starter: 1999 } } as const;
    expect(msLeft(v, 0)).toBe(5 * MIN);
    expect(msLeft(v, 28_000)).toBe(272_000);
    expect(msLeft(v, 10 * MIN)).toBe(0);
    expect(msLeft(v, -MIN)).toBe(5 * MIN);
    expect([300, 272, 7, 0, -3].map(clockText)).toEqual(["5:00", "4:32", "0:07", "0:00", "0:00"]);
  });
});

describe("redeeming", () => {
  const until = START + CLAIM_MS;
  const live = { interval: "month", claim: { state: "claimed", until }, now: START, firstSubscription: true, offerCents: 3500, shown: 3500, standard: 6999 } as const;
  it("ends an hour after the account was created", () => {
    expect(claimUntil(iso(START))).toBe(START + 60 * MIN);
    expect(claimUntil(undefined)).toBeNull();
  });
  it("gives the offer, at Stripe's amount, to a live claim, monthly, on a first subscription", () => {
    expect(offerAtCheckout(live)).toEqual({ use: "offer", until, cents: 3500 });
    expect(offerAtCheckout({ ...live, shown: null })).toEqual({ use: "offer", until, cents: 3500 });
  });
  it("is the standard price without a claim, after it, yearly, on a second subscription, or while the coupon isn't ready", () => {
    for (const x of [{ claim: { state: "none" } }, { claim: { state: "expired" } }, { now: until }, { interval: "year" }, { firstSubscription: false }, { offerCents: null }] as const) {
      expect(offerAtCheckout({ ...live, ...x })).toEqual({ use: "none" });
    }
  });
  it("refuses when the claim or the history can't be read, unless the page showed the standard price", () => {
    expect(offerAtCheckout({ ...live, firstSubscription: null })).toEqual({ use: "refuse", why: "history" });
    expect(offerAtCheckout({ ...live, claim: { state: "unknown" } })).toEqual({ use: "refuse", why: "claim" });
    expect(offerAtCheckout({ ...live, claim: { state: "unknown" }, shown: null })).toEqual({ use: "refuse", why: "claim" });
    expect(offerAtCheckout({ ...live, claim: { state: "unknown" }, shown: 6999 })).toEqual({ use: "none" });
    expect(offerAtCheckout({ ...live, firstSubscription: null, shown: 6999 })).toEqual({ use: "none" });
  });
  it("compares the amount the page showed, when it said one", () => {
    expect([priceMoved(3500, 6999), priceMoved(6999, 3500), priceMoved(3499, 3500)]).toEqual([true, true, true]);
    expect([priceMoved(3500, 3500), priceMoved(null, 3500)]).toEqual([false, false]);
    expect(priceMovedText("Growth", 6999, null)).toBe("Growth is $69.99 a month, not the price this page showed. Nothing was charged. Choose Growth again to continue at $69.99.");
    expect(priceMovedText("Growth", 3500, 6999)).toBe("Growth is $35.00 a month for your first 3 months, then $69.99 a month, not the price this page showed. Nothing was charged. Choose Growth again to continue at $35.00.");
  });
  it("keeps a Checkout page open no longer than Stripe's 30-minute minimum, with a minute for the request", () => {
    for (const now of [START, until - MIN]) {
      const open = offerCheckoutExpiresAt(now) - now / 1000;
      expect(open).toBeGreaterThan(30 * 60);
      expect(open).toBeLessThanOrEqual(31 * 60);
    }
  });
  it("can have such a page open until the last one made has closed, and when the account's age isn't known", () => {
    const made = iso(START);
    const lastClosed = offerCheckoutExpiresAt(START + CLAIM_MS - 1) * 1000;
    expect(offerPageMayBeOpen(made, lastClosed)).toBe(true);
    expect(offerPageMayBeOpen(made, START + 24 * 60 * MIN)).toBe(false);
    expect(offerPageMayBeOpen(null, START)).toBe(true);
  });
  it("pays the standard price first on the billing day at or after the coupon's end", () => {
    const sec = (s: string) => Date.parse(s) / 1000;
    const ends = sec("2027-04-25T18:00:00Z");
    // No trial: the billing day is the coupon's own.
    expect(firstFullPayment(sec("2027-01-25T18:00:00Z"), ends)).toBe(ends);
    // Three days of trial move the payments: January 28, February 28 and March 28 are half price, April 28 isn't.
    expect(firstFullPayment(sec("2027-01-28T18:00:00Z"), ends)).toBe(sec("2027-04-28T18:00:00Z"));
    expect(firstFullPayment(sec("2027-01-31T18:00:00Z"), sec("2027-04-28T18:00:00Z"))).toBe(sec("2027-04-30T18:00:00Z"));
  });
});

describe("what the page says", () => {
  it("states Noah's terms", () => {
    expect(OFFER_TERMS.join(" ")).toBe("Create your free account before the time runs out and choose a paid monthly plan as you sign up, within the hour. 50% off your first 3 months, then the standard price. One offer per visitor. Finishing sign-up on the free plan ends it. When the time runs out, it does not come back.");
  });
  it("says both credit amounts: at half price, and at the standard price", () => {
    expect(OFFER_CREDITS).toBe("At half price, Pro comes with 4,800 AI credits a month and Scale with 9,000. At the standard price they come with 7,200 and 13,500.");
  });
  it("puts a trial with the offer in order: free, half price, standard price", () => {
    expect(trialOfferTerms(3500)).toBe("3 days free, with 450 AI credits to try it. Then $35.00 a month for your first 3 months, with the full 3,300 credits a month. After that, $69.99 a month. Cancel in the first 3 days and nothing is charged.");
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

describe("the half price on a subscription", () => {
  const sec = (d: string) => Date.parse(d) / 1000;
  const meta = { plan: "pro", [OFFER_META.key]: OFFER_META.value, [OFFER_META.cents]: "5000" };
  it("ends three months after the start, on the month's last day when it is shorter", () => {
    expect(halfPriceEnds({ metadata: meta, start_date: sec("2027-01-25T10:00:00Z") })).toBe(sec("2027-04-25T10:00:00Z"));
    expect(halfPriceEnds({ metadata: meta, start_date: sec("2027-11-30T10:00:00Z") })).toBe(sec("2028-02-29T10:00:00Z"));
    expect(halfPriceEnds({ metadata: {}, start_date: sec("2027-01-25T10:00:00Z") })).toBeNull();
  });
  it("covers three payments, also after a three-day trial, and not the fourth", () => {
    const plain = { metadata: meta, start_date: sec("2027-01-25T10:00:00Z") };
    expect(["2027-01-25", "2027-02-25", "2027-03-25", "2027-04-25"].map((d) => paysHalf(plain, sec(`${d}T10:00:00Z`)))).toEqual([true, true, true, false]);
    // The trial from the 25th, then payments on the 28th.
    expect(["2027-01-25", "2027-01-28", "2027-02-28", "2027-03-28", "2027-04-28"].map((d) => paysHalf(plain, sec(`${d}T10:00:00Z`)))).toEqual([true, true, true, true, false]);
  });
  it("is assumed when a date is missing, and never without the offer", () => {
    expect(paysHalf({ metadata: meta, start_date: null }, sec("2028-01-01"))).toBe(true);
    expect(paysHalf({ metadata: meta, start_date: sec("2027-01-25") }, null)).toBe(true);
    expect(paysHalf({ metadata: { plan: "pro" }, start_date: sec("2027-01-25") }, sec("2027-01-25"))).toBe(false);
    expect(paysHalf({}, null)).toBe(false);
  });
  it("is Stripe's own amount for the plan bought, and unknown after a plan change", () => {
    expect(halfPriceCents({ metadata: meta }, 9999)).toBe(5000);
    expect(halfPriceCents({ metadata: meta }, 15999)).toBeNull();
    expect(halfPriceCents({ metadata: { plan: "pro" } }, 9999)).toBeNull();
  });
});
