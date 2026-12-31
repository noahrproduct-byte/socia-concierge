import { Check } from "lucide-react";
import { openPlatformsText } from "@/lib/platformStatus";
import { PLANS, SALE_ORDER, FEATURE_LABEL, FEATURE_STATUS, formatPrice, formatHistory, type BillingInterval, type PlanId, type PlanConfig } from "@/lib/plans";
import { creditsBuy, creditsOnSale, planCredits } from "@/lib/credits/config";
import { YEARLY_PER_MONTH, isPaidPlanId, money, yearlyPercent, yearlySaving, yearlyTotal } from "@/lib/yearly";
import { comingSoonFor } from "@/lib/pricingTable";
import { proofLine, type PlanCounts } from "@/lib/planCounts";
import PlanCta from "./PlanCta";
import { LaunchKeep, LaunchWas, PlanCredits, TrialTerms } from "./Launch";
import { trialOffered } from "@/lib/trial";

// Four plan cards. Each card carries the handful of reasons someone picks that
// plan, not the whole feature list (the comparison table below has that).
// Every number is read from PLANS so a limit changed in lib/plans.ts changes
// the card with it. Only features that exist today appear in the list; what a
// plan will include later sits in a separate, quieter "coming soon" line and
// is never sold as included.

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** The monthly credits a plan comes with, paid monthly or yearly (a yearly plan's credits follow its monthly price, lib/credits/config.ts). */
const creditsFor = (p: PlanConfig, interval: BillingInterval) =>
  interval === "year" && isPaidPlanId(p.id) ? planCredits(p.id, Math.round(YEARLY_PER_MONTH[p.id] * 100)) : creditsOnSale(p.id);

type Line = string | { key: string; node: React.ReactNode };

function highlightsFor(p: PlanConfig, interval: BillingInterval, listed: number): (Line | null)[] {
  const L = p.limits;
  const workspaces = n(L.workspaces, "Brand Workspace", "Brand Workspaces");
  // Every AI feature runs on one monthly credit balance (lib/credits/config.ts):
  // the card says how many credits and what they buy, not a list of per-feature counts.
  const monthly = creditsFor(p, interval);
  // Monthly, they follow the price the card shows now (an offer can start or end while the page is open).
  const yearly = interval === "year";
  const credits: Line = { key: "credits", node: <>{yearly ? monthly.toLocaleString("en-US") : <PlanCredits plan={p.id} listed={listed} part="amount" />} AI credits a month, for any AI feature</> };
  const buys: Line = { key: "buys", node: <>That&apos;s {yearly ? creditsBuy(monthly, (a) => p.meters[a] > 0) : <PlanCredits plan={p.id} listed={listed} part="buys" />}</> };
  const competitors = `${n(L.competitors, "competitor", "competitors")} per brand`;
  // Team members are a headline only once invites exist; until then the seat
  // count would be a promise about a feature that is not built, so it lives in
  // the card's "coming soon" line instead.
  const members = FEATURE_STATUS.team === "coming_soon" ? null : n(L.team_members, "team member", "team members");

  switch (p.id) {
    case "free":
      return [
        workspaces,
        `Connect ${openPlatformsText()}`,
        `${formatHistory(L.analytics_history_days)} of analytics`,
        credits,
        buys,
        `Video editor: ${L.studio_clips_per_project} clips, ${L.studio_footage_minutes} minutes per project`,
        competitors,
        "Scheduling and publishing included",
      ];
    case "starter":
      return [
        workspaces,
        credits,
        buys,
        `${formatHistory(L.analytics_history_days)} of analytics, posting-time and growth analysis`,
        "What Changed, What's Working, What's Missing, What To Do Next",
        "Animated videos, voiceovers and the AI Clipper",
        `Live stream clips: ${L.stream_channels} Twitch stream at a time, ${L.stream_hours_month} hours a month`,
        competitors,
        "Full niche intelligence",
        members,
      ];
    case "growth":
      return [
        workspaces,
        credits,
        buys,
        `${formatHistory(L.analytics_history_days)} of analytics`,
        "Cross-platform analytics",
        "AI comment replies and daily recommendations",
        `Live stream clips: ${L.stream_channels} streams at a time, ${L.stream_hours_month} hours a month, saved as videos`,
        competitors,
        members,
        "Priority support",
      ];
    case "pro":
      return [
        workspaces,
        credits,
        buys,
        `Live stream clips: ${L.stream_channels} streams at a time, ${L.stream_hours_month} hours a month`,
        formatHistory(L.analytics_history_days),
        "Cross-brand analytics, client reports and approvals",
        competitors,
        members,
        "Priority support and dedicated onboarding",
      ];
    case "scale":
      return [
        credits,
        buys,
        `Live stream clips: ${L.stream_hours_month} hours a month`,
        workspaces,
        formatHistory(L.analytics_history_days),
        competitors,
        members,
        "Priority support and dedicated onboarding",
      ];
  }
}

export default function PricingCards({
  currentPlan,
  signedIn,
  checkout,
  highlight,
  interval = "month",
  yearly = false,
  counts = {},
  trial = false,
}: {
  currentPlan: PlanId | null;
  signedIn: boolean;
  checkout: boolean;
  /** From ?plan=; that card is outlined and scrolled to. */
  highlight: PlanId | null;
  /** Which prices the cards show: monthly, or yearly (lib/yearly.ts). */
  interval?: BillingInterval;
  /** Yearly plans are on sale (all four yearly prices exist), so a monthly card can mention them. */
  yearly?: boolean;
  /** Paying accounts per plan (lib/planCounts.ts); a card says its count only once it is proof. */
  counts?: PlanCounts;
  /** This visitor can still start the Growth free trial (lib/trial.ts); true signed out. */
  trial?: boolean;
}) {
  // The two sets of cards are both in the page (the switch shows one), so the yearly ids are kept apart.
  const sfx = interval === "year" ? "-yearly" : "";
  return (
    <div className="pr-grid" style={{ "--plans": SALE_ORDER.length } as React.CSSProperties}>
      {SALE_ORDER.map((id) => {
        const p = PLANS[id];
        // The amount in the card's price row, in cents; when another applies in the browser, LaunchWas stands in for the row.
        const listed = Math.round(p.priceMonthly * 100);
        const cls = ["pr-card", p.popular ? "popular" : "", highlight === id ? "highlight" : ""].filter(Boolean).join(" ");
        // Only what this plan adds over the one below, so the line stays short.
        const below = SALE_ORDER[SALE_ORDER.indexOf(id) - 1];
        const soon = comingSoonFor(id).filter((k) => !below || !PLANS[below].features[k]);
        // Someone on a paid plan switches in Manage billing, which adds no trial.
        const trialHere = trial && checkout && (currentPlan == null || currentPlan === "free") && trialOffered(id, interval);
        return (
          <article key={id} id={`plan-${id}${sfx}`} className={cls} aria-labelledby={`plan-${id}${sfx}-name`}>
            <div className="pr-card-head">
              <h3 id={`plan-${id}${sfx}-name`} className="pr-card-name">{p.name}</h3>
              {p.popular && <span className="pr-popular">Recommended</span>}
            </div>
            {interval === "year" && isPaidPlanId(id) ? (
              <>
                {/* The monthly price comes first and crossed out, so the yearly one is read against it. Both are real prices. */}
                <div className="pr-was">
                  <s><span className="ln-sr">Monthly price </span>{formatPrice(p)}</s>
                  <span className="pr-save-tag">Save {yearlyPercent(id)}%</span>
                </div>
                <div className="pr-price">
                  <span className="pr-price-amount">{money(YEARLY_PER_MONTH[id])}</span>
                  <span className="pr-price-per">/month</span>
                </div>
                <p className="pr-yearly-line">Billed yearly at {money(yearlyTotal(id))}. Paying monthly costs <b>{money(yearlySaving(id))} more</b> a year.</p>
              </>
            ) : (
              <>
                {/* On the yearly cards Free keeps an empty row the height of the crossed-out price, so every price sits on one line. */}
                {interval === "year" && <div className="pr-was" aria-hidden />}
                <LaunchWas plan={id} listed={listed} />
                <div className="pr-price">
                  <span className="pr-price-amount">{formatPrice(p)}</span>
                  <span className="pr-price-per">/month</span>
                </div>
                <LaunchKeep plan={id} listed={listed} />
                {trialHere && <p className="pr-trial"><TrialTerms listed={listed} /></p>}
                {yearly && isPaidPlanId(id) && yearlySaving(id) > 0 && (
                  <p className="pr-yearly-line">Paying monthly costs <b>{money(yearlySaving(id))} more</b> a year. Yearly works out at {money(YEARLY_PER_MONTH[id])} a month.</p>
                )}
              </>
            )}
            {proofLine(id, counts[id]) && <p className="pr-proof">{proofLine(id, counts[id])}</p>}
            <p className="pr-tagline">{p.tagline}</p>
            <p className="pr-audience">{p.audience}</p>
            <PlanCta plan={id} currentPlan={currentPlan} signedIn={signedIn} checkout={checkout} highlighted={highlight === id} interval={interval} trial={trialHere} listed={listed} />
            {below && <p className="pr-everything">Everything in {PLANS[below].name}, plus:</p>}
            <ul className="pr-list">
              {highlightsFor(p, interval, listed).filter((t): t is Line => Boolean(t)).map((t) => (typeof t === "string" ? { key: t, node: t } : t)).map(({ key, node }) => (
                <li key={key}>
                  <Check size={14} aria-hidden />
                  <span>{node}</span>
                </li>
              ))}
            </ul>
            {soon.length > 0 && (
              <p className="pr-coming">
                <span className="pr-coming-label">Coming soon on {p.name}:</span> {soon.map((k) => FEATURE_LABEL[k]).join(", ")}.
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
