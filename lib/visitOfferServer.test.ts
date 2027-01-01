import { createHash, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OfferWindow } from "./visitOfferServer";
import { FAKE_HALF, RIGHT_COUPON, asStripe, fakeDb, fakeStripe, interleave, orders, stubPrices, type Account } from "./visitOffer.fake";

const rate = vi.fn(async () => "ok" as string);
vi.mock("./oauth/runtime", () => ({ rateHit: (...a: unknown[]) => (rate as (...a: unknown[]) => Promise<string>)(...a) }));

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
  const known = (x: Partial<Account> = {}) => fakeDb({ accounts: [{ ...user, ...x }] });
  it("is stored once, with its window, for an account created in it", async () => {
    const d = known();
    expect(await s.claimFor(d.svc, user, win(), now)).toEqual({ state: "claimed", until });
    expect(await s.claimFor(d.svc, user, win(), now)).toEqual({ state: "claimed", until });
    expect(d.rows.map((r) => [r.user_id, r.props])).toEqual([["u1", { window: ID, started_at: iso(START), until: iso(until) }]]);
  });
  it("is read back on another device, without the cookie", async () => {
    const d = known(); d.add("u1", { window: ID });
    expect(await s.claimFor(d.svc, user, null, now)).toEqual({ state: "claimed", until });
    expect(d.rows).toHaveLength(1);
  });
  it("is nothing for an account created outside the window, or with no cookie or stored claim", async () => {
    const d = fakeDb();
    expect(await s.claimFor(d.svc, { id: "u1", created_at: iso(START + 7 * MIN) }, win(), now)).toEqual({ state: "none" });
    expect(await s.claimFor(d.svc, user, null, now)).toEqual({ state: "none" });
    expect(d.rows).toEqual([]);
  });
  it("ends an hour after the account was created, whatever is stored, and reads nothing after that", async () => {
    const d = known(); d.add("u1", { window: ID, until: iso(until + 60 * MIN) });
    expect((await s.claimFor(d.svc, user, null, until - 1)).state).toBe("claimed");
    d.state.reads = 0;
    expect(await s.claimFor(d.svc, user, null, until)).toEqual({ state: "none" });
    expect(await s.claimFor(d.svc, user, win(), until)).toEqual({ state: "expired" });
    expect(d.state.reads).toBe(0);
  });
  it("ends when sign-up is finished; when that can't be read, the hour decides", async () => {
    expect(await s.claimFor(fakeDb({ finished: ["u1"], accounts: [user] }).svc, user, win(), now)).toEqual({ state: "expired" });
    expect((await s.claimFor(fakeDb({ finished: "error", accounts: [user] }).svc, user, win(), now)).state).toBe("claimed");
  });
  it("is unknown when it can't be read or saved: one account per window couldn't be kept then", async () => {
    const down = fakeDb(); down.state.down = true;
    expect(await s.claimFor(down.svc, user, win(), now)).toEqual({ state: "unknown" });
    const full = known(); full.state.saveFails = true;
    expect(await s.claimFor(full.svc, user, win(), now)).toEqual({ state: "unknown" });
  });
});

describe("who has the window, when accounts are made in it together", () => {
  const now = START + 10 * MIN;
  const at = (m: number) => iso(START + m * MIN);
  /** Two accounts of one visitor, both stored for the window: A made first, B after it. */
  const pair = (a: Partial<Account> = {}, b: Partial<Account> = {}) => {
    const A: Account = { id: "A", created_at: at(1), ...a }, B: Account = { id: "B", created_at: at(2), ...b };
    const accounts = [A, B];
    const d = fakeDb({ accounts }); d.add(A.id, { window: ID }); d.add(B.id, { window: ID });
    const st = async (u: Account) => (await s.claimFor(d.svc, u, null, now)).state;
    const buy = async (u: Account) => (await s.claimFor(d.svc, u, null, now, true)).state;
    const page = () => s.windowSignedOut(d.svc, win(), now);
    const gone = (id: string) => { accounts.splice(accounts.findIndex((x) => x.id === id), 1); for (let i = d.rows.length; i--;) if (d.rows[i].user_id === id) d.rows.splice(i, 1); };
    return { A, B, d, st, buy, page, gone };
  };
  const both = async (p: ReturnType<typeof pair>) => [await p.st(p.A), await p.st(p.B)];

  it("nobody confirmed: the newest, and the page stays open", async () => {
    const p = pair();
    expect(await both(p)).toEqual(["none", "claimed"]);
    expect(await p.page()).toBe("free");
    p.B.created_at = at(0.5); // the row's place doesn't decide, the account's age does
    expect(await both(p)).toEqual(["claimed", "none"]);
  });
  it("only one confirmed: that one, the earlier account or the later", async () => {
    expect(await both(pair({ email_confirmed_at: at(3) }))).toEqual(["claimed", "none"]);
    const later = pair({}, { email_confirmed_at: at(3) });
    expect(await both(later)).toEqual(["none", "claimed"]);
    expect(await later.page()).toEqual({ until: START + 62 * MIN });
  });
  it("both confirmed: the one confirmed first, the earlier row on a tie; a provider's sign-in counts from the account's creation", async () => {
    expect(await both(pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) }))).toEqual(["claimed", "none"]);
    expect(await both(pair({ email_confirmed_at: at(4) }, { email_confirmed_at: at(3) }))).toEqual(["none", "claimed"]);
    expect(await both(pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(3) }))).toEqual(["claimed", "none"]);
    expect(await both(pair({ email_confirmed_at: at(3) }, { last_sign_in_at: at(9) }))).toEqual(["none", "claimed"]);
  });
  it("the earlier account confirming after the later one doesn't bring it back", async () => {
    const p = pair({}, { email_confirmed_at: at(3) });
    expect(await both(p)).toEqual(["none", "claimed"]);
    p.A.email_confirmed_at = at(4);
    expect(await both(p)).toEqual(["none", "claimed"]);
  });
  it("a holder told so keeps it when its own confirmation time moves later (an email change)", async () => {
    const p = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) });
    expect(await p.st(p.A)).toBe("claimed");
    p.A.email_confirmed_at = at(8);
    expect(await both(p)).toEqual(["claimed", "none"]);
    // The time that decided it is stored once, however often it is asked.
    expect(p.d.rows.map((r) => r.props.confirmed).filter(Boolean)).toEqual([at(3)]);
  });
  it("two claims stored at the same moment: every order of steps leaves the one confirmed first, and no answer gives it to both", async () => {
    for (const pick of orders(24, 60)) {
      const p = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) }); p.d.rows.length = 0;
      const [a] = await interleave(p.d, [() => s.claimFor(p.d.svc, p.A, win(), now), () => s.claimFor(p.d.svc, p.B, win(), now)], pick);
      expect(a.state).toBe("claimed");
      expect(await both(p)).toEqual(["claimed", "none"]);
    }
  });
  it("two requests from the later account while the earlier one confirms at any step: the earlier one has it after, for good", async () => {
    for (let when = 0; when < 30; when++) for (const pick of orders(6, 4)) {
      const p = pair(); p.d.rows.pop();
      p.B.email_confirmed_at = at(9.5);
      let n = 0;
      await interleave(p.d, [() => s.claimFor(p.d.svc, p.B, win(), now), () => s.claimFor(p.d.svc, p.B, win(), now)], (w) => { if (n++ === when) p.A.email_confirmed_at = at(9); return pick(w); });
      p.A.email_confirmed_at ??= at(9);
      expect(await both(p)).toEqual(["claimed", "none"]);
    }
  });
  it("the earlier account confirming, then the later one, during one read: never the later one by a look taken too early", async () => {
    for (let when = 0; when < 14; when++) {
      const p = pair();
      let n = 0;
      const [b] = await interleave(p.d, [() => s.claimFor(p.d.svc, p.B, null, now)], () => { if (n++ === when) { p.A.email_confirmed_at = at(3); p.B.email_confirmed_at = at(4); } return 0; });
      // Before either confirmed the newest had it; a read that saw B confirmed saw A too.
      if (p.d.rows.some((r) => r.user_id === "B" && r.props.confirmed)) throw new Error(`step ${when}: B's confirmation decided it, ${b.state}`);
      p.A.email_confirmed_at ??= at(3); p.B.email_confirmed_at ??= at(4);
      expect(await both(p)).toEqual(["claimed", "none"]);
    }
  });
  it("read between every two steps of a claim being stored: never two that have it, whoever asks", async () => {
    const p = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) }); p.d.rows.length = 0;
    const seen: string[] = [];
    let inside = false;
    p.d.state.step = async () => {
      if (inside) return;
      inside = true;
      const s1 = await both(p); seen.push(s1.join()); expect(s1.filter((x) => x === "claimed").length).toBeLessThan(2);
      inside = false;
    };
    await s.claimFor(p.d.svc, p.B, win(), now);
    await s.claimFor(p.d.svc, p.A, win(), now);
    expect(new Set(seen)).toEqual(new Set(["none,none", "none,claimed", "claimed,none"]));
  });
  it("a row that fails to store gives nothing, and changes nothing for the other", async () => {
    const p = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) }); p.d.rows.pop();
    await p.st(p.A);
    p.d.state.saveFails = true;
    expect((await s.claimFor(p.d.svc, p.B, win(), now)).state).toBe("unknown");
    expect(await p.st(p.A)).toBe("claimed");
    expect(await p.buy(p.A)).toBe("unknown");
    p.d.state.saveFails = false;
    expect(await both(p)).toEqual(["claimed", "none"]);
    expect(await p.buy(p.A)).toBe("claimed");
  });
  it("a started checkout decides for good: an account confirmed earlier that turns up later doesn't get it", async () => {
    const p = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) }); p.d.rows.shift();
    expect(await p.buy(p.B)).toBe("claimed");
    expect((await s.claimFor(p.d.svc, p.A, win(), now)).state).toBe("none");
    p.d.add("A", { window: ID });
    expect(await both(p)).toEqual(["none", "claimed"]);
    expect(await p.buy(p.A)).toBe("none");
    expect(await p.buy(p.B)).toBe("claimed");
    expect(p.d.rows.filter((r) => r.name === "visit_offer_started")).toHaveLength(1);
  });
  it("two checkouts side by side, each account having had it when it started: one gets the coupon in every order of steps", async () => {
    let raced = 0;
    for (const pick of orders(24, 150)) {
      // B has it until A, confirmed earlier, is stored: A's own request stores it.
      const p = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) }); p.d.rows.shift();
      const r = await interleave(p.d, [() => s.claimFor(p.d.svc, p.A, win(), now, true), () => s.claimFor(p.d.svc, p.B, null, now, true)], pick);
      expect(r.filter((x) => x.state === "claimed")).toHaveLength(1);
      if (p.d.rows.filter((x) => x.name === "visit_offer_started").length === 2) raced++;
      expect((await both(p)).join()).toBe(r.map((x) => x.state).join());
    }
    // Some of them really did both store a start.
    expect(raced).toBeGreaterThan(5);
  });
  it("a checkout started by one while the other confirms, at any step: the start stands", async () => {
    for (let when = 0; when < 24; when++) {
      const p = pair({}, { email_confirmed_at: at(4) });
      let n = 0;
      const [b] = await interleave(p.d, [() => s.claimFor(p.d.svc, p.B, null, now, true)], () => { if (n++ === when) p.A.email_confirmed_at = at(5); return 0; });
      expect(b.state).toBe("claimed");
      expect(await both(p)).toEqual(["none", "claimed"]);
    }
  });
  it("the holder deleted before a checkout: the other has it; after one: nobody ever again", async () => {
    const before = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) });
    expect(await before.st(before.A)).toBe("claimed"); before.gone("A");
    expect(await before.st(before.B)).toBe("claimed");
    const after = pair({ email_confirmed_at: at(3) }, { email_confirmed_at: at(4) });
    expect(await after.buy(after.A)).toBe("claimed"); after.gone("A");
    expect(await after.st(after.B)).toBe("none");
    expect((await s.claimFor(after.d.svc, { id: "C", created_at: at(4) }, win(), now)).state).toBe("none");
    expect(await after.page()).toBe("used");
    after.gone("B");
    expect(await after.page()).toBe("used");
  });
  describe("a started checkout's row", () => {
    const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
    const ready = () => pair({ id: A, email_confirmed_at: at(3) }, { id: B, email_confirmed_at: at(4) });
    const mark = (p: ReturnType<typeof pair>) => p.d.rows.find((r) => r.name === "visit_offer_started")?.props.mark;
    it("holds a mark and no account id; its account still has the window, and nobody else's mark is the same", async () => {
      const p = ready(), other = pair({ id: A }, { id: B, email_confirmed_at: at(4) });
      expect(await p.buy(p.A)).toBe("claimed");
      expect(await other.buy(other.B)).toBe("claimed");
      const row = p.d.rows.find((r) => r.name === "visit_offer_started")!;
      expect(row.user_id).toBeNull();
      expect(row.props).toEqual({ window: ID, mark: expect.stringMatching(/^[0-9a-f]{64}$/) });
      expect(mark(other)).not.toBe(mark(p));
      expect(await both(p)).toEqual(["claimed", "none"]);
      expect(await p.page()).toEqual({ until: START + 61 * MIN });
    });
    it("is all that is left once the account is deleted, has its id nowhere, and keeps the window closed", async () => {
      const p = ready();
      expect(await p.buy(p.A)).toBe("claimed");
      // No row in the account's name holds its id anywhere else either: those go with the account.
      expect(JSON.stringify(p.d.rows.map((r) => r.props))).not.toContain(A);
      p.gone(A);
      expect(JSON.stringify(p.d.rows)).not.toContain(A);
      expect(await p.st(p.B)).toBe("none");
      expect(await p.buy(p.B)).toBe("none");
      // A session of the deleted account that is still open gets nothing and stores nothing.
      const left = p.d.rows.length;
      expect((await s.claimFor(p.d.svc, p.A, win(), now, true)).state).toBe("none");
      expect(p.d.rows).toHaveLength(left);
      expect(await p.page()).toBe("used");
    });
    it("is made with the server's secret, under a key that isn't the secret itself: with another secret it matches nobody", async () => {
      const p = ready();
      expect(await p.buy(p.A)).toBe("claimed");
      for (const text of [A, `visit-offer-account-mark${A}`, `visit-offer-account-mark:${A}`]) {
        expect(mark(p)).not.toBe(createHmac("sha256", "test-key").update(text).digest("hex"));
        expect(mark(p)).not.toBe(createHash("sha256").update(text).digest("hex"));
      }
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "other-key");
      expect(await both(p)).toEqual(["none", "none"]);
      expect(await p.buy(p.A)).toBe("none");
      expect(await p.page()).toBe("used");
      const again = ready();
      expect(await again.buy(again.A)).toBe("claimed");
      expect(mark(again)).not.toBe(mark(p));
    });
    it("is neither made nor matched in production without the secret: the development key counts for nothing there", async () => {
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
      const dev = ready();
      expect(await dev.buy(dev.A)).toBe("claimed");
      vi.stubEnv("NODE_ENV", "production");
      expect(await dev.st(dev.A)).toBe("unknown");
      const p = ready();
      expect(await p.buy(p.A)).toBe("unknown");
      expect(mark(p)).toBeUndefined();
    });
  });
  it("when any account of the window can't be looked up, nobody is told they have it, and nothing is open", async () => {
    const p = pair({}, { email_confirmed_at: at(4) });
    const real = p.d.svc.auth.admin.getUserById;
    p.d.svc.auth.admin.getUserById = (async (id: string) => (id === "A" ? { data: { user: null }, error: { message: "down", status: 500 } } : real(id))) as never;
    expect(await both(p)).toEqual(["unknown", "unknown"]);
    expect(await p.buy(p.B)).toBe("unknown");
    expect(await p.page()).toBe("unknown");
    p.A.email_confirmed_at = "not a time"; p.d.svc.auth.admin.getUserById = real;
    expect(await p.st(p.B)).toBe("unknown");
  });
  it("more rows than are read promise nothing, but a started checkout still stands", async () => {
    const p = pair({ email_confirmed_at: at(3) });
    for (let i = 0; i < 48; i++) p.d.add("B", { window: ID });
    expect(await both(p)).toEqual(["unknown", "unknown"]);
    expect(await p.page()).toBe("unknown");
    const started = pair({ email_confirmed_at: at(3) });
    expect(await started.buy(started.A)).toBe("claimed");
    for (let i = 0; i < 60; i++) started.d.add("B", { window: ID });
    expect(await both(started)).toEqual(["claimed", "none"]);
  });
  it("takes a limited number of accounts, and a page then no longer calls the window open", async () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ id: `n${i}`, created_at: iso(START + MIN + i * 1000) }));
    const d = fakeDb({ accounts: many });
    for (const a of many.slice(0, 19)) await s.claimFor(d.svc, a, win(), now);
    expect(await s.windowSignedOut(d.svc, win(), now)).toBe("free");
    for (const a of many.slice(19)) await s.claimFor(d.svc, a, win(), now);
    expect(d.rows).toHaveLength(20);
    expect((await s.claimFor(d.svc, many[19], null, now)).state).toBe("claimed");
    expect((await s.claimFor(d.svc, many[20], win(), now)).state).toBe("none");
    expect(await s.windowSignedOut(d.svc, win(), now)).toBe("used");
  });
  it("another visitor's own window is untouched, also for an account that has none in this one", async () => {
    const p = pair({ email_confirmed_at: at(3) });
    expect((await s.claimFor(p.d.svc, p.B, win(START, "b".repeat(32)), now)).state).toBe("claimed");
    expect(await p.st(p.A)).toBe("claimed");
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
    expect(held(d)).toEqual([A]);
    // Another visitor's window doesn't replace the one the account has.
    await s.claimAtSignUp(d.svc, win(START, "b".repeat(32)), A, now);
    expect(d.rows.map((r) => r.props.window)).toEqual([ID]);
  });
  it("is nothing for an account already confirmed or signed in: that one is stored when it is seen signed in", async () => {
    for (const x of [{ email_confirmed_at: inside }, { last_sign_in_at: inside }]) {
      const d = fakeDb({ accounts: [{ id: A, created_at: inside, ...x }] });
      await s.claimAtSignUp(d.svc, win(), A, now);
      expect(held(d)).toEqual([]);
    }
  });
  it("throws nothing when the auth server or the database is down", async () => {
    const d = fakeDb({ accounts: [{ id: A, created_at: inside }] }); d.state.down = true;
    await expect(s.claimAtSignUp(d.svc, win(), A, now)).resolves.toBeUndefined();
    await expect(s.claimAtSignUp({ auth: { admin: { getUserById: async () => { throw new Error("down"); } } } } as never, win(), A, now)).resolves.toBeUndefined();
  });
});

describe("what a signed-out page may say of the window", () => {
  const now = START + 4 * MIN;
  const a = { id: "u1", created_at: iso(START + 2 * MIN) };
  const db = (x: Partial<Account> = {}, more: Parameters<typeof fakeDb>[0] = {}) => { const d = fakeDb({ accounts: [{ ...a, ...x }], ...more }); d.add("u1", { window: ID }); return d; };
  it("free while nobody holds it or no account confirmed; nobody is looked up for a window with no account", async () => {
    const none = fakeDb();
    expect(await s.windowSignedOut(none.svc, win(), now)).toBe("free");
    expect(none.state.lookups).toEqual([]);
    expect(await s.windowSignedOut(db().svc, win(), now)).toBe("free");
  });
  it("the confirmed holder's own end, then used", async () => {
    const d = db({ email_confirmed_at: iso(START + 3 * MIN) });
    expect(await s.windowSignedOut(d.svc, win(), now)).toEqual({ until: START + 62 * MIN });
    expect(await s.windowSignedOut(d.svc, win(), START + 62 * MIN)).toBe("used");
    expect(await s.windowSignedOut(db({ email_confirmed_at: iso(now) }, { finished: ["u1"] }).svc, win(), now)).toBe("used");
  });
  it("looks up fewer times the more accounts there are: about 120 accounts an hour in all", async () => {
    const d = db(); rate.mockClear();
    await s.windowSignedOut(d.svc, win(), now);
    d.add("u2", { window: ID }); d.add("u3", { window: ID });
    await s.windowSignedOut(d.svc, win(), now);
    expect(rate.mock.calls.map((c) => (c as unknown[])[2])).toEqual([120, 24]);
  });
  it("unknown when it can't be read or was asked too often; and long after, nothing is read at all", async () => {
    const d = db({ email_confirmed_at: iso(now) });
    rate.mockResolvedValueOnce("limited");
    expect(await s.windowSignedOut(d.svc, win(), now)).toBe("unknown");
    expect(d.state.lookups).toEqual([]);
    d.state.down = true;
    expect(await s.windowSignedOut(d.svc, win(), now)).toBe("unknown");
    d.state.reads = 0;
    expect(await s.windowSignedOut(d.svc, win(), START + 66 * MIN)).toBe("free");
    expect(d.state.reads).toBe(0);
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
