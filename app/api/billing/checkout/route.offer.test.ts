// Checkout with the first-visit offer (Noah, 2026-12-31), once the launch offer is over: a live claim gets the 50%
// coupon on the standard price; whatever applies, a page that showed another amount is told, and nothing is
// charged. Stripe is a stand-in; nothing is sent to it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Claim } from "@/lib/visitOffer";
import { LAUNCH_ENDS_AT } from "@/lib/launch";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1", email: "a@example.com", created_at: madeAt ?? new Date().toISOString() } } }) } }) }));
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
let half: Record<string, number> | null = null;
let coupon: string | null = "coupon_50";
const claimFor = vi.fn(async (): Promise<Claim> => claim);
vi.mock("@/lib/visitOfferServer", async (orig) => ({ ...(await orig<typeof import("@/lib/visitOfferServer")>()), claimFor: () => claimFor(), offerWindow: () => null, visitCouponId: () => coupon, visitOfferPrices: async () => half }));

let subs: { data: { status: string }[] } | null = { data: [] };
let fails = false;
/** Runs while Stripe is being asked: time that passes inside one request. */
let meanwhile = () => {};
let madeAt: string | null = null;
type Page = { id: string; discounts?: { coupon: string | { id: string } | null }[] | null; metadata?: Record<string, string> | null };
let openPages: Page[] | "error" = [];
let expireFails = false;
const steps: string[] = [];
const created: Record<string, unknown>[] = [];
const stripe = {
  prices: { retrieve: vi.fn(async (id: string) => ({ id, active: true, currency: "usd", unit_amount: Number(id.split("_")[1]), tax_behavior: "exclusive", recurring: { interval: "month" } })) },
  customers: { create: vi.fn() },
  subscriptions: { list: vi.fn(async () => { meanwhile(); if (!subs) throw new Error("down"); return subs; }) },
  billingPortal: { sessions: { create: vi.fn() } },
  checkout: { sessions: {
    list: vi.fn(async () => { if (openPages === "error") throw new Error("down"); return { data: openPages }; }),
    expire: vi.fn(async (id: string) => { if (expireFails) throw new Error("already paid"); steps.push(`expire ${id}`); }),
    create: vi.fn(async (p: Record<string, unknown>) => { if (fails) throw new Error("coupon refused"); steps.push("create"); created.push(p); return { id: "cs_1", url: "https://checkout.stripe.com/x" }; }),
  } },
};
vi.mock("@/lib/stripe", async (orig) => ({ ...(await orig<typeof import("@/lib/stripe")>()), getStripe: () => stripe, resolvePriceId: async (_s: unknown, _p: string, _i: string, cents: number) => `price_${cents}` }));

const { POST } = await import("./route");
const buy = (plan: string, shownCents?: unknown) => POST(new Request("https://sociaos.com/api/billing/checkout", { method: "POST", body: JSON.stringify({ plan, interval: "month", shownCents }) }));
type Session = { line_items: { price: string }[]; discounts?: unknown; allow_promotion_codes?: boolean; expires_at?: number; subscription_data: { trial_period_days?: number; metadata: Record<string, string> } };
const last = () => created[created.length - 1] as Session;
const NOW = Date.parse("2027-01-25T18:00:00.000Z");
const MIN = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW);
  created.length = 0; steps.length = 0; supporter.mockClear(); claimFor.mockClear(); stripe.checkout.sessions.list.mockClear(); vi.spyOn(console, "error").mockImplementation(() => {});
  billing = { plan: "free", hasSubscription: false, trialEnd: null };
  claim = { state: "claimed", until: NOW + 50 * MIN };
  half = { starter: 2000, growth: 3500 }; coupon = "coupon_50"; subs = { data: [] }; fails = false; openPages = []; expireFails = false; meanwhile = () => {}; madeAt = null; vi.stubEnv("VISIT_OFFER_COUPON_ID", "coupon_50");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

/** No session, and the answer carries the amount that applies now. */
async function told(r: Response, cents: number) {
  expect(r.status).toBe(409);
  const j = await r.json();
  expect(j).toMatchObject({ code: "price_changed", cents });
  expect(j.error).toContain("Nothing was charged");
  expect(j.url).toBeUndefined();
  expect(created).toHaveLength(0);
}

/** An earlier page is there and won't close: it may have just been completed, with a payment or only a trial. */
const OPEN = "A checkout page you opened earlier couldn't be closed, so we didn't open a new one. If you just finished on that page, your plan will show here soon. Otherwise try again in a minute.";
/** Stripe couldn't say whether there is one: a first checkout isn't told of an earlier page. */
const UNCHECKED = "We couldn't start the checkout. Try again in a minute.";
async function pagesLeft(r: Response, sentence: string) {
  expect(r.status).toBe(503);
  expect((await r.json()).error).toBe(sentence);
  expect(sentence).not.toMatch(/nothing was charged|receipt|paid/i);
  expect(created).toHaveLength(0);
}

describe("a live claim", () => {
  it("puts the coupon on the standard price, with no code box and no other discount, and stays open the shortest time Stripe allows", async () => {
    expect((await buy("starter", 2000)).status).toBe(200);
    expect(last().line_items[0].price).toBe("price_3999");
    expect(last().discounts).toEqual([{ coupon: "coupon_50" }]);
    expect(last().allow_promotion_codes).toBeUndefined();
    expect(supporter).not.toHaveBeenCalled();
    expect(last().expires_at).toBe((NOW + 31 * MIN) / 1000);
    // Stripe's amount goes on the subscription, for the credits (lib/billing.ts).
    expect(last().subscription_data.metadata).toMatchObject({ visit_offer: "50pct-3mo", visit_offer_cents: "2000" });
  });
  it("keeps the Growth trial: three days free, then the coupon", async () => {
    await buy("growth", 3500);
    expect(last().subscription_data.trial_period_days).toBe(3);
    expect(last().discounts).toEqual([{ coupon: "coupon_50" }]);
  });
  it("is given, not hidden, when the page showed the standard price or another half", async () => {
    await told(await buy("starter", 3999), 2000);
    await told(await buy("starter", 1999), 2000);
    // The page learns that it is the offer's half price, not just another amount.
    expect(await (await buy("starter", 3999)).json()).toMatchObject({ half: true });
  });
  it("closes this person's other open Checkout pages first, so only one carries the coupon", async () => {
    openPages = [{ id: "cs_a" }, { id: "cs_b" }];
    expect((await buy("starter", 2000)).status).toBe(200);
    expect(stripe.checkout.sessions.list).toHaveBeenLastCalledWith({ customer: "cus_1", status: "open", limit: 100 });
    expect(steps).toEqual(["expire cs_a", "expire cs_b", "create"]);
  });
  it("makes no page when the others can't be closed (one may have just been paid)", async () => {
    openPages = [{ id: "cs_a" }]; expireFails = true;
    await pagesLeft(await buy("starter", 2000), OPEN);
    openPages = "error";
    await pagesLeft(await buy("starter", 2000), UNCHECKED);
    claim = { state: "none" };
    await pagesLeft(await buy("starter", 3999), UNCHECKED);
  });
  it("is looked at again once this start is stored: lost or unreadable by then, no page is made", async () => {
    claimFor.mockResolvedValueOnce(claim).mockResolvedValueOnce({ state: "none" });
    await told(await buy("starter", 2000), 3999);
    // Also when the request didn't say what it showed.
    claimFor.mockResolvedValueOnce(claim).mockResolvedValueOnce({ state: "none" });
    await told(await buy("starter"), 3999);
    claimFor.mockResolvedValueOnce(claim).mockResolvedValueOnce({ state: "unknown" });
    const r = await buy("starter", 2000);
    expect(r.status).toBe(503);
    expect((await r.json()).error).toContain("couldn't check whether your account has the first-visit offer");
    expect(created).toHaveLength(0);
    expect(stripe.checkout.sessions.list).not.toHaveBeenCalled();
  });
  it("charges nothing when Stripe refuses the page", async () => {
    fails = true;
    const r = await buy("starter", 2000);
    expect(r.status).toBe(502);
    expect((await r.json()).error).toContain("nothing was charged");
  });
});

describe("a page that still shows the half price is told, never charged the standard price in silence", () => {
  it("when the claim ran out, or sign-up was finished on Free in another tab", async () => {
    claim = { state: "expired" }; await told(await buy("starter", 2000), 3999);
    claim = { state: "none" }; await told(await buy("starter", 2000), 3999);
  });
  it("when there was an earlier subscription, by SOCIA's profile or only by Stripe", async () => {
    billing = { plan: "free", hasSubscription: true, trialEnd: null }; await told(await buy("starter", 2000), 3999);
    billing = { plan: "free", hasSubscription: false, trialEnd: null }; subs = { data: [{ status: "canceled" }] }; await told(await buy("starter", 2000), 3999);
  });
  it("when the coupon broke, or its id was taken away: the standard price for everyone", async () => {
    half = null; await told(await buy("starter", 2000), 3999);
    coupon = null; await told(await buy("starter", 2000), 3999);
  });
  it("and is asked to try again when the claim or the history can't be read", async () => {
    for (const set of [() => { claim = { state: "unknown" }; }, () => { claim = { state: "claimed", until: NOW + 50 * MIN }; subs = null; }]) {
      set();
      const r = await buy("starter", 2000);
      expect(r.status).toBe(503);
      expect((await r.json()).error).toContain("nothing was charged");
    }
    expect(created).toHaveLength(0);
  });
  it("with an amount that isn't one, is refused", async () => {
    for (const bad of ["2000", 20.5, 0, -1, null]) expect((await buy("starter", bad)).status).toBe(400);
    expect(created).toHaveLength(0);
  });
});

describe("everyone else pays the standard price", () => {
  const standard = async () => {
    expect((await buy("starter", 3999)).status).toBe(200);
    expect(last().discounts).toEqual([{ promotion_code: "promo_supporter" }]);
    expect(last().expires_at).toBeUndefined();
    expect(last().subscription_data.metadata.visit_offer).toBeUndefined();
    expect(stripe.checkout.sessions.expire).not.toHaveBeenCalled();
  };
  beforeEach(() => { stripe.checkout.sessions.expire.mockClear(); });
  it("with no claim, one that ran out, a second subscription or a broken coupon", async () => {
    claim = { state: "none" }; await standard();
    claim = { state: "expired" }; await standard();
    claim = { state: "claimed", until: NOW + 50 * MIN }; half = null; await standard();
    half = { starter: 2000 }; subs = { data: [{ status: "canceled" }] }; await standard();
  });
  it("and a sale at the standard price isn't stopped by an unreadable claim", async () => {
    claim = { state: "unknown" }; await standard();
  });
  it("a request that doesn't say what was shown isn't compared", async () => {
    claim = { state: "none" };
    expect((await buy("starter")).status).toBe(200);
    expect(last().line_items[0].price).toBe("price_3999");
  });
});

describe("a half-price page left open", () => {
  const half1: Page = { id: "cs_half", discounts: [{ coupon: "coupon_50" }], metadata: {} };
  // The coupon's id was changed since that page was made: it still says what it is.
  const older: Page = { id: "cs_older", discounts: [{ coupon: { id: "coupon_before" } }], metadata: { visit_offer: "50pct-3mo" } };
  const other: Page = { id: "cs_other", discounts: [], metadata: { pack: "small" } };
  it("closes before a standard checkout, and no other page does", async () => {
    claim = { state: "expired" }; openPages = [other, half1, older];
    expect((await buy("starter", 3999)).status).toBe(200);
    expect(steps).toEqual(["expire cs_half", "expire cs_older", "create"]);
    expect(last().discounts).not.toEqual([{ coupon: "coupon_50" }]);
  });
  it("that won't close stops the sale, with a plain sentence: it may have just been paid", async () => {
    claim = { state: "expired" }; openPages = [half1]; expireFails = true;
    await pagesLeft(await buy("starter", 3999), OPEN);
  });
  it("isn't looked for when the account is too old to have one, so Stripe's list can't stop that sale", async () => {
    claim = { state: "none" }; madeAt = new Date(NOW - 24 * 60 * MIN).toISOString(); openPages = "error";
    expect((await buy("starter", 3999)).status).toBe(200);
  });
  it("is marked, so it can be found", async () => {
    await buy("starter", 2000);
    expect(created[0].metadata).toEqual({ visit_offer: "50pct-3mo" });
  });
});

describe("a request that straddles the launch offer's end", () => {
  const cross = () => { vi.setSystemTime(LAUNCH_ENDS_AT - 1000); meanwhile = () => { vi.setSystemTime(LAUNCH_ENDS_AT + 2000); }; };
  it("is a launch sale throughout: its price, its terms, a page that closes, and no other discount", async () => {
    cross();
    expect((await buy("starter", 1999)).status).toBe(200);
    expect(last().line_items[0].price).toBe("price_1999");
    expect(last().subscription_data.metadata).toMatchObject({ launch_offer: "2026-12" });
    expect(last().subscription_data.metadata.visit_offer).toBeUndefined();
    expect(last().allow_promotion_codes).toBeUndefined();
    expect(last().discounts).toBeUndefined();
    const open = last().expires_at! - (LAUNCH_ENDS_AT + 2000) / 1000;
    expect(open).toBeGreaterThan(30 * 60);
    expect(open).toBeLessThan(32 * 60);
  });
  it("never sells the launch price to a page that showed the standard one", async () => {
    cross();
    await told(await buy("starter", 3999), 1999);
  });
});

describe("while the launch offer runs", () => {
  beforeEach(() => { vi.setSystemTime(LAUNCH_ENDS_AT - 60 * MIN); });
  it("the first-visit offer is off: the launch price, no coupon, and the claim isn't even read", async () => {
    expect((await buy("starter", 1999)).status).toBe(200);
    expect(last().line_items[0].price).toBe("price_1999");
    expect(last().discounts).toBeUndefined();
    expect(last().subscription_data.metadata).toMatchObject({ launch_offer: "2026-12" });
    expect(last().subscription_data.metadata.visit_offer).toBeUndefined();
    expect(claimFor).not.toHaveBeenCalled();
    expect(stripe.checkout.sessions.list).not.toHaveBeenCalled();
  });
  it("the amounts are compared too: a page left open past the end is told the standard price", async () => {
    await told(await buy("starter", 3999), 1999);
    claim = { state: "none" };
    vi.setSystemTime(LAUNCH_ENDS_AT);
    await told(await buy("starter", 1999), 3999);
  });
});
