"use client";
// The 50% launch offer on the pricing page, the homepage and onboarding
// (lib/launch.ts): the standard price crossed out above the launch price, the
// saving, and the offer's terms. No countdown and no scarcity: the end date is
// a term, stated once. Everything reads the clock in the browser, so a page
// rendered before the end drops the offer the moment it ends.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LAUNCH_END_LONG, LAUNCH_END_TEXT, LAUNCH_ENDS_AT, LAUNCH_PERCENT_OFF, STANDARD_FROM_TEXT, launchFullPrice, launchOn, launchSaving, usdText } from "@/lib/launch";
import type { PlanId } from "@/lib/plans";
import "./launch.css";

/** The clock: no ticking, one re-render when the offer ends. */
function useEndClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const check = () => {
      const n = Date.now();
      setNow(n);
      // setTimeout can't wait longer than about 24 days, so long waits check again.
      if (n < LAUNCH_ENDS_AT) t = setTimeout(check, Math.min(LAUNCH_ENDS_AT - n + 50, 2 ** 31 - 1));
    };
    check();
    return () => clearTimeout(t);
  }, []);
  return now;
}

/** "$39.99" crossed out and "Save 50%", for the line above a plan's launch price. Nothing for Free or after the offer. */
export function LaunchWas({ plan, className }: { plan: PlanId; className?: string }) {
  const now = useEndClock();
  const full = launchFullPrice(plan, now);
  // Free keeps an empty row of the same height, so every card's price sits on one line.
  if (full == null) return launchOn(now) ? <span className={["ln-was", className].filter(Boolean).join(" ")} aria-hidden /> : null;
  return (
    <span className={["ln-was", className].filter(Boolean).join(" ")}>
      <s>
        <span className="ln-sr">Standard price </span>
        {usdText(full)}
      </s>
      <span className="ln-was-tag">Save {LAUNCH_PERCENT_OFF}%</span>
    </span>
  );
}

/** "$20 off every month you stay on this plan." under a plan's launch price. */
export function LaunchKeep({ plan, className }: { plan: PlanId; className?: string }) {
  const now = useEndClock();
  // Free keeps an empty line of the same height while the offer runs, so every card's text starts on one line.
  if (plan === "free") return launchOn(now) ? <span className={["ln-keep", className].filter(Boolean).join(" ")} aria-hidden /> : null;
  if (launchFullPrice(plan, now) == null) return null;
  return (
    <span className={["ln-keep", className].filter(Boolean).join(" ")}>
      {usdText(launchSaving(plan))} off every month you stay on this plan.
    </span>
  );
}

/** The offer as a badge in the homepage's first screen; a press goes to the plans. Gone the moment the offer ends. */
export function LaunchBadge() {
  const now = useEndClock();
  if (!launchOn(now)) return null;
  return (
    <div className="ln-hero">
      <Link href="#pricing" className="ln-ticket">
        <svg className="ln-burst is-left" aria-hidden viewBox="0 0 40 40">
          <path d="M6 24 9 7M17 28 31 12M24 36l13-7" />
        </svg>
        <svg className="ln-burst" aria-hidden viewBox="0 0 40 40">
          <path d="M6 24 9 7M17 28 31 12M24 36l13-7" />
        </svg>
        <span className="ln-ticket-big">
          <strong>{LAUNCH_PERCENT_OFF}%</strong>
          <span>off</span>
        </span>
        <span className="ln-ticket-side">
          <span className="ln-ticket-kicker">Launch offer</span>
          <span className="ln-ticket-title">Every paid plan</span>
          <span className="ln-ticket-go">See the prices <ArrowRight aria-hidden /></span>
        </span>
      </Link>
      <p className="ln-hero-note">Join by {LAUNCH_END_TEXT} and keep that price while you stay subscribed.</p>
    </div>
  );
}

/** The offer and its terms, above the plans. */
export function LaunchOffer({ className }: { className?: string }) {
  const now = useEndClock();
  if (!launchOn(now)) return null;
  return (
    <section className={["ln-band", className].filter(Boolean).join(" ")} aria-labelledby="ln-title">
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
