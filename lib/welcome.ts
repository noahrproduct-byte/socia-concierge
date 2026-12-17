// The welcome film (components/welcome): shown once, to a person whose first
// SOCIA subscription has been paid. These are the rules, kept pure; the reads
// are in lib/welcomeLoad.ts.
//
// The film is never started by an address ("?billing=success"). It is due when
// the profile says the subscription is active, which only Stripe's webhook or
// the server's own read of the Checkout session can write (lib/billing.ts),
// and it is the person's first subscription ever. Somebody who paid and closed
// the tab is therefore still due when they next open SOCIA.
//
// It is remembered on the account in auth user metadata, like the first-run
// film (lib/intro.ts): one timestamp, no table. Nothing depends on it but the
// film, so a person editing their own flag can only replay or hide it.

import type { PlanId } from "./plans";

/** First subscriptions made from this moment on get the film. Earlier subscribers are never shown it. */
export const WELCOME_SINCE = "2026-12-17T00:00:00Z";

/** The user-metadata key that records when the film was finished or skipped. */
export const WELCOME_SEEN_KEY = "socia_welcome_seen_at";

type WelcomeUser = { user_metadata?: Record<string, unknown> | null };

export function welcomeSeen(user: WelcomeUser | null | undefined): boolean {
  return Boolean(user?.user_metadata?.[WELCOME_SEEN_KEY]);
}

/** Paid and confirmed: a paid plan on a subscription Stripe calls active. Trialing, past due and incomplete are not. */
export function paymentConfirmed(b: { plan: PlanId; status: string | null; hasSubscription: boolean }): boolean {
  return b.hasSubscription && b.plan !== "free" && b.status === "active";
}

/** True when this person's first subscription was made after the film shipped. An unknown date is never a yes. */
export function firstSubscriptionIsNew(firstSubscribedAt: string | null | undefined): boolean {
  const at = Date.parse(firstSubscribedAt ?? "");
  return Number.isFinite(at) && at >= Date.parse(WELCOME_SINCE);
}
