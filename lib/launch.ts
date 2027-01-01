// The 50% launch offer (Noah, 2026-12-20). Until the end of January 20, 2027
// (Central time, where SOCIA LLC is), every paid plan sells at half its
// standard price, and whoever joins in that month keeps that price for as long
// as they stay subscribed. From January 21, 2027, new members pay the standard
// price.
//
// Both prices exist in Stripe on each plan's monthly product from the start.
// Checkout charges the price that matches priceNow() (lib/stripe.ts
// resolvePriceId picks the product's active monthly price at that amount), so
// the switch at the end needs no change in Stripe or in the code, and a
// subscription keeps the Stripe price it started on. The billing check
// (lib/billingCheck.ts) says when either price is missing.
//
// An earlier launch (November 15 to 17, 2026, at the same launch prices) ended
// before the date its page showed. This one ends on the date it states.
// No countdown and no scarcity: the end date is the only term shown, and it is
// kept. The moment it ends, the first-visit offer starts (lib/visitOffer.ts).
// Client-safe and pure.
import type { PlanId } from "./plans";

export type PaidPlanId = Exclude<PlanId, "free">;

/** The first moment after the offer: midnight starting January 21, 2027, Central time. */
export const LAUNCH_ENDS_AT = Date.parse("2027-01-21T00:00:00-06:00");

/** How the last day reads in copy. */
export const LAUNCH_END_TEXT = "January 20, 2027";
/** The day the standard prices start for new members. */
export const STANDARD_FROM_TEXT = "January 21, 2027";
export const LAUNCH_END_LONG = "January 20, 2027 at 11:59 PM Central time";

/** The offer, as a whole percent off the standard price. */
export const LAUNCH_PERCENT_OFF = 50;

/** The standard monthly price, in USD: what new members pay once the offer ends. */
export const STANDARD_PRICE: Record<PaidPlanId, number> = {
  starter: 39.99,
  growth: 69.99,
  pro: 99.99,
  scale: 159.99,
};

/** The launch price, in USD: half the standard price, rounded down to the cent, so the saving is never under 50%. */
export const LAUNCH_PRICE: Record<PaidPlanId, number> = {
  starter: 19.99,
  growth: 34.99,
  pro: 49.99,
  scale: 79.99,
};

export const launchOn = (now: number = Date.now()): boolean => now < LAUNCH_ENDS_AT;

/** Milliseconds until the offer ends, 0 once it has. The server sends it with a page, so the page needn't trust the device's clock. */
export const launchLeft = (now: number = Date.now()): number => Math.max(0, LAUNCH_ENDS_AT - now);

const cents = (usd: number) => Math.round(usd * 100);

/** A plan's monthly price in cents, during the offer or after it. */
export const periodCents = (plan: PlanId, launch: boolean): number => (plan === "free" ? 0 : cents((launch ? LAUNCH_PRICE : STANDARD_PRICE)[plan]));

/** The monthly price a new member pays right now, in USD (0 for Free). */
export function priceNow(plan: PlanId, now: number = Date.now()): number {
  if (plan === "free") return 0;
  return launchOn(now) ? LAUNCH_PRICE[plan] : STANDARD_PRICE[plan];
}

/** The same, in cents, as Stripe states it. */
export const priceNowCents = (plan: PlanId, now: number = Date.now()): number => cents(priceNow(plan, now));

/** The crossed-out standard price beside a plan's launch price while the offer runs, or null (Free, after the offer). */
export function launchFullPrice(plan: PlanId, now: number = Date.now()): number | null {
  if (plan === "free" || !launchOn(now)) return null;
  return STANDARD_PRICE[plan] > LAUNCH_PRICE[plan] ? STANDARD_PRICE[plan] : null;
}

/** Dollars a launch member saves each month against the standard price ($20 for Starter). */
export const launchSaving = (plan: PaidPlanId): number => (cents(STANDARD_PRICE[plan]) - cents(LAUNCH_PRICE[plan])) / 100;

/** Whether a subscription's price is a plan's launch price (this offer's, or November's, which was the same). The
 *  first-visit offer's half price can be the same amount: a caller rules that out first (components/settings/PlanBilling.tsx). */
export const isLaunchPrice = (plan: PlanId, priceCents: number | null | undefined): boolean =>
  plan !== "free" && priceCents != null && priceCents === cents(LAUNCH_PRICE[plan]);

/** When a Checkout page opened during the offer stops taking payment, in Stripe's seconds: at the
 *  offer's end, so nobody starts paying the launch price after it, but no sooner than Stripe's
 *  minimum (30 minutes) and no later than its maximum (24 hours). null after the offer. */
export function checkoutExpiresAt(now: number = Date.now()): number | null {
  if (!launchOn(now)) return null;
  const sec = (ms: number) => Math.floor(ms / 1000);
  return Math.min(sec(now) + 24 * 3600 - 60, Math.max(sec(now) + 31 * 60, sec(LAUNCH_ENDS_AT)));
}

/** "$20", "$19.99": whole dollars without cents. */
export const usdText = (n: number): string => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
