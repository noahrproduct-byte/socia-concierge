"use client";
// The 50% offers on the pricing page, the homepage and onboarding, one after the
// other: the launch offer (lib/launch.ts) until its stated end, then the
// first-visit offer (lib/visitOffer.ts) for a new visitor's first five minutes.
// Never both. Everything reads the period and the clock in visitOfferClock.ts, so
// an open page changes at that moment without a reload; the page around it says
// which period the server rendered it in (OfferPeriod).
//
// The launch offer: no countdown and no scarcity, the end date is a term, stated
// once. The first-visit offer: a real clock kept by the server, plain text that
// changes once a second, with no colour change or motion near the end, and not
// read out by screen readers as it runs. It disappears the moment the time is up,
// and it is never shown when checkout couldn't give it.
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LAUNCH_END_LONG, LAUNCH_END_TEXT, LAUNCH_PERCENT_OFF, STANDARD_FROM_TEXT, STANDARD_PRICE, launchSaving, usdText, type PaidPlanId } from "@/lib/launch";
import { MONTHLY_CREDITS, creditsBuy, planCredits } from "@/lib/credits/config";
import { PLANS, type PlanId } from "@/lib/plans";
import { START_HREF } from "@/lib/signups";
import { TRIAL_PLAN, trialTerms } from "@/lib/trial";
import { OFFER_CREDITS, OFFER_ENDS_ON_FREE, OFFER_FINE, OFFER_MONTHS, OFFER_PERCENT_OFF, OFFER_TERMS, centsText, clockText, standardCents, trialOfferTerms } from "@/lib/visitOffer";
import { useLaunch, useOfferTaken, useSecondsLeft, useShownPrice, useVisitOffer } from "./visitOfferClock";
import "./launch.css";

const cls = (...names: (string | undefined | false)[]) => names.filter(Boolean).join(" ");

/** "4:32". role="timer" is silent to screen readers unless they ask for it. */
function TimeLeft() {
  const seconds = useSecondsLeft();
  return <span role="timer" aria-live="off" className="ln-clock">{clockText(seconds)}</span>;
}

/** "3:42 PM", on the visitor's own clock. Only drawn in the browser, after the server has answered. */
const at = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Whether either offer is on this page now, so that Free's card keeps its empty rows. */
function useAnyOffer(): boolean {
  const launch = useLaunch();
  const offer = useVisitOffer();
  return launch || offer !== null;
}

/**
 * The standard price crossed out above a plan's half price. When the page was rendered with another price
 * than the one that applies now (`listed`, in cents: the launch offer ended, the first-visit offer runs, or
 * checkout answered with another amount), it also draws the amount, in place of the plan's own price row.
 * That row must come right after it: launch.css hides it (.hm-price, .pr-price or .ln-price).
 */
export function LaunchWas({ plan, className, listed }: { plan: PlanId; className?: string; listed?: number }) {
  const any = useAnyOffer();
  const price = useShownPrice();
  // Free keeps an empty row of the same height, so every card's price sits on one line.
  if (plan === "free") return any ? <span className={cls("ln-was", className)} aria-hidden /> : null;
  const { cents, kind, replaces } = price(plan, listed);
  return (
    <>
      {kind !== "plain" && (
        <span className={cls("ln-was", className)}>
          <s>
            <span className="ln-sr">Standard price </span>
            {usdText(STANDARD_PRICE[plan])}
          </s>
          <span className="ln-was-tag">{kind === "launch" ? `Save ${LAUNCH_PERCENT_OFF}%` : `${OFFER_PERCENT_OFF}% off`}</span>
        </span>
      )}
      {replaces && (
        <span className="ln-now">
          <b>{centsText(cents)}</b> <small>a month</small>
        </span>
      )}
    </>
  );
}

/** Under a plan's half price: how long it lasts, what follows it and, where they differ, the credits that go with each. */
export function LaunchKeep({ plan, className, listed }: { plan: PlanId; className?: string; listed?: number }) {
  const any = useAnyOffer();
  const price = useShownPrice();
  const offer = useVisitOffer();
  // Free keeps an empty line of the same height, so every card's text starts on one line.
  if (plan === "free") return any ? <span className={cls("ln-keep", offer !== null && "ln-keep--visit", className)} aria-hidden /> : null;
  const { cents, kind } = price(plan, listed);
  if (kind === "launch") return <span className={cls("ln-keep", className)}>{usdText(launchSaving(plan))} off every month you stay on this plan.</span>;
  if (kind === "plain") return null;
  const half = planCredits(plan, cents);
  const full = planCredits(plan, standardCents(plan));
  return (
    <span className={cls("ln-keep", "ln-keep--visit", className)}>
      For your first {OFFER_MONTHS} months, then {usdText(STANDARD_PRICE[plan])} a month. Before sales tax.
      {full > half && ` ${half.toLocaleString("en-US")} AI credits a month at half price, then ${full.toLocaleString("en-US")}.`}
    </span>
  );
}

/** A plan's monthly credits for the price shown now, and those that follow the first-visit offer's months (the same amount when nothing changes). */
export function useShownCredits(): (plan: PlanId, listed?: number) => { now: number; later: number } {
  const price = useShownPrice();
  return (plan, listed) => {
    if (plan === "free") return { now: MONTHLY_CREDITS.free, later: MONTHLY_CREDITS.free };
    const { cents, kind } = price(plan, listed);
    const now = planCredits(plan, cents);
    return { now, later: kind === "offer" ? planCredits(plan, standardCents(plan)) : now };
  };
}

/** A plan's monthly credits, and what they buy, for the price its card shows now. */
export function PlanCredits({ plan, listed, part }: { plan: PlanId; listed?: number; part: "amount" | "buys" }) {
  const credits = useShownCredits()(plan, listed).now;
  return <>{part === "amount" ? credits.toLocaleString("en-US") : creditsBuy(credits, (a) => PLANS[plan].meters[a] > 0)}</>;
}

/** The free trial's terms on a plan card, in the order things happen: free, then the price the card shows; with the first-visit offer, half price, then the standard price. */
export function TrialTerms({ listed }: { listed?: number }) {
  const { cents, kind } = useShownPrice()(TRIAL_PLAN as PaidPlanId, listed);
  return <>{kind === "offer" ? trialOfferTerms(cents) : trialTerms(centsText(cents))}</>;
}

/** Where to use a promo code: not during the launch offer, and not for someone who has the first-visit offer (checkout takes one discount). */
export function PromoCodeLine() {
  const launch = useLaunch();
  const offer = useVisitOffer();
  return launch || offer ? null : <>Have a promo code from one of our videos? Enter it on the checkout page.{" "}</>;
}

/** Signed out, once a confirmed account made in this browser has the offer: true for whoever reads it, and it names nobody. */
const OFFER_TAKEN = "An account created in this browser has the first-visit offer.";

/** The offer as a ticket in the homepage's first screen. The launch offer's leads to the plans, the first-visit offer's to sign-up. */
export function LaunchBadge() {
  const launch = useLaunch();
  const offer = useVisitOffer();
  const taken = useOfferTaken();
  if (taken) {
    return (
      <div className="ln-hero ln-hero--visit">
        <p className="ln-hero-note">{OFFER_TAKEN} <Link href="/login" className="hm-link-ink">Log in</Link> to use it.</p>
      </div>
    );
  }
  if (!launch && offer?.status !== "open") return null;
  return (
    <div className={cls("ln-hero", !launch && "ln-hero--visit")}>
      <Link href={launch ? "#pricing" : START_HREF} className="ln-ticket">
        <svg className="ln-burst is-left" aria-hidden viewBox="0 0 40 40">
          <path d="M6 24 9 7M17 28 31 12M24 36l13-7" />
        </svg>
        <svg className="ln-burst" aria-hidden viewBox="0 0 40 40">
          <path d="M6 24 9 7M17 28 31 12M24 36l13-7" />
        </svg>
        <span className="ln-ticket-big">
          <strong>{launch ? LAUNCH_PERCENT_OFF : OFFER_PERCENT_OFF}%</strong>
          <span>off</span>
        </span>
        <span className="ln-ticket-side">
          <span className="ln-ticket-kicker">{launch ? "Launch offer" : "First-visit offer"}</span>
          <span className="ln-ticket-title">{launch ? "Every paid plan" : `Your first ${OFFER_MONTHS} months`}</span>
          <span className="ln-ticket-go">{launch ? "See the prices" : "Sign up free"} <ArrowRight aria-hidden /></span>
        </span>
      </Link>
      {launch ? (
        <p className="ln-hero-note">Join by {LAUNCH_END_TEXT} and keep that price while you stay subscribed.</p>
      ) : (
        <>
          <p className="ln-hero-time">Time left: <TimeLeft /></p>
          <p className="ln-hero-note">{OFFER_TERMS.join(" ")}</p>
        </>
      )}
    </div>
  );
}

/** The offer and its terms, above the plans. */
export function LaunchOffer({ className }: { className?: string }) {
  const launch = useLaunch();
  const offer = useVisitOffer();
  const taken = useOfferTaken();
  if (launch) {
    return (
      <section className={cls("ln-band", className)} aria-labelledby="ln-title">
        <div className="ln-copy">
          <p className="ln-kicker">Launch offer</p>
          <h2 id="ln-title" className="ln-title">{LAUNCH_PERCENT_OFF}% off every paid plan</h2>
          <p className="ln-sub">
            Get your own AI social media manager at our launch price. Join by {LAUNCH_END_TEXT} and you keep that price for as long as you stay subscribed to your plan.
          </p>
        </div>
        <ul className="ln-terms" aria-label="Launch offer terms">
          <li>The offer ends {LAUNCH_END_LONG}. From {STANDARD_FROM_TEXT}, new members pay the standard price.</li>
          <li>Your price stays the same every month while you stay on your plan. If you change plans after {LAUNCH_END_TEXT}, or cancel and join again later, the price on that day applies.</li>
          <li>Billed monthly in USD, before sales tax. Cancel any time; your plan runs to the end of the month you paid for.</li>
        </ul>
      </section>
    );
  }
  if (taken) {
    return (
      <section className={cls("ln-band", className)} aria-labelledby="ln-title">
        <div className="ln-copy">
          <p className="ln-kicker">First-visit offer</p>
          <h2 id="ln-title" className="ln-title">{OFFER_TAKEN}</h2>
          <p className="ln-sub">Log in with that account to choose a paid monthly plan at {OFFER_PERCENT_OFF}% off your first {OFFER_MONTHS} months.</p>
          <Link href="/login" className="ln-ticket-go">Log in <ArrowRight aria-hidden /></Link>
        </div>
      </section>
    );
  }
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
          <p className="ln-sub">Your account has this offer. Choose a paid monthly plan by {at(offer.until)}. {OFFER_ENDS_ON_FREE}</p>
        )}
      </div>
      <ul className="ln-terms" aria-label="First-visit offer terms">
        {(open ? OFFER_TERMS : [OFFER_TERMS[1]]).map((t) => <li key={t}>{t}</li>)}
        <li>{OFFER_CREDITS}</li>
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
      Your account has the first-visit offer. Choose a paid monthly plan by {at(offer.until)}. {OFFER_ENDS_ON_FREE} {OFFER_TERMS[1]} {OFFER_CREDITS} {OFFER_FINE}
    </p>
  );
}
