// The first-visit offer (Noah, 2026-12-31): 50% off a paid monthly plan for the
// first 3 months. A new visitor has five minutes from arriving to create an
// account, and redeems the offer by choosing a plan as part of signing up. It
// starts the moment the dated launch offer ends (lib/launch.ts launchOn): never
// both, and until then this is off for everyone.
//
// The clock is real: the window starts once per visitor, in a cookie the server
// signs (lib/visitOfferServer.ts), and is never restarted. The server's time
// decides everything; the page only draws the time left from it.
//
// Pure and client-safe: no cookie, no database, no Stripe.
import { STANDARD_PRICE, type PaidPlanId } from "./launch";
import { FULL_PRICE_CREDITS, MONTHLY_CREDITS } from "./credits/config";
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
  "One offer per visitor. Finishing sign-up on the free plan ends it. When the time runs out, it does not come back.",
] as const;
const n = (x: number | undefined) => (x ?? 0).toLocaleString("en-US");
/** The credits that go with each price (lib/billing.ts records what is paid; planCredits follows it). */
export const OFFER_CREDITS = `At half price, Pro comes with ${n(MONTHLY_CREDITS.pro)} AI credits a month and Scale with ${n(MONTHLY_CREDITS.scale)}. At the standard price they come with ${n(FULL_PRICE_CREDITS.pro)} and ${n(FULL_PRICE_CREDITS.scale)}.`;
/** What else holds, wherever the offer is taken up. */
export const OFFER_FINE = "It can't be combined with a promo code. Billed monthly in USD, before sales tax.";
/** For someone who has the offer: what ends it early. */
export const OFFER_ENDS_ON_FREE = "Finishing sign-up on the free plan ends it.";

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

/** Each plan's monthly price with the offer, in cents, as Stripe works it out (lib/visitOfferServer.ts visitOfferPrices). */
export type OfferPrices = Partial<Record<PaidPlanId, number>>;

/** A plan's standard monthly price, in cents. */
export const standardCents = (plan: PaidPlanId): number => Math.round(STANDARD_PRICE[plan] * 100);

/** "$19.99", from cents. */
export const centsText = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** The trial's terms for someone who also has the offer, in the order things happen: free, half price, standard. */
export function trialOfferTerms(halfCents: number): string {
  const plan = TRIAL_PLAN as PaidPlanId;
  return `${TRIAL_DAYS} days free, with ${n(TRIAL_CREDITS)} AI credits to try it. Then ${centsText(halfCents)} a month for your first ${OFFER_MONTHS} months, with the full ${n(MONTHLY_CREDITS[plan])} credits a month. After that, $${STANDARD_PRICE[plan]} a month. Cancel in the first ${TRIAL_DAYS} days and nothing is charged.`;
}

/** What POST /api/offer answers. Only "open" and "claimed" show anything. Times are the server's, in ms. */
export type OfferView =
  /** The launch offer still runs, for this long. Any other answer means it is over. */
  | { status: "launch"; endsIn: number }
  /** No offer for this person, or it isn't set up. */
  | { status: "off" }
  | { status: "open"; now: number; endsAt: number; prices: OfferPrices }
  /** The five minutes ran out without an account, or the account made in them has used the offer up. */
  | { status: "over" }
  /** Signed out: a confirmed account made in this browser has the offer until then, so nobody else can get it. */
  | { status: "taken"; now: number; until: number }
  | { status: "claimed"; now: number; until: number; prices: OfferPrices }
  /** The hour ran out, or sign-up was finished on Free. */
  | { status: "expired" };

/** The live offers: the ones a page shows. */
export type LiveOffer = Extract<OfferView, { status: "open" | "claimed" }>;
/** The answers with an end, which a page stops showing then. */
export type TimedOffer = Extract<OfferView, { status: "open" | "claimed" | "taken" }>;

/**
 * Milliseconds left, from the server's clock and the time passed here since it was asked. `elapsed`
 * is a duration, so a device whose clock is wrong sees the right time left. Never below zero.
 */
export const msLeft = (v: TimedOffer, elapsed: number): number =>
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
  /** The standard price. */
  | { use: "none" }
  /** The coupon: the first months at `cents`. */
  | { use: "offer"; until: number; cents: number }
  /** Whether the person has the offer can't be told now, and the page didn't show the standard price: charge nothing and say so. */
  | { use: "refuse"; why: "claim" | "history" };

/**
 * What a checkout does about the offer. The caller then compares the amount with the one the page showed
 * (priceMoved), so nobody is moved to another price in silence. `firstSubscription` is null when Stripe
 * couldn't be asked; `offerCents` is null when the coupon isn't ready, which means the standard price for
 * everyone; `shown` is the amount the page showed, null when the request didn't say.
 */
export function offerAtCheckout(i: { interval: string; claim: Claim; now: number; firstSubscription: boolean | null; offerCents: number | null; shown: number | null; standard: number }): CheckoutOffer {
  if (i.interval !== "month" || i.firstSubscription === false) return { use: "none" };
  // A page that showed the standard price is taken at its word: an outage doesn't stop that sale.
  const unsure = (why: "claim" | "history"): CheckoutOffer => (i.shown === i.standard ? { use: "none" } : { use: "refuse", why });
  if (i.claim.state === "unknown") return unsure("claim");
  if (i.claim.state !== "claimed" || i.now >= i.claim.until || i.offerCents == null) return { use: "none" };
  if (i.firstSubscription === null) return unsure("history");
  return { use: "offer", until: i.claim.until, cents: i.offerCents };
}

/** Whether the page showed another monthly amount than checkout would charge now. A request that didn't say isn't compared. */
export const priceMoved = (shown: number | null, now: number): boolean => shown !== null && shown !== now;

/** What the person reads then: the amount that applies, with nothing charged. */
export function priceMovedText(planName: string, cents: number, thenCents: number | null): string {
  return `${planName} is ${centsText(cents)} a month${thenCents == null ? "" : ` for your first ${OFFER_MONTHS} months, then ${centsText(thenCents)} a month`}, not the price this page showed. Nothing was charged. Choose ${planName} again to continue at ${centsText(cents)}.`;
}

/** Why no new Checkout page was made (lib/visitOfferServer.ts closeOfferPages). */
export type PagesLeft = "unchecked" | "open";
/**
 * What the person reads then. unchecked: nobody knows of an earlier page, so none is mentioned. open: there is one,
 * and it may have just been completed, with a payment or only a trial. Neither says that nothing was charged.
 */
export const PAGES_LEFT_TEXT: Record<PagesLeft, string> = {
  unchecked: "We couldn't start the checkout. Try again in a minute.",
  open: "A checkout page you opened earlier couldn't be closed, so we didn't open a new one. If you just finished on that page, your plan will show here soon. Otherwise try again in a minute.",
};

/** What checkout writes on a subscription that starts with the offer (Stripe metadata). */
export const OFFER_META = { key: "visit_offer", value: `${OFFER_PERCENT_OFF}pct-${OFFER_MONTHS}mo`, cents: "visit_offer_cents" } as const;

/** The same day and time `months` later (UTC, Stripe's seconds), or the month's last day when it is shorter. */
function addMonths(sec: number, months: number): number {
  const d = new Date(sec * 1000);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return Math.floor(d.getTime() / 1000);
}

/** A subscription, as far as the offer is concerned (Stripe's seconds). */
export type OfferSubscription = { metadata?: Record<string, string> | null; start_date?: number | null };

/** When a subscription's half price ends: three months from its start, as the coupon counts them. null when it never had the offer, or its start isn't known. */
export function halfPriceEnds(sub: OfferSubscription): number | null {
  return sub.metadata?.[OFFER_META.key] && sub.start_date ? addMonths(sub.start_date, OFFER_MONTHS) : null;
}

/**
 * The first payment on or after the coupon's end, so the first at the standard price. Payments fall on the
 * subscription's billing day: with a trial that is the day it ended, days later than the coupon counts from.
 */
export function firstFullPayment(billingAnchor: number, couponEnds: number): number {
  let n = 0;
  while (n < OFFER_MONTHS + 1 && addMonths(billingAnchor, n) < couponEnds) n++;
  return addMonths(billingAnchor, n);
}

/**
 * Whether the period that began at `periodStart` was billed at half price. A period billed just before the
 * coupon ends is half price to its last day. When a date is missing the answer is yes: the smaller allowance,
 * never the larger.
 */
export function paysHalf(sub: OfferSubscription, periodStart: number | null | undefined): boolean {
  if (!sub.metadata?.[OFFER_META.key]) return false;
  const ends = halfPriceEnds(sub);
  return ends == null || !periodStart || periodStart < ends;
}

/**
 * The monthly amount such a subscription pays at half price, in cents: what Stripe answered at checkout.
 * null after a plan change, when that figure was for another price.
 */
export function halfPriceCents(sub: OfferSubscription, unitCents: number): number | null {
  const cents = Number(sub.metadata?.[OFFER_META.cents]);
  const plan = sub.metadata?.plan as PaidPlanId | undefined;
  return cents > 0 && plan && plan in STANDARD_PRICE && standardCents(plan) === unitCents ? cents : null;
}

/**
 * How long a Checkout page with the offer takes payment, in seconds: the shortest Stripe allows. Its limit is 30
 * minutes after Stripe creates the page (stripe SDK, Checkout.SessionCreateParams expires_at); the minute on top
 * is for the request's way there and for clocks that differ, since a moment under 30 minutes is refused.
 */
export const OFFER_PAGE_SEC = 31 * 60;

/** When a Checkout page opened with the offer stops taking payment, in Stripe's seconds. Counted from now, whatever is left of the claim. */
export const offerCheckoutExpiresAt = (now: number): number => Math.floor(now / 1000) + OFFER_PAGE_SEC;

/** Whether an account can still have a half-price Checkout page open: none is made after its claim's last moment. Yes when its age isn't known. */
export function offerPageMayBeOpen(createdAt: string | null | undefined, now: number): boolean {
  const until = claimUntil(createdAt);
  return until === null || now < until + OFFER_PAGE_SEC * 1000 + 60_000;
}
