// The Growth free trial at checkout (Noah, 2026-12-22): three days, card collected, Growth monthly
// only, and only for someone who has never had a subscription or a trial, by SOCIA's profile and
// by Stripe's own list.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1", email: "a@example.com" } } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { stripe_customer_id: "cus_1" } }) }) }) }) }),
}));
type Billing = { plan: string; hasSubscription: boolean; trialEnd: string | null };
let billing: Billing = { plan: "free", hasSubscription: false, trialEnd: null };
vi.mock("@/lib/billing", () => ({ readBillingInfo: async () => billing, hasLiveSubscription: () => false, saveCustomerId: async () => {} }));
vi.mock("@/lib/planGuard", () => ({ recordEvent: () => {} }));
vi.mock("@/lib/waitlist/discount", () => ({ supporterPromotionCode: async () => null }));
vi.mock("@/lib/plans", async (orig) => ({ ...(await orig<typeof import("@/lib/plans")>()), checkoutAvailable: () => true, onSale: () => true }));

let subs: { data: { status: string }[] } | null = { data: [] };
const created: Record<string, unknown>[] = [];
let cents = 3499;
const stripe = {
  prices: { retrieve: vi.fn(async () => ({ id: "price_x", active: true, currency: "usd", unit_amount: cents, tax_behavior: "exclusive", recurring: { interval: "month" } })) },
  customers: { create: vi.fn() },
  subscriptions: { list: vi.fn(async () => { if (!subs) throw new Error("Stripe is down"); return subs; }) },
  billingPortal: { sessions: { create: vi.fn() } },
  checkout: { sessions: { list: vi.fn(async () => ({ data: [] })), create: vi.fn(async (p: Record<string, unknown>) => { created.push(p); return { id: "cs_1", url: "https://checkout.stripe.com/x" }; }) } },
};
vi.mock("@/lib/stripe", async (orig) => ({ ...(await orig<typeof import("@/lib/stripe")>()), getStripe: () => stripe, resolvePriceId: async () => "price_x" }));
vi.mock("@/lib/launch", async (orig) => ({ ...(await orig<typeof import("@/lib/launch")>()), priceNowCents: () => cents }));

const { POST } = await import("./route");
const req = (body: unknown) => new Request("https://sociaos.com/api/billing/checkout", { method: "POST", body: JSON.stringify(body) });
type Session = { payment_method_collection: string; subscription_data: { trial_period_days?: number; metadata: Record<string, string> } };
const last = () => created[created.length - 1] as Session;

beforeEach(() => {
  created.length = 0;
  billing = { plan: "free", hasSubscription: false, trialEnd: null };
  subs = { data: [] };
  cents = 3499;
});

describe("Growth trial at checkout", () => {
  it("gives a first-time Growth subscriber three days, with the card still collected", async () => {
    const r = await POST(req({ plan: "growth", interval: "month" }));
    expect(r.status).toBe(200);
    expect((await r.json()).trial).toBe(true);
    expect(last().subscription_data.trial_period_days).toBe(3);
    expect(last().subscription_data.metadata.trial).toBe("3d");
    expect(last().payment_method_collection).toBe("always");
  });
  it("gives no trial on any other plan", async () => {
    cents = 1999;
    await POST(req({ plan: "starter", interval: "month" }));
    expect(last().subscription_data.trial_period_days).toBeUndefined();
    cents = 4999;
    await POST(req({ plan: "pro", interval: "month" }));
    expect(last().subscription_data.trial_period_days).toBeUndefined();
  });
  it("gives no second trial: a past subscription or trial on the profile, or in Stripe", async () => {
    billing = { plan: "free", hasSubscription: true, trialEnd: null };
    await POST(req({ plan: "growth", interval: "month" }));
    expect(last().subscription_data.trial_period_days).toBeUndefined();
    billing = { plan: "free", hasSubscription: false, trialEnd: "2026-11-01T00:00:00.000Z" };
    await POST(req({ plan: "growth", interval: "month" }));
    expect(last().subscription_data.trial_period_days).toBeUndefined();
    billing = { plan: "free", hasSubscription: false, trialEnd: null };
    subs = { data: [{ status: "canceled" }] };
    await POST(req({ plan: "growth", interval: "month" }));
    expect(last().subscription_data.trial_period_days).toBeUndefined();
  });
  it("gives no trial when Stripe's list can't be read (never a free trial by mistake)", async () => {
    subs = null;
    const r = await POST(req({ plan: "growth", interval: "month" }));
    expect(r.status).toBe(200);
    expect(last().subscription_data.trial_period_days).toBeUndefined();
  });
});
