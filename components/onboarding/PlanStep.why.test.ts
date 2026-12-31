// The recommended plan's reason states the credits its card states, in both periods and with the first-visit offer.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { LiveOffer } from "@/lib/visitOffer";
import { recommendPlan } from "@/lib/planRecommend";

let offer: LiveOffer | null = null;
let launch = false;
vi.mock("@/components/pricing/visitOfferClock", async (orig) => {
  const real = await orig<typeof import("@/components/pricing/visitOfferClock")>();
  return { ...real, useShownPrice: () => (plan: Parameters<typeof real.priceShown>[0], listed?: number) => real.priceShown(plan, { launch, offer, corrected: {}, listed: listed! }) };
});
const { RecommendedWhy } = await import("./PlanStep");
const { PlanCredits } = await import("@/components/pricing/Launch");

const rec = recommendPlan({ postsPerWeek: 17, competitors: 0, platforms: 1, brands: 1, mainGoal: "followers" });
const why = (listed: number, yearlyCredits: number | null = null) => renderToStaticMarkup(createElement(RecommendedWhy, { rec, listed, yearlyCredits }));
const card = (listed: number) => renderToStaticMarkup(createElement(PlanCredits, { plan: "pro", listed, part: "amount" }));
beforeEach(() => { offer = null; launch = false; });

describe("why Pro, at 17 posts a week", () => {
  it("is for Pro", () => { expect(rec.plan).toBe("pro"); });
  it("says 4,800 in the launch period and 7,200 after it, as the card does, also on a page open as it ends", () => {
    launch = true;
    expect(card(4999)).toBe("4,800"); expect(why(4999)).toContain("Pro includes 4,800.");
    launch = false;
    for (const listed of [4999, 9999]) { expect(card(listed)).toBe("7,200"); expect(why(listed)).toContain("Pro includes 7,200."); }
  });
  it("says 4,800 with the first-visit offer, then what follows", () => {
    offer = { status: "claimed", now: 0, until: 3_600_000, prices: { pro: 5000 } };
    expect(card(9999)).toBe("4,800");
    expect(why(9999)).toContain("Pro includes 4,800 a month at half price, then 7,200.");
  });
  it("says a yearly card's own credits, and keeps every other reason", () => {
    expect(why(9999, 4800)).toContain("Pro includes 4,800.");
    expect(why(9999).match(/<li>/g)).toHaveLength(rec.reasons.length);
  });
});
