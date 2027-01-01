import { createClient } from "@/lib/supabase/server";
import { getEntitlements } from "@/lib/entitlements";
import { recordEvent } from "@/lib/planGuard";
import { PLANS, SALE_ORDER, checkoutAvailable, contactHref, isPlanId, type PlanId } from "@/lib/plans";
import HomeNav from "@/components/home/HomeNav";
import HomeFooter from "@/components/home/HomeFooter";
import PricingCards from "@/components/pricing/PricingCards";
import BillingSwitch from "@/components/pricing/BillingSwitch";
import { priceIdFor } from "@/lib/stripe";
import { YEARLY_ON_SALE, isPaidPlanId } from "@/lib/yearly";
import { loadPlanCounts } from "@/lib/planCounts";
import ComparisonTable from "@/components/pricing/ComparisonTable";
import { LaunchOffer, PromoCodeLine } from "@/components/pricing/Launch";
import OfferPopup from "@/components/pricing/OfferPopup";
import { OfferPeriod } from "@/components/pricing/visitOfferClock";
import { launchLeft } from "@/lib/launch";
import { readBillingInfo } from "@/lib/billing";
import { trialEligible, TRIAL_DAYS } from "@/lib/trial";
import "@/components/home/home.css";
import "./pricing.css";
import { marketingFonts } from "@/components/home/fonts";

// Public pricing page. Everything on it is generated from lib/plans.ts and
// lib/pricingTable.ts; this file only lays it out. Reading the visitor is
// optional: signed out, the page renders the same cards with sign-up CTAs. It
// wears the homepage's look (components/home/home.css): its top bar, footer,
// type, black actions and cards.


export const metadata = {
  title: "Pricing | SOCIA",
  description: "Four SOCIA plans, from a free account audit to multi-brand workspaces. What each plan includes and what is limited by plan.",
};

async function readVisitor(): Promise<{ signedIn: boolean; plan: PlanId | null; trial: boolean }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    // Signed out: a new account's first subscription gets the trial.
    if (!user) return { signedIn: false, plan: null, trial: true };
    const [ent, billing] = await Promise.all([getEntitlements(supabase, user.id), readBillingInfo(supabase, user.id)]);
    recordEvent(supabase, user.id, "pricing_viewed", { plan: ent.plan });
    // The profile's history decides what the card offers; checkout asks Stripe as well (lib/trial.ts).
    return { signedIn: true, plan: ent.plan, trial: trialEligible(billing) };
  } catch {
    // Missing env or an auth hiccup must not take the public page down.
    return { signedIn: false, plan: null, trial: true };
  }
}

/** Yearly plans are on sale once all four yearly prices are set in Vercel (STRIPE_PRICE_<PLAN>_ANNUAL). */
const PAID = SALE_ORDER.filter(isPaidPlanId);
const yearlyOnSale = () => YEARLY_ON_SALE && PAID.every((p) => priceIdFor(p, "year"));

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ plan?: string; billing?: string; interval?: string }> }) {
  const [{ signedIn, plan, trial }, { plan: wanted, billing, interval: askedInterval }, counts] = await Promise.all([readVisitor(), searchParams, loadPlanCounts()]);
  const yearly = yearlyOnSale();
  // The yearly prices open first when they are on sale; ?interval=month opens the monthly ones.
  const start = yearly && askedInterval !== "month" ? "year" : "month";
  const highlight = isPlanId(wanted) ? wanted : null;
  const checkout = checkoutAvailable();
  const pro = PLANS.pro.limits;

  return (
    <OfferPeriod launchLeftMs={launchLeft()}>
    <div className={`${marketingFonts} hm pr-page`}>
      <HomeNav signedIn={signedIn} current="/pricing" />

      <main className="pr-main">
        <header className="hm-wrap pr-head">
          <span className="hm-eyebrow">Plans</span>
          <h1 className="hm-h2 is-center">Know what to do next.</h1>
          <p className="hm-lead">
            Choose the plan that matches how many brands you run and how much you want SOCIA to do each month. The free plan covers one brand.
          </p>
          {!checkout && (
            <p className="pr-note">
              Checkout is opening soon. <a href={contactHref("SOCIA paid plan")}>Contact us</a> to move to a paid plan today.
            </p>
          )}
          {checkout && billing === "cancelled" && (
            <p className="pr-note" role="status">Checkout was cancelled. Nothing was charged.</p>
          )}
          {checkout && (
            <p className="pr-fine">
              {trial && <>Growth billed monthly starts with a {TRIAL_DAYS}-day free trial on your first subscription. A card is needed and nothing is charged until the trial ends.{" "}</>}
              <PromoCodeLine />
              Prices in USD before tax. Payments are handled by Stripe and sold through Link, which adds sales tax at checkout where it applies; charges show as LINK.COM* on your statement.
            </p>
          )}
        </header>

        <div className="hm-wrap pr-launch">
          <LaunchOffer />
        </div>

        <section className="hm-wrap" aria-label="Plans">
          {yearly ? (
            <BillingSwitch
              plans={PAID}
              start={start}
              monthly={<PricingCards currentPlan={plan} signedIn={signedIn} checkout={checkout} highlight={start === "month" ? highlight : null} interval="month" yearly counts={counts} trial={trial} />}
              yearly={<PricingCards currentPlan={plan} signedIn={signedIn} checkout={checkout} highlight={start === "year" ? highlight : null} interval="year" counts={counts} trial={trial} />}
            />
          ) : (
            <PricingCards currentPlan={plan} signedIn={signedIn} checkout={checkout} highlight={highlight} counts={counts} trial={trial} />
          )}
        </section>

        <section className="hm-wrap pr-compare" aria-labelledby="compare-heading">
          <h2 id="compare-heading" className="pr-section-title">Compare plans</h2>
          <p className="pr-section-lead">Everything each plan includes today, and what is on the way.</p>
          <ComparisonTable />
        </section>

        <section id="custom" className="hm-wrap pr-custom-wrap" aria-labelledby="custom-heading">
          <div className="pr-custom">
            <h2 id="custom-heading" className="pr-section-title">Need more?</h2>
            <p>
              Need more than {pro.workspaces} Brand Workspaces, {pro.team_members} team members or larger usage limits?{" "}
              <a href={contactHref("SOCIA custom pricing")}>Contact us</a> for custom pricing.
            </p>
          </div>
        </section>
      </main>

      <HomeFooter onHome={false} />
      <OfferPopup />
    </div>
    </OfferPeriod>
  );
}
