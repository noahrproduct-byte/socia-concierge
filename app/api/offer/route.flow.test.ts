// The first-visit offer from the first visit to Stripe's page, through the real /api/offer, the real claim and the
// real checkout: only sign-in, Stripe and the database are stand-ins (lib/visitOffer.fake.ts).
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_HALF, RIGHT_COUPON, fakeDb, fakeStripe, interleave, orders, stubPrices, type Account } from "@/lib/visitOffer.fake";
import { LAUNCH_ENDS_AT } from "@/lib/launch";
import type { OfferView } from "@/lib/visitOffer";

type User = { id: string; email: string; created_at: string };
let user: User | null = null;
/** Who is signed in for one request among several at once. */
const who = new AsyncLocalStorage<User>();
let finished: string[] = [];
let accounts: Account[] = [];
let db = fakeDb();
let coupon: Record<string, unknown> = RIGHT_COUPON;
let openPages: string[] = [];
let pages: { id: string; params: Record<string, unknown> }[] = [];
const stripe = {
  ...fakeStripe(() => coupon),
  customers: { create: vi.fn(async (c: { metadata: { user_id: string } }) => { const a = accounts.find((x) => x.id === c.metadata.user_id); if (a) a.customer = true; return { id: `cus_${c.metadata.user_id}` }; }) },
  subscriptions: { list: vi.fn(async () => ({ data: [] })) },
  checkout: { sessions: {
    list: vi.fn(async () => ({ data: openPages.map((id) => pages.find((p) => p.id === id)!).map((p) => ({ id: p.id, discounts: p.params.discounts ?? [], metadata: p.params.metadata ?? {} })) })),
    expire: vi.fn(async (id: string) => { openPages = openPages.filter((x) => x !== id); }),
    create: vi.fn(async (params: Record<string, unknown>) => { const id = `cs_${pages.length + 1}`; pages.push({ id, params }); openPages.push(id); return { id, url: `https://checkout.stripe.com/${id}` }; }),
  } },
};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: who.getStore() ?? user }, error: null }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db.svc }));
vi.mock("@/lib/billing", () => ({ readBillingInfo: async () => ({ plan: "free", hasSubscription: false, trialEnd: null }), hasLiveSubscription: () => false, saveCustomerId: async () => {} }));
let limiter: (key: string, limit: number) => "ok" | "limited" | "unavailable" = () => "ok";
vi.mock("@/lib/oauth/runtime", async (orig) => ({ ...(await orig<typeof import("@/lib/oauth/runtime")>()), rateHit: async (key: string, _s: number, limit: number) => limiter(key, limit) }));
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

const DAY = 24 * 60 * 60_000;
let NOW = LAUNCH_ENDS_AT + 4 * DAY;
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
  return { status: r.status, body: (await r.json()) as { url?: string; code?: string; cents?: number; half?: boolean } };
};
/** An account made and signed in at once: a provider's sign-in, which comes back to this browser. */
const signUp = (id: string): void => { const at = new Date().toISOString(); accounts.push({ id, created_at: at, email_confirmed_at: at, last_sign_in_at: at }); user = { id, email: `${id}@example.com`, created_at: at }; };

/** The sign-up form: Supabase makes the account, nobody is signed in yet, and the form says which one it was. */
async function form(id: string, says: unknown = id, from: Record<string, string> = headers()) {
  accounts.push({ id, created_at: new Date().toISOString() });
  return (await signUpRoute(new Request("https://sociaos.com/api/offer/signup", { method: "POST", headers: from, body: JSON.stringify({ account: says }) }))).status;
}
/** The code typed in this browser, or the email's link opened here. */
const confirm = (id: string) => { const a = accounts.find((x) => x.id === id)!; a.email_confirmed_at ??= new Date().toISOString(); a.last_sign_in_at = new Date().toISOString(); user = { id, created_at: a.created_at, email: "a@example.com" }; };
/** The email's link, opened in a browser that has none of this one's cookies. */
const confirmElsewhere = (id: string) => { jar = null; confirm(id); };
/** What this browser is told signed out, whoever signed in elsewhere. */
const signedOut = async (cookie: string) => { const was = { user, jar }; user = null; jar = cookie; const v = await visit(); ({ user, jar } = was); return v; };
const finish = () => onboardingRoute(new Request("https://sociaos.com/api/onboarding", { method: "POST", body: JSON.stringify({ step: "plan", completed: true }) }));
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  // The coupon's answer is kept a few minutes: each test starts a day after the one before.
  NOW += DAY;
  vi.useFakeTimers({ toFake: ["Date"] }); at(0);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key"); stubPrices();
  vi.spyOn(console, "error").mockImplementation(() => {});
  limiter = () => "ok";
  user = null; jar = null; finished = []; accounts = []; db = fakeDb({ finished, accounts }); coupon = RIGHT_COUPON; openPages = []; pages = [];
});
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
  it("two accounts from one cookie: the first is confirmed, so the second pays the standard price, and is told so first", async () => {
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

describe("a second account made in the same five minutes (Noah, 2026-12-31)", () => {
  /** The coupon reaches Stripe's page for this account, or the standard price does. */
  const getsCoupon = async (id: string) => {
    confirm(id);
    const n = pages.length;
    const r = await buy("pro", FAKE_HALF.pro);
    if (r.status === 200) expect(pages[n].params.discounts).toEqual([{ coupon: "c_right" }]);
    else expect(r).toMatchObject({ status: 409, body: { cents: 9999 } });
    return r.status === 200;
  };
  it("mistyped email, then the right one: the offer stays open on the page and goes to the second account, to Stripe's page", async () => {
    await visit(); at(MIN); await form(A);
    expect((await visit()).status).toBe("open");
    at(2 * MIN); await form(B);
    // B isn't confirmed yet either, so a third account would still get it.
    expect((await visit()).status).toBe("open");
    const cookie = jar!;
    at(3 * MIN); confirmElsewhere(B);
    expect(await visit()).toEqual({ status: "claimed", now: NOW + 3 * MIN, until: NOW + 62 * MIN, prices: FAKE_HALF });
    expect(await signedOut(cookie)).toEqual({ status: "taken", now: NOW + 3 * MIN, until: NOW + 62 * MIN });
    expect(await getsCoupon(B)).toBe(true);
  });
  it("the first account confirming after the second one did has no offer, with the cookie or without it, and the second keeps it", async () => {
    await visit(); await form(A); at(MIN); await form(B);
    const cookie = jar!;
    at(2 * MIN); confirmElsewhere(B);
    at(3 * MIN); confirmElsewhere(A);
    expect((await visit()).status).toBe("off");
    jar = cookie;
    expect((await visit()).status).toBe("off");
    expect(await getsCoupon(A)).toBe(false);
    // Nor by sending its id again.
    await form(A); expect(await getsCoupon(A)).toBe(false);
    expect(await getsCoupon(B)).toBe(true);
    expect(pages.filter((p) => p.params.discounts)).toHaveLength(1);
  });
  it("both confirmed, the first account first: it keeps the offer, though the second was made after it", async () => {
    await visit(); await form(A); at(MIN); await form(B);
    at(2 * MIN); confirm(A); expect((await visit()).status).toBe("claimed");
    at(3 * MIN); confirm(B); expect((await visit()).status).toBe("off");
    expect(await getsCoupon(B)).toBe(false);
    expect(await getsCoupon(A)).toBe(true);
  });
  it("two checkouts side by side, by two accounts that each had the offer: one page carries the coupon, in every order of steps", async () => {
    let raced = 0;
    for (const pick of orders(40, 60)) {
      user = null; jar = null; pages = []; openPages = []; accounts = []; db = fakeDb({ finished, accounts });
      await visit(); await form(A); await form(B);
      const cookie = jar!;
      // A confirmed first, but its row is lost: B has the offer until A is seen signed in with this browser's cookie.
      at(MIN); confirm(A); at(2 * MIN); confirm(B); db.rows.shift(); jar = cookie;
      const of = (id: string) => ({ id, email: "a@example.com", created_at: accounts.find((x) => x.id === id)!.created_at });
      const answers = await interleave(db, [A, B].map((id) => () => who.run(of(id), () => buy("pro", FAKE_HALF.pro))), pick);
      expect(pages.filter((p) => p.params.discounts)).toHaveLength(1);
      expect(pages).toHaveLength(1);
      expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(answers.find((r) => r.status === 409)!.body).toMatchObject({ code: "price_changed", cents: 9999, half: false });
      if (db.rows.filter((r) => r.name === "visit_offer_started").length === 2) raced++;
    }
    // In some of them both really stored a start.
    expect(raced).toBeGreaterThan(0);
  }, 30_000);
  it("no page with the coupon is made when the start can't be stored; the next try gets it", async () => {
    await visit(); await form(A); confirm(A);
    expect((await visit()).status).toBe("claimed");
    db.state.saveFails = true;
    expect((await buy("pro", FAKE_HALF.pro)).status).toBe(503);
    expect(pages).toHaveLength(0);
    db.state.saveFails = false;
    expect(await getsCoupon(A)).toBe(true);
  });
  it("a price the page didn't show right stores no start", async () => {
    await visit(); await form(A); confirm(A);
    expect((await buy("pro", 9999)).status).toBe(409);
    expect(db.rows.some((r) => r.name === "visit_offer_started")).toBe(false);
  });
  it("the first account confirmed: nothing moves, and the page says so instead of showing an open offer", async () => {
    await visit(); await form(A);
    const cookie = jar!;
    at(MIN); confirmElsewhere(A);
    expect(await signedOut(cookie)).toEqual({ status: "taken", now: NOW + MIN, until: NOW + 60 * MIN });
    jar = cookie; at(2 * MIN); await form(B); confirm(B);
    expect((await visit()).status).toBe("off");
    expect(await getsCoupon(B)).toBe(false);
    expect(await getsCoupon(A)).toBe(true);
  });
  it("gave up on the email code and used a provider with another address: that account has it", async () => {
    await visit(); await form(A); at(MIN); signUp("google");
    expect((await visit()).status).toBe("claimed");
    expect(await getsCoupon("google")).toBe(true);
    expect(await getsCoupon(A)).toBe(false);
  });
  it("a second account made after the five minutes gets nothing, and the first keeps it", async () => {
    await visit(); await form(A); at(7 * MIN); signUp("late");
    expect((await visit()).status).toBe("off");
    expect(await getsCoupon(A)).toBe(true);
  });
  it("can't be passed on once a checkout was started, in any order of accounts: one coupon a window", async () => {
    await visit(); await form(A); await form(B); expect(await getsCoupon(B)).toBe(true);
    at(MIN); signUp("third");
    expect(await getsCoupon("third")).toBe(false);
    await form("33333333-3333-4333-8333-333333333333");
    expect(await getsCoupon("33333333-3333-4333-8333-333333333333")).toBe(false);
    expect(await getsCoupon(A)).toBe(false);
    expect(pages.filter((p) => p.params.discounts)).toHaveLength(1);
  });
  it("naming someone's confirmed account stores nothing, and the browser is told the same as for one that doesn't exist", async () => {
    await visit(); at(MIN);
    accounts.push({ id: B, created_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString() });
    const told: unknown[] = [];
    for (const id of [B, "44444444-4444-4444-8444-444444444444"]) told.push([await form(A, id), await visit()]);
    expect(told[0]).toEqual(told[1]);
    expect(db.rows).toEqual([]);
  });
  it("signed out, the note lasts as long as the account's offer: over once it is finished on Free or paid for, and after the hour", async () => {
    await visit(); await form(A); const cookie = jar!; confirm(A);
    at(30 * MIN); expect((await signedOut(cookie)).status).toBe("taken");
    at(60 * MIN); expect(await signedOut(cookie)).toEqual({ status: "over" });
    at(2 * MIN); expect((await signedOut(cookie)).status).toBe("taken");
    finished.push(A); expect(await signedOut(cookie)).toEqual({ status: "over" });
  });
  it("signed out, promises nothing when the coupon isn't ready, the holder can't be read, or it was looked up too often", async () => {
    await visit(); await form(A); const cookie = jar!; confirm(A);
    limiter = () => "limited"; expect(await signedOut(cookie)).toEqual({ status: "off" });
    limiter = () => "ok"; db.state.down = true; expect(await signedOut(cookie)).toEqual({ status: "off" });
    db.state.down = false; at(6 * MIN); coupon = { ...RIGHT_COUPON, valid: false };
    expect(await signedOut(cookie)).toEqual({ status: "off" });
  });
});

describe("many sign-up reports from one address", () => {
  it("look nobody up past the limit, nor when the limiter can't be asked, with the same empty answer", async () => {
    await visit();
    const hits: Record<string, number> = {};
    limiter = (key, limit) => ((hits[key] = (hits[key] ?? 0) + 1) > limit ? "limited" : "ok");
    const send = () => signUpRoute(new Request("https://sociaos.com/api/offer/signup", { method: "POST", headers: { ...headers(), "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify({ account: B }) }));
    const answers = await Promise.all(Array.from({ length: 200 }, send));
    expect(new Set(answers.map((r) => r.status))).toEqual(new Set([204]));
    expect(await answers[199].text()).toBe("");
    expect(db.state.lookups).toHaveLength(20);
    // The address is hashed in the key.
    expect(Object.keys(hits)).toEqual([expect.stringMatching(/^offer-signup:[0-9a-f]{32}$/)]);
    limiter = () => "unavailable";
    expect((await send()).status).toBe(204);
    expect(db.state.lookups).toHaveLength(20);
  });
});
