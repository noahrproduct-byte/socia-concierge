// The homepage's plan cards say the same price and the same credits as /pricing, in both periods and with the
// first-visit offer on screen, and neither is fixed when the server starts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LAUNCH_ENDS_AT, launchLeft } from "@/lib/launch";
import type { LiveOffer } from "@/lib/visitOffer";

let offer: LiveOffer | null = null;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/" }));
vi.mock("@/components/intro/IntroGate", () => ({ default: () => null }));
vi.mock("@/components/pricing/visitOfferClock", async (orig) => {
  const real = await orig<typeof import("@/components/pricing/visitOfferClock")>();
  return { ...real, useVisitOffer: () => offer, useSecondsLeft: () => 200, useShownPrice: () => { const launch = real.useLaunch(); return (plan: Parameters<typeof real.priceShown>[0], listed?: number) => real.priceShown(plan, { launch, offer, corrected: {}, listed: listed! }); } };
});
// Loaded while the launch offer runs, as a server that keeps running past its end would.
vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(LAUNCH_ENDS_AT - 60_000);
const { default: Home } = await import("./Home");
const { default: PricingCards } = await import("@/components/pricing/PricingCards");
const { OfferPeriod } = await import("@/components/pricing/visitOfferClock");

const text = (m: string) => m.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const names = ["Starter", "Growth", "Pro", "Scale"];
const home = () => { const m = renderToStaticMarkup(createElement(Home, { signedIn: false })); return names.map((n) => text(m.split(`<h3>${n}</h3>`)[1].split("</ul>")[0])); };
const pricing = () => {
  const m = renderToStaticMarkup(createElement(OfferPeriod, { launchLeftMs: launchLeft() } as Parameters<typeof OfferPeriod>[0], createElement(PricingCards, { currentPlan: null, signedIn: false, checkout: true, highlight: null })));
  return names.map((n) => text(m.split(`id="plan-${n.toLowerCase()}"`)[1].split("</article>")[0]));
};
const credits = (cards: string[]) => cards.map((c) => /([\d,]+) AI credits a month(?! at)/.exec(c)?.[1]);
/** The crossed-out standard price, when there is one. */
const was = (cards: string[]) => cards.map((c) => /Standard price \$([\d.]+)/.exec(c)?.[1] ?? null);

beforeEach(() => { offer = null; vi.setSystemTime(LAUNCH_ENDS_AT - 60_000); });
afterEach(() => { vi.setSystemTime(LAUNCH_ENDS_AT - 60_000); });
const agree = () => { expect(credits(home())).toEqual(credits(pricing())); expect(was(home())).toEqual(was(pricing())); };

describe("the homepage's plan cards", () => {
  it("while the launch offer runs", () => {
    expect(credits(home())).toEqual(["1,800", "3,300", "4,800", "9,000"]);
    agree();
  });
  it("after it, on a server that started before", () => {
    vi.setSystemTime(LAUNCH_ENDS_AT);
    expect(credits(home())).toEqual(["1,800", "3,300", "7,200", "13,500"]);
    expect(home()[2]).toContain("$99.99");
    agree();
  });
  it("with the first-visit offer: one credits figure beside the half price, and the offer's line says what follows", () => {
    vi.setSystemTime(LAUNCH_ENDS_AT + 1000);
    offer = { status: "open", now: 0, endsAt: 300_000, prices: { starter: 2000, growth: 3500, pro: 5000, scale: 8000 } };
    expect(credits(home())).toEqual(["1,800", "3,300", "4,800", "9,000"]);
    expect(home()[2]).toContain("4,800 AI credits a month at half price, then 7,200.");
    expect(home()[2]).not.toContain("7,200 AI credits a month");
    agree();
  });
});
