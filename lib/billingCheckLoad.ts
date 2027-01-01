// Reads, from Stripe, the facts lib/billingCheck.ts judges: each plan's price
// and product, the webhook endpoints and the Customer Portal configuration.
// Read-only; returns no secret. Server only.
import type Stripe from "stripe";
import { getStripe, priceIdFor, isProductId, resolvePriceId, type PaidPlan } from "./stripe";
import { STANDARD_PRICE, isLaunchPrice, launchOn, priceNowCents } from "./launch";
import { SALE_ORDER, checkoutAvailable, type PlanId } from "./plans";
import { couponProblems } from "./visitOffer";
import { previewOfferPrices, readVisitCoupon, visitCouponId } from "./visitOfferServer";
import type { BillingFacts, PriceFacts, PromoFacts } from "./billingCheck";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

function keyMode(): BillingFacts["keyMode"] {
  const k = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (!k) return "missing";
  return /^(sk|rk)_live_/.test(k) ? "live" : "test";
}

async function priceFacts(stripe: Stripe, plan: PaidPlan, interval: "month" | "year" = "month"): Promise<PriceFacts> {
  const configured = priceIdFor(plan, interval);
  if (!configured) return { plan, configured: "missing", price: null, product: null, error: null };
  try {
    // Monthly: the price checkout charges now (the product's active price at the advertised amount), as checkout picks it.
    const priceId = await resolvePriceId(stripe, plan, interval, interval === "month" ? priceNowCents(plan) : null);
    const price = priceId ? await stripe.prices.retrieve(priceId, { expand: ["product"] }) : null;
    const stdId = interval === "month" && launchOn() ? await resolvePriceId(stripe, plan, "month", Math.round(STANDARD_PRICE[plan] * 100)) : null;
    const std = stdId ? await stripe.prices.retrieve(stdId) : null;
    const prod = price && typeof price.product === "object" && !("deleted" in price.product && price.product.deleted) ? (price.product as Stripe.Product)
      : isProductId(configured) ? await stripe.products.retrieve(configured) : null;
    const taxCode = prod?.tax_code == null ? null : typeof prod.tax_code === "string" ? prod.tax_code : prod.tax_code.id;
    return {
      plan, configured: isProductId(configured) ? "product" : "price", error: null,
      price: price ? { id: price.id, active: price.active, currency: price.currency, unitAmount: price.unit_amount, interval: price.recurring?.interval ?? null, taxBehavior: price.tax_behavior ?? null } : null,
      ...(interval === "month" && launchOn() ? { standard: std ? { id: std.id, active: std.active, currency: std.currency, unitAmount: std.unit_amount, interval: std.recurring?.interval ?? null, taxBehavior: std.tax_behavior ?? null } : null } : {}),
      product: prod ? { id: prod.id, name: prod.name, active: prod.active, taxCode } : null,
    };
  } catch (e) {
    return { plan, configured: isProductId(configured) ? "product" : "price", price: null, product: null, error: msg(e) };
  }
}

/** The launch prices among the monthly prices of the plans' products, archived ones too; null when Stripe can't say. */
async function launchPriceIds(stripe: Stripe, prices: PriceFacts[]): Promise<string[] | null> {
  try {
    const lists = await Promise.all(prices.filter((p) => p.product).map(async (p) =>
      (await stripe.prices.list({ product: p.product!.id, limit: 100 })).data.filter((x) => x.recurring?.interval === "month" && isLaunchPrice(p.plan, x.unit_amount)).map((x) => x.id)));
    return lists.flat();
  } catch {
    return null;
  }
}

/** The first-visit coupon and, when it is right, what each plan costs with it (Stripe's preview; nothing is created). */
async function visitCouponFacts(stripe: Stripe, id: string): Promise<NonNullable<BillingFacts["visitCoupon"]>> {
  try {
    const coupon = await readVisitCoupon(stripe, id);
    if (couponProblems(coupon).length) return { coupon, error: null };
    return await previewOfferPrices(stripe, id).then((prices) => ({ coupon, error: null, prices }), (e) => ({ coupon, error: null, prices: null, pricesError: msg(e) }));
  } catch (e) {
    return { coupon: null, error: msg(e) };
  }
}

export async function loadBillingFacts(appUrl: string): Promise<BillingFacts> {
  const stripe = getStripe();
  const base: BillingFacts = {
    keyMode: keyMode(), checkoutSwitch: checkoutAvailable(), webhookSecretSet: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
    appUrl, prices: [], webhooks: null, portal: null, errors: [],
  };
  if (!stripe) return base;
  const paid = SALE_ORDER.filter((p): p is Exclude<PlanId, "free"> => p !== "free");
  const couponId = visitCouponId();
  const [prices, yearly, hooks, portal, promos, visitCoupon] = await Promise.all([
    Promise.all(paid.map((p) => priceFacts(stripe, p))),
    Promise.all(paid.map((p) => priceFacts(stripe, p, "year"))),
    stripe.webhookEndpoints.list({ limit: 50 }).then((r) => r.data.map((w) => ({ url: w.url, status: w.status, events: w.enabled_events })), (e) => { base.errors.push(`Webhook endpoints: ${msg(e)}`); return null; }),
    // The product list is left out of the response unless asked for.
    stripe.billingPortal.configurations.list({ active: true, limit: 20, expand: ["data.features.subscription_update.products"] }).then((r) => {
      const c = r.data.find((x) => x.is_default) ?? null;
      if (!c) return null;
      const f = c.features;
      return {
        active: c.active, isDefault: c.is_default,
        updateEnabled: f.subscription_update.enabled, productIds: (f.subscription_update.products ?? []).map((p) => p.product),
        productPrices: Object.fromEntries((f.subscription_update.products ?? []).map((p) => [p.product, p.prices ?? []])),
        updateProration: f.subscription_update.proration_behavior ?? null,
        cancelEnabled: f.subscription_cancel.enabled, cancelMode: f.subscription_cancel.mode ?? null,
        cardUpdate: f.payment_method_update.enabled,
      };
    }, (e) => { base.errors.push(`Customer Portal: ${msg(e)}`); return null; }),
    stripe.promotionCodes.list({ active: true, limit: 20, expand: ["data.promotion.coupon"] }).then((r) => r.data.map((pc): PromoFacts => {
      const c = pc.promotion?.coupon && typeof pc.promotion.coupon === "object" ? pc.promotion.coupon : null;
      return {
        code: pc.code, percentOff: c?.percent_off ?? null, amountOff: c?.amount_off ?? null,
        duration: c?.duration ?? "unknown", durationMonths: c?.duration_in_months ?? null,
        expiresAt: pc.expires_at ?? c?.redeem_by ?? null,
        maxRedemptions: pc.max_redemptions ?? c?.max_redemptions ?? null,
        timesRedeemed: pc.times_redeemed, firstTimeOnly: Boolean(pc.restrictions?.first_time_transaction),
        couponValid: c?.valid ?? false, appliesTo: c?.applies_to?.products ?? [],
      };
    }), () => null),
    couponId ? visitCouponFacts(stripe, couponId) : null,
  ]);
  // Once the launch offer is over, a launch price must not be left in plan switching.
  const withLaunch = portal && !launchOn() ? { ...portal, launchPriceIds: await launchPriceIds(stripe, prices) } : portal;
  return { ...base, prices, yearly, webhooks: hooks, portal: withLaunch, promos, visitCoupon };
}
