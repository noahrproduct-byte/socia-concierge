import { describe, it, expect, beforeEach, vi } from "vitest";
import type Stripe from "stripe";
import { isAdvertisedPrice, planForPrice, priceIdFor, resolvePriceId } from "./stripe";

type P = { id: string; active: boolean; recurring: { interval: "month" | "year" } | null };
function fakeStripe(defaultPrice: P | null, list: P[]) {
  return {
    products: { retrieve: vi.fn(async () => ({ id: "prod_x", default_price: defaultPrice })) },
    prices: { list: vi.fn(async () => ({ data: list })) },
  } as unknown as Stripe;
}

describe("Growth's price under its Vercel spelling", () => {
  it("is read from STRIPE_PRICE_GRWOTH when STRIPE_PRICE_GROWTH isn't set", () => {
    const keep = { a: process.env.STRIPE_PRICE_GROWTH, b: process.env.STRIPE_PRICE_GROWTH_MONTHLY, c: process.env.STRIPE_PRICE_GRWOTH };
    delete process.env.STRIPE_PRICE_GROWTH; delete process.env.STRIPE_PRICE_GROWTH_MONTHLY;
    process.env.STRIPE_PRICE_GRWOTH = "price_growth_vercel";
    try {
      expect(priceIdFor("growth", "month")).toBe("price_growth_vercel");
      expect(planForPrice("price_growth_vercel")).toEqual({ plan: "growth", interval: "month" });
    } finally {
      for (const [k, v] of [["STRIPE_PRICE_GROWTH", keep.a], ["STRIPE_PRICE_GROWTH_MONTHLY", keep.b], ["STRIPE_PRICE_GRWOTH", keep.c]] as const) { if (v == null) delete process.env[k]; else process.env[k] = v; }
    }
  });
});

describe("resolving a plan's price from a product id", () => {
  beforeEach(() => { vi.resetModules(); });

  it("charges the product's default price", async () => {
    process.env.STRIPE_PRICE_STARTER = "prod_default_test";
    const s = fakeStripe({ id: "price_new19", active: true, recurring: { interval: "month" } }, [{ id: "price_old29", active: true, recurring: { interval: "month" } }]);
    expect(await resolvePriceId(s, "starter", "month")).toBe("price_new19");
  });

  it("falls back to an active monthly price when the default isn't one", async () => {
    process.env.STRIPE_PRICE_GROWTH = "prod_fallback_test";
    const s = fakeStripe({ id: "price_archived", active: false, recurring: { interval: "month" } }, [{ id: "price_year", active: true, recurring: { interval: "year" } }, { id: "price_49", active: true, recurring: { interval: "month" } }]);
    expect(await resolvePriceId(s, "growth", "month")).toBe("price_49");
  });

  it("uses a configured price id as is", async () => {
    process.env.STRIPE_PRICE_PRO = "price_direct";
    const s = fakeStripe(null, []);
    expect(await resolvePriceId(s, "pro", "month")).toBe("price_direct");
  });
});

describe("charging exactly the advertised price (launch offer, Noah 2026-12-20)", () => {
  type Full = { id: string; active: boolean; currency: string; unit_amount: number; tax_behavior: string | null; recurring: { interval: "month" | "year" }; product?: string };
  const pr = (id: string, cents: number, extra: Partial<Full> = {}): Full => ({ id, active: true, currency: "usd", unit_amount: cents, tax_behavior: "exclusive", recurring: { interval: "month" }, ...extra });
  const stripeWith = (list: Full[], own?: Full) => ({
    products: { retrieve: vi.fn() },
    prices: { list: vi.fn(async () => ({ data: list })), retrieve: vi.fn(async () => own) },
  }) as unknown as Stripe & { prices: { list: ReturnType<typeof vi.fn>; retrieve: ReturnType<typeof vi.fn> } };
  const ENV = ["STRIPE_PRICE_STARTER", "STRIPE_PRICE_STARTER_MONTHLY", "STRIPE_PRICE_SCALE", "STRIPE_PRICE_SCALE_MONTHLY"] as const;
  const keep: Record<string, string | undefined> = {};
  beforeEach(() => { for (const k of ENV) { keep[k] = process.env[k]; delete process.env[k]; } return () => { for (const k of ENV) { if (keep[k] == null) delete process.env[k]; else process.env[k] = keep[k]; } }; });

  it("picks the product's price at exactly the amount, before tax, whichever is the default", async () => {
    process.env.STRIPE_PRICE_STARTER = "prod_amount_a";
    const s = stripeWith([pr("price_std", 3999), pr("price_old", 2999), pr("price_incl", 1999, { tax_behavior: "inclusive" }), pr("price_launch", 1999), pr("price_year", 1999, { recurring: { interval: "year" } })]);
    expect(await resolvePriceId(s, "starter", "month", 1999)).toBe("price_launch");
    expect(await resolvePriceId(s, "starter", "month", 3999)).toBe("price_std");
  });
  it("finds nothing rather than another amount, a price with tax included, or an archived one", async () => {
    process.env.STRIPE_PRICE_STARTER = "prod_amount_b";
    const s = stripeWith([pr("price_old", 2999), pr("price_incl", 1999, { tax_behavior: "inclusive" }), pr("price_gone", 1999, { active: false }), pr("price_eur", 1999, { currency: "eur" })]);
    expect(await resolvePriceId(s, "starter", "month", 1999)).toBeNull();
  });
  it("remembers each amount on its own, so the switch to the standard price looks again", async () => {
    process.env.STRIPE_PRICE_STARTER = "prod_amount_c";
    const s = stripeWith([pr("price_launch", 1999), pr("price_std", 3999)]);
    expect(await resolvePriceId(s, "starter", "month", 1999)).toBe("price_launch");
    expect(await resolvePriceId(s, "starter", "month", 1999)).toBe("price_launch");
    expect(s.prices.list).toHaveBeenCalledTimes(1);
    expect(await resolvePriceId(s, "starter", "month", 3999)).toBe("price_std");
    expect(s.prices.list).toHaveBeenCalledTimes(2);
  });
  it("with a price id in the environment, uses it only at the right amount, and never another price the webhook couldn't map", async () => {
    process.env.STRIPE_PRICE_SCALE = "price_env_scale";
    const right = stripeWith([], pr("price_env_scale", 7999, { product: "prod_scale" }));
    expect(await resolvePriceId(right, "scale", "month", 7999)).toBe("price_env_scale");
    expect(planForPrice("price_env_scale", "prod_scale")).toEqual({ plan: "scale", interval: "month" });
    process.env.STRIPE_PRICE_SCALE = "price_env_scale_old";
    const old = stripeWith([pr("price_launch_s", 7999)], pr("price_env_scale_old", 11999, { product: "prod_scale" }));
    expect(await resolvePriceId(old, "scale", "month", 7999)).toBeNull();
    expect(old.prices.list).not.toHaveBeenCalled();
  });
  it("picks only prices the webhook maps back to the plan (product id in the environment)", async () => {
    process.env.STRIPE_PRICE_STARTER = "prod_maps_back";
    const s = stripeWith([pr("price_launch_m", 1999, { product: "prod_maps_back" })]);
    const id = await resolvePriceId(s, "starter", "month", 1999);
    expect(planForPrice(id, "prod_maps_back")).toEqual({ plan: "starter", interval: "month" });
  });
  it("says a price is the advertised one only when everything matches", () => {
    const good = pr("p", 4999);
    expect(isAdvertisedPrice(good, 4999, "month")).toBe(true);
    for (const bad of [pr("p", 7999), pr("p", 4999, { active: false }), pr("p", 4999, { currency: "eur" }), pr("p", 4999, { tax_behavior: "inclusive" }), pr("p", 4999, { tax_behavior: null }), pr("p", 4999, { recurring: { interval: "year" } })]) {
      expect(isAdvertisedPrice(bad, 4999, "month")).toBe(false);
    }
    expect(isAdvertisedPrice(null, 4999, "month")).toBe(false);
  });
});
