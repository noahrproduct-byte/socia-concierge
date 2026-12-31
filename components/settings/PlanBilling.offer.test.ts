// Settings states what a first-visit offer member really pays: half until the discount ends, then the full price.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PLANS } from "@/lib/plans";
import type { OfferOnPlan } from "@/lib/visitOfferServer";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));
const { default: PlanBilling } = await import("./PlanBilling");

type Props = Parameters<typeof PlanBilling>[0];
const draw = (offer: OfferOnPlan, billing: Partial<NonNullable<Props["billing"]>> = {}, ent: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(PlanBilling, {
  ent: { userId: "u1", plan: "growth", config: PLANS.growth, priceCents: 6999, periods: { month: { end: "2027-02-01" } }, limits: {}, overrides: {}, ...ent } as unknown as Props["ent"],
  accounts: [], activeCount: 0, competitorCount: 0, competitors: null, overLimits: {} as Props["overLimits"],
  billing: { plan: "growth", status: "active", interval: "month", currentPeriodEnd: "2027-02-04T00:00:00Z", cancelAt: null, trialEnd: null, hasCustomer: true, hasSubscription: true, ...billing },
  offer,
}));

describe("the price in Settings", () => {
  const offer: OfferOnPlan = { fullCents: 6999, half: { cents: 3499, endsAt: "2027-04-25T00:00:00Z" } };
  const LAUNCH_LINE = "You joined at the launch price";
  it("is Stripe's half price until the discount ends, then the full price", () => {
    expect(draw(offer, {}, { priceCents: 3499 })).toContain("Renews on February 4, 2027 · $34.99/month until April 25, 2027, then $69.99/month.");
    expect(draw(offer, { status: "trialing", trialEnd: "2027-01-28T00:00:00Z" }, { priceCents: 3499, trial: true })).toContain("Free trial until January 28, 2027, then $34.99/month until April 25, 2027, then $69.99/month.");
  });
  it("is the full price once the next payment is one, though the stored amount is still half", () => {
    expect(draw({ fullCents: 6999, half: null }, {}, { priceCents: 3499 })).toContain("Renews on February 4, 2027 · $69.99/month.");
  });
  it("is left out when Stripe couldn't say, and is the plan's own without the offer", () => {
    expect(draw("unknown")).not.toContain("$");
    expect(draw(null)).toContain("Renews on February 4, 2027 · $69.99/month.");
  });
  it("never calls an offer member a launch member, though the half price is the same amount", () => {
    expect(draw(null, {}, { priceCents: 3499 })).toContain(LAUNCH_LINE);
    for (const o of [offer, { fullCents: 6999, half: null }, "unknown"] as OfferOnPlan[]) expect(draw(o, {}, { priceCents: 3499 })).not.toContain(LAUNCH_LINE);
  });
  it("states the trial's credits by the terms it started under", () => {
    const trial = { status: "trialing" as const, trialEnd: "2027-01-07T00:00:00Z" };
    expect(draw(null, trial, { trial: true })).toContain("The trial includes 450 AI credits; the full 3,300 arrive with your first payment.");
    expect(draw(null, trial, { trial: true, oldTrial: true })).toContain("The trial includes 800 AI credits;");
  });
});
