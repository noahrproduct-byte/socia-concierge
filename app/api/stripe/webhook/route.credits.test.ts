// From Stripe's webhook to the credits an account gets: the real webhook route, entitlements and grant, with Stripe
// and the database as stand-ins (Noah, 2026-12-31: nobody paying half price gets the larger standard allowance).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTables } from "@/lib/tables.fake";

let db = fakeTables({});
let sub: Record<string, unknown> = {};
let events = 0;
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db.svc }));
vi.mock("@/lib/planDowngrade", () => ({ fitToPlan: async () => ({}) }));
vi.mock("@/lib/stripe", async (orig) => ({ ...(await orig<typeof import("@/lib/stripe")>()), getStripe: () => ({
  webhooks: { constructEvent: () => ({ id: `evt_${++events}`, type: events === 1 ? "customer.subscription.created" : "customer.subscription.updated", data: { object: sub } }) },
  subscriptions: { retrieve: async () => sub },
}) }));
const { POST } = await import("./route");
const { getEntitlements } = await import("@/lib/entitlements");
const { creditBalance } = await import("@/lib/credits/ledger");

const sec = (s: string) => Date.parse(s) / 1000;
const subscription = (plan: string, cents: number, start: string, period: [string, string], x: Record<string, unknown> = {}) => ({
  id: "sub_1", status: "active", customer: "cus_1", start_date: sec(start), cancel_at: null, cancel_at_period_end: false, trial_end: null,
  items: { data: [{ price: { id: `price_${plan}`, product: `prod_${plan}`, unit_amount: cents, recurring: { interval: "month" } }, current_period_start: sec(period[0]), current_period_end: sec(period[1]) }] }, ...x,
  metadata: { user_id: "u1", plan, ...((x.metadata as Record<string, string>) ?? {}) },
});
const offer = (cents: string) => ({ metadata: { visit_offer: "50pct-3mo", visit_offer_cents: cents } });
/** Stripe says so at `now`; then the account's credits are read, as any AI action does. */
async function hears(s: Record<string, unknown>, now: string) {
  sub = s; vi.setSystemTime(new Date(now));
  expect((await POST(new Request("https://sociaos.com/api/stripe/webhook", { method: "POST", body: "{}" }))).status).toBe(200);
  return creditBalance("u1", await getEntitlements(db.svc, "u1"));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); events = 0;
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
  for (const p of ["starter", "growth", "pro", "scale"]) vi.stubEnv(`STRIPE_PRICE_${p.toUpperCase()}`, `prod_${p}`);
  db = fakeTables({ profiles: [{ user_id: "u1", plan: "free" }] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("credits after Stripe's webhook", () => {
  it("Pro with the offer: 4,800 while it pays half, 7,200 from the first full payment", async () => {
    const s = (a: string, b: string) => subscription("pro", 9999, "2027-01-25T18:00:00Z", [a, b], offer("5000"));
    expect(await hears(s("2027-01-25T18:00:00Z", "2027-02-25T18:00:00Z"), "2027-01-25T18:01:00Z")).toBe(4800);
    expect(db.tables.profiles[0]).toMatchObject({ plan: "pro", subscription_price_cents: 5000 });
    // Its third payment, in a new month's books. The fake keeps no expiry, so the month's own grant is what is checked.
    await hears(s("2027-03-25T18:00:00Z", "2027-04-25T18:00:00Z"), "2027-04-02T09:00:00Z");
    await hears(s("2027-04-25T18:00:00Z", "2027-05-25T18:00:00Z"), "2027-04-25T18:01:00Z");
    const april = db.tables.credit_ledger.filter((r) => r.month === "2027-04-01").map((r) => r.amount);
    expect(april).toEqual([4800, 2400]);
  });
  it("Pro at the standard price: 7,200. At a launch price: 4,800, kept", async () => {
    const period: [string, string] = ["2027-02-05T18:00:00Z", "2027-03-05T18:00:00Z"];
    expect(await hears(subscription("pro", 9999, period[0], period), "2027-02-05T18:01:00Z")).toBe(7200);
    db = fakeTables({ profiles: [{ user_id: "u1", plan: "free" }] });
    expect(await hears(subscription("pro", 4999, "2027-01-05T18:00:00Z", period), "2027-02-05T18:01:00Z")).toBe(4800);
  });
  it("Growth's trial after using 180 of Free's 300: 450 to try it, then the month's full 3,300 with the first payment", async () => {
    db = fakeTables({ profiles: [{ user_id: "u1", plan: "free" }], credit_ledger: [
      { user_id: "u1", kind: "grant", amount: 300, month: "2027-02-01", created_at: "2027-02-05T17:00:00Z" },
      { user_id: "u1", kind: "spend", amount: -180, created_at: "2027-02-05T17:30:00Z" },
    ] });
    const start = "2027-02-05T18:00:00Z", end = "2027-02-08T18:00:00Z";
    expect(await hears(subscription("growth", 6999, start, [start, end], { status: "trialing", trial_end: sec(end), ...offer("3500") }), "2027-02-05T18:01:00Z")).toBe(450);
    await hears(subscription("growth", 6999, start, [end, "2027-03-08T18:00:00Z"], { trial_end: sec(end), ...offer("3500") }), "2027-02-08T18:01:00Z");
    expect(db.tables.credit_ledger.filter((r) => r.kind === "grant").reduce((n, r) => n + Number(r.amount), 0)).toBe(3300);
  });
});
