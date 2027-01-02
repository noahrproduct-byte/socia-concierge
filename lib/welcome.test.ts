import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  billing: { plan: "growth", status: "active", hasSubscription: true } as Record<string, unknown>,
  events: [] as { received_at: string }[],
  eventsError: null as unknown,
  customer: "cus_1" as string | null,
  subs: [] as { created: number }[],
  stripeFails: false,
  stripeCalls: 0,
  reads: 0,
}));

vi.mock("@/lib/billing", () => ({ readBillingInfo: async () => (state.reads++, state.billing) }));
vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    subscriptions: {
      list: async () => {
        state.stripeCalls++;
        if (state.stripeFails) throw new Error("timeout");
        return { data: state.subs };
      },
    },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "like", "order"]) q[k] = () => q;
      q.limit = async () => ({ data: state.eventsError ? null : state.events, error: state.eventsError });
      q.maybeSingle = async () => ({ data: table === "profiles" ? { stripe_customer_id: state.customer } : null });
      return q;
    },
  }),
}));

import { TRIAL_WELCOME_SINCE, WELCOME_SEEN_KEY, WELCOME_SINCE, firstSubscriptionIsNew, paymentConfirmed } from "./welcome";
import { welcomeDue } from "./welcomeLoad";

const db = {} as never;
const user = { id: "u1", user_metadata: {} };
const since = Date.parse(WELCOME_SINCE);
const after = new Date(since + 60_000).toISOString();
const before = new Date(since - 60_000).toISOString();

beforeEach(() => {
  Object.assign(state, {
    billing: { plan: "growth", status: "active", hasSubscription: true },
    events: [{ received_at: after }], eventsError: null, customer: "cus_1", subs: [], stripeFails: false, stripeCalls: 0, reads: 0,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a confirmed payment", () => {
  it("is a paid plan on an active or trialing subscription, and nothing less", () => {
    expect(paymentConfirmed({ plan: "starter", status: "active", hasSubscription: true })).toBe(true);
    expect(paymentConfirmed({ plan: "growth", status: "trialing", hasSubscription: true }), "a free trial started").toBe(true);
    expect(paymentConfirmed({ plan: "free", status: "trialing", hasSubscription: true })).toBe(false);
    for (const status of ["past_due", "incomplete", "incomplete_expired", "unpaid", "canceled", "paused", null])
      expect(paymentConfirmed({ plan: "growth", status, hasSubscription: true }), String(status)).toBe(false);
    expect(paymentConfirmed({ plan: "free", status: "active", hasSubscription: true })).toBe(false);
    expect(paymentConfirmed({ plan: "scale", status: null, hasSubscription: false }), "a plan given by hand").toBe(false);
  });
  it("needs a known date on or after the release", () => {
    expect(firstSubscriptionIsNew(WELCOME_SINCE)).toBe(true);
    expect(firstSubscriptionIsNew(before)).toBe(false);
    for (const v of [null, undefined, "", "soon"]) expect(firstSubscriptionIsNew(v)).toBe(false);
  });
});

describe("when the welcome film is due", () => {
  it("plays for a first subscription the webhook has logged", async () => {
    expect(await welcomeDue(db, user)).toBe(true);
    expect(state.stripeCalls).toBe(0);
  });
  it("plays at the start of a first subscription's free trial, for trials from the trial date on", async () => {
    state.billing = { plan: "growth", status: "trialing", hasSubscription: true };
    const trialFrom = Date.parse(TRIAL_WELCOME_SINCE);
    state.events = [{ received_at: new Date(trialFrom).toISOString() }];
    expect(await welcomeDue(db, { id: "t1", user_metadata: {} })).toBe(true);
    // A trial started before it (after the film shipped) gets no late welcome in the middle of its trial...
    state.events = [{ received_at: new Date(trialFrom - 60_000).toISOString() }];
    expect(await welcomeDue(db, { id: "t2", user_metadata: {} })).toBe(false);
    // ...and still gets it at its first payment, as before.
    state.billing = { plan: "growth", status: "active", hasSubscription: true };
    expect(await welcomeDue(db, { id: "t2", user_metadata: {} })).toBe(true);
  });
  it("dates a trial by US Central midnight on January 2, 2027", () => {
    expect(TRIAL_WELCOME_SINCE).toBe("2027-01-02T06:00:00Z");
    expect(firstSubscriptionIsNew("2027-01-02T05:59:59Z", "trial")).toBe(false);
    expect(firstSubscriptionIsNew("2027-01-02T06:00:00Z", "trial")).toBe(true);
    expect(firstSubscriptionIsNew("2027-01-02T05:59:59Z", "paid")).toBe(true);
  });
  it("plays once either way: not again when the trial turns into a payment", async () => {
    state.billing = { plan: "growth", status: "active", hasSubscription: true };
    expect(await welcomeDue(db, { id: "u1", user_metadata: { [WELCOME_SEEN_KEY]: after } })).toBe(false);
  });
  it("does not play before payment, whatever the address says", async () => {
    state.billing = { plan: "free", status: null, hasSubscription: false };
    expect(await welcomeDue(db, user)).toBe(false);
  });
  it("does not play again once finished or skipped, and then reads nothing", async () => {
    expect(await welcomeDue(db, { id: "u1", user_metadata: { [WELCOME_SEEN_KEY]: after } })).toBe(false);
    expect(state.reads).toBe(0);
  });
  it("does not play for somebody who subscribed before it shipped, or who comes back to SOCIA", async () => {
    const old = { id: "old", user_metadata: {} };
    state.events = [{ received_at: before }];
    expect(await welcomeDue(db, old)).toBe(false);
    expect(state.stripeCalls).toBe(0);
    const reads = state.reads;
    expect(await welcomeDue(db, old), "asked again").toBe(false);
    expect(state.reads, "and not looked up again").toBe(reads);
  });
  it("asks Stripe when the person is back before the webhook is logged", async () => {
    state.events = [];
    state.subs = [{ created: since / 1000 + 60 }];
    expect(await welcomeDue(db, user)).toBe(true);
    state.subs.push({ created: since / 1000 - 9000 });
    expect(await welcomeDue(db, { id: "u2", user_metadata: {} }), "an older subscription in Stripe").toBe(false);
  });
  it("stays off, and never throws, when nothing can be confirmed", async () => {
    state.events = [];
    expect(await welcomeDue(db, user), "no subscription found").toBe(false);
    state.stripeFails = true;
    expect(await welcomeDue(db, user), "Stripe not answering").toBe(false);
    state.customer = null;
    expect(await welcomeDue(db, user), "no customer").toBe(false);
    expect(await welcomeDue(db, null)).toBe(false);
  });
});
