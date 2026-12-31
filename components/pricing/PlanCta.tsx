"use client";

import { useEffect, useRef, useState } from "react";
import { SIGNUPS_OPEN, START_HREF, START_LABEL } from "@/lib/signups";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { PLANS, planRank, contactHref, type BillingInterval, type PlanId } from "@/lib/plans";
import { YEARLY_PER_MONTH } from "@/lib/yearly";
import { TRIAL_CTA } from "@/lib/trial";
import { startCheckout as openCheckout } from "./startCheckout";
import { useShownPrice } from "./visitOfferClock";

// The button on a pricing card. Signed out it goes to sign-up; signed in it
// starts a Stripe Checkout for the chosen plan, billed monthly or yearly. Someone
// already on a paid plan is taken to the Customer Portal to switch (the server
// decides that and returns the right URL). Until Stripe is configured the
// button opens a contact email and says so.
export default function PlanCta({
  plan,
  currentPlan,
  signedIn,
  checkout,
  highlighted = false,
  interval = "month",
  trial = false,
  listed,
}: {
  plan: PlanId;
  currentPlan: PlanId | null;
  signedIn: boolean;
  /** checkoutAvailable() from the server. */
  checkout: boolean;
  /** The card linked to from ?plan=; scrolled into view on load. */
  highlighted?: boolean;
  /** Which price the checkout charges. */
  interval?: BillingInterval;
  /** This visitor can start the free trial on this plan (lib/trial.ts): the server adds it at checkout. */
  trial?: boolean;
  /** The monthly amount the card was rendered with, in cents. The amount it shows now goes to checkout. */
  listed?: number;
}) {
  const price = useShownPrice();
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const p = PLANS[plan];
  const isCurrent = signedIn && currentPlan === plan;
  // A plan below the current one is already part of it (plans are cumulative):
  // no offer for it here; moving down happens in Manage billing.
  const includedIn = signedIn && currentPlan != null && planRank(plan) < planRank(currentPlan) ? currentPlan : null;
  const paidAlready = signedIn && currentPlan != null && currentPlan !== "free";

  useEffect(() => {
    if (!highlighted) return;
    const card = ref.current?.closest(".pr-card");
    if (card instanceof HTMLElement) {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
  }, [highlighted]);

  function trackUpgrade() {
    if (!signedIn) return;
    try {
      void fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "upgrade_clicked", props: { plan, interval, from: "pricing" } }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* analytics never blocks the click */
    }
  }

  async function startCheckout() {
    setBusy(true);
    setErr(null);
    trackUpgrade();
    try {
      if (plan === "free") return;
      const shownCents = interval === "year" ? Math.round(YEARLY_PER_MONTH[plan] * 100) : price(plan, listed).cents;
      window.location.assign(await openCheckout({ plan, interval, shownCents }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Checkout couldn't be started. Please try again.");
      setBusy(false);
    }
  }

  let body: React.ReactNode;
  if (isCurrent) {
    body = <span className="pr-cta-current">Current plan</span>;
  } else if (includedIn) {
    body = <span className="pr-cta-muted">Included in {PLANS[includedIn].name}</span>;
  } else if (plan === "free") {
    body = signedIn
      ? <span className="pr-cta-muted">Included</span>
      : (
        <Link href={START_HREF} className="hm-btn hm-btn--outline hm-btn--lg">
          {SIGNUPS_OPEN ? p.cta : START_LABEL} <ArrowRight size={14} />
        </Link>
      );
  } else if (!checkout) {
    body = (
      <a
        href={contactHref(`SOCIA ${p.name} plan`)}
        className={`hm-btn hm-btn--lg ${p.popular ? "hm-btn--primary" : "hm-btn--outline"}`}
        onClick={trackUpgrade}
        title="Opens an email to the SOCIA team"
      >
        Contact us about {p.name}
      </a>
    );
  } else if (!signedIn) {
    body = (
      <Link href={START_HREF} className={`hm-btn hm-btn--lg ${p.popular ? "hm-btn--primary" : "hm-btn--outline"}`}>
        {SIGNUPS_OPEN ? p.cta : START_LABEL} <ArrowRight size={14} />
      </Link>
    );
  } else {
    body = (
      <>
        <button
          type="button"
          className={`hm-btn hm-btn--lg ${p.popular ? "hm-btn--primary" : "hm-btn--outline"}`}
          onClick={startCheckout}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? <Loader2 size={14} className="spin" /> : null}
          {paidAlready ? `Switch to ${p.name}` : trial ? TRIAL_CTA : interval === "year" ? `${p.cta} yearly` : p.cta}
          {!busy && <ArrowRight size={14} />}
        </button>
        {err && <small className="pr-cta-err" role="alert">{err}</small>}
      </>
    );
  }

  return <div ref={ref} className="pr-cta">{body}</div>;
}
