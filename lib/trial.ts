// The Growth free trial (Noah, 2026-12-22; three days since 2026-12-31, seven before):
// Growth with a card on file, for a person's first subscription only. After day 3
// Stripe charges the price the person started at (a launch price is kept while
// subscribed, lib/launch.ts; the first-visit offer's half price, lib/visitOffer.ts).
//
// What a trial may cost SOCIA is held down: until the first payment the account
// gets TRIAL_CREDITS and TRIAL_AI_CAP_USD, both from the trial's start (trialStart); the first payment opens the full month
// (the monthly grant tops the credits up, lib/credits/ledger.ts). Everything in
// Growth is unlocked. A trial that started under the seven-day terms keeps them:
// the end Stripe holds, and OLD_TRIAL's credits and AI limit.
//
// Pure: no Stripe, no database. The checkout route asks Stripe as well, since a
// webhook may not have reached the profile yet.
import type { BillingInterval, PlanId } from "./plans";
import { MONTHLY_CREDITS } from "./credits/config";

/** The one plan sold with a trial. */
export const TRIAL_PLAN: PlanId = "growth";
export const TRIAL_DAYS = 3;
/** The AI cost ceiling during the trial, in dollars (Growth's month is $28). Noah, 2026-12-31. */
export const TRIAL_AI_CAP_USD = 3;
/** AI credits during the trial (Noah, 2026-12-31): they cost SOCIA $3.00 when all are spent. */
export const TRIAL_CREDITS = 450;

/** The terms of a trial started before 2026-12-31's change, kept until its first payment: seven days, a quarter of Growth's month. */
export const OLD_TRIAL = { days: 7, credits: 800, capUsd: 7 } as const;

const DAY_MS = 86_400_000;
/**
 * Whether a running trial started under the old terms: it is longer than today's trial. `startedAt` is when
 * the subscription was recorded (lib/trialTerms.ts); without it, a trial can only have started before now, so
 * one with more than today's length still to run is old too. Half a day of slack for a late webhook. Pure.
 */
export function isOldTrial(trialEnd: string | null | undefined, startedAt: string | null, now: number = Date.now()): boolean {
  const end = Date.parse(trialEnd ?? "");
  const start = Date.parse(startedAt ?? "");
  return Number.isFinite(end) && end - (Number.isFinite(start) ? start : now) > (TRIAL_DAYS + 0.5) * DAY_MS;
}

/**
 * When a trial on today's terms started: checkout sells it with exactly TRIAL_DAYS, and the profile holds its end.
 * Its credits and its AI limit are for what is used from then on (Noah, 2026-12-31). null for a trial on the old
 * terms, whose limit stays the calendar month's, and when there is no trial. Pure.
 */
export function trialStart(t: { trial?: boolean; oldTrial?: boolean; trialEnd?: string | null }): Date | null {
  const end = Date.parse(t.trialEnd ?? "");
  return t.trial && !t.oldTrial && Number.isFinite(end) ? new Date(end - TRIAL_DAYS * DAY_MS) : null;
}

/** A trial's AI credits and AI limit, by the terms it started under. */
export const trialCredits = (old = false): number => (old ? OLD_TRIAL.credits : TRIAL_CREDITS);
export const trialCapUsd = (old = false): number => (old ? OLD_TRIAL.capUsd : TRIAL_AI_CAP_USD);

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
