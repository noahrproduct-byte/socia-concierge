// Settings states what a first-visit offer member really pays: half until the discount ends, then the full price.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PLANS } from "@/lib/plans";
import type { OfferOnPlan } from "@/lib/visitOfferServer";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));
const { default: PlanBilling } = await import("./PlanBilling");

type Props = Parameters<typeof PlanBilling>[0];
const draw = (offer: OfferOnPlan, billing: Partial<NonNullable<Props["billing"]>> = {}) => renderToStaticMarkup(createElement(PlanBilling, {
  ent: { userId: "u1", plan: "growth", config: PLANS.growth, priceCents: 6999, periods: { month: { end: "2027-02-01" } }, limits: {}, overrides: {} } as unknown as Props["ent"],
  accounts: [], activeCount: 0, competitorCount: 0, competitors: null, overLimits: {} as Props["overLimits"],
  billing: { plan: "growth", status: "active", interval: "month", currentPeriodEnd: "2027-02-04T00:00:00Z", cancelAt: null, trialEnd: null, hasCustomer: true, hasSubscription: true, ...billing },
  offer,
}));

describe("the price in Settings", () => {
  const offer = { endsAt: "2027-04-04T00:00:00Z" };
  it("is half until the discount ends, then the full price", () => {
    expect(draw(offer)).toContain("Renews on February 4, 2027 · $34.99/month until April 4, 2027, then $69.99/month.");
    expect(draw(offer, { status: "trialing", trialEnd: "2027-01-07T00:00:00Z" })).toContain("Free trial until January 7, 2027, then $34.99/month until April 4, 2027, then $69.99/month.");
  });
  it("is left out when Stripe couldn't say, and is the plan's own without the offer", () => {
    expect(draw("unknown")).not.toContain("$");
    expect(draw(null)).toContain("Renews on February 4, 2027 · $69.99/month.");
  });
});
