// Stripe: the server-side client and the mapping between SOCIA plans and the
// Prices Noah created in the Stripe Dashboard. Server only — never import this
// from a client component.
//
// Environment (Vercel; test-mode values first, live values when launching):
//   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
//   STRIPE_PRICE_STARTER, STRIPE_PRICE_GROWTH, STRIPE_PRICE_PRO, STRIPE_PRICE_SCALE (the monthly
//   Price id, or the Product id — the monthly price is then looked up; the
//   longer STRIPE_PRICE_<PLAN>_MONTHLY names are accepted too; Growth is also
//   read from STRIPE_PRICE_GRWOTH, the spelling it has in Vercel)
//   (optional, only if yearly prices are ever created: STRIPE_PRICE_<PLAN>_ANNUAL)
import Stripe from "stripe";
import { PLAN_ORDER, type BillingInterval, type PlanId } from "@/lib/plans";

let client: Stripe | null = null;

/** The Stripe client, or null when the secret key is not configured. */
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  if (!client) client = new Stripe(key);
  return client;
}

export type PaidPlan = Exclude<PlanId, "free">;

// Each price can be set under either name; the first one found wins.
const PRICE_ENV: Record<PaidPlan, Record<BillingInterval, string[]>> = {
  starter: { month: ["STRIPE_PRICE_STARTER", "STRIPE_PRICE_STARTER_MONTHLY"], year: ["STRIPE_PRICE_STARTER_ANNUAL"] },
  growth: { month: ["STRIPE_PRICE_GROWTH", "STRIPE_PRICE_GROWTH_MONTHLY", "STRIPE_PRICE_GRWOTH"], year: ["STRIPE_PRICE_GROWTH_ANNUAL"] },
  pro: { month: ["STRIPE_PRICE_PRO", "STRIPE_PRICE_PRO_MONTHLY"], year: ["STRIPE_PRICE_PRO_ANNUAL"] },
  scale: { month: ["STRIPE_PRICE_SCALE", "STRIPE_PRICE_SCALE_MONTHLY"], year: ["STRIPE_PRICE_SCALE_ANNUAL"] },
};

export const isPaidPlan = (p: string): p is PaidPlan => p === "starter" || p === "growth" || p === "pro" || p === "scale";
export const isBillingInterval = (i: string): i is BillingInterval => i === "month" || i === "year";

/** The configured id for a plan and interval: a Price (price_…) or, as pasted
 *  from the product page, a Product (prod_…). null when not configured. */
export function priceIdFor(plan: PaidPlan, interval: BillingInterval): string | null {
  for (const name of PRICE_ENV[plan][interval]) {
    const v = process.env[name]?.trim();
    if (v) return v;
  }
  return null;
}

export const isProductId = (id: string | null | undefined): boolean => Boolean(id && id.startsWith("prod_"));

// Resolved prices are cached briefly, so a new default price in the
// Dashboard takes effect within minutes without a redeploy.
const resolved = new Map<string, { id: string; at: number }>();
const RESOLVE_TTL_MS = 10 * 60_000;

type PriceShape = { active?: boolean; unit_amount?: number | null; currency?: string; tax_behavior?: string | null; recurring?: { interval?: string } | null };

/** Is this the price the pricing page advertises: active, USD, this interval, exactly `wantCents`,
 *  and before tax (Managed Payments adds sales tax; the page says "before sales tax"). Checkout
 *  refuses, and nothing is charged, when it isn't. */
export function isAdvertisedPrice(p: PriceShape | null | undefined, wantCents: number, interval: BillingInterval): boolean {
  return Boolean(p && p.active && p.currency === "usd" && p.recurring?.interval === interval && p.unit_amount === wantCents && p.tax_behavior === "exclusive");
}

/** The Price to charge for a plan: the configured price, or the product's
 *  active recurring price for that interval (looked up once, then remembered).
 *  With `wantCents` (monthly plans: lib/launch.ts priceNowCents), only an
 *  active tax-exclusive price at exactly that amount on the plan's product
 *  (or the configured price id itself, only at that amount), so checkout always
 *  charges what the pricing page shows; null when Stripe has no such price. */
export async function resolvePriceId(stripe: Stripe, plan: PaidPlan, interval: BillingInterval, wantCents?: number | null): Promise<string | null> {
  const configured = priceIdFor(plan, interval);
  if (!configured) return null;
  if (!isProductId(configured) && wantCents == null) return configured;
  const key = `${configured}:${interval}:${wantCents ?? "default"}`;
  const hit = resolved.get(key);
  if (hit && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.id;
  if (wantCents != null) {
    // Both the launch and the standard price live on the product (lib/launch.ts): the amount picks one.
    // A price id in the environment is used only at the right amount: the webhook (planForPrice)
    // knows a plan by that id or a product id, so another price of its product would map to no plan.
    if (!isProductId(configured)) {
      const own = await stripe.prices.retrieve(configured);
      if (!isAdvertisedPrice(own, wantCents, interval)) return null;
      resolved.set(key, { id: own.id, at: Date.now() });
      return own.id;
    }
    const prices = await stripe.prices.list({ product: configured, active: true, type: "recurring", limit: 100 });
    const pick = prices.data.find((p) => isAdvertisedPrice(p, wantCents, interval)) ?? null;
    if (!pick) return null;
    resolved.set(key, { id: pick.id, at: Date.now() });
    return pick.id;
  }
  // The product's default price wins when it is an active price for this
  // interval: that is the one marked "Default" in the Dashboard. Otherwise
  // the newest active price for the interval.
  const product = await stripe.products.retrieve(configured, { expand: ["default_price"] });
  const dp = product.default_price && typeof product.default_price === "object" ? product.default_price : null;
  if (dp && dp.active && dp.recurring?.interval === interval) {
    resolved.set(key, { id: dp.id, at: Date.now() });
    return dp.id;
  }
  const prices = await stripe.prices.list({ product: configured, active: true, type: "recurring", limit: 20 });
  const match = prices.data.find((p) => p.recurring?.interval === interval) ?? null;
  if (!match) return null;
  resolved.set(key, { id: match.id, at: Date.now() });
  return match.id;
}

/** The plan and interval a subscription item stands for, matched by its Price
 *  id or by its Product id (whichever the environment holds). null when SOCIA
 *  does not sell it. */
export function planForPrice(priceId: string | null | undefined, productId?: string | null): { plan: PaidPlan; interval: BillingInterval } | null {
  if (!priceId && !productId) return null;
  for (const plan of PLAN_ORDER) {
    if (!isPaidPlan(plan)) continue;
    for (const interval of ["month", "year"] as const) {
      const configured = priceIdFor(plan, interval);
      if (!configured) continue;
      if (configured === priceId || (productId && configured === productId)) return { plan, interval };
    }
  }
  return null;
}

/** Every price the pricing page sells (the monthly ones) is configured. */
export function pricesConfigured(): boolean {
  return (["starter", "growth", "pro"] as const).every((p) => priceIdFor(p, "month"));
}
