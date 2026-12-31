import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OfferWindow } from "./visitOfferServer";
import { FAKE_HALF, RIGHT_COUPON, asStripe, fakeDb, fakeStripe, stubPrices } from "./visitOffer.fake";

const START = Date.parse("2027-01-25T18:00:00.000Z");
const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
const ID = "a".repeat(32);
const win = (startMs = START, id = ID): OfferWindow => ({ startMs, id });

// A fresh copy each time: the coupon's answer is kept for a few minutes.
let s: typeof import("./visitOfferServer");
beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  stubPrices();
  vi.spyOn(console, "error").mockImplementation(() => {});
  s = await import("./visitOfferServer");
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const withCookies = (cookie: string) => new Request("https://sociaos.com/", { headers: { cookie } });

describe("the signed cookie", () => {
  it("reads back the window it was made with, and each window has its own id", () => {
    const v = s.offerCookieValue(win())!;
    expect(v).toMatch(/^v1\.\d{13}\.[0-9a-f]{32}\.[0-9a-f]{64}$/);
    expect(s.readOfferCookie(v)).toEqual(win());
    expect(s.offerWindow(withCookies(`a=b; socia_offer=${v}; c=d`))).toEqual(win());
    expect(s.offerWindow(new Request("https://sociaos.com/"))).toBeNull();
    expect(s.newWindow(START).id).not.toBe(s.newWindow(START).id);
  });
  it("is refused when the start, the id or the signature was changed, or another key signed it", () => {
    const v = s.offerCookieValue(win())!;
    const mac = v.split(".")[3];
    for (const bad of [`v1.${START + MIN}.${ID}.${mac}`, `v1.${START}.${"b".repeat(32)}.${mac}`, `v1.${START}.${ID}.${mac.replace(/.$/, (c) => (c === "0" ? "1" : "0"))}`, `v1.${START}.${ID}.`, `v2.${START}.${ID}.${mac}`, `${v}x`, "", null]) expect(s.readOfferCookie(bad)).toBeNull();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "other-key");
    expect(s.readOfferCookie(v)).toBeNull();
  });
  it("is neither made nor read in production without a key: the development key counts for nothing there", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const dev = s.offerCookieValue(win())!;
    expect(s.readOfferCookie(dev)).toEqual(win());
    vi.stubEnv("NODE_ENV", "production");
    expect(s.offerCookieValue(win())).toBeNull();
    expect(s.readOfferCookie(dev)).toBeNull();
  });
  it("takes the earliest valid start when there are several cookies of the name, in any order", () => {
    const early = s.offerCookieValue(win(START, "1".repeat(32)))!;
    const late = s.offerCookieValue(win(START + 60 * MIN, "2".repeat(32)))!;
    const forged = `v1.${START - 60 * MIN}.${ID}.${"0".repeat(64)}`;
    for (const c of [[late, early, forged], [forged, early, late]]) expect(s.offerWindow(withCookies(c.map((v) => `socia_offer=${v}`).join("; ")))?.startMs).toBe(START);
  });
  it("has the __Host- name in production, and no other name counts there", () => {
    const v = s.offerCookieValue(win())!;
    vi.stubEnv("NODE_ENV", "production");
    expect(s.offerWindow(withCookies(`socia_offer=${v}`))).toBeNull();
    expect(s.offerWindow(withCookies(`__Host-socia_offer=${v}`))).toEqual(win());
  });
  it("knows SOCIA's own page by Sec-Fetch-Site, else by Origin", () => {
    const from = (headers: Record<string, string>) => s.sameOrigin(new Request("https://sociaos.com/api/offer", { method: "POST", headers }));
    expect(from({ "sec-fetch-site": "same-origin" })).toBe(true);
    for (const site of ["cross-site", "same-site", "none"]) expect(from({ "sec-fetch-site": site, origin: "https://sociaos.com" })).toBe(false);
    expect(from({ origin: "https://sociaos.com" })).toBe(true);
    expect(from({ origin: "https://elsewhere.example" })).toBe(false);
    expect(from({ origin: "null" })).toBe(false);
    expect(from({})).toBe(false);
  });
});

describe("the offer's prices", () => {
  it("are none without an id, and Stripe is asked nothing", async () => {
    vi.stubEnv("VISIT_OFFER_COUPON_ID", "");
    const x = fakeStripe();
    expect(await s.visitOfferPrices(asStripe(x))).toBeNull();
    expect(x.coupons.retrieve).not.toHaveBeenCalled();
  });
  it("are what Stripe's preview says for each plan's standard price, not arithmetic", async () => {
    const x = fakeStripe();
    expect(await s.visitOfferPrices(asStripe(x))).toEqual(FAKE_HALF);
    expect(x.invoices.createPreview).toHaveBeenCalledWith({ currency: "usd", discounts: [{ coupon: "c_right" }], subscription_details: { items: [{ price: "price_pro_9999", quantity: 1 }] } });
  });
  it("are kept a few minutes, shared by visitors who arrive together, and asked again at checkout", async () => {
    const x = fakeStripe();
    await Promise.all([s.visitOfferPrices(asStripe(x)), s.visitOfferPrices(asStripe(x))]);
    await s.visitOfferPrices(asStripe(x));
    expect(x.coupons.retrieve).toHaveBeenCalledTimes(1);
    await s.visitOfferPrices(asStripe(x), true);
    expect(x.coupons.retrieve).toHaveBeenCalledTimes(2);
  });
  it("are none for any other coupon, or when Stripe can't say; checkout finding that out tells the page too", async () => {
    for (const c of [{ percent_off: 25 }, { duration: "forever", duration_in_months: null }, { duration_in_months: 12 }, { valid: false }, { applies_to: { products: ["prod_x"] } }]) {
      expect(await s.visitOfferPrices(asStripe(fakeStripe(() => ({ ...RIGHT_COUPON, ...c }))), true)).toBeNull();
    }
    expect(await s.visitOfferPrices(asStripe(fakeStripe(() => { throw new Error("No such coupon"); })), true)).toBeNull();
    const fine = fakeStripe();
    expect(await s.visitOfferPrices(asStripe(fine))).toBeNull();
    expect(fine.coupons.retrieve).not.toHaveBeenCalled();
  });
  it("are none when a preview fails, or isn't half the standard price", async () => {
    const answers: unknown[] = [{ currency: "usd", subtotal: 9999, total_discount_amounts: [] }, { currency: "usd", subtotal: 4999, total_discount_amounts: [{ amount: 2500 }] }, { currency: "eur", subtotal: 9999, total_discount_amounts: [{ amount: 5000 }] }];
    for (const a of answers) {
      const x = fakeStripe(); x.invoices.createPreview.mockResolvedValue(a as never);
      expect(await s.visitOfferPrices(asStripe(x), true)).toBeNull();
    }
    const x = fakeStripe(); x.invoices.createPreview.mockRejectedValue(new Error("down"));
    expect(await s.visitOfferPrices(asStripe(x), true)).toBeNull();
  });
});

describe("the account's claim", () => {
  const user = { id: "u1", created_at: iso(START + 2 * MIN) };
  const until = START + 62 * MIN;
  const now = START + 10 * MIN;
  it("is stored once, with its window, for an account created in it", async () => {
    const d = fakeDb();
    expect(await s.claimFor(d.svc, user, win(), now)).toEqual({ state: "claimed", until });
    expect(await s.claimFor(d.svc, user, win(), now)).toEqual({ state: "claimed", until });
    expect(d.rows.map((r) => [r.user_id, r.props])).toEqual([["u1", { window: ID, started_at: iso(START), until: iso(until) }]]);
  });
  it("is read back on another device, without the cookie", async () => {
    const d = fakeDb(); d.add("u1", { window: ID });
    expect(await s.claimFor(d.svc, user, null, now)).toEqual({ state: "claimed", until });
    expect(d.rows).toHaveLength(1);
  });
  it("belongs to one account: a second one made with the same cookie gets nothing", async () => {
    const d = fakeDb();
    expect((await s.claimFor(d.svc, user, win(), now)).state).toBe("claimed");
    const second = { id: "u2", created_at: iso(START + 3 * MIN) };
    expect(await s.claimFor(d.svc, second, win(), now)).toEqual({ state: "none" });
    expect(d.rows).toHaveLength(1);
    // Another visitor's own window is untouched.
    expect((await s.claimFor(d.svc, second, win(START, "b".repeat(32)), now)).state).toBe("claimed");
  });
  it("goes to the first one stored when two arrive at the same moment, now and on later reads", async () => {
    const d = fakeDb();
    d.state.beforeInsert = () => d.add("u2", { window: ID });
    expect(await s.claimFor(d.svc, user, win(), now)).toEqual({ state: "none" });
    expect(d.rows).toHaveLength(2);
    expect(await s.claimFor(d.svc, user, null, now)).toEqual({ state: "none" });
    expect((await s.claimFor(d.svc, { ...user, id: "u2" }, null, now)).state).toBe("claimed");
  });
  it("is nothing for an account created outside the window, or with no cookie or stored claim", async () => {
    const d = fakeDb();
    expect(await s.claimFor(d.svc, { id: "u1", created_at: iso(START + 7 * MIN) }, win(), now)).toEqual({ state: "none" });
    expect(await s.claimFor(d.svc, user, null, now)).toEqual({ state: "none" });
    expect(d.rows).toEqual([]);
  });
  it("ends an hour after the account was created, whatever is stored, and reads nothing after that", async () => {
    const d = fakeDb(); d.add("u1", { window: ID, until: iso(until + 60 * MIN) });
    expect((await s.claimFor(d.svc, user, null, until - 1)).state).toBe("claimed");
    d.state.reads = 0;
    expect(await s.claimFor(d.svc, user, null, until)).toEqual({ state: "none" });
    expect(await s.claimFor(d.svc, user, win(), until)).toEqual({ state: "expired" });
    expect(d.state.reads).toBe(0);
  });
  it("ends when sign-up is finished; when that can't be read, the hour decides", async () => {
    expect(await s.claimFor(fakeDb({ finished: ["u1"] }).svc, user, win(), now)).toEqual({ state: "expired" });
    expect((await s.claimFor(fakeDb({ finished: "error" }).svc, user, win(), now)).state).toBe("claimed");
  });
  it("is unknown when it can't be read or saved: one account per window couldn't be kept then", async () => {
    const down = fakeDb(); down.state.down = true;
    expect(await s.claimFor(down.svc, user, win(), now)).toEqual({ state: "unknown" });
    const full = fakeDb(); full.state.saveFails = true;
    expect(await s.claimFor(full.svc, user, win(), now)).toEqual({ state: "unknown" });
  });
});

describe("the claim stored at sign-up", () => {
  const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
  const inside = iso(START + 2 * MIN);
  const now = START + 2 * MIN + 1000;
  const held = (d: ReturnType<typeof fakeDb>) => d.rows.map((r) => r.user_id);
  it("is there before the email is confirmed, by the auth server's own creation time", async () => {
    const d = fakeDb({ accounts: [{ id: A, created_at: inside }] });
    await s.claimAtSignUp(d.svc, win(), A, now);
    expect(d.rows.map((r) => [r.user_id, r.props.window])).toEqual([[A, ID]]);
    // Another browser, no cookie: read back.
    expect((await s.claimFor(d.svc, { id: A, created_at: inside }, null, now)).state).toBe("claimed");
  });
  it("is nothing for an account created before the window or after it", async () => {
    for (const made of [START - 1, START + 5 * MIN + MIN + 1, START - 300 * 24 * 60 * MIN]) {
      const d = fakeDb({ accounts: [{ id: A, created_at: iso(made) }] });
      await s.claimAtSignUp(d.svc, win(), A, START + 6 * MIN + 2000);
      expect(held(d)).toEqual([]);
    }
  });
  it("is nothing for a made-up id (Supabase answers with one when the address has an account), or for what isn't an id", async () => {
    const d = fakeDb({ accounts: [{ id: A, created_at: inside }] });
    await s.claimAtSignUp(d.svc, win(), B, now);
    for (const bad of [null, undefined, 7, "", "u1", { id: A }, `${A}' or 1=1`]) await s.claimAtSignUp(d.svc, win(), bad, now);
    expect(held(d)).toEqual([]);
    expect(d.state.lookups).toEqual([B]);
  });
  it("is nothing without a window, and looks nobody up long after one", async () => {
    const d = fakeDb({ accounts: [{ id: A, created_at: inside }] });
    await s.claimAtSignUp(d.svc, null, A, now);
    await s.claimAtSignUp(d.svc, win(), A, START + 20 * MIN);
    expect(held(d)).toEqual([]);
    expect(d.state.lookups).toEqual([]);
  });
  it("is one per window and one per account, however often it is sent", async () => {
    const d = fakeDb({ accounts: [{ id: A, created_at: inside }, { id: B, created_at: inside }] });
    await s.claimAtSignUp(d.svc, win(), A, now);
    await s.claimAtSignUp(d.svc, win(), A, now);
    await s.claimAtSignUp(d.svc, win(), B, now);
    expect(held(d)).toEqual([A]);
    // Another visitor's window doesn't replace the one the account has.
    await s.claimAtSignUp(d.svc, win(START, "b".repeat(32)), A, now);
    expect(d.rows.map((r) => r.props.window)).toEqual([ID]);
  });
  it("throws nothing when the auth server or the database is down", async () => {
    const d = fakeDb({ accounts: [{ id: A, created_at: inside }] }); d.state.down = true;
    await expect(s.claimAtSignUp(d.svc, win(), A, now)).resolves.toBeUndefined();
    await expect(s.claimAtSignUp({ auth: { admin: { getUserById: async () => { throw new Error("down"); } } } } as never, win(), A, now)).resolves.toBeUndefined();
  });
});

describe("the offer on a paying plan, for Settings", () => {
  const sec = (ms: number) => ms / 1000;
  const end = sec(Date.parse("2027-04-25T18:00:00.000Z"));
  const sub = (periodEnd: string, x: Record<string, unknown> = {}) => ({
    metadata: { plan: "pro", visit_offer: "50pct-3mo", visit_offer_cents: "5000" }, start_date: sec(START), discounts: [{ end }],
    billing_cycle_anchor: sec(START), items: { data: [{ current_period_end: sec(Date.parse(periodEnd)), price: { unit_amount: 9999 } }] }, ...x,
  });
  const stripe = (answer: unknown) => asStripe({ subscriptions: { retrieve: async () => { if (!answer) throw new Error("down"); return answer; } } });
  const held = () => { const d = fakeDb({ subscription: "sub_1" }); d.add("u1", { window: ID }); return d.svc; };
  it("says the half price and when it ends, and the full price once the next payment is one", async () => {
    expect(await s.offerOnPlan(stripe(sub("2027-02-25T18:00:00Z")), held(), "u1")).toEqual({ fullCents: 9999, half: { cents: 5000, endsAt: iso(end * 1000) } });
    expect(await s.offerOnPlan(stripe(sub("2027-04-25T18:00:00Z")), held(), "u1")).toEqual({ fullCents: 9999, half: null });
    expect(await s.offerOnPlan(stripe(sub("2027-05-25T18:00:00Z", { discounts: [] })), held(), "u1")).toEqual({ fullCents: 9999, half: null });
  });
  it("ends, after a trial, on the day of the first full payment, not the coupon's own last day", async () => {
    const trial = sub("2027-01-28T18:00:00Z", { billing_cycle_anchor: sec(Date.parse("2027-01-28T18:00:00.000Z")) });
    expect(await s.offerOnPlan(stripe(trial), held(), "u1")).toEqual({ fullCents: 9999, half: { cents: 5000, endsAt: "2027-04-28T18:00:00.000Z" } });
  });
  it("says unknown rather than guess: Stripe or the claim unreadable, the plan changed, the discount gone early", async () => {
    expect(await s.offerOnPlan(stripe(null), held(), "u1")).toBe("unknown");
    const down = fakeDb(); down.state.down = true;
    expect(await s.offerOnPlan(stripe(null), down.svc, "u1")).toBe("unknown");
    expect(await s.offerOnPlan(stripe(sub("2027-02-25T18:00:00Z", { metadata: { plan: "growth", visit_offer: "x", visit_offer_cents: "3500" } })), held(), "u1")).toBe("unknown");
    expect(await s.offerOnPlan(stripe(sub("2027-02-25T18:00:00Z", { discounts: [] })), held(), "u1")).toBe("unknown");
  });
  it("is nothing for a member who never held a claim (Stripe isn't asked), or whose plan started without it", async () => {
    expect(await s.offerOnPlan(stripe(null), fakeDb({ subscription: "sub_1" }).svc, "u1")).toBeNull();
    expect(await s.offerOnPlan(stripe(sub("2027-02-25T18:00:00Z", { metadata: {} })), held(), "u1")).toBeNull();
  });
});
