// The Growth free trial (Noah, 2026-12-22): three days of Growth (seven until
// 2026-12-31), card required, for a person's first subscription only. After day 3
// Stripe charges the price the person started at (a launch price is kept while
// subscribed, lib/launch.ts). A trial already running keeps the end Stripe holds.
//
// What a trial may cost SOCIA is held down: until the first payment the account
// gets a quarter of Growth's month (TRIAL_CREDITS and TRIAL_AI_CAP_USD, both sized
// when the trial was seven days); the first payment opens the full month (the monthly grant
// tops the credits up, lib/credits/ledger.ts). Everything in Growth is unlocked.
//
// Pure: no Stripe, no database. The checkout route asks Stripe as well, since a
// webhook may not have reached the profile yet.
import type { BillingInterval, PlanId } from "./plans";
import { MONTHLY_CREDITS } from "./credits/config";

/** The one plan sold with a trial. */
export const TRIAL_PLAN: PlanId = "growth";
export const TRIAL_DAYS = 3;
/** The AI cost ceiling during the trial, in dollars (Growth's month is $28). Noah, 2026-12-22. */
export const TRIAL_AI_CAP_USD = 7;
/**
 * AI credits during the trial: Growth's 3,300 scaled to the trial's ceiling and rounded down
 * (800 credits cost SOCIA about $5.33, inside the $7 with the plans' usual headroom).
 */
export const TRIAL_CREDITS = 800;

/** The trial goes with this plan bought monthly (yearly plans are not sold with one). */
export function trialOffered(plan: string, interval: BillingInterval | string): boolean {
  return plan === TRIAL_PLAN && interval === "month";
}

/** What SOCIA knows of a person's billing history. */
export type TrialHistory = {
  /** The profile has held a Stripe subscription (any status). */
  hasSubscription: boolean;
  /** The profile has recorded a trial end: a trial was had. */
  trialEnd: string | null;
  /** How many subscriptions Stripe holds for the customer, any status; null when not asked or unreadable. */
  stripeSubscriptions?: number | null;
};

/**
 * One trial per person: only someone who has never had a subscription or a trial.
 * When Stripe was asked and couldn't answer (null), no trial: never a free trial by mistake.
 */
export function trialEligible(h: TrialHistory, askedStripe = false): boolean {
  if (h.hasSubscription || h.trialEnd) return false;
  if (!askedStripe) return true;
  return h.stripeSubscriptions === 0;
}

/** The trial's terms in one place, for every screen that offers it. `price` is the monthly price as shown ("$34.99"). */
export function trialTerms(price: string): string {
  const full = MONTHLY_CREDITS[TRIAL_PLAN].toLocaleString("en-US");
  return `${TRIAL_DAYS} days free, with ${TRIAL_CREDITS.toLocaleString("en-US")} AI credits to try it. Then ${price} a month and the full ${full} credits; cancel before then and nothing is charged.`;
}

/** The button that starts the trial. */
export const TRIAL_CTA = `Start ${TRIAL_DAYS}-day free trial`;

/** A subscription that is in its trial right now. */
export const inTrial = (status: string | null | undefined): boolean => status === "trialing";
