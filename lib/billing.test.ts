import { describe, it, expect, beforeAll } from "vitest";
import type Stripe from "stripe";
import { stateFromSubscription, hasLiveSubscription, type BillingInfo } from "./billing";
import { monthlyCredits } from "./credits/ledger";
import { fullPriceCapUsd } from "./aiSpend";
import { planForPrice, priceIdFor, pricesConfigured } from "./stripe";

// Short names for two plans, the long name for the third: both must work.
const PRICES = {
  STRIPE_PRICE_STARTER: "price_starter_m",
  STRIPE_PRICE_STARTER_ANNUAL: "price_starter_y",
  STRIPE_PRICE_GROWTH_MONTHLY: "price_growth_m",
  STRIPE_PRICE_GROWTH_ANNUAL: "price_growth_y",
  STRIPE_PRICE_PRO: "price_pro_m",
  STRIPE_PRICE_PRO_ANNUAL: "price_pro_y",
};
beforeAll(() => Object.assign(process.env, PRICES));

const DAY = 86400;
const now = 1_790_000_000;

function sub(over: Record<string, unknown> = {}, item: Record<string, unknown> = {}): Stripe.Subscription {
  return {
    id: "sub_1",
    customer: "cus_1",
    status: "active",
    cancel_at: null,
    cancel_at_period_end: false,
    trial_end: null,
    metadata: {},
    items: { data: [{ id: "si_1", current_period_end: now + 20 * DAY, price: { id: "price_growth_m", recurring: { interval: "month" } }, ...item }] },
    ...over,
  } as unknown as Stripe.Subscription;
}

describe("price mapping", () => {
  it("maps each configured price to its plan and interval, and nothing else", () => {
    expect(planForPrice("price_growth_y")).toEqual({ plan: "growth", interval: "year" });
    expect(planForPrice("price_starter_m")).toEqual({ plan: "starter", interval: "month" });
    expect(planForPrice("price_unknown")).toBeNull();
    expect(planForPrice(null)).toBeNull();
    // The environment may hold the Product id instead of the Price id.
    process.env.STRIPE_PRICE_GROWTH_MONTHLY = "prod_growth";
    expect(planForPrice("price_whatever", "prod_growth")).toEqual({ plan: "growth", interval: "month" });
    process.env.STRIPE_PRICE_GROWTH_MONTHLY = "price_growth_m";
    expect(priceIdFor("pro", "year")).toBe("price_pro_y");
    expect(pricesConfigured()).toBe(true);
  });
});

describe("stateFromSubscription", () => {
  it("records the monthly price paid, so Pro's credits can follow it", () => {
    expect(stateFromSubscription(sub({}, { price: { id: "price_growth_m", unit_amount: 7999, recurring: { interval: "month" } } })).priceCents).toBe(7999);
    expect(stateFromSubscription(sub({}, { price: { id: "price_growth_m", unit_amount: 60000, recurring: { interval: "year" } } })).priceCents).toBe(5000);
    expect(stateFromSubscription(sub()).priceCents).toBeNull();
  });

  it("records half the price while the first-visit offer is active, and the full price from the first standard payment", () => {
    process.env.STRIPE_PRICE_PRO = "price_pro_m";
    const start = Date.parse("2027-01-25T10:00:00Z") / 1000;
    const pro = (period: string, metadata: Record<string, string> = { plan: "pro", visit_offer: "50pct-3mo", visit_offer_cents: "5000" }, unit = 9999) =>
      stateFromSubscription(sub({ start_date: start, metadata }, { current_period_start: Date.parse(`${period}T10:00:00Z`) / 1000, price: { id: "price_pro_m", unit_amount: unit, recurring: { interval: "month" } } })).priceCents;
    expect(pro("2027-01-25")).toBe(5000);
    expect(pro("2027-03-25")).toBe(5000);
    expect(pro("2027-04-25")).toBe(9999);
    // Switched to Scale while the coupon runs: half of that price.
    expect(pro("2027-03-25", undefined, 15999)).toBe(7999);
    // Launch members, November's full-price members and everyone else: the price as it is.
    for (const unit of [4999, 7999, 9999]) expect(pro("2027-01-25", { plan: "pro", launch_offer: "2026-12" }, unit)).toBe(unit);
    // The credits and the AI limit follow it.
    const credits = (cents: number | null) => monthlyCredits({ plan: "pro", priceCents: cents });
    expect([credits(pro("2027-01-25")), credits(pro("2027-04-25")), credits(7999), credits(4999)]).toEqual([4800, 7200, 7200, 4800]);
    expect(fullPriceCapUsd({ plan: "pro", priceCents: pro("2027-01-25") })).toBe(0);
    expect(fullPriceCapUsd({ plan: "pro", priceCents: pro("2027-04-25") })).toBeGreaterThan(0);
    expect(monthlyCredits({ plan: "scale", priceCents: pro("2027-03-25", undefined, 15999) })).toBe(9000);
  });

  it("a yearly price on the same product as the monthly one reads as yearly", () => {
    process.env.STRIPE_PRICE_GROWTH_MONTHLY = "prod_growth";
    try {
      const s = stateFromSubscription(sub({}, { price: { id: "price_new_y", product: "prod_growth", unit_amount: 41988, recurring: { interval: "year" } } }));
      expect(s.plan).toBe("growth");
      expect(s.interval).toBe("year");
      expect(s.priceCents).toBe(3499);
    } finally {
      process.env.STRIPE_PRICE_GROWTH_MONTHLY = "price_growth_m";
    }
  });

  it("derives the plan from the live price, with the renewal date from the item", () => {
    const s = stateFromSubscription(sub());
    expect(s.plan).toBe("growth");
    expect(s.interval).toBe("month");
    expect(s.status).toBe("active");
    expect(s.currentPeriodEnd).toBe(new Date((now + 20 * DAY) * 1000).toISOString());
    expect(s.cancelAt).toBeNull();
    expect(s.customerId).toBe("cus_1");
  });

  it("falls back to the subscription-level period end on older API shapes", () => {
    const s = stateFromSubscription(sub({ current_period_end: now + 5 * DAY }, { current_period_end: undefined }));
    expect(s.currentPeriodEnd).toBe(new Date((now + 5 * DAY) * 1000).toISOString());
  });

  it("keeps the plan while past due; a trial keeps its end date", () => {
    expect(stateFromSubscription(sub({ status: "past_due" })).plan).toBe("growth");
    const t = stateFromSubscription(sub({ status: "trialing", trial_end: now + 7 * DAY }));
    expect(t.plan).toBe("growth");
    expect(t.trialEnd).toBe(new Date((now + 7 * DAY) * 1000).toISOString());
  });

  it("means Free once the subscription has ended, with no cancellation pending", () => {
    for (const status of ["canceled", "unpaid", "incomplete_expired", "paused"]) {
      const s = stateFromSubscription(sub({ status, cancel_at_period_end: true }));
      expect(s.plan).toBe("free");
      expect(s.cancelAt).toBeNull();
    }
  });

  it("reports a scheduled cancellation at the period end, or at Stripe's explicit cancel_at", () => {
    const atEnd = stateFromSubscription(sub({ cancel_at_period_end: true }));
    expect(atEnd.plan).toBe("growth");
    expect(atEnd.cancelAt).toBe(atEnd.currentPeriodEnd);
    const explicit = stateFromSubscription(sub({ cancel_at: now + 3 * DAY }));
    expect(explicit.cancelAt).toBe(new Date((now + 3 * DAY) * 1000).toISOString());
  });

  it("recognises a subscription by its product when the environment holds product ids", () => {
    process.env.STRIPE_PRICE_PRO = "prod_pro";
    const s = stateFromSubscription(sub({}, { price: { id: "price_live_x", product: "prod_pro", recurring: { interval: "month" } } }));
    expect(s.plan).toBe("pro");
    process.env.STRIPE_PRICE_PRO = "price_pro_m";
  });

  it("leaves the plan alone for a price SOCIA does not sell", () => {
    const s = stateFromSubscription(sub({}, { price: { id: "price_mystery", recurring: { interval: "year" } } }));
    expect(s.plan).toBeNull();
    expect(s.interval).toBe("year");
  });
});

describe("billing info helpers", () => {
  const base: BillingInfo = { plan: "free", status: null, interval: null, currentPeriodEnd: null, cancelAt: null, trialEnd: null, hasCustomer: false, hasSubscription: false };
  it("treats trialing, active and past_due as live; canceled as not", () => {
    expect(hasLiveSubscription({ ...base, hasSubscription: true, status: "trialing" })).toBe(true);
    expect(hasLiveSubscription({ ...base, hasSubscription: true, status: "past_due" })).toBe(true);
    expect(hasLiveSubscription({ ...base, hasSubscription: true, status: "canceled" })).toBe(false);
    expect(hasLiveSubscription(base)).toBe(false);
  });
});
