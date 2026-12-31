"use client";
// The price a plan card shows, and the one clock behind the first-visit offer
// (components/pricing/Launch.tsx). While the launch offer runs (lib/launch.ts)
// the server isn't asked and nothing here differs from the launch price. From
// its end this asks the server once per page, then counts down from the
// server's own times. How long has passed here is measured, never read off the
// device's clock, so a wrong clock can't lengthen the offer. When the time runs
// out, or the server can't be asked, nothing is shown. The server is asked again
// when the time is up, when the page comes back into view, and when checkout says
// the price is another one.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { LAUNCH_ENDS_AT, launchOn, priceNowCents, type PaidPlanId } from "@/lib/launch";
import { msLeft, type LiveOffer, type OfferView } from "@/lib/visitOffer";

type Corrected = Partial<Record<PaidPlanId, number>>;
const NONE: Corrected = {};

let offer: LiveOffer | null = null;
let seconds = 0;
/** Amounts checkout answered with, in place of what the page showed. */
let corrected: Corrected = {};
/** The end of an offer checkout said this person can't have: the page stops showing it. */
let denied: number | null = null;
/** When the answer was asked for, on both of the browser's clocks. */
let asked = { wall: 0, steady: 0 };
let askedAt = -Infinity;
let asking: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const endOf = (v: LiveOffer) => (v.status === "open" ? v.endsAt : v.until);

/** Time since the answer was asked for. The steady clock can stop while a laptop sleeps and the wall clock can be set back, so the longer one counts. */
const elapsed = () => Math.max(Date.now() - asked.wall, performance.now() - asked.steady);

function tick() {
  if (!offer) return;
  const left = msLeft(offer, elapsed());
  if (left <= 0) { show(null); void ask(true); }
  else if (Math.floor(left / 1000) !== seconds) { seconds = Math.floor(left / 1000); emit(); }
}

function show(next: LiveOffer | null) {
  const left = next && endOf(next) !== denied ? msLeft(next, elapsed()) : 0;
  // Another offer than the last one (signing in changes it): what checkout said about the last one no longer holds.
  if (next && left > 0 && (!offer || endOf(offer) !== endOf(next))) corrected = {};
  offer = left > 0 ? next : null;
  seconds = Math.floor(left / 1000);
  if (offer && !timer) timer = setInterval(tick, 1000);
  if (!offer && timer) { clearInterval(timer); timer = null; }
  emit();
}

async function fetchOffer() {
  askedAt = performance.now();
  const at = { wall: Date.now(), steady: performance.now() };
  try {
    const res = await fetch("/api/offer", { method: "POST", cache: "no-store" });
    const v = (res.ok ? await res.json() : null) as OfferView | null;
    asked = at;
    show(v && (v.status === "open" || v.status === "claimed") ? v : null);
  } catch {
    show(null);
  }
}

/** Ask the server. Every part of the page asks as it appears and one answer serves them all; `again` asks even so. */
async function ask(again = false): Promise<void> {
  if (launchOn()) return;
  if (asking) return asking;
  if (!again && performance.now() - askedAt < 3000) return;
  asking = fetchOffer().finally(() => { asking = null; });
  return asking;
}

/** The page is in view again: a timer can have slept, and another tab may have used the offer. */
function onVisible() {
  if (document.visibilityState !== "visible") return;
  tick();
  void ask(true);
}

function subscribe(l: () => void) {
  if (!listeners.size && typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    if (timer) { clearInterval(timer); timer = null; }
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Checkout would charge `cents` for this plan, not what the page showed: ask again, and show that amount. */
export async function priceCorrected(plan: PaidPlanId, cents: number): Promise<void> {
  await asking;
  await ask(true);
  if (offer && offer.prices[plan] !== cents) { denied = endOf(offer); show(null); }
  corrected = { ...corrected, [plan]: cents };
  emit();
}

/** The clock without React, for its tests. */
export const offerClock = { subscribe, ask, offer: () => offer, seconds: () => seconds, corrected: () => corrected };

/** The time, for what depends on the launch offer's end: no ticking, one re-render when it ends. */
export function useEndClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const check = () => {
      const n = Date.now();
      setNow(n);
      // setTimeout can't wait longer than about 24 days, so long waits check again.
      if (n < LAUNCH_ENDS_AT) t = setTimeout(check, Math.min(LAUNCH_ENDS_AT - n + 50, 2 ** 31 - 1));
    };
    check();
    return () => clearTimeout(t);
  }, []);
  return now;
}

/** The live first-visit offer, or null: the launch offer runs, none, still asking, or run out. Re-renders only when that changes. */
export function useVisitOffer(): LiveOffer | null {
  const launch = launchOn(useEndClock());
  useEffect(() => {
    if (launch) return;
    // The page kept its last answer while no part of the offer was on screen: catch up before asking again.
    if (offer) show(offer);
    void ask();
  }, [launch]);
  const live = useSyncExternalStore(subscribe, () => offer, () => null);
  return launch ? null : live;
}

/** Whole seconds left on the live offer, once a second. */
export function useSecondsLeft(): number {
  return useSyncExternalStore(subscribe, () => seconds, () => 0);
}

export type ShownPrice = {
  /** The monthly amount this plan's card shows. It is what checkout is asked for. */
  cents: number;
  /** launch: half price until the launch offer ends. offer: the first-visit offer's half price. plain: a price with nothing crossed out. */
  kind: "launch" | "offer" | "plain";
  /** The page was rendered with another amount, which this one stands in for. */
  replaces: boolean;
};

/** What a plan's card shows, given the clock, the offer and what checkout answered. Pure. */
export function priceShown(plan: PaidPlanId, i: { now: number; offer: LiveOffer | null; corrected: Corrected; listed: number }): ShownPrice {
  const half = i.offer?.prices[plan];
  const natural = half ?? priceNowCents(plan, i.now);
  const cents = i.corrected[plan] ?? natural;
  return { cents, kind: cents !== natural ? "plain" : half != null ? "offer" : launchOn(i.now) ? "launch" : "plain", replaces: cents !== i.listed };
}

/** The same, for the plan cards. `listed` is the amount the page was rendered with; without it, the price when the page opened. */
export function useShownPrice(): (plan: PaidPlanId, listed?: number) => ShownPrice {
  const now = useEndClock();
  const [opened] = useState(() => Date.now());
  const live = useVisitOffer();
  const fixed = useSyncExternalStore(subscribe, () => corrected, () => NONE);
  return useCallback((plan, listed) => priceShown(plan, { now, offer: live, corrected: fixed, listed: listed ?? priceNowCents(plan, opened) }), [now, opened, live, fixed]);
}
