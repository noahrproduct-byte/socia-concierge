import { describe, expect, it } from "vitest";
import { TRIAL_AI_CAP_USD, TRIAL_CREDITS, TRIAL_CTA, TRIAL_DAYS, inTrial, trialEligible, trialOffered, trialTerms } from "./trial";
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
    expect(trialTerms("$34.99")).toBe("3 days free, with 800 AI credits to try it. Then $34.99 a month and the full 3,300 credits; cancel before then and nothing is charged.");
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
  it("holds the trial to about a quarter of Growth's month, and its credits inside its ceiling", () => {
    expect(TRIAL_AI_CAP_USD).toBeLessThan(PLANS.growth.aiSpendCapUsd);
    expect(TRIAL_CREDITS).toBeLessThan(MONTHLY_CREDITS.growth);
    // What the trial's credits cost SOCIA, plus the plans' quarter of headroom, fits the ceiling.
    expect(((TRIAL_CREDITS * CREDIT_USD) / MARGIN) * 1.25).toBeLessThanOrEqual(TRIAL_AI_CAP_USD);
  });
});
