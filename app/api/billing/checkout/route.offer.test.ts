// Checkout with the first-visit offer (Noah, 2026-12-31): a live claim gets the 50% coupon on the
// standard price, or a refusal with nothing charged. Stripe is a stand-in; nothing is sent to it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Claim } from "@/lib/visitOffer";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1", email: "a@example.com", created_at: new Date().toISOString() } } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { stripe_customer_id: "cus_1" } }) }) }) }) }),
}));
let billing = { plan: "free", hasSubscription: false, trialEnd: null as string | null };
vi.mock("@/lib/billing", () => ({ readBillingInfo: async () => billing, hasLiveSubscription: () => false, saveCustomerId: async () => {} }));
vi.mock("@/lib/planGuard", () => ({ recordEvent: () => {} }));
const supporter = vi.fn(async () => "promo_supporter" as string | null);
vi.mock("@/lib/waitlist/discount", () => ({ supporterPromotionCode: () => supporter() }));
vi.mock("@/lib/plans", async (orig) => ({ ...(await orig<typeof import("@/lib/plans")>()), checkoutAvailable: () => true, onSale: () => true }));

let claim: Claim = { state: "none" };
let ready = true;
let coupon: string | null = "coupon_50";
vi.mock("@/lib/visitOfferServer", () => ({ claimFor: async () => claim, offerStart: () => null, visitCouponId: () => coupon, visitCouponReady: async () => ready }));

let subs: { data: { status: string }[] } | null = { data: [] };
let fails = false;
const created: Record<string, unknown>[] = [];
const STD: Record<string, number> = { starter: 3999, growth: 6999 };
let cents = 0;
const stripe = {
  prices: { retrieve: vi.fn(async () => ({ id: "price_std", active: true, currency: "usd", unit_amount: cents, tax_behavior: "exclusive", recurring: { interval: "month" } })) },
  customers: { create: vi.fn() },
  subscriptions: { list: vi.fn(async () => { if (!subs) throw new Error("down"); return subs; }) },
  billingPortal: { sessions: { create: vi.fn() } },
  checkout: { sessions: { create: vi.fn(async (p: Record<string, unknown>) => { if (fails) throw new Error("coupon refused"); created.push(p); return { id: "cs_1", url: "https://checkout.stripe.com/x" }; }) } },
};
vi.mock("@/lib/stripe", async (orig) => ({ ...(await orig<typeof import("@/lib/stripe")>()), getStripe: () => stripe, resolvePriceId: async () => "price_std" }));

const { POST } = await import("./route");
const buy = (plan: string) => { cents = STD[plan]; return POST(new Request("https://sociaos.com/api/billing/checkout", { method: "POST", body: JSON.stringify({ plan, interval: "month" }) })); };
type Session = { line_items: { price: string }[]; discounts?: unknown; allow_promotion_codes?: boolean; expires_at?: number; subscription_data: { trial_period_days?: number; metadata: Record<string, string> } };
const last = () => created[created.length - 1] as Session;

beforeEach(() => {
  created.length = 0; supporter.mockClear(); vi.spyOn(console, "error").mockImplementation(() => {});
  billing = { plan: "free", hasSubscription: false, trialEnd: null };
  claim = { state: "claimed", until: Date.now() + 50 * 60_000 };
  ready = true; coupon = "coupon_50"; subs = { data: [] }; fails = false;
});

describe("a live claim", () => {
  it("puts the coupon on the standard price, with no code box and no other discount, and closes with the claim", async () => {
    const until = Date.now() + 50 * 60_000;
    claim = { state: "claimed", until };
    expect((await buy("starter")).status).toBe(200);
    expect(last().line_items[0].price).toBe("price_std");
    expect(last().discounts).toEqual([{ coupon: "coupon_50" }]);
    expect(last().allow_promotion_codes).toBeUndefined();
    expect(supporter).not.toHaveBeenCalled();
    expect(last().expires_at).toBe(Math.floor(until / 1000));
    expect(last().subscription_data.metadata.visit_offer).toBe("50pct-3mo");
  });
  it("keeps the Growth trial: three days free, then the coupon", async () => {
    await buy("growth");
    expect(last().subscription_data.trial_period_days).toBe(3);
    expect(last().discounts).toEqual([{ coupon: "coupon_50" }]);
  });
  it("is refused, with nothing charged, when the coupon isn't ready, the history can't be read, or Stripe says no", async () => {
    const refused = async (status: number) => {
      const r = await buy("starter");
      expect(r.status).toBe(status);
      expect((await r.json()).error).toContain("nothing was charged");
      expect(created).toHaveLength(0);
    };
    ready = false; await refused(503);
    ready = true; subs = null; await refused(503);
    subs = { data: [] }; fails = true; await refused(502);
    fails = false; claim = { state: "unknown" }; await refused(503);
  });
});

describe("everyone else pays the standard price", () => {
  const standard = async () => {
    expect((await buy("starter")).status).toBe(200);
    expect(last().discounts).toEqual([{ promotion_code: "promo_supporter" }]);
    expect(last().expires_at).toBeUndefined();
    expect(last().subscription_data.metadata.visit_offer).toBeUndefined();
  };
  it("with no claim, or one that ran out", async () => {
    claim = { state: "none" }; await standard();
    claim = { state: "expired" }; await standard();
  });
  it("on a second subscription, by SOCIA's profile or Stripe's list", async () => {
    billing = { plan: "free", hasSubscription: true, trialEnd: null }; await standard();
    billing = { plan: "free", hasSubscription: false, trialEnd: null }; subs = { data: [{ status: "canceled" }] }; await standard();
  });
  it("and a sale isn't stopped by an unreadable claim while no coupon is set", async () => {
    claim = { state: "unknown" }; coupon = null; await standard();
  });
});
