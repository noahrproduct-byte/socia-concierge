// The first-visit offer (Noah, 2026-12-31): 50% off a paid monthly plan for the
// first 3 months. A new visitor has five minutes from arriving to create an
// account, and redeems the offer by choosing a plan as part of signing up. It
// replaced the dated launch offer (lib/launch.ts).
//
// The clock is real: the window starts once per visitor, in a cookie the server
// signs (lib/visitOfferServer.ts), and is never restarted. The server's time
// decides everything; the page only draws the time left from it.
//
// Pure and client-safe: no cookie, no database, no Stripe.
import { STANDARD_PRICE, type PaidPlanId } from "./launch";
import { MONTHLY_CREDITS } from "./credits/config";
import { TRIAL_CREDITS, TRIAL_DAYS, TRIAL_PLAN } from "./trial";

export const OFFER_PERCENT_OFF = 50;
export const OFFER_MONTHS = 3;

/** How long a visitor has to create an account. */
export const OFFER_WINDOW_MS = 5 * 60_000;
/** Time for a form sent at the last second to arrive. The page doesn't mention it. */
export const SIGNUP_GRACE_MS = 60_000;
/** The most signing up may take, counted from the account's creation: room to confirm an email and pay. */
export const CLAIM_MS = 60 * 60_000;

/** The terms, always shown beside the clock. */
export const OFFER_TERMS = [
  "Create your free account before the time runs out and choose a paid monthly plan as you sign up, within the hour.",
  `${OFFER_PERCENT_OFF}% off your first ${OFFER_MONTHS} months, then the standard price.`,
  "One offer per visitor. When the time runs out, it does not come back.",
] as const;
/** What else holds, wherever the offer is taken up. */
export const OFFER_FINE = "It can't be combined with a promo code. Billed monthly in USD, before sales tax.";
/** For someone who has the offer: what ends it early. */
export const OFFER_ENDS_ON_FREE = "Finishing sign-up on Free ends this offer.";

/** The first moment after a visitor's window. */
export const windowEnd = (startMs: number): number => startMs + OFFER_WINDOW_MS;
export const windowOpen = (startMs: number, now: number): boolean => now < windowEnd(startMs);

/** When an account's claim ends at the latest: an hour after the account was created. null when that isn't known. */
export function claimUntil(createdAt: string | null | undefined): number | null {
  const made = Date.parse(createdAt ?? "");
  return Number.isFinite(made) ? made + CLAIM_MS : null;
}

/** Whether an account was created inside this visitor's window (plus the grace for the form to send). */
export function qualifies(createdAt: string | null | undefined, startMs: number): boolean {
  const made = Date.parse(createdAt ?? "");
  return Number.isFinite(made) && made >= startMs && made <= windowEnd(startMs) + SIGNUP_GRACE_MS;
}

/** A monthly amount with the offer, in cents: the discount rounded to the nearest cent, as Stripe's coupon is expected to be. */
export const withOfferCents = (fullCents: number): number => fullCents - Math.round((fullCents * OFFER_PERCENT_OFF) / 100);

/** A plan's monthly price with the offer, in cents. */
export const offerPriceCents = (plan: PaidPlanId): number => withOfferCents(Math.round(STANDARD_PRICE[plan] * 100));

/** "$19.99", from cents. */
export const centsText = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** The trial's terms for someone who also has the offer, in the order things happen: free, half price, standard. */
export function trialOfferTerms(): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const plan = TRIAL_PLAN as PaidPlanId;
  return `${TRIAL_DAYS} days free, with ${n(TRIAL_CREDITS)} AI credits to try it. Then ${centsText(offerPriceCents(plan))} a month for your first ${OFFER_MONTHS} months, with the full ${n(MONTHLY_CREDITS[plan])} credits a month. After that, $${STANDARD_PRICE[plan]} a month. Cancel in the first ${TRIAL_DAYS} days and nothing is charged.`;
}

/** What POST /api/offer answers. Only "open" and "claimed" show anything. Times are the server's, in ms. */
export type OfferView =
  /** No offer for this person, or it isn't set up. */
  | { status: "off" }
  | { status: "open"; now: number; endsAt: number }
  /** The five minutes ran out without an account. */
  | { status: "over" }
  | { status: "claimed"; now: number; until: number }
  /** The hour ran out, or sign-up was finished on Free. */
  | { status: "expired" };

/** The live offers: the ones a page shows. */
export type LiveOffer = Extract<OfferView, { status: "open" | "claimed" }>;

/**
 * Milliseconds left, from the server's clock and the time passed here since it was asked. `elapsed`
 * is a duration, so a device whose clock is wrong sees the right time left. Never below zero.
 */
export const msLeft = (v: LiveOffer, elapsed: number): number =>
  Math.max(0, (v.status === "open" ? v.endsAt : v.until) - v.now - Math.max(0, elapsed));

/** "4:32", "0:07". */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The parts of a Stripe coupon that decide whether it is this offer. */
export type CouponFacts = {
  valid: boolean;
  percentOff: number | null;
  amountOff: number | null;
  duration: string;
  durationMonths: number | null;
  /** Products it is limited to; empty = every product. */
  appliesTo: string[];
  /** Its own end (unix seconds) and cap, when it has them. */
  redeemBy: number | null;
  maxRedemptions: number | null;
};

/** What is wrong with the coupon; empty when it is exactly the offer the page states. */
export function couponProblems(c: CouponFacts): string[] {
  return [
    !c.valid ? "the coupon is no longer valid" : null,
    c.amountOff ? "it takes a fixed amount off, not a percentage"
      : c.percentOff !== OFFER_PERCENT_OFF ? `it takes ${c.percentOff ?? "an unknown"}% off, not ${OFFER_PERCENT_OFF}%` : null,
    c.duration !== "repeating" ? `its duration is "${c.duration}", not "repeating" for ${OFFER_MONTHS} months`
      : c.durationMonths !== OFFER_MONTHS ? `it lasts ${c.durationMonths ?? "an unknown number of"} months, not ${OFFER_MONTHS}` : null,
    c.appliesTo.length ? "it is limited to some products" : null,
  ].filter((x): x is string => x !== null);
}

/** What the server knows of an account's claim. unknown: it couldn't be read. */
export type Claim = { state: "none" } | { state: "claimed"; until: number } | { state: "expired" } | { state: "unknown" };

export type CheckoutOffer =
  | { use: "none" }
  | { use: "offer"; until: number }
  /** Charge nothing and say so: the person was promised the offer and it can't be given or checked now. */
  | { use: "refuse"; why: "claim" | "history" | "coupon" };

/**
 * What a checkout does about the offer. A person with a live claim gets the offer or a refusal, never
 * the standard price in silence. `firstSubscription` is null when Stripe couldn't be asked.
 */
export function offerAtCheckout(i: { interval: string; claim: Claim; now: number; firstSubscription: boolean | null; couponReady: boolean }): CheckoutOffer {
  if (i.interval !== "month" || i.firstSubscription === false) return { use: "none" };
  if (i.claim.state === "unknown") return { use: "refuse", why: "claim" };
  if (i.claim.state !== "claimed" || i.now >= i.claim.until) return { use: "none" };
  if (i.firstSubscription === null) return { use: "refuse", why: "history" };
  if (!i.couponReady) return { use: "refuse", why: "coupon" };
  return { use: "offer", until: i.claim.until };
}

/** When a Checkout page opened with the offer stops taking payment, in Stripe's seconds: when the claim
 *  ends, but no sooner than Stripe's minimum allows (30 minutes after the page is made). */
export function offerCheckoutExpiresAt(until: number, now: number): number {
  const sec = (ms: number) => Math.floor(ms / 1000);
  return Math.max(sec(now) + 31 * 60, sec(until));
}
