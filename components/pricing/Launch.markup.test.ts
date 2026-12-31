// What the first-visit offer draws in each state (components/pricing/Launch.tsx).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { LiveOffer } from "@/lib/visitOffer";

let offer: LiveOffer | null = null;
vi.mock("./visitOfferClock", () => ({ useVisitOffer: () => offer, useSecondsLeft: () => 272 }));
const { LaunchBadge, LaunchKeep, LaunchOffer, LaunchWas, OfferNote, TrialTerms } = await import("./Launch");
const text = (m: string) => m.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const draw = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

const open: LiveOffer = { status: "open", now: 0, endsAt: 300_000 };
const claimed: LiveOffer = { status: "claimed", now: 0, until: 3_600_000 };
beforeEach(() => { offer = null; });

describe("the first-visit offer on the page", () => {
  it("draws nothing without a live offer, and the trial keeps its usual terms", () => {
    for (const el of [createElement(LaunchBadge), createElement(LaunchOffer), createElement(LaunchWas, { plan: "pro" }), createElement(LaunchKeep, { plan: "pro" }), createElement(OfferNote)]) expect(draw(el)).toBe("");
    expect(draw(createElement(TrialTerms, { price: "$69.99" }))).toContain("Then $69.99 a month and the full 3,300 credits");
  });
  it("while the five minutes run, shows the time left, the terms and a way to sign up", () => {
    offer = open;
    for (const el of [createElement(LaunchBadge), createElement(LaunchOffer)]) {
      const m = draw(el);
      expect(m).toContain('role="timer" aria-live="off"');
      expect(m).toContain('href="/signup"');
      expect(text(m)).toContain("4:32");
      expect(text(m)).toContain("within the hour.");
      expect(text(m)).toContain("it does not come back.");
      expect(m).not.toContain("\u2014");
    }
    expect(draw(createElement(OfferNote))).toBe("");
  });
  it("shows the standard price crossed out, the half price, then the standard price", () => {
    offer = open;
    expect(text(draw(createElement(LaunchWas, { plan: "starter" })))).toBe("Standard price $39.99 50% off $19.99 a month");
    expect(text(draw(createElement(LaunchKeep, { plan: "starter" })))).toBe("For your first 3 months, then $39.99 a month. Before sales tax.");
    expect(text(draw(createElement(LaunchWas, { plan: "free" })))).toBe("");
    expect(draw(createElement(TrialTerms, { price: "$69.99" }))).toContain("Then $34.99 a month for your first 3 months");
  });
  it("for an account that has it, says until when and what ends it, with no running clock", () => {
    offer = claimed;
    expect(draw(createElement(LaunchBadge))).toBe("");
    for (const el of [createElement(LaunchOffer), createElement(OfferNote)]) {
      const m = draw(el);
      expect(m).not.toContain('role="timer"');
      expect(text(m)).toMatch(/Choose a paid monthly plan by \d{1,2}:\d{2}\s(AM|PM)/);
      expect(text(m)).toContain("Finishing sign-up on Free ends this offer.");
    }
  });
});
