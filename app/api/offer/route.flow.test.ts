// The first-visit offer from the first visit to Stripe's page, through the real /api/offer, the real claim and the
// real checkout: only sign-in, Stripe and the database are stand-ins (lib/visitOffer.fake.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_HALF, RIGHT_COUPON, fakeDb, fakeStripe, stubPrices } from "@/lib/visitOffer.fake";
import { LAUNCH_ENDS_AT } from "@/lib/launch";
import type { OfferView } from "@/lib/visitOffer";

type User = { id: string; email: string; created_at: string };
let user: User | null = null;
let finished: string[] = [];
let db = fakeDb();
let coupon: Record<string, unknown> = RIGHT_COUPON;
let openPages: string[] = [];
let pages: { id: string; params: Record<string, unknown> }[] = [];
const stripe = {
  ...fakeStripe(() => coupon),
  customers: { create: vi.fn() },
  subscriptions: { list: vi.fn(async () => ({ data: [] })) },
  checkout: { sessions: {
    list: vi.fn(async () => ({ data: openPages.map((id) => ({ id })) })),
    expire: vi.fn(async (id: string) => { openPages = openPages.filter((x) => x !== id); }),
    create: vi.fn(async (params: Record<string, unknown>) => { const id = `cs_${pages.length + 1}`; pages.push({ id, params }); openPages.push(id); return { id, url: `https://checkout.stripe.com/${id}` }; }),
  } },
};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user }, error: null }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db.svc }));
vi.mock("@/lib/billing", () => ({ readBillingInfo: async () => ({ plan: "free", hasSubscription: false, trialEnd: null }), hasLiveSubscription: () => false, saveCustomerId: async () => {} }));
vi.mock("@/lib/planGuard", () => ({ recordEvent: () => {} }));
vi.mock("@/lib/waitlist/discount", () => ({ supporterPromotionCode: async () => null }));
vi.mock("@/lib/plans", async (orig) => ({ ...(await orig<typeof import("@/lib/plans")>()), checkoutAvailable: () => true }));
vi.mock("@/lib/stripe", async (orig) => ({ ...(await orig<typeof import("@/lib/stripe")>()), getStripe: () => stripe }));

const { POST: offerRoute } = await import("./route");
const { POST: checkoutRoute } = await import("../billing/checkout/route");

const NOW = LAUNCH_ENDS_AT + 4 * 24 * 60 * 60_000;
const MIN = 60_000;
let jar: string | null = null;
const at = (ms: number) => vi.setSystemTime(NOW + ms);
const headers = (): Record<string, string> => ({ "sec-fetch-site": "same-origin", ...(jar ? { cookie: jar } : {}) });
async function visit(): Promise<OfferView> {
  const r = await offerRoute(new Request("https://sociaos.com/api/offer", { method: "POST", headers: headers() }));
  jar = r.headers.get("set-cookie")?.split(";")[0] ?? jar;
  return r.json();
}
const buy = async (plan: string, shownCents: number) => {
  const r = await checkoutRoute(new Request("https://sociaos.com/api/billing/checkout", { method: "POST", headers: headers(), body: JSON.stringify({ plan, interval: "month", shownCents }) }));
  return { status: r.status, body: (await r.json()) as { url?: string; code?: string; cents?: number } };
};
const signUp = (id: string): void => { user = { id, email: `${id}@example.com`, created_at: new Date().toISOString() }; };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); at(0);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key"); stubPrices();
  vi.spyOn(console, "error").mockImplementation(() => {});
  user = null; jar = null; finished = []; db = fakeDb({ finished }); coupon = RIGHT_COUPON; openPages = []; pages = [];
});
// The coupon's answer is kept a few minutes: each test starts well after the one before.
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the first-visit offer, end to end", () => {
  it("visit, sign up in time, choose: Stripe's page carries the coupon at the amount the page showed", async () => {
    expect(await visit()).toEqual({ status: "open", now: NOW, endsAt: NOW + 5 * MIN, prices: FAKE_HALF });
    at(4 * MIN); signUp("u1");
    at(10 * MIN);
    expect(await visit()).toEqual({ status: "claimed", now: NOW + 10 * MIN, until: NOW + 64 * MIN, prices: FAKE_HALF });
    const r = await buy("pro", FAKE_HALF.pro);
    expect(r).toMatchObject({ status: 200, body: { url: "https://checkout.stripe.com/cs_1" } });
    expect(pages[0].params).toMatchObject({ line_items: [{ price: "price_pro_9999", quantity: 1 }], discounts: [{ coupon: "c_right" }], subscription_data: { metadata: { visit_offer_cents: "5000" } } });
  });
  it("two Checkout pages: opening the second closes the first", async () => {
    await visit(); signUp("u1");
    await buy("pro", FAKE_HALF.pro);
    await buy("starter", FAKE_HALF.starter);
    expect(pages).toHaveLength(2);
    expect(openPages).toEqual(["cs_2"]);
  });
  it("two accounts from one cookie: the second pays the standard price, and is told so first", async () => {
    await visit(); signUp("u1");
    expect((await visit()).status).toBe("claimed");
    at(MIN); signUp("u2");
    expect((await visit()).status).toBe("off");
    expect(await buy("pro", FAKE_HALF.pro)).toMatchObject({ status: 409, body: { code: "price_changed", cents: 9999 } });
    expect(pages).toHaveLength(0);
    expect((await buy("pro", 9999)).status).toBe(200);
    expect(pages[0].params.discounts).toBeUndefined();
  });
  it("signing up after the five minutes, or finishing sign-up on Free, leaves the standard price", async () => {
    await visit(); at(7 * MIN); signUp("late");
    expect((await visit()).status).toBe("off");
    expect(await buy("starter", FAKE_HALF.starter)).toMatchObject({ status: 409, body: { cents: 3999 } });
    jar = null; user = null;
    await visit(); signUp("u3");
    expect((await visit()).status).toBe("claimed");
    finished.push("u3");
    expect((await visit()).status).toBe("expired");
    expect(await buy("starter", FAKE_HALF.starter)).toMatchObject({ status: 409, body: { cents: 3999 } });
    expect(pages).toHaveLength(0);
  });
  it("a coupon that breaks after the page showed it: told the standard price, and then the page has no offer either", async () => {
    await visit(); signUp("u1");
    expect((await visit()).status).toBe("claimed");
    coupon = { ...RIGHT_COUPON, valid: false };
    expect(await buy("starter", FAKE_HALF.starter)).toMatchObject({ status: 409, body: { cents: 3999 } });
    expect((await visit()).status).toBe("off");
    expect((await buy("starter", 3999)).status).toBe(200);
  });
});
