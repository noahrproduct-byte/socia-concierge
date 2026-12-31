// The plans' monthly prices, and the 50% launch offer (Noah, 2026-12-20), now
// over. While it ran, every paid plan sold at half its standard price, and
// whoever joined keeps that price for as long as they stay subscribed. New
// members pay the standard price; the first-visit offer (lib/visitOffer.ts) is
// the discount since.
//
// Both prices exist in Stripe on each plan's monthly product.
// Checkout charges the price that matches priceNow() (lib/stripe.ts
// resolvePriceId picks the product's active monthly price at that amount), so
// the switch at the end needs no change in Stripe or in the code, and a
// subscription keeps the Stripe price it started on. The billing check
// (lib/billingCheck.ts) says when either price is missing.
//
// The page said the offer ran to January 20, 2027. Noah ended it early on
// 2026-12-31, knowing that, for the first-visit offer. (An earlier launch,
// November 15 to 17, 2026, at the same prices, also ended before its date.)
// Client-safe and pure.
import type { PlanId } from "./plans";

export type PaidPlanId = Exclude<PlanId, "free">;

/** The first moment after the offer: midnight starting December 31, 2026, Central time (in practice, when this went live). */
export const LAUNCH_ENDS_AT = Date.parse("2026-12-31T00:00:00-06:00");

/** How the last day reads in copy. */
export const LAUNCH_END_TEXT = "December 30, 2026";
/** The day the standard prices start for new members. */
export const STANDARD_FROM_TEXT = "December 31, 2026";
/** The offer's terms told its members that a plan change after this day takes that day's price. That promise stands. */
export const LAUNCH_SWITCH_UNTIL_TEXT = "January 20, 2027";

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

const cents = (usd: number) => Math.round(usd * 100);

/** The monthly price a new member pays right now, in USD (0 for Free). */
export function priceNow(plan: PlanId, now: number = Date.now()): number {
  if (plan === "free") return 0;
  return launchOn(now) ? LAUNCH_PRICE[plan] : STANDARD_PRICE[plan];
}

/** The same, in cents, as Stripe states it. */
export const priceNowCents = (plan: PlanId, now: number = Date.now()): number => cents(priceNow(plan, now));

/** Whether a subscription's price is a plan's launch price (this offer's, or November's, which was the same). */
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
