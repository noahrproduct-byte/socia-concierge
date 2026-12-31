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
  clock.offerClock.rendered(0);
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
});

describe("which offer runs is the server's word, not the device's date", () => {
  const MONTH = 30 * 24 * 60 * MIN;
  const card = () => clock.priceShown("starter", { launch: !clock.offerClock.launchOver(), offer: clock.offerClock.offer(), corrected: clock.offerClock.corrected(), listed: 0 }).cents;
  /** A page the server rendered with this long left, on a device whose date says `device`. */
  const openPage = async (left: number, device: number) => {
    leave(); vi.resetModules(); vi.setSystemTime(device);
    clock = await import("./visitOfferClock");
    leave = clock.offerClock.subscribe(() => {});
    clock.offerClock.rendered(left);
    await flush();
  };
  it("the right date, while the launch offer runs: its price, and the server isn't asked, also when the page comes back", async () => {
    await openPage(60 * MIN, LAUNCH_ENDS_AT - 60 * MIN);
    visible!(); await pass(30 * MIN); visible!(); await flush();
    expect(sent).toEqual([]);
    expect(card()).toBe(1999);
  });
  it("a month ahead, while the launch offer runs: the page asks, and keeps the launch price", async () => {
    answer = { status: "launch", endsIn: MONTH };
    await openPage(MONTH, LAUNCH_ENDS_AT + 5 * MIN);
    expect(offerCalls()).toBe(1);
    expect(card()).toBe(1999);
    expect(clock.launchOffered()).toBe(true);
    await pass(10 * MIN);
    expect(offerCalls()).toBe(1);
  });
  it("a month ahead, and the server doesn't answer: still the launch price", async () => {
    answer = "down";
    await openPage(MONTH, LAUNCH_ENDS_AT + 5 * MIN);
    expect(offerCalls()).toBe(1);
    expect(card()).toBe(1999);
  });
  it("a month behind, after it ended: the standard price from the first moment", async () => {
    await openPage(0, LAUNCH_ENDS_AT - MONTH);
    expect(card()).toBe(3999);
    expect(clock.launchOffered()).toBe(false);
    visible!(); await flush();
    expect(card()).toBe(3999);
  });
  it("a month behind, with the page open as it ends: the standard price without a reload", async () => {
    await openPage(10 * MIN, LAUNCH_ENDS_AT - MONTH);
    answer = open();
    await pass(9 * MIN);
    expect([sent.length, card()]).toEqual([0, 1999]);
    await pass(2 * MIN);
    expect(offerCalls()).toBeGreaterThan(0);
    // The first-visit offer starts then; without it, the standard price.
    expect(card()).toBe(2000);
    expect(clock.priceShown("starter", { launch: !clock.offerClock.launchOver(), offer: null, corrected: {}, listed: 0 }).cents).toBe(3999);
  });
  it("a few seconds ahead as it ends: waits for the server's own end, then changes", async () => {
    await openPage(10_000, LAUNCH_ENDS_AT - 1000);
    answer = { status: "launch", endsIn: 5000 };
    await pass(11_000);
    expect(card()).toBe(1999);
    answer = { status: "off" };
    await pass(6000);
    expect(card()).toBe(3999);
  });
  it("back in view after the end, though no timer ran: asks, and changes only on an answer", async () => {
    await openPage(60 * MIN, LAUNCH_ENDS_AT - 60 * MIN);
    vi.setSystemTime(LAUNCH_ENDS_AT + 60 * MIN);
    answer = "down"; visible!(); await flush();
    expect([offerCalls(), card()]).toEqual([1, 1999]);
    answer = { status: "off" }; visible!(); await flush();
    expect(card()).toBe(3999);
  });
});

describe("starting a checkout that fails", () => {
  it("says the same plain sentence, never the browser's or a server's own error", async () => {
    const { checkoutProblemText, CHECKOUT_FAILED } = await import("./startCheckout");
    const go = () => startCheckout({ plan: "starter", interval: "month", shownCents: 3999 }).catch(checkoutProblemText);
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    expect(await go()).toBe("Checkout couldn't be started. Nothing was charged. Try again.");
    for (const r of [() => new Response("<html>502</html>", { status: 502 }), () => new Response(JSON.stringify({ error: { code: "500", message: "FUNCTION_INVOCATION_FAILED" } }), { status: 500 }), () => new Response("{}")]) {
      vi.stubGlobal("fetch", async () => r());
      expect(await go()).toBe(CHECKOUT_FAILED);
    }
    expect(checkoutProblemText(new TypeError("Load failed"))).toBe(CHECKOUT_FAILED);
    // The checkout route's own sentence is shown as it is.
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "The Starter price is being updated. Nothing was charged; try again soon." }), { status: 503 }));
    expect(await go()).toContain("is being updated");
  });
});

describe("an account made in this browser has the offer", () => {
  it("is said with no offer to show and no price changed, until that offer ends, then the server is asked again", async () => {
    answer = { status: "taken", now: NOW, until: NOW + 10 * MIN };
    await clock.offerClock.ask();
    expect([clock.offerClock.taken(), clock.offerClock.offer()]).toEqual([true, null]);
    expect(clock.priceShown("pro", { launch: false, offer: clock.offerClock.offer(), corrected: {}, listed: 9999 })).toEqual({ cents: 9999, kind: "plain", replaces: false });
    answer = { status: "over" };
    await pass(10 * MIN);
    expect(clock.offerClock.taken()).toBe(false);
    expect(offerCalls()).toBe(2);
  });
  it("takes an open offer and its clock off the page as soon as the server says so", async () => {
    answer = open();
    await clock.offerClock.ask();
    answer = { status: "taken", now: NOW, until: NOW + 60 * MIN };
    visible!(); await flush();
    expect([clock.offerClock.taken(), clock.offerClock.offer()]).toEqual([true, null]);
  });
});

describe("telling the server of an account made here", () => {
  /** /signup as the server drew it with this long left (app/signup/layout.tsx), on a device whose date says `device`. */
  const signUpPage = async (left: number, device: number) => {
    leave(); vi.resetModules(); vi.setSystemTime(device); sent.length = 0;
    clock = await import("./visitOfferClock");
    leave = clock.offerClock.subscribe(() => {});
    clock.offerClock.rendered(left);
    await flush();
    (await import("./claimAtSignUp")).claimOfferAtSignUp("acc");
    return sent.map((x) => x.url);
  };
  it("follows the server's period on /signup: a slow device date can't stop it, and a fast one doesn't start it early", async () => {
    const DAY = 24 * 60 * MIN;
    expect(await signUpPage(0, LAUNCH_ENDS_AT - 20 * DAY)).toEqual(["/api/offer/signup"]);
    expect(await signUpPage(0, LAUNCH_ENDS_AT + DAY)).toEqual(["/api/offer/signup"]);
    // A right clock in the launch period: nothing is sent at all.
    expect(await signUpPage(DAY, LAUNCH_ENDS_AT - DAY)).toEqual([]);
    answer = { status: "launch", endsIn: DAY };
    expect(await signUpPage(DAY, LAUNCH_ENDS_AT + 20 * DAY)).toEqual(["/api/offer"]);
  });
  it("sends its id, unless the launch offer runs", async () => {
    const { claimOfferAtSignUp } = await import("./claimAtSignUp");
    claimOfferAtSignUp("acc");
    expect(sent).toEqual([{ url: "/api/offer/signup", body: { account: "acc" } }]);
    vi.resetModules(); sent.length = 0; vi.setSystemTime(LAUNCH_ENDS_AT - 1);
    (await import("./claimAtSignUp")).claimOfferAtSignUp("acc");
    expect(sent).toEqual([]);
  });
});

describe("when checkout would charge another amount", () => {
  const shown = (plan: "starter" | "pro", listed: number) => clock.priceShown(plan, { launch: false, offer: clock.offerClock.offer(), corrected: clock.offerClock.corrected(), listed });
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
  it("knows the half price as the offer's when only checkout could say so", async () => {
    checkout = { status: 409, body: { code: "price_changed", cents: 2000, half: true, error: "x" } };
    await expect(startCheckout({ plan: "starter", interval: "month", shownCents: 3999 })).rejects.toThrow();
    expect(clock.offerClock.offer()).toBeNull();
    expect(shown("starter", 3999)).toEqual({ cents: 2000, kind: "offer", replaces: true });
  });
  it("shows another amount checkout answers with, with nothing crossed out", async () => {
    checkout = { status: 409, body: { code: "price_changed", cents: 1999, error: "x" } };
    await expect(startCheckout({ plan: "starter", interval: "month", shownCents: 3999 })).rejects.toThrow();
    expect(shown("starter", 1999)).toEqual({ cents: 1999, kind: "plain", replaces: false });
  });
});

describe("what a card shows", () => {
  const card = (launch: boolean, listed: number, offer: LiveOffer | null = null) => clock.priceShown("pro", { launch, offer, corrected: {}, listed });
  it("is the launch price until the offer ends, then the standard price in its place, without a reload", () => {
    expect(card(true, 4999)).toEqual({ cents: 4999, kind: "launch", replaces: false });
    expect(card(false, 4999)).toEqual({ cents: 9999, kind: "plain", replaces: true });
    expect(card(false, 9999)).toEqual({ cents: 9999, kind: "plain", replaces: false });
  });
  it("is Stripe's amount with the first-visit offer", () => {
    expect(card(false, 9999, open())).toEqual({ cents: 5000, kind: "offer", replaces: true });
  });
});
