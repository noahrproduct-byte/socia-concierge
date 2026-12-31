"use client";

// Onboarding's last step: the plans, with the recommended one marked and the
// reasons under it (lib/planRecommend.ts: Growth, or a bigger plan when the
// brand already needs one; the reasons are built from the strategy and the
// plan's own numbers). Free stays as easy to choose as any other. A paid
// plan goes to Stripe Checkout and comes back here to finish; nothing is
// charged or switched on from this screen itself. When yearly plans are on
// sale the same Monthly / Yearly switch as the pricing page shows, opening on
// yearly, with the real yearly totals and savings (lib/yearly.ts).
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import type { BillingInterval, PlanId } from "@/lib/plans";
import { YEARLY_PER_MONTH, bestYearlyPercent, isPaidPlanId, money, yearlySaving, yearlyTotal } from "@/lib/yearly";
import { creditsReason, type Recommendation } from "@/lib/planRecommend";
import { LaunchKeep, LaunchWas, OfferNote, PlanCredits, TrialTerms, useShownCredits } from "@/components/pricing/Launch";
import { checkoutProblemText, startCheckout } from "@/components/pricing/startCheckout";
import { OfferPeriod, useShownPrice } from "@/components/pricing/visitOfferClock";
import SioSays from "@/components/sio/SioSays";
import { TRIAL_CTA, trialOffered } from "@/lib/trial";

type PlanCard = { id: PlanId; name: string; price: string; priceMonthly: number; tagline: string; credits: number; yearlyCredits: number | null; yearlyBuys: string | null; buys: string; competitors: number; workspaces: number };
type Data = { currentPlan: PlanId; checkout: boolean; yearly?: boolean; launchLeftMs?: number; trial?: PlanId | null; assumed: number | null; recommendation: Recommendation; plans: PlanCard[] };

type Props = { headRef: React.RefObject<HTMLHeadingElement | null>; onFree: () => void; busy: boolean; notice?: string | null };

/** Loads the plans; the prices below follow the period the server sent them in, not the device's date. */
export default function PlanStep(props: Props) {
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/onboarding/recommend").then((r) => (r.ok ? r.json() : Promise.reject())).then((j: Data) => { if (alive) setD(j); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);
  return <OfferPeriod launchLeftMs={d?.launchLeftMs ?? null}><Plans {...props} d={d} failed={failed} /></OfferPeriod>;
}

/** Why this plan. The credits in the first reason are the ones its card shows now. */
export function RecommendedWhy({ rec, listed, yearlyCredits }: { rec: Recommendation; listed: number; /** Shown in place of the monthly ones on a yearly card. */ yearlyCredits: number | null }) {
  const shown = useShownCredits()(rec.plan, listed);
  const first = yearlyCredits != null ? creditsReason(rec, yearlyCredits) : creditsReason(rec, shown.now, shown.later);
  return <ul className="obp-why">{[first, ...rec.reasons.slice(1)].map((r, i) => <li key={i}>{r}</li>)}</ul>;
}

function Plans({ headRef, onFree, busy, notice, d, failed }: Props & { d: Data | null; failed: boolean }) {
  const [going, setGoing] = useState<PlanId | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const price = useShownPrice();
  const [picked, setPicked] = useState<BillingInterval>("year");

  // Yearly only when all four yearly prices are set; otherwise every plan is monthly.
  const interval: BillingInterval = d?.yearly ? picked : "month";

  /** The monthly amount the card was loaded with, in cents; the amount it shows now goes to checkout. */
  const listedFor = (plan: PlanId) => Math.round((d?.plans.find((p) => p.id === plan)?.priceMonthly ?? 0) * 100);

  async function choose(plan: PlanId) {
    if (plan === "free") { onFree(); return; }
    setGoing(plan); setErr(null);
    try {
      const shownCents = interval === "year" ? Math.round(YEARLY_PER_MONTH[plan] * 100) : price(plan, listedFor(plan)).cents;
      window.location.assign(await startCheckout({ plan, interval, shownCents, from: "onboarding" }));
    } catch (e) {
      setErr(checkoutProblemText(e));
      setGoing(null);
    }
  }

  const paying = d && d.currentPlan !== "free";
  return (
    <>
      <SioSays expression={paying ? "happy" : "neutral"} headRef={headRef}
        title={paying ? "You're ready" : d && d.assumed != null ? "Choose how to start" : "I've put together your strategy. Now let's choose the tools that fit it."}>
        {paying ? "Your plan is already active, so there is nothing to choose here." : "Choose the tools and room you need to follow your plan. You can change plans at any time."}
      </SioSays>
      {notice && <p className="obp-notice" role="status">{notice}</p>}
      {failed && <p className="ob-err" role="alert">The plans couldn&apos;t be loaded. You can open SOCIA on Free and choose a plan later from Settings.</p>}
      {!d && !failed && <p className="obp-wait" role="status"><Loader2 size={16} className="spin" aria-hidden /> Working out which plan fits your strategy.</p>}

      {d && paying && (
        <p className="obp-current">You&apos;re on {d.plans.find((p) => p.id === d.currentPlan)?.name ?? "a paid plan"}.</p>
      )}
      {(failed || paying) && (
        <button type="button" className="ob-btn ob-btn-primary" onClick={onFree} disabled={busy}>{busy ? "Opening…" : "Open SOCIA"}</button>
      )}

      {d && !paying && (
        <>
          {d.assumed != null && <p className="obp-notice">Your strategy isn&apos;t written yet, so this assumes {d.assumed} posts a week.</p>}
          {d.yearly && (
            <div className="obp-switch" role="radiogroup" aria-label="Billing">
              {(["month", "year"] as const).map((i) => (
                <button key={i} type="button" role="radio" aria-checked={interval === i} className={interval === i ? "on" : undefined} onClick={() => setPicked(i)} disabled={going !== null}>
                  {i === "month" ? "Monthly" : "Yearly"}
                  {i === "year" && <span className="obp-switch-save">Save up to {bestYearlyPercent(d.plans.map((p) => p.id).filter(isPaidPlanId))}%</span>}
                </button>
              ))}
            </div>
          )}
          {d.checkout && interval === "month" && <OfferNote className="obp-notice" />}
          <ul className="obp-plans">
            {d.plans.map((p) => {
              const rec = p.id === d.recommendation.plan;
              const disabled = busy || going !== null || (p.id !== "free" && !d.checkout);
              const yearlyCard = interval === "year" && isPaidPlanId(p.id);
              // Monthly, the credits follow the price the card shows now (an offer can start or end while it is open).
              const listed = listedFor(p.id);
              const credits = yearlyCard && p.yearlyCredits != null ? p.yearlyCredits.toLocaleString("en-US") : <PlanCredits plan={p.id} listed={listed} part="amount" />;
              const buys = yearlyCard && p.yearlyBuys ? p.yearlyBuys : <PlanCredits plan={p.id} listed={listed} part="buys" />;
              // The free trial (lib/trial.ts): the server adds it at checkout for a first subscription.
              const trial = d.checkout && d.trial === p.id && trialOffered(p.id, interval);
              return (
                <li key={p.id} className={rec ? "is-rec" : undefined}>
                  {rec && <span className="obp-badge">Recommended</span>}
                  <div className="obp-top">
                    <b>{p.name}</b>
                    {yearlyCard && isPaidPlanId(p.id) ? (
                      <span className="obp-price">
                        <span className="ln-was"><s><span className="ln-sr">Monthly price </span>{p.price}</s></span>
                        <span><b>{money(YEARLY_PER_MONTH[p.id])}</b><small> a month, before tax</small></span>
                        <small>Billed {money(yearlyTotal(p.id))} yearly. You save {money(yearlySaving(p.id))}.</small>
                      </span>
                    ) : (
                      <span className="obp-price">
                        {p.priceMonthly > 0 && <LaunchWas plan={p.id} listed={listed} />}
                        <span className="ln-price"><b>{p.price}</b>{p.priceMonthly > 0 ? <small> a month, before tax</small> : <small> forever</small>}</span>
                        {p.priceMonthly > 0 && <LaunchKeep plan={p.id} listed={listed} />}
                      </span>
                    )}
                  </div>
                  {trial && <p className="obp-line obp-trial"><TrialTerms listed={listed} /></p>}
                  <p className="obp-line">{credits} AI credits a month: {buys}.</p>
                  <p className="obp-line">{p.workspaces} {p.workspaces === 1 ? "brand" : "brands"}, {p.competitors} competitors per brand.</p>
                  {rec && <RecommendedWhy rec={d.recommendation} listed={listed} yearlyCredits={yearlyCard ? p.yearlyCredits : null} />}
                  <button type="button" className={`ob-btn ${rec ? "ob-btn-primary" : "ob-btn-ghost"}`} onClick={() => void choose(p.id)} disabled={disabled} aria-busy={going === p.id || undefined}>
                    {going === p.id ? "Opening checkout…" : p.id === "free" ? (busy ? "Opening…" : "Start on Free") : trial ? TRIAL_CTA : `Choose ${p.name}${yearlyCard ? " yearly" : ""}`}
                  </button>
                </li>
              );
            })}
          </ul>
          {!d.checkout && <p className="obp-notice">Paid plans can&apos;t be bought on this site yet. You can start on Free now.</p>}
          {err && <p className="ob-err" role="alert">{err}</p>}
          <p className="ob-note">{interval === "year" ? "Yearly plans are paid once a year through Stripe and your credits still arrive every month. Cancel at any time and the plan stays yours until the year ends." : "Paid plans are billed monthly through Stripe and you can cancel at any time."} Your strategy and goal are saved whichever plan you choose.</p>
        </>
      )}
    </>
  );
}
