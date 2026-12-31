// Checkout during the 50% launch offer (Noah, 2026-12-20): it charges only the price the pricing page
// shows, adds no code box or waitlist discount on top, closes at the offer's end, and sells no yearly plan.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1", email: "a@example.com" } } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { stripe_customer_id: "cus_1" } }) }) }) }) }),
}));
vi.mock("@/lib/billing", () => ({ readBillingInfo: async () => ({ plan: "free" }), hasLiveSubscription: () => false, saveCustomerId: async () => {} }));
vi.mock("@/lib/planGuard", () => ({ recordEvent: () => {} }));
const supporter = vi.fn(async () => "promo_supporter");
vi.mock("@/lib/waitlist/discount", () => ({ supporterPromotionCode: () => supporter() }));
vi.mock("@/lib/plans", async (orig) => ({ ...(await orig<typeof import("@/lib/plans")>()), checkoutAvailable: () => true, onSale: () => true }));

type Price = { id: string; active: boolean; currency: string; unit_amount: number; tax_behavior: string; recurring: { interval: string } };
let retrieved: Price | null = null;
const created: Record<string, unknown>[] = [];
const stripe = {
  prices: { retrieve: vi.fn(async () => retrieved) },
  customers: { create: vi.fn() },
  subscriptions: { list: vi.fn(async () => ({ data: [] })) },
  billingPortal: { sessions: { create: vi.fn() } },
  checkout: { sessions: { list: vi.fn(async () => ({ data: [] })), create: vi.fn(async (p: Record<string, unknown>) => { created.push(p); return { id: "cs_1", url: "https://checkout.stripe.com/x" }; }) } },
};
let resolvedId: string | null = "price_launch";
const resolveCalls: unknown[][] = [];
vi.mock("@/lib/stripe", async (orig) => ({
  ...(await orig<typeof import("@/lib/stripe")>()),
  getStripe: () => stripe,
  resolvePriceId: async (...a: unknown[]) => { resolveCalls.push(a); return resolvedId; },
}));

const { POST } = await import("./route");
const req = (body: unknown) => new Request("https://sociaos.com/api/billing/checkout", { method: "POST", body: JSON.stringify(body) });
const DURING = Date.parse("2027-01-05T12:00:00-06:00");
const AFTER = Date.parse("2027-01-22T12:00:00-06:00");
const price = (cents: number, extra: Partial<Price> = {}): Price => ({ id: "price_launch", active: true, currency: "usd", unit_amount: cents, tax_behavior: "exclusive", recurring: { interval: "month" }, ...extra });

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(DURING); created.length = 0; resolveCalls.length = 0; resolvedId = "price_launch"; supporter.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe("checkout during the launch offer", () => {
  it("asks Stripe for the launch price, charges it, with no code box or waitlist discount, and closes at the offer's end", async () => {
    retrieved = price(1999);
    const r = await POST(req({ plan: "starter", interval: "month" }));
    expect(r.status).toBe(200);
    expect(resolveCalls[0]?.slice(1)).toEqual(["starter", "month", 1999]);
    const s = created[0] as { line_items: { price: string }[]; expires_at?: number; allow_promotion_codes?: boolean; discounts?: unknown; subscription_data: { metadata: Record<string, string> } };
    expect(s.line_items[0].price).toBe("price_launch");
    expect(s.allow_promotion_codes).toBeUndefined();
    expect(s.discounts).toBeUndefined();
    expect(supporter).not.toHaveBeenCalled();
    expect(s.expires_at).toBe(DURING / 1000 + 24 * 3600 - 60);
    expect(s.subscription_data.metadata.launch_offer).toBe("2026-12");
  });
  it("refuses, with nothing charged, when Stripe's price isn't exactly the advertised one", async () => {
    for (const wrong of [price(2999), price(1999, { tax_behavior: "inclusive" }), price(1999, { active: false }), price(1999, { recurring: { interval: "year" } })]) {
      retrieved = wrong;
      const r = await POST(req({ plan: "starter", interval: "month" }));
      expect(r.status).toBe(503);
      expect((await r.json()).error).toContain("Nothing was charged");
    }
    resolvedId = null;
    expect((await POST(req({ plan: "starter", interval: "month" }))).status).toBe(503);
    expect(created).toHaveLength(0);
  });
  it("sells no yearly plan", async () => {
    const r = await POST(req({ plan: "pro", interval: "year" }));
    expect(r.status).toBe(400);
    expect(created).toHaveLength(0);
  });
});

describe("checkout after the launch offer", () => {
  it("charges the standard price, gives a supporter their discount, and keeps Stripe's default expiry", async () => {
    vi.setSystemTime(AFTER);
    retrieved = price(3999, { id: "price_std" });
    resolvedId = "price_std";
    const r = await POST(req({ plan: "starter", interval: "month" }));
    expect(r.status).toBe(200);
    expect(resolveCalls[0]?.slice(1)).toEqual(["starter", "month", 3999]);
    const s = created[0] as { expires_at?: number; discounts?: unknown; subscription_data: { metadata: Record<string, string> } };
    expect(s.discounts).toEqual([{ promotion_code: "promo_supporter" }]);
    expect(s.expires_at).toBeUndefined();
    expect(s.subscription_data.metadata.launch_offer).toBeUndefined();
  });
  it("offers the code box to everyone else", async () => {
    vi.setSystemTime(AFTER);
    retrieved = price(3999, { id: "price_std" });
    resolvedId = "price_std";
    supporter.mockImplementationOnce(async () => null as unknown as string);
    await POST(req({ plan: "starter", interval: "month" }));
    expect((created[0] as { allow_promotion_codes?: boolean }).allow_promotion_codes).toBe(true);
  });
});
