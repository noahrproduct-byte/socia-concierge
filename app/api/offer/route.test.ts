// The first-visit offer's clock (lib/visitOffer.ts): started once per visitor by the server, never
// restarted, off while the launch offer runs, shown to nobody while checkout couldn't give it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Claim } from "@/lib/visitOffer";
import { LAUNCH_ENDS_AT } from "@/lib/launch";

type User = { id: string; created_at: string } | null;
let user: User = null;
let authError: { name: string } | null = null;
let ready = true;
const PRICES = { starter: 2000 };
let claim: Claim = { state: "none" };
let held: "free" | "used" | "unknown" | { until: number } = "free";
let history = { hasSubscription: false, trialEnd: null as string | null };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user }, error: authError }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/billing", () => ({ readBillingInfo: async () => history }));
vi.mock("@/lib/plans", async (orig) => ({ ...(await orig<typeof import("@/lib/plans")>()), checkoutAvailable: () => true }));
vi.mock("@/lib/visitOfferServer", async (orig) => ({ ...(await orig<typeof import("@/lib/visitOfferServer")>()), visitOfferPrices: async () => (ready ? PRICES : null), claimFor: async () => claim, windowSignedOut: async () => held }));

const { POST } = await import("./route");
const NOW = Date.parse("2027-01-25T18:00:00.000Z");
const MIN = 60_000;
const call = async (cookie?: string, headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) => {
  const res = await POST(new Request("https://sociaos.com/api/offer", { method: "POST", headers: { ...headers, ...(cookie ? { cookie } : {}) } }));
  const set = res.headers.get("set-cookie");
  return { body: await res.json(), set, cookie: set?.split(";")[0], cache: res.headers.get("cache-control") };
};

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW);
  user = null; authError = null; ready = true; claim = { state: "none" }; held = "free"; history = { hasSubscription: false, trialEnd: null };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("a visitor", () => {
  it("gets five minutes on the first call, in a cookie the browser can't read", async () => {
    const r = await call();
    expect(r.body).toEqual({ status: "open", now: NOW, endsAt: NOW + 5 * MIN, prices: PRICES });
    expect(r.set).toMatch(/^socia_offer=v1\./);
    expect(r.set).toMatch(/HttpOnly/i);
    expect(r.set).toMatch(/SameSite=lax/i);
    expect(r.set).toMatch(/Max-Age=34560000/);
    expect(r.cache).toBe("no-store");
  });
  it("never gets them again: a refresh keeps the clock, and after it runs out it is over for good", async () => {
    const first = await call();
    vi.setSystemTime(NOW + 3 * MIN);
    const again = await call(first.cookie);
    expect(again.body).toEqual({ status: "open", now: NOW + 3 * MIN, endsAt: NOW + 5 * MIN, prices: PRICES });
    expect(again.cookie).toBe(first.cookie);
    for (const later of [5 * MIN, 60 * MIN, 300 * 24 * 60 * MIN]) {
      vi.setSystemTime(NOW + later);
      const r = await call(first.cookie);
      expect(r.body).toEqual({ status: "over" });
      expect(r.cookie).toBe(first.cookie);
    }
  });
  it("can't get a new clock from another site's request, which arrives without the cookie", async () => {
    const first = await call();
    vi.setSystemTime(NOW + 60 * MIN);
    for (const headers of [{ "sec-fetch-site": "cross-site", origin: "https://elsewhere.example" }, { "sec-fetch-site": "same-site" }, { origin: "https://elsewhere.example" }, {}] as Record<string, string>[]) {
      expect(await call(undefined, headers)).toMatchObject({ body: { status: "off" }, set: null });
    }
    expect((await call(first.cookie)).body).toEqual({ status: "over" });
    // A browser without Sec-Fetch-Site still says where the page is from.
    expect((await call(undefined, { origin: "https://sociaos.com" })).body.status).toBe("open");
  });
  it("can't get one from a second cookie of the same name either: the earliest valid start counts, and is kept", async () => {
    const first = (await call()).cookie!;
    vi.setSystemTime(NOW + 60 * MIN);
    const later = (await call()).cookie!;
    for (const c of [`${later}; ${first}`, `${first}; ${later}`]) {
      const r = await call(c);
      expect(r.body).toEqual({ status: "over" });
      expect(r.cookie).toBe(first);
    }
  });
  it("has nothing while the launch offer runs: no clock, no cookie, signed in or not", async () => {
    vi.setSystemTime(LAUNCH_ENDS_AT - 1);
    expect(await call()).toMatchObject({ body: { status: "launch", endsIn: 1 }, set: null });
    user = { id: "u1", created_at: new Date(NOW).toISOString() }; claim = { state: "claimed", until: NOW + 60 * MIN };
    expect(await call()).toMatchObject({ body: { status: "launch", endsIn: 1 }, set: null });
    user = null;
    vi.setSystemTime(LAUNCH_ENDS_AT);
    expect((await call()).body).toMatchObject({ status: "open", endsAt: LAUNCH_ENDS_AT + 5 * MIN });
  });
  it("gets a cookie only this site can set, in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { set } = await call();
    expect(set).toMatch(/^__Host-socia_offer=v1\./);
    expect(set).toMatch(/Path=\//);
    expect(set).toMatch(/Secure/i);
    expect(set).not.toMatch(/Domain/i);
  });
  it("is shown nothing, and no clock starts, while the coupon isn't ready or sign-in can't be checked", async () => {
    ready = false;
    expect(await call()).toMatchObject({ body: { status: "off" }, set: null });
    ready = true; authError = { name: "AuthRetryableFetchError" };
    expect(await call()).toMatchObject({ body: { status: "off" }, set: null });
  });
});

describe("a visitor whose window has an account in it", () => {
  it("hears that a confirmed account has it, over once it is used up, and off when that can't be told: never open", async () => {
    const first = await call();
    for (const [is, says] of [[{ until: NOW + 60 * MIN }, { status: "taken", now: NOW, until: NOW + 60 * MIN }], ["used", { status: "over" }], ["unknown", { status: "off" }]] as const) {
      held = is;
      const r = await call(first.cookie);
      expect(r.body).toEqual(says);
      // The same window is kept: this browser gets no new one.
      expect(r.cookie).toBe(first.cookie);
    }
    held = { until: NOW + 60 * MIN }; ready = false;
    expect((await call(first.cookie)).body).toEqual({ status: "off" });
  });
});

describe("someone signed in", () => {
  beforeEach(() => { user = { id: "u1", created_at: new Date(NOW).toISOString() }; });
  it("with a live claim hears when it ends", async () => {
    claim = { state: "claimed", until: NOW + 60 * MIN };
    expect((await call()).body).toEqual({ status: "claimed", now: NOW, until: NOW + 60 * MIN, prices: PRICES });
  });
  it("with none gets no offer and no clock", async () => {
    expect(await call()).toMatchObject({ body: { status: "off" }, set: null });
    claim = { state: "unknown" };
    expect((await call()).body).toEqual({ status: "off" });
    claim = { state: "expired" };
    expect((await call()).body).toEqual({ status: "expired" });
  });
  it("is shown nothing once they have had a subscription, or while the coupon isn't ready", async () => {
    claim = { state: "claimed", until: NOW + 60 * MIN };
    ready = false;
    expect((await call()).body).toEqual({ status: "off" });
    ready = true; history = { hasSubscription: true, trialEnd: null };
    expect((await call()).body).toEqual({ status: "off" });
  });
});
