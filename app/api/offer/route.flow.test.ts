// The first-visit offer from the first visit to Stripe's page, through the real /api/offer, the real claim and the
// real checkout: only sign-in, Stripe and the database are stand-ins (lib/visitOffer.fake.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_HALF, RIGHT_COUPON, fakeDb, fakeStripe, stubPrices, type Account } from "@/lib/visitOffer.fake";
import { LAUNCH_ENDS_AT } from "@/lib/launch";
import type { OfferView } from "@/lib/visitOffer";

type User = { id: string; email: string; created_at: string };
let user: User | null = null;
let finished: string[] = [];
let accounts: Account[] = [];
let db = fakeDb();
let coupon: Record<string, unknown> = RIGHT_COUPON;
let openPages: string[] = [];
let pages: { id: string; params: Record<string, unknown> }[] = [];
const stripe = {
  ...fakeStripe(() => coupon),
  customers: { create: vi.fn() },
  subscriptions: { list: vi.fn(async () => ({ data: [] })) },
  checkout: { sessions: {
    list: vi.fn(async () => ({ data: openPages.map((id) => pages.find((p) => p.id === id)!).map((p) => ({ id: p.id, discounts: p.params.discounts ?? [], metadata: p.params.metadata ?? {} })) })),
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

vi.mock("@/lib/context", () => ({ resolveContext: async () => ({ ownerId: user!.id }), can: () => true, forbiddenCopy: () => "" }));
vi.mock("@/lib/growthStore", () => ({ readOnboarding: vi.fn(), saveOnboarding: async (ctx: { ownerId: string }, patch: { completed?: boolean }) => { if (patch.completed) finished.push(ctx.ownerId); return { ok: true }; } }));

const { POST: offerRoute } = await import("./route");
const { POST: checkoutRoute } = await import("../billing/checkout/route");
const { POST: signUpRoute } = await import("./signup/route");
const { POST: onboardingRoute } = await import("../onboarding/route");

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

/** The sign-up form: Supabase makes the account, nobody is signed in yet, and the form says which one it was. */
async function form(id: string, says: unknown = id, from: Record<string, string> = headers()) {
  accounts.push({ id, created_at: new Date().toISOString() });
  return (await signUpRoute(new Request("https://sociaos.com/api/offer/signup", { method: "POST", headers: from, body: JSON.stringify({ account: says }) }))).status;
}
/** The email's link, opened in a browser that has none of this one's cookies. */
const confirmElsewhere = (id: string) => { jar = null; const a = accounts.find((x) => x.id === id)!; user = { ...a, email: "a@example.com" }; };
const finish = () => onboardingRoute(new Request("https://sociaos.com/api/onboarding", { method: "POST", body: JSON.stringify({ step: "plan", completed: true }) }));
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); at(0);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key"); stubPrices();
  vi.spyOn(console, "error").mockImplementation(() => {});
  user = null; jar = null; finished = []; accounts = []; db = fakeDb({ finished, accounts }); coupon = RIGHT_COUPON; openPages = []; pages = [];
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
  it("sign up here, confirm the email in another browser: the offer is there, to Stripe's page", async () => {
    await visit(); at(4 * MIN);
    expect(await form(A)).toBe(204);
    at(20 * MIN); confirmElsewhere(A);
    expect(await visit()).toEqual({ status: "claimed", now: NOW + 20 * MIN, until: NOW + 64 * MIN, prices: FAKE_HALF });
    expect((await buy("pro", FAKE_HALF.pro)).status).toBe(200);
    expect(pages[0].params.discounts).toEqual([{ coupon: "c_right" }]);
  });
  it("sign up after the five minutes, confirm elsewhere: the standard price", async () => {
    await visit(); at(7 * MIN);
    expect(await form(A)).toBe(204);
    confirmElsewhere(A);
    expect((await visit()).status).toBe("off");
    expect(await buy("pro", FAKE_HALF.pro)).toMatchObject({ status: 409, body: { cents: 9999 } });
  });
  it("the form's word is worth nothing alone: no cookie, another site, or an account that isn't there store nothing", async () => {
    await visit();
    expect(await form(A, A, { "sec-fetch-site": "same-origin" })).toBe(204);
    expect(await form(A, A, { ...headers(), "sec-fetch-site": "cross-site" })).toBe(204);
    expect(await form(A, B)).toBe(204);
    expect(db.rows).toEqual([]);
  });
  it("an account made earlier can't be given the offer by naming it", async () => {
    accounts.push({ id: B, created_at: new Date(NOW - 60 * MIN).toISOString() });
    await visit();
    expect(await form(A, B)).toBe(204);
    expect(db.rows).toEqual([]);
  });
  it("two accounts signed up in one window: the first has it, wherever each confirms", async () => {
    await visit(); await form(A); at(MIN); await form(B);
    confirmElsewhere(B); expect((await visit()).status).toBe("off");
    confirmElsewhere(A); expect((await visit()).status).toBe("claimed");
  });
  it("nothing is recorded at sign-up while the launch offer runs", async () => {
    await visit(); vi.setSystemTime(LAUNCH_ENDS_AT - 1000);
    expect(await form(A)).toBe(204);
    expect(db.rows).toEqual([]);
    expect(db.state.lookups).toEqual([]);
  });
  it("finishing sign-up on Free closes the half-price page left open", async () => {
    await visit(); signUp("u1");
    await buy("pro", FAKE_HALF.pro);
    expect(openPages).toEqual(["cs_1"]);
    expect((await finish()).status).toBe(200);
    expect(openPages).toEqual([]);
    expect((await visit()).status).toBe("expired");
  });
  it("finishing still works when Stripe can't close it", async () => {
    await visit(); signUp("u1"); await buy("pro", FAKE_HALF.pro);
    stripe.checkout.sessions.expire.mockRejectedValueOnce(new Error("down"));
    expect((await finish()).status).toBe(200);
  });
  it("a standard checkout closes the half-price page first", async () => {
    await visit(); signUp("u1"); await buy("pro", FAKE_HALF.pro);
    at(61 * MIN);
    expect((await buy("starter", 3999)).status).toBe(200);
    expect(openPages).toEqual(["cs_2"]);
    expect(pages[1].params.discounts).toBeUndefined();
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
