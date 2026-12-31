"use client";
// The first-visit offer (lib/visitOffer.ts) on the homepage, the pricing page
// and onboarding: 50% off the first 3 months, the time left, and the terms.
// The names are the launch offer's, which it replaced (2026-12-31).
//
// The clock is a real one, kept by the server (visitOfferClock.ts): plain text
// that changes once a second, with no colour change or motion near the end, and
// not read out by screen readers as it runs. Everything here disappears the
// moment the time is up, and it is never shown when checkout couldn't give it.
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { STANDARD_PRICE } from "@/lib/launch";
import type { PlanId } from "@/lib/plans";
import { START_HREF } from "@/lib/signups";
import { trialTerms } from "@/lib/trial";
import { OFFER_ENDS_ON_FREE, OFFER_FINE, OFFER_MONTHS, OFFER_PERCENT_OFF, OFFER_TERMS, centsText, clockText, offerPriceCents, trialOfferTerms } from "@/lib/visitOffer";
import { useSecondsLeft, useVisitOffer } from "./visitOfferClock";
import "./launch.css";

const cls = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");

/** "4:32". role="timer" is silent to screen readers unless they ask for it. */
function TimeLeft() {
  const seconds = useSecondsLeft();
  return <span role="timer" aria-live="off" className="ln-clock">{clockText(seconds)}</span>;
}

/** "3:42 PM", on the visitor's own clock. Only drawn in the browser, after the server has answered. */
const at = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * The standard price crossed out, then the half price. It stands in for the plan's own price row, which
 * must come right after it: launch.css hides that row (.hm-price, .pr-price or .ln-price) while this shows.
 * Nothing without a live offer.
 */
export function LaunchWas({ plan, className }: { plan: PlanId; className?: string }) {
  const offer = useVisitOffer();
  if (!offer) return null;
  // Free keeps an empty row of the same height, so every card's price sits on one line.
  if (plan === "free") return <span className={cls("ln-was", className)} aria-hidden />;
  return (
    <>
      <span className={cls("ln-was", className)}>
        <s>
          <span className="ln-sr">Standard price </span>${STANDARD_PRICE[plan]}
        </s>
        <span className="ln-was-tag">{OFFER_PERCENT_OFF}% off</span>
      </span>
      <span className="ln-now">
        <b>{centsText(offerPriceCents(plan))}</b> <small>a month</small>
      </span>
    </>
  );
}

/** How long the half price lasts and what follows it, under a plan's price. */
export function LaunchKeep({ plan, className }: { plan: PlanId; className?: string }) {
  const offer = useVisitOffer();
  if (!offer) return null;
  // Free keeps an empty line of the same height, so every card's text starts on one line.
  if (plan === "free") return <span className={cls("ln-keep", className)} aria-hidden />;
  return (
    <span className={cls("ln-keep", className)}>
      For your first {OFFER_MONTHS} months, then ${STANDARD_PRICE[plan]} a month. Before sales tax.
    </span>
  );
}

/** The free trial's terms on a plan card: with the offer, the free days, then half price, then the standard price. */
export function TrialTerms({ price }: { price: string }) {
  return <>{useVisitOffer() ? trialOfferTerms() : trialTerms(price)}</>;
}

/** The offer in the homepage's first screen, while a visitor's five minutes run; a press goes to sign-up. */
export function LaunchBadge() {
  const offer = useVisitOffer();
  if (offer?.status !== "open") return null;
  return (
    <div className="ln-hero">
      <Link href={START_HREF} className="ln-ticket">
        <svg className="ln-burst is-left" aria-hidden viewBox="0 0 40 40">
          <path d="M6 24 9 7M17 28 31 12M24 36l13-7" />
        </svg>
        <svg className="ln-burst" aria-hidden viewBox="0 0 40 40">
          <path d="M6 24 9 7M17 28 31 12M24 36l13-7" />
        </svg>
        <span className="ln-ticket-big">
          <strong>{OFFER_PERCENT_OFF}%</strong>
          <span>off</span>
        </span>
        <span className="ln-ticket-side">
          <span className="ln-ticket-kicker">First-visit offer</span>
          <span className="ln-ticket-title">Your first {OFFER_MONTHS} months</span>
          <span className="ln-ticket-go">Sign up free <ArrowRight aria-hidden /></span>
        </span>
      </Link>
      <p className="ln-hero-time">Time left: <TimeLeft /></p>
      <p className="ln-hero-note">{OFFER_TERMS.join(" ")}</p>
    </div>
  );
}

/** The offer and its terms, above the plans. */
export function LaunchOffer({ className }: { className?: string }) {
  const offer = useVisitOffer();
  if (!offer) return null;
  const open = offer.status === "open";
  return (
    <section className={cls("ln-band", className)} aria-labelledby="ln-title">
      <div className="ln-copy">
        <p className="ln-kicker">First-visit offer</p>
        <h2 id="ln-title" className="ln-title">{OFFER_PERCENT_OFF}% off your first {OFFER_MONTHS} months</h2>
        {open ? (
          <>
            <p className="ln-sub ln-left">Time left to create your account: <TimeLeft /></p>
            <Link href={START_HREF} className="ln-ticket-go">Sign up free <ArrowRight aria-hidden /></Link>
          </>
        ) : (
          <p className="ln-sub">Your account has this offer. Choose a paid monthly plan by {at(offer.until)}.</p>
        )}
      </div>
      <ul className="ln-terms" aria-label="First-visit offer terms">
        {(open ? OFFER_TERMS : [OFFER_TERMS[1], OFFER_ENDS_ON_FREE]).map((t) => <li key={t}>{t}</li>)}
        <li>{OFFER_FINE}</li>
      </ul>
    </section>
  );
}

/** The same for someone signing up, as one note in onboarding's own style. */
export function OfferNote({ className }: { className?: string }) {
  const offer = useVisitOffer();
  if (offer?.status !== "claimed") return null;
  return (
    <p className={className}>
      Your account has the first-visit offer. Choose a paid monthly plan by {at(offer.until)}. {OFFER_TERMS[1]} {OFFER_ENDS_ON_FREE} {OFFER_FINE}
    </p>
  );
}
