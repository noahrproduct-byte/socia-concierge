// The pricing cards offer the Growth free trial only where checkout can give it: Growth billed
// monthly, to someone who can still have one, with checkout on (lib/trial.ts).
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PricingCards from "./PricingCards";
import { TRIAL_CTA } from "@/lib/trial";

const html = (props: Partial<Parameters<typeof PricingCards>[0]>) =>
  renderToStaticMarkup(createElement(PricingCards, { currentPlan: "free", signedIn: true, checkout: true, highlight: null, ...props }));
const card = (markup: string, id: string) => markup.split(`id="plan-${id}"`)[1]?.split("</article>")[0] ?? "";

describe("the Growth trial on the pricing cards", () => {
  it("offers it on Growth only, with its terms and its button, to someone who can have it", () => {
    const m = html({ trial: true });
    expect(card(m, "growth")).toContain("7 days free, with 800 AI credits to try it.");
    expect(card(m, "growth")).toContain(TRIAL_CTA);
    for (const id of ["starter", "pro", "scale"]) {
      expect(card(m, id)).not.toContain("days free");
      expect(card(m, id)).not.toContain(TRIAL_CTA);
    }
  });
  it("says nothing of a trial to someone who has had a subscription or a trial", () => {
    const m = html({ trial: false });
    expect(m).not.toContain("days free");
    expect(card(m, "growth")).toContain("Start Growth");
  });
  it("says nothing of a trial while checkout is off, or on the yearly cards", () => {
    expect(html({ trial: true, checkout: false })).not.toContain("days free");
    expect(card(html({ trial: true, interval: "year" }), "growth-yearly")).not.toContain("days free");
  });
  it("offers no trial to someone already paying: they switch in Manage billing", () => {
    const m = html({ trial: true, currentPlan: "starter" });
    expect(card(m, "growth")).toContain("Switch to Growth");
    expect(card(m, "growth")).not.toContain("days free");
  });
});
