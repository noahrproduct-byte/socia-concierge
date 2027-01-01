"use client";
// The price a plan card shows, and the one clock behind the first-visit offer
// (components/pricing/Launch.tsx).
//
// Which offer runs is the server's word, never the device's date: the page is
// rendered with the time the launch offer has left (OfferPeriod, lib/launch.ts
// launchLeft), and /api/offer answers with the period. While the launch offer
// runs the server isn't asked, unless its time is up here or the device's date
// says it is over; the page then does what the server answers, and keeps the
// price it has when there is no answer. Once over, it stays over.
//
// From then on this asks the server for the first-visit offer once per page, and
// counts down from the server's own times. How long has passed here is measured,
// never read off the device's date, so a wrong clock can't lengthen the offer.
// When the time runs out, or the server can't be asked, no offer is shown. The
// server is asked again when the time is up, when the page comes back into view,
// and when checkout says the price is another one.
import { createContext, createElement, useCallback, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { launchOn, periodCents, type PaidPlanId } from "@/lib/launch";
import { msLeft, type LiveOffer, type OfferView, type TimedOffer } from "@/lib/visitOffer";

/** What checkout answered for a plan: the amount, and whether it is the first-visit offer's half price. */
type Corrected = Partial<Record<PaidPlanId, { cents: number; half: boolean }>>;
/** A moment, on both of the browser's clocks. */
type Moment = { wall: number; steady: number };
const NONE: Corrected = {};

/** What the server last said, while it lasts. */
let offer: TimedOffer | null = null;
let seconds = 0;
/** Amounts checkout answered with, in place of what the page showed. */
let corrected: Corrected = {};
/** The end of an offer checkout said this person can't have: the page stops showing it. */
let denied: number | null = null;
/** When the answer was asked for, on both of the browser's clocks. */
let asked: Moment = { wall: 0, steady: 0 };
let askedAt = -Infinity;
let asking: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
/** The server said the launch offer is over (a page rendered after it, or an answer). It doesn't start again. */
let launchOver = false;
/** The time the launch offer had left when the server last said, and when that was here. null: nobody has said. */
let launchEnds: { left: number; since: Moment } | null = null;
let endTimer: ReturnType<typeof setTimeout> | null = null;
/** How long until the server is asked again when it couldn't answer whether the launch offer is over. */
const RETRY_MS = 30_000;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const endOf = (v: TimedOffer) => (v.status === "open" ? v.endsAt : v.until);
/** The offer this page shows, null when it is another account's. */
const live = (): LiveOffer | null => (offer && offer.status !== "taken" ? offer : null);
const taken = (): boolean => offer?.status === "taken";

const here = (): Moment => ({ wall: Date.now(), steady: performance.now() });
/** Time since then. The steady clock can stop while a laptop sleeps and the wall clock can be set back, so the longer one counts. */
const since = (m: Moment) => Math.max(Date.now() - m.wall, performance.now() - m.steady);
const elapsed = () => since(asked);

const stopEndTimer = () => { if (endTimer) clearTimeout(endTimer); endTimer = null; };

/** The launch offer has this long left, says the server: ask it again when that has passed. setTimeout can't wait longer than about 24 days. */
function launchRuns(left: number) {
  launchEnds = { left, since: here() };
  waitForEnd();
}
function waitForEnd() {
  stopEndTimer();
  if (!launchEnds || !listeners.size) return;
  const wait = launchEnds.left - since(launchEnds.since);
  endTimer = setTimeout(() => { if (launchEnds && since(launchEnds.since) >= launchEnds.left) void ask(true); else waitForEnd(); }, Math.min(Math.max(0, wait) + 50, 2 ** 31 - 1));
}

function launchEnded() {
  stopEndTimer();
  launchEnds = null;
  if (launchOver) return;
  launchOver = true;
  corrected = {};
  emit();
}

/** What the page was rendered with: the launch offer's time left, 0 once it is over. */
function rendered(left: number) {
  if (left <= 0) return launchEnded();
  if (launchOver) return;
  if (!launchEnds) launchRuns(left);
  // The device's date says it is over: either it is wrong, or this page is an old copy. The server knows.
  if (!launchOn()) void ask();
}

/** Whether the launch offer runs, for a page the server didn't say it to: what the server last said, else the device's date. */
export const launchOffered = (): boolean => !launchOver && (launchEnds !== null || launchOn());

function tick() {
  if (!offer) return;
  const left = msLeft(offer, elapsed());
  if (left <= 0) { show(null); void ask(true); }
  else if (Math.floor(left / 1000) !== seconds) { seconds = Math.floor(left / 1000); emit(); }
}

function show(next: TimedOffer | null) {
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
  const at = here();
  try {
    const res = await fetch("/api/offer", { method: "POST", cache: "no-store" });
    const v = (res.ok ? await res.json() : null) as OfferView | null;
    if (!v) return unanswered();
    asked = at;
    if (v.status === "launch") { launchRuns(v.endsIn); return show(null); }
    launchEnded();
    show(v.status === "open" || v.status === "claimed" || v.status === "taken" ? v : null);
  } catch {
    unanswered();
  }
}

/** No answer: no offer is shown, and the prices stay those of the period the server last said. */
function unanswered() {
  show(null);
  if (!launchOver && launchEnds) launchRuns(RETRY_MS);
}

/** Ask the server. Every part of the page asks as it appears and one answer serves them all; `again` asks even so. */
async function ask(again = false): Promise<void> {
  if (asking) return asking;
  if (!again && performance.now() - askedAt < 3000) return;
  asking = fetchOffer().finally(() => { asking = null; });
  return asking;
}

/** The page is in view again: a timer can have slept, and another tab may have used the offer. */
function onVisible() {
  if (document.visibilityState !== "visible") return;
  // Nothing with a price is drawn yet, or the launch offer still runs by the server's time and the device's date.
  if (!launchOver && (!launchEnds || (launchOn() && since(launchEnds.since) < launchEnds.left))) return;
  tick();
  void ask(true);
}

function subscribe(l: () => void) {
  if (!listeners.size && typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  listeners.add(l);
  if (!endTimer) waitForEnd();
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    if (timer) { clearInterval(timer); timer = null; }
    stopEndTimer();
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Checkout would charge `cents` for this plan (`half`: with the first-visit offer), not what the page showed: ask again, and show that amount. */
export async function priceCorrected(plan: PaidPlanId, cents: number, half = false): Promise<void> {
  await asking;
  await ask(true);
  const said = live();
  if (said && said.prices[plan] !== cents) { denied = endOf(said); show(null); }
  corrected = { ...corrected, [plan]: { cents, half } };
  emit();
}

/** The clock without React, for its tests. */
export const offerClock = { subscribe, ask, rendered, launchOver: () => launchOver, offer: live, taken, seconds: () => seconds, corrected: () => corrected };

const Rendered = createContext<number | null>(null);
/**
 * Around everything here that shows a price or an offer: the time the launch offer had left when the server
 * rendered the page or sent its data (lib/launch.ts launchLeft), 0 once it is over. null while that isn't known
 * yet: no offer is shown and the server isn't asked.
 */
export function OfferPeriod({ launchLeftMs, children }: { launchLeftMs: number | null; children: ReactNode }) {
  return createElement(Rendered.Provider, { value: launchLeftMs }, children);
}

/** Whether the launch offer runs, by the server alone (OfferPeriod, then /api/offer). One re-render when it ends. */
export function useLaunch(): boolean {
  const left = useContext(Rendered);
  useEffect(() => { if (left !== null) rendered(left); }, [left]);
  const over = useSyncExternalStore(subscribe, () => launchOver, () => false);
  return left !== null && left > 0 && !over;
}

/** The live first-visit offer, or null: the launch offer runs, none, still asking, or run out. Re-renders only when that changes. */
export function useVisitOffer(): LiveOffer | null {
  const known = useContext(Rendered) !== null;
  const launch = useLaunch();
  useEffect(() => {
    if (launch || !known) return;
    // The page kept its last answer while no part of the offer was on screen: catch up before asking again.
    if (offer) show(offer);
    void ask();
  }, [launch, known]);
  const shown = useSyncExternalStore(subscribe, live, () => null);
  return launch || !known ? null : shown;
}

/** Signed out, whether a confirmed account made in this browser has the offer. Beside useVisitOffer, which asks. */
export function useOfferTaken(): boolean {
  const launch = useLaunch();
  const is = useSyncExternalStore(subscribe, taken, () => false);
  return !launch && is;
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

/** What a plan's card shows, given the period, the offer and what checkout answered. Pure. */
export function priceShown(plan: PaidPlanId, i: { launch: boolean; offer: LiveOffer | null; corrected: Corrected; listed: number }): ShownPrice {
  const half = i.offer?.prices[plan];
  const natural = half ?? periodCents(plan, i.launch);
  const kind = half != null ? "offer" : i.launch ? "launch" : "plain";
  const told = i.corrected[plan];
  if (!told || told.cents === natural) return { cents: natural, kind, replaces: natural !== i.listed };
  return { cents: told.cents, kind: told.half ? "offer" : "plain", replaces: told.cents !== i.listed };
}

/** The same, for the plan cards. `listed` is the amount in the card's own price row; without it, the price of the period the page was rendered in. */
export function useShownPrice(): (plan: PaidPlanId, listed?: number) => ShownPrice {
  const left = useContext(Rendered);
  const launch = useLaunch();
  const live = useVisitOffer();
  const fixed = useSyncExternalStore(subscribe, () => corrected, () => NONE);
  return useCallback((plan, listed) => priceShown(plan, { launch, offer: live, corrected: fixed, listed: listed ?? periodCents(plan, (left ?? 0) > 0) }), [launch, left, live, fixed]);
}
