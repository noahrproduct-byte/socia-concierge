// Settings, Plan & billing. Server component: the real plan, the real meters,
// and the downgrade "choose what to keep" state. Reads nothing itself; the
// page hands it entitlements, usage and the account/competitor lists.
//
// Honesty rules: a counter that could not be read renders a dash, never 0.
// The billing line (renewal, trial, cancellation) is what Stripe last told us;
// Manage billing opens Stripe's own portal for card, plan and cancellation.

import Link from "next/link";
import "@/app/(app)/settings/plan-billing.css";
import {
  FEATURE_STATUS, PRICING_PATH, checkoutAvailable, contactHref, formatHistory, formatPrice,
} from "@/lib/plans";
import { formatResetDate } from "@/lib/planErrors";
import {
  getLimit, workspacesInUse,
  type ConnectedAccount, type Entitlements, type OverLimits,
} from "@/lib/entitlements";
import PlanKeepChooser, { type KeepAccount, type KeepCompetitor } from "./PlanKeepChooser";
import ManageBillingButton from "./ManageBillingButton";
import type { BillingInfo } from "@/lib/billing";
import type { PlanConfig } from "@/lib/plans";
import { isLaunchPrice } from "@/lib/launch";
import { trialCredits } from "@/lib/trial";
import { planCredits } from "@/lib/credits/config";
import type { OfferOnPlan } from "@/lib/visitOfferServer";

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * What this person really pays, from their own subscription: a subscriber who
 * joined at a launch price keeps it, so the plan's price today can be wrong
 * for them. With the first-visit offer, the half price and when it ends.
 * Yearly plans are stored as their monthly share. null when unknown.
 */
function paidText(b: BillingInfo | null, priceCents: number | null | undefined, offer: OfferOnPlan): string | null {
  if (!b || priceCents == null || priceCents <= 0) return null;
  const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
  if (b.interval === "year") return `${usd(priceCents * 12)}/year`;
  if (b.interval !== "month" || offer === "unknown") return null;
  // What the next payment is: the stored amount is still the half price until the period it was paid for ends.
  if (offer) return offer.half ? `${usd(offer.half.cents)}/month until ${fmtDay(offer.half.endsAt)}, then ${usd(offer.fullCents)}/month` : `${usd(offer.fullCents)}/month`;
  return `${usd(priceCents)}/month`;
}

/** One plain sentence about where the subscription stands, from Stripe's last update. */
function billingLine(b: BillingInfo, cfg: PlanConfig, priceCents: number | null | undefined, offer: OfferOnPlan, oldTrial = false): string | null {
  // Unknown for a paying member: say nothing rather than today's price, which may not be theirs.
  const amount = paidText(b, priceCents, offer);
  if (b.plan === "free") return b.status === "canceled" ? "Your subscription has ended. You're on Free." : null;
  if (b.status === "past_due") return `Your last payment failed. Update your card in Manage billing to keep ${cfg.name}.`;
  if (b.cancelAt) return `Cancels on ${fmtDay(b.cancelAt)}. You keep ${cfg.name} until then.`;
  if (b.status === "trialing" && b.trialEnd) {
    // The trial's smaller allowance (lib/trial.ts), said where the plan is shown.
    const full = planCredits(b.plan, priceCents);
    const included = trialCredits(oldTrial);
    const credits = full > included ? ` The trial includes ${included.toLocaleString("en-US")} AI credits; the full ${full.toLocaleString("en-US")} arrive with your first payment.` : "";
    return `Free trial until ${fmtDay(b.trialEnd)}${amount ? `, then ${amount}` : ""}. Cancel before then in Manage billing and nothing is charged.${credits}`;
  }
  if (b.status === "active" && b.currentPeriodEnd) return `Renews on ${fmtDay(b.currentPeriodEnd)}${amount ? ` · ${amount}` : ""}.`;
  return null;
}


function Meter({
  label,
  used,
  limit,
  note,
  unknownTitle = "Not recorded yet",
  plain,
}: {
  label: string;
  /** null = could not be read. Never invented. */
  used: number | null;
  limit: number;
  note?: string;
  unknownTitle?: string;
  /** Render this text instead of a count and bar (a limit with no live counter yet). */
  plain?: string;
}) {
  const notIncluded = limit <= 0;
  const unknown = used == null;
  const ratio = notIncluded || unknown ? 0 : Math.min(1, used / limit);
  const tone = !unknown && !notIncluded && used >= limit ? " out" : ratio >= 0.8 ? " near" : "";
  return (
    <li className="pb-meter">
      <span className="pb-meter-label">{label}</span>
      {plain ? (
        <span className="pb-meter-val">{plain}</span>
      ) : notIncluded ? (
        <span className="pb-meter-val">Not included</span>
      ) : unknown ? (
        <span className="pb-meter-val na" title={unknownTitle} aria-label={unknownTitle}>–</span>
      ) : (
        <span className="pb-meter-val">{used} / {limit}</span>
      )}
      {!plain && !notIncluded && (
        <span className="pb-bar" aria-hidden>
          <span className={`pb-bar-fill${tone}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
        </span>
      )}
      {note && <span className="pb-meter-note">{note}</span>}
    </li>
  );
}

export default function PlanBilling({
  ent,
  accounts,
  activeCount,
  competitorCount,
  competitors,
  overLimits,
  teamUsed = null,
  workspaceCount = null,
  billing = null,
  notice = null,
  offer = null,
}: {
  ent: Entitlements;
  accounts: ConnectedAccount[];
  /** Active connected accounts; null when a platform table could not be read (the list is then a lower bound). */
  activeCount: number | null;
  /** Active competitors; null when the count could not be read. */
  competitorCount: number | null;
  /** Every tracked competitor, including paused ones. Only needed in the over-limit state. */
  competitors: KeepCompetitor[] | null;
  overLimits: OverLimits;
  /** Team seats in use (you + distinct members across your workspaces); null when unknown. */
  teamUsed?: number | null;
  /** Active (not paused) Brand Workspaces you own; null before workspaces exist. */
  workspaceCount?: number | null;
  /** Subscription state mirrored from Stripe; null before billing exists. */
  billing?: BillingInfo | null;
  /** A one-off message, e.g. just back from Checkout. */
  notice?: { tone: "good" | "info" | "warning"; text: string } | null;
  /** The first-visit offer on this subscription (lib/visitOfferServer.ts offerOnPlan). */
  offer?: OfferOnPlan;
}) {
  const cfg = ent.config;
  const workspaceLimit = getLimit(ent, "workspaces");
  const competitorLimit = getLimit(ent, "competitors");
  const memberLimit = getLimit(ent, "team_members");
  const historyDays = getLimit(ent, "analytics_history_days");
  // Workspaces in use: the active (not paused) workspace rows when they could
  // be read, else derived from the accounts (one account per platform each).
  const workspacesUsed = workspaceCount ?? (activeCount == null ? null : workspacesInUse(accounts));
  const teamSoon = FEATURE_STATUS.team === "coming_soon";

  // The chooser shows when accounts are over the plan, and also whenever one
  // is paused, so a paused account's card always has somewhere to resume it.
  const anyPaused = accounts.some((a) => a.suspended);
  const keepAccounts = overLimits.accounts || anyPaused
    ? {
        limit: overLimits.accounts?.limit ?? workspaceLimit,
        active: overLimits.accounts?.active ?? 0,
        byPlatform: overLimits.accounts?.byPlatform ?? {},
        items: accounts.map<KeepAccount>((a) => ({
          id: a.id, label: a.label, handle: a.handle, platform: a.platform, suspended: a.suspended, current: a.current,
        })),
      }
    : null;
  const keepCompetitors = overLimits.competitors && competitors
    ? { limit: overLimits.competitors.limit, active: overLimits.competitors.active, items: competitors }
    : null;


  return (
    <>
      {notice && <p className={`pb-notice ${notice.tone}`} role="status">{notice.text}</p>}
      <div className="st2-plan">
        <div>
          <div className="st2-plan-name">
            {cfg.name}{" "}
            {(() => {
              // A paying member's own price, or nothing when it isn't known yet (today's price may not be theirs).
              const shown = paidText(billing, ent.priceCents, offer) ?? (billing && billing.plan !== "free" ? null : `${formatPrice(cfg)}/month`);
              return shown ? <><span className="pb-price">· {shown}</span>{" "}</> : null;
            })()}
            <span className="st2-badge">Current</span>
          </div>
          <p>{cfg.tagline}</p>
          {billing && billingLine(billing, cfg, ent.priceCents, offer, ent.oldTrial) && <p className="pb-billing-line">{billingLine(billing, cfg, ent.priceCents, offer, ent.oldTrial)}</p>}
          {/* Launch members (November 2026, and the 50% offer to January 20, 2027) were promised their price for as long as they stay subscribed. The first-visit offer's half price can be the same amount and ends after three months, so nobody with that offer reads this. */}
          {billing && billing.interval === "month" && !billing.cancelAt && ["active", "past_due"].includes(billing.status ?? "") && !offer && isLaunchPrice(ent.plan, ent.priceCents) && (
            <p className="pb-billing-line">You joined at the launch price. It stays yours for as long as you stay subscribed to {cfg.name}.</p>
          )}
        </div>
      </div>

      {(keepAccounts || keepCompetitors) && (
        <PlanKeepChooser planName={cfg.name} accounts={keepAccounts} competitors={keepCompetitors} />
      )}

      <ul className="pb-meters">
        <Meter
          label="Brand Workspaces"
          used={workspacesUsed}
          limit={workspaceLimit}
          unknownTitle="Could not be read"
          note="One workspace holds one account on each platform."
        />
        <Meter
          label="Team members"
          used={teamSoon ? null : teamUsed}
          limit={memberLimit}
          plain={teamSoon ? `1 of ${memberLimit} (invites coming soon)` : undefined}
          unknownTitle="Could not be read"
          note={teamSoon ? undefined : "You included, across all your workspaces."}
        />
        <Meter label="Competitors per brand" used={competitorCount} limit={competitorLimit} unknownTitle="Could not be read" />
        <Meter label="Analytics history" used={null} limit={historyDays} plain={formatHistory(historyDays)} />
      </ul>
      {/* Every AI feature is paid from one credit balance, shown under this section (CreditsPanel). */}
      <p className="pb-reset">Your monthly AI credits refill on {formatResetDate(ent.periods.month.end)}.</p>

      <div className="pb-actions">
        <Link href={PRICING_PATH} className="btn-secondary">{ent.plan === "free" && checkoutAvailable() ? "Upgrade" : "Compare plans"}</Link>
        {billing?.hasCustomer && <ManageBillingButton />}
        {!checkoutAvailable() && (
          <p>
            Checkout is opening soon. To change your plan today,{" "}
            <a href={contactHref("SOCIA plan change")}>contact us</a>.
          </p>
        )}
      </div>
    </>
  );
}
