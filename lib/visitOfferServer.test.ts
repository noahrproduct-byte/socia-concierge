import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { claimFor, offerCookieValue, offerOnPlan, offerStart, readOfferCookie, visitCouponReady } from "./visitOfferServer";

const START = Date.parse("2027-01-04T18:00:00.000Z");
const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

type Db = { claims?: unknown[] | "error"; finished?: unknown[] | "error"; saveError?: boolean; subscription?: string | null };
/** A stand-in for the service client: answers by table, and keeps what was inserted. */
function db(x: Db) {
  const inserted: Record<string, unknown>[] = [];
  const reads: string[] = [];
  const from = (table: string) => {
    const rows = table === "product_events" ? x.claims ?? [] : x.finished ?? [];
    const q = {
      select: () => { reads.push(table); return q; }, eq: () => q, not: () => q,
      limit: async () => (rows === "error" ? { data: null, error: { message: "down" } } : { data: rows, error: null }),
      maybeSingle: async () => ({ data: { stripe_subscription_id: x.subscription ?? null }, error: null }),
      insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: x.saveError ? { message: "no" } : null }; },
    };
    return q;
  };
  return { svc: { from } as unknown as Parameters<typeof claimFor>[0], inserted, reads };
}

beforeEach(() => { vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key"); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the signed cookie", () => {
  it("reads back the start it was made with", () => {
    const v = offerCookieValue(START)!;
    expect(v).toMatch(/^v1\.\d{13}\.[0-9a-f]{64}$/);
    expect(readOfferCookie(v)).toBe(START);
    expect(offerStart(new Request("https://sociaos.com/", { headers: { cookie: `a=b; socia_offer=${v}; c=d` } }))).toBe(START);
    expect(offerStart(new Request("https://sociaos.com/"))).toBeNull();
  });
  it("is refused when the start or the signature was changed, or another key signed it", () => {
    const v = offerCookieValue(START)!;
    const mac = v.split(".")[2];
    for (const bad of [`v1.${START + MIN}.${mac}`, `v1.${START}.${mac.replace(/.$/, (c) => (c === "0" ? "1" : "0"))}`, `v1.${START}.`, `v2.${START}.${mac}`, `${v}x`, "", null]) expect(readOfferCookie(bad)).toBeNull();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "other-key");
    expect(readOfferCookie(v)).toBeNull();
  });
  it("isn't made in production without a key", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", ""); vi.stubEnv("NODE_ENV", "production");
    expect(offerCookieValue(START)).toBeNull();
  });
});

describe("the coupon's readiness", () => {
  const right = { valid: true, percent_off: 50, amount_off: null, duration: "repeating", duration_in_months: 3 };
  const stripe = (answer: () => unknown) => { const retrieve = vi.fn(async () => answer()); return { retrieve, s: { coupons: { retrieve } } as unknown as Stripe }; };
  it("is no without an id, and asks Stripe nothing", async () => {
    vi.stubEnv("VISIT_OFFER_COUPON_ID", "");
    const { s, retrieve } = stripe(() => right);
    expect(await visitCouponReady(s)).toBe(false);
    expect(retrieve).not.toHaveBeenCalled();
  });
  it("is yes for the right coupon, kept for a few minutes, and asked again at checkout", async () => {
    vi.stubEnv("VISIT_OFFER_COUPON_ID", "c_right");
    const { s, retrieve } = stripe(() => right);
    expect(await visitCouponReady(s)).toBe(true);
    expect(await visitCouponReady(s)).toBe(true);
    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(await visitCouponReady(s, true)).toBe(true);
    expect(retrieve).toHaveBeenCalledTimes(2);
  });
  it("is no for any other coupon, or when Stripe can't say", async () => {
    vi.stubEnv("VISIT_OFFER_COUPON_ID", "c_wrong");
    for (const x of [{ percent_off: 25 }, { duration: "forever", duration_in_months: null }, { duration_in_months: 12 }, { valid: false }, { applies_to: { products: ["prod_x"] } }]) {
      expect(await visitCouponReady(stripe(() => ({ ...right, ...x })).s, true)).toBe(false);
    }
    expect(await visitCouponReady(stripe(() => { throw new Error("No such coupon"); }).s, true)).toBe(false);
  });
});

describe("the account's claim", () => {
  const user = { id: "u1", created_at: iso(START + 2 * MIN) };
  const until = START + 62 * MIN;
  const now = START + 10 * MIN;
  it("is stored once, for an account created in the window, with its cookie", async () => {
    const d = db({});
    expect(await claimFor(d.svc, user, START, now)).toEqual({ state: "claimed", until });
    expect(d.inserted).toEqual([{ user_id: "u1", name: "visit_offer_claimed", props: { started_at: iso(START), until: iso(until) } }]);
  });
  it("is read back on another device, without the cookie", async () => {
    const d = db({ claims: [{ id: 1 }] });
    expect(await claimFor(d.svc, user, null, now)).toEqual({ state: "claimed", until });
    expect(d.inserted).toEqual([]);
  });
  it("is nothing for an account created outside the window, or with no cookie or stored claim", async () => {
    const d = db({});
    expect(await claimFor(d.svc, { id: "u1", created_at: iso(START + 7 * MIN) }, START, now)).toEqual({ state: "none" });
    expect(await claimFor(d.svc, user, null, now)).toEqual({ state: "none" });
    expect(d.inserted).toEqual([]);
  });
  it("ends an hour after the account was created, whatever is stored, and reads nothing after that", async () => {
    const d = db({ claims: [{ id: 1 }] });
    expect((await claimFor(d.svc, user, null, until - 1)).state).toBe("claimed");
    d.reads.length = 0;
    expect(await claimFor(d.svc, user, null, until)).toEqual({ state: "none" });
    expect(await claimFor(d.svc, user, START, until)).toEqual({ state: "expired" });
    expect(d.reads).toEqual([]);
  });
  it("ends when sign-up is finished; when that can't be read, the hour decides", async () => {
    expect(await claimFor(db({ claims: [{ id: 1 }], finished: [{ id: "s" }] }).svc, user, START, now)).toEqual({ state: "expired" });
    expect((await claimFor(db({ claims: [{ id: 1 }], finished: "error" }).svc, user, START, now)).state).toBe("claimed");
  });
  it("is unknown when it can't be read, unless the cookie proves it", async () => {
    expect(await claimFor(db({ claims: "error" }).svc, user, null, now)).toEqual({ state: "unknown" });
    expect((await claimFor(db({ claims: "error" }).svc, user, START, now)).state).toBe("claimed");
    expect((await claimFor(db({ saveError: true }).svc, user, START, now)).state).toBe("claimed");
  });
});

describe("the offer on a paying plan, for Settings", () => {
  const end = (START + 90 * 24 * 60 * MIN) / 1000;
  const stripe = (sub: unknown) => ({ subscriptions: { retrieve: async () => { if (!sub) throw new Error("down"); return sub; } } }) as unknown as Stripe;
  const held = { claims: [{ id: 1 }], subscription: "sub_1" };
  it("says when the half price ends, and nothing once it has", async () => {
    const s = stripe({ metadata: { visit_offer: "50pct-3mo" }, discounts: [{ end }] });
    expect(await offerOnPlan(s, db(held).svc, "u1", START)).toEqual({ endsAt: iso(end * 1000) });
    expect(await offerOnPlan(s, db(held).svc, "u1", end * 1000)).toBeNull();
  });
  it("asks Stripe only for someone who held a claim, and says unknown rather than guess", async () => {
    expect(await offerOnPlan(stripe(null), db({ subscription: "sub_1" }).svc, "u1", START)).toBeNull();
    expect(await offerOnPlan(stripe(null), db(held).svc, "u1", START)).toBe("unknown");
    expect(await offerOnPlan(stripe({ metadata: {}, discounts: [{ end }] }), db(held).svc, "u1", START)).toBeNull();
  });
});
