// What the two offers draw (components/pricing/Launch.tsx): the launch offer until its stated end, then the
// first-visit offer in each of its states. The clock itself is tested in visitOfferClock.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { periodCents, type PaidPlanId } from "@/lib/launch";
import type { LiveOffer } from "@/lib/visitOffer";

let offer: LiveOffer | null = null;
let launch = false;
let taken = false;
let corrected: Parameters<typeof import("./visitOfferClock").priceShown>[1]["corrected"] = {};
vi.mock("./visitOfferClock", async (orig) => {
  const real = await orig<typeof import("./visitOfferClock")>();
  return {
    ...real, useVisitOffer: () => offer, useSecondsLeft: () => 272, useLaunch: () => launch, useOfferTaken: () => taken,
    useShownPrice: () => (plan: PaidPlanId, listed?: number) => real.priceShown(plan, { launch, offer, corrected, listed: listed ?? periodCents(plan, launch) }),
  };
});
const { LaunchBadge, LaunchKeep, LaunchOffer, LaunchWas, OfferNote, PlanCredits, PromoCodeLine, TrialTerms } = await import("./Launch");
const { default: PricingCards } = await import("./PricingCards");
const text = (m: string) => m.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const draw = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

const prices = { starter: 2000, growth: 3500, pro: 5000, scale: 8000 };
const open: LiveOffer = { status: "open", now: 0, endsAt: 300_000, prices };
const claimed: LiveOffer = { status: "claimed", now: 0, until: 3_600_000, prices };
beforeEach(() => { offer = null; launch = false; taken = false; corrected = {}; });

describe("until January 20, 2027 ends: the launch offer, as it was published", () => {
  beforeEach(() => { launch = true; });
  it("on the homepage's first screen, linking to the plans, with its end date and no clock", () => {
    const m = draw(createElement(LaunchBadge));
    expect(m).toContain('href="#pricing"');
    expect(text(m)).toBe("50% off Launch offer Every paid plan See the prices Join by January 20, 2027 and keep that price while you stay subscribed.");
    expect(m).not.toContain("timer");
    expect(m).toContain('class="ln-hero"');
  });
  it("above the plans, with its terms", () => {
    const t = text(draw(createElement(LaunchOffer)));
    expect(t).toContain("50% off every paid plan");
    expect(t).toContain("The offer ends January 20, 2027 at 11:59 PM Central time. From January 21, 2027, new members pay the standard price.");
    expect(t).toContain("If you change plans after January 20, 2027, or cancel and join again later, the price on that day applies.");
  });
  it("on a plan's card, beside the page's own price row", () => {
    expect(text(draw(createElement(LaunchWas, { plan: "starter" })))).toBe("Standard price $39.99 Save 50%");
    expect(text(draw(createElement(LaunchKeep, { plan: "starter" })))).toBe("$20 off every month you stay on this plan.");
    expect(draw(createElement(LaunchWas, { plan: "free" }))).toContain("ln-was");
    expect(draw(createElement(PromoCodeLine))).toBe("");
  });
  it("changes only the trial's terms: three days, then the launch price", () => {
    expect(text(draw(createElement(TrialTerms)))).toBe("3 days free, with 450 AI credits to try it. Then $34.99 a month and the full 3,300 credits; cancel before then and nothing is charged.");
    expect(text(draw(createElement(PlanCredits, { plan: "pro", part: "amount" })))).toBe("4,800");
  });
});

describe("from January 21, 2027, without a live first-visit offer", () => {
  it("draws nothing but the standard prices", () => {
    for (const el of [createElement(LaunchBadge), createElement(LaunchOffer), createElement(LaunchWas, { plan: "pro" }), createElement(LaunchKeep, { plan: "pro" }), createElement(LaunchWas, { plan: "free" }), createElement(OfferNote)]) expect(draw(el)).toBe("");
    expect(text(draw(createElement(TrialTerms)))).toContain("Then $69.99 a month and the full 3,300 credits");
    expect(text(draw(createElement(PromoCodeLine)))).toContain("Have a promo code");
  });
  it("replaces a launch price on a page that was open when it ended", () => {
    expect(text(draw(createElement(LaunchWas, { plan: "pro", listed: 4999 })))).toBe("$99.99 a month");
    expect(text(draw(createElement(PlanCredits, { plan: "pro", listed: 4999, part: "amount" })))).toBe("7,200");
  });
});

describe("the first-visit offer on the page", () => {
  it("while the five minutes run, shows the time left, the terms and a way to sign up", () => {
    offer = open;
    for (const el of [createElement(LaunchBadge), createElement(LaunchOffer)]) {
      const m = draw(el);
      expect(m).toContain('role="timer" aria-live="off"');
      expect(m).toContain('href="/signup"');
      expect(text(m)).toContain("4:32");
      expect(text(m)).toContain("within the hour.");
      expect(text(m)).toContain("Finishing sign-up on the free plan ends it.");
      expect(text(m)).toContain("it does not come back.");
      expect(m).not.toContain("\u2014");
      expect(m).not.toMatch(/January/);
    }
    expect(draw(createElement(OfferNote))).toBe("");
  });
  it("shows the standard price crossed out, Stripe's half price, then the standard price", () => {
    offer = open;
    expect(text(draw(createElement(LaunchWas, { plan: "starter" })))).toBe("Standard price $39.99 50% off $20.00 a month");
    expect(text(draw(createElement(LaunchKeep, { plan: "starter" })))).toBe("For your first 3 months, then $39.99 a month. Before sales tax.");
    expect(text(draw(createElement(LaunchWas, { plan: "free" })))).toBe("");
    expect(text(draw(createElement(TrialTerms)))).toBe("3 days free, with 450 AI credits to try it. Then $35.00 a month for your first 3 months, with the full 3,300 credits a month. After that, $69.99 a month. Cancel in the first 3 days and nothing is charged.");
  });
  it("says the smaller credits that go with the half price, and the larger ones after it", () => {
    offer = open;
    expect(text(draw(createElement(LaunchKeep, { plan: "pro" })))).toBe("For your first 3 months, then $99.99 a month. Before sales tax. 4,800 AI credits a month at half price, then 7,200.");
    expect(text(draw(createElement(LaunchKeep, { plan: "scale" })))).toContain("9,000 AI credits a month at half price, then 13,500.");
    expect(text(draw(createElement(PlanCredits, { plan: "pro", part: "amount" })))).toBe("4,800");
    expect(text(draw(createElement(LaunchOffer)))).toContain("At half price, Pro comes with 4,800 AI credits a month and Scale with 9,000. At the standard price they come with 7,200 and 13,500.");
    const cards = text(draw(createElement(PricingCards, { currentPlan: null, signedIn: false, checkout: true, highlight: null, trial: true })));
    expect(cards).toContain("4,800 AI credits a month, for any AI feature");
    expect(cards).not.toContain("7,200 AI credits a month, for any AI feature");
  });
  it("still says the later standard price when only checkout knew of the offer", () => {
    corrected = { growth: { cents: 3500, half: true } };
    expect(text(draw(createElement(TrialTerms, { listed: 6999 })))).toBe("3 days free, with 450 AI credits to try it. Then $35.00 a month for your first 3 months, with the full 3,300 credits a month. After that, $69.99 a month. Cancel in the first 3 days and nothing is charged.");
    expect(text(draw(createElement(LaunchKeep, { plan: "growth", listed: 6999 })))).toBe("For your first 3 months, then $69.99 a month. Before sales tax.");
  });
  it("hides the promo code line from someone who has the offer", () => {
    for (const o of [open, claimed]) { offer = o; expect(draw(createElement(PromoCodeLine))).toBe(""); }
  });
  it("signed out, once a confirmed account made here has it: says so with a way to log in, no clock, no account named, standard prices", () => {
    taken = true;
    expect(text(draw(createElement(LaunchBadge)))).toBe("An account created in this browser has the first-visit offer. Log in to use it.");
    expect(text(draw(createElement(LaunchOffer)))).toBe("First-visit offer An account created in this browser has the first-visit offer. Log in with that account to choose a paid monthly plan at 50% off your first 3 months. Log in");
    for (const el of [createElement(LaunchBadge), createElement(LaunchOffer)]) {
      expect(draw(el)).toContain('href="/login"');
      expect(draw(el)).not.toMatch(/timer|\/signup|\u2014/);
    }
    expect(draw(createElement(LaunchWas, { plan: "pro" }))).toBe("");
  });
  it("for an account that has it, says until when and what ends it, with no running clock", () => {
    offer = claimed;
    expect(draw(createElement(LaunchBadge))).toBe("");
    for (const el of [createElement(LaunchOffer), createElement(OfferNote)]) {
      const m = draw(el);
      expect(m).not.toContain('role="timer"');
      expect(text(m)).toMatch(/Choose a paid monthly plan by \d{1,2}:\d{2}\s(AM|PM)/);
      expect(text(m)).toContain("Finishing sign-up on the free plan ends it.");
    }
  });
});
