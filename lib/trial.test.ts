import { describe, expect, it } from "vitest";
import { OLD_TRIAL, TRIAL_AI_CAP_USD, TRIAL_CREDITS, TRIAL_CTA, TRIAL_DAYS, inTrial, isOldTrial, trialCapUsd, trialCredits, trialEligible, trialOffered, trialTerms } from "./trial";
import { CREDIT_USD, MARGIN, MONTHLY_CREDITS } from "./credits/config";
import { PLANS } from "./plans";

describe("Growth trial rules", () => {
  it("goes with Growth bought monthly, and nothing else", () => {
    expect(trialOffered("growth", "month")).toBe(true);
    expect(trialOffered("growth", "year")).toBe(false);
    for (const p of ["free", "starter", "pro", "scale"]) expect(trialOffered(p, "month")).toBe(false);
  });
  it("is for a first subscription only", () => {
    const fresh = { hasSubscription: false, trialEnd: null };
    expect(trialEligible(fresh)).toBe(true);
    expect(trialEligible({ ...fresh, hasSubscription: true })).toBe(false);
    expect(trialEligible({ ...fresh, trialEnd: "2026-11-01T00:00:00.000Z" })).toBe(false);
    expect(trialEligible({ ...fresh, stripeSubscriptions: 0 }, true)).toBe(true);
    expect(trialEligible({ ...fresh, stripeSubscriptions: 1 }, true)).toBe(false);
    expect(trialEligible({ ...fresh, stripeSubscriptions: null }, true)).toBe(false);
  });
  it("states its terms plainly: the days, the smaller allowance, the price after, and how to stop it", () => {
    expect(trialTerms("$34.99")).toBe("3 days free, with 450 AI credits to try it. Then $34.99 a month and the full 3,300 credits; cancel before then and nothing is charged.");
    expect(trialTerms("$34.99")).not.toMatch(/\u2014/);
  });
  it("lasts three days (Noah, 2026-12-31)", () => {
    expect(TRIAL_DAYS).toBe(3);
    expect(TRIAL_CTA).toBe("Start 3-day free trial");
  });
  it("knows a trialing subscription", () => {
    expect(inTrial("trialing")).toBe(true);
    expect(inTrial("active")).toBe(false);
    expect(inTrial(null)).toBe(false);
  });
  it("costs SOCIA at most $3: 450 credits, and an AI limit they fit in exactly (Noah, 2026-12-31)", () => {
    expect(TRIAL_CREDITS).toBe(450);
    expect(TRIAL_AI_CAP_USD).toBe(3);
    expect((TRIAL_CREDITS * CREDIT_USD) / MARGIN).toBeCloseTo(TRIAL_AI_CAP_USD, 10);
    expect(TRIAL_AI_CAP_USD).toBeLessThan(PLANS.growth.aiSpendCapUsd);
    expect(TRIAL_CREDITS).toBeLessThan(MONTHLY_CREDITS.growth);
  });
});

describe("a trial started under the seven-day terms", () => {
  const NOW = Date.parse("2027-01-02T12:00:00Z");
  const at = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
  it("is known by its length, from when the subscription was recorded", () => {
    expect(isOldTrial(at(1), at(-6), NOW)).toBe(true);
    expect(isOldTrial(at(1), at(-2), NOW)).toBe(false);
    expect(isOldTrial(at(3), at(0), NOW)).toBe(false);
  });
  it("without that, only by having more than three days left", () => {
    expect(isOldTrial(at(6), null, NOW)).toBe(true);
    expect(isOldTrial(at(2.9), null, NOW)).toBe(false);
    expect(isOldTrial(null, null, NOW)).toBe(false);
  });
  it("keeps 800 credits and the $7 limit", () => {
    expect(OLD_TRIAL).toEqual({ days: 7, credits: 800, capUsd: 7 });
    expect([trialCredits(true), trialCapUsd(true)]).toEqual([800, 7]);
    expect([trialCredits(), trialCapUsd()]).toEqual([450, 3]);
  });
});
