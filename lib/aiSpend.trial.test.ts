// A Growth free trial (lib/trial.ts) gets its own small allowance until its first payment:
// the AI ceiling and the credits both, and the refusal says when the rest opens.
import { describe, expect, it } from "vitest";
import { capUsdFor, overCapResponse } from "./aiSpend";
import { monthlyCredits } from "./credits/ledger";
import { MONTHLY_CREDITS } from "./credits/config";
import { PLANS } from "./plans";
import { TRIAL_AI_CAP_USD, TRIAL_CREDITS } from "./trial";
import type { Entitlements } from "./entitlements";

const ent = (extra: Partial<Entitlements> = {}) => ({ userId: "u1", plan: "growth", priceCents: 3499, ...extra }) as Entitlements;

describe("AI during a Growth trial", () => {
  it("holds the ceiling to the trial's until the first payment", () => {
    expect(capUsdFor(ent({ trial: true }))).toBe(TRIAL_AI_CAP_USD);
    expect(capUsdFor(ent())).toBe(PLANS.growth.aiSpendCapUsd);
  });
  it("gives the trial's credits, and the plan's once paid", () => {
    expect(monthlyCredits({ plan: "growth", priceCents: 3499, trial: true })).toBe(TRIAL_CREDITS);
    expect(monthlyCredits({ plan: "growth", priceCents: 3499 })).toBe(MONTHLY_CREDITS.growth);
  });
  it("keeps the old terms for a trial started under them: 800 credits and $7", () => {
    expect(capUsdFor(ent({ trial: true, oldTrial: true }))).toBe(7);
    expect(monthlyCredits({ plan: "growth", priceCents: 3499, trial: true, oldTrial: true })).toBe(800);
    // The first payment opens the full month for them too.
    expect(capUsdFor(ent({ oldTrial: true }))).toBe(PLANS.growth.aiSpendCapUsd);
  });
  it("keeps what invitations add on top of the trial's share", () => {
    expect(capUsdFor(ent({ trial: true, invites: 1 }))).toBeGreaterThan(TRIAL_AI_CAP_USD);
    expect(monthlyCredits({ plan: "growth", trial: true, invites: 1 })).toBeGreaterThan(TRIAL_CREDITS);
  });
  it("says the full month opens with the first payment, with no upgrade offer", async () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const r = overCapResponse(ent({ trial: true, trialEnd: "2026-12-29T12:00:00Z" }), now);
    expect(r.status).toBe(429);
    const j = await r.json();
    expect(j.error).toBe("You've used the AI included in your Growth trial. The full month's AI opens with your first payment on December 29.");
    expect(j.upgrade).toBeNull();
  });
  it("says the 1st when the first payment falls after it", async () => {
    const now = new Date("2026-12-28T12:00:00Z");
    const j = await overCapResponse(ent({ trial: true, trialEnd: "2027-01-03T12:00:00Z" }), now).json();
    expect(j.error).toBe("You've used the AI included in your Growth trial. It comes back on January 1.");
  });
});
