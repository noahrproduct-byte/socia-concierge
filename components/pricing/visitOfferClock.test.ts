// The clock behind the first-visit offer on a page, itself: expiry on screen, a tab that slept, an answer that went
// stale, and what the page shows after checkout said the price is another one. The server is a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAUNCH_ENDS_AT } from "@/lib/launch";
import type { LiveOffer, OfferView } from "@/lib/visitOffer";

const NOW = Date.parse("2027-01-25T18:00:00.000Z");
const MIN = 60_000;
const PRICES = { starter: 2000, growth: 3500, pro: 5000, scale: 8000 };
let answer: OfferView | "down" = { status: "off" };
let checkout: { status: number; body: unknown } = { status: 200, body: {} };
const sent: { url: string; body: unknown }[] = [];
const offerCalls = () => sent.filter((s) => s.url === "/api/offer").length;
/** The browser's steady clock, which can stop while a laptop sleeps. */
let steady = 0;
let visible: (() => void) | null = null;

let clock: typeof import("./visitOfferClock");
let startCheckout: typeof import("./startCheckout").startCheckout;
let leave = () => {};
const flush = () => vi.advanceTimersByTimeAsync(0);
/** Time passes with the page in view. */
const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 1000) { steady += Math.min(1000, left); await vi.advanceTimersByTimeAsync(Math.min(1000, left)); } };

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(NOW);
  steady = 10_000; sent.length = 0; answer = { status: "off" }; visible = null;
  vi.spyOn(performance, "now").mockImplementation(() => steady);
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener: (_: string, f: () => void) => { visible = f; }, removeEventListener: () => { visible = null; } });
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
    sent.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    if (url === "/api/billing/checkout") return new Response(JSON.stringify(checkout.body), { status: checkout.status });
    if (answer === "down") throw new Error("offline");
    return new Response(JSON.stringify(answer));
  });
  clock = await import("./visitOfferClock");
  ({ startCheckout } = await import("./startCheckout"));
  leave = clock.offerClock.subscribe(() => {});
});
afterEach(() => { leave(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const open = (ms = 5 * MIN): LiveOffer => ({ status: "open", now: Date.now(), endsAt: Date.now() + ms, prices: PRICES });

describe("the clock on the page", () => {
  it("counts down from the server's times and takes the offer off the screen the moment it ends, then asks again", async () => {
    answer = open();
    await clock.offerClock.ask();
    expect(clock.offerClock.seconds()).toBe(300);
    await pass(28_000);
    expect(clock.offerClock.seconds()).toBe(272);
    answer = { status: "over" };
    await pass(4 * MIN + 31_000);
    expect(clock.offerClock.offer()).not.toBeNull();
    await pass(1000);
    expect(clock.offerClock.offer()).toBeNull();
    await flush();
    expect(offerCalls()).toBe(2);
    await pass(MIN);
    expect(clock.offerClock.offer()).toBeNull();
    expect(offerCalls()).toBe(2);
  });
  it("after a sleep, has nothing left to show, though no timer ran and the steady clock stood still", async () => {
    answer = open();
    await clock.offerClock.ask();
    vi.setSystemTime(NOW + 20 * MIN);
    answer = "down";
    visible!();
    expect(clock.offerClock.offer()).toBeNull();
  });
  it("isn't lengthened by setting the device's clock back", async () => {
    answer = open();
    await clock.offerClock.ask();
    vi.setSystemTime(NOW - 60 * MIN);
    answer = { status: "over" };
    await pass(5 * MIN);
    expect(clock.offerClock.offer()).toBeNull();
  });
  it("asks again when the page comes back into view: another tab may have used the offer", async () => {
    answer = { status: "claimed", now: NOW, until: NOW + 60 * MIN, prices: PRICES };
    await clock.offerClock.ask();
    expect(clock.offerClock.offer()?.status).toBe("claimed");
    answer = { status: "expired" };
    visible!(); await flush();
    expect(offerCalls()).toBe(2);
    expect(clock.offerClock.offer()).toBeNull();
  });
  it("shows nothing when the server can't be asked, and one question serves the whole page", async () => {
    answer = "down";
    await Promise.all([clock.offerClock.ask(), clock.offerClock.ask()]);
    await clock.offerClock.ask();
    expect(offerCalls()).toBe(1);
    expect(clock.offerClock.offer()).toBeNull();
  });
  it("asks nothing while the launch offer runs", async () => {
    vi.setSystemTime(LAUNCH_ENDS_AT - 1);
    await clock.offerClock.ask(true); visible!(); await flush();
    expect(sent).toEqual([]);
    vi.setSystemTime(LAUNCH_ENDS_AT);
    await clock.offerClock.ask();
    expect(offerCalls()).toBe(1);
  });
});

describe("when checkout would charge another amount", () => {
  const shown = (plan: "starter" | "pro", listed: number) => clock.priceShown(plan, { now: Date.now(), offer: clock.offerClock.offer(), corrected: clock.offerClock.corrected(), listed });
  it("sends what the card shows, and then shows the amount checkout answered with", async () => {
    answer = { status: "claimed", now: NOW, until: NOW + 60 * MIN, prices: PRICES };
    await clock.offerClock.ask();
    expect(shown("starter", 3999)).toEqual({ cents: 2000, kind: "offer", replaces: true });
    // The page's server still says claimed; checkout, which asked Stripe, says no.
    checkout = { status: 409, body: { code: "price_changed", cents: 3999, error: "Starter is $39.99 a month." } };
    await expect(startCheckout({ plan: "starter", interval: "month", shownCents: shown("starter", 3999).cents })).rejects.toThrow("Starter is $39.99 a month.");
    expect(sent.find((s) => s.url === "/api/billing/checkout")?.body).toEqual({ plan: "starter", interval: "month", shownCents: 2000 });
    expect(clock.offerClock.offer()).toBeNull();
    expect(shown("starter", 3999)).toEqual({ cents: 3999, kind: "plain", replaces: false });
    // Asked again, the same offer stays off the page, on every plan.
    visible!(); await flush();
    expect(clock.offerClock.offer()).toBeNull();
    expect(shown("pro", 9999).cents).toBe(9999);
    checkout = { status: 200, body: { url: "https://checkout.stripe.com/x" } };
    expect(await startCheckout({ plan: "starter", interval: "month", shownCents: shown("starter", 3999).cents })).toBe("https://checkout.stripe.com/x");
  });
  it("shows the offer when it was the page that didn't know of it", async () => {
    await clock.offerClock.ask();
    expect(shown("starter", 3999).cents).toBe(3999);
    answer = { status: "claimed", now: NOW, until: NOW + 60 * MIN, prices: PRICES };
    checkout = { status: 409, body: { code: "price_changed", cents: 2000, error: "x" } };
    await expect(startCheckout({ plan: "starter", interval: "month", shownCents: 3999 })).rejects.toThrow();
    expect(shown("starter", 3999)).toEqual({ cents: 2000, kind: "offer", replaces: true });
  });
  it("corrects a page whose device has the wrong date: the server's launch price, with nothing crossed out", async () => {
    checkout = { status: 409, body: { code: "price_changed", cents: 1999, error: "x" } };
    await expect(startCheckout({ plan: "starter", interval: "month", shownCents: 3999 })).rejects.toThrow();
    expect(shown("starter", 1999)).toEqual({ cents: 1999, kind: "plain", replaces: false });
  });
});

describe("what a card shows", () => {
  const at = (now: number, listed: number, offer: LiveOffer | null = null) => clock.priceShown("pro", { now, offer, corrected: {}, listed });
  it("is the launch price until the offer ends, then the standard price in its place, without a reload", () => {
    expect(at(LAUNCH_ENDS_AT - 1, 4999)).toEqual({ cents: 4999, kind: "launch", replaces: false });
    expect(at(LAUNCH_ENDS_AT, 4999)).toEqual({ cents: 9999, kind: "plain", replaces: true });
    expect(at(LAUNCH_ENDS_AT, 9999)).toEqual({ cents: 9999, kind: "plain", replaces: false });
  });
  it("is Stripe's amount with the first-visit offer", () => {
    expect(at(NOW, 9999, open())).toEqual({ cents: 5000, kind: "offer", replaces: true });
  });
});
