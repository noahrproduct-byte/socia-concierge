"use client";
// One clock for every part of the first-visit offer on a page
// (components/pricing/Launch.tsx): asks the server once, then counts down from
// the server's own times. How long has passed here is measured, never read off
// the device's clock, so a wrong clock can't lengthen the offer. When it runs
// out, or the server can't be asked, nothing is shown.
import { useEffect, useSyncExternalStore } from "react";
import { msLeft, type LiveOffer, type OfferView } from "@/lib/visitOffer";

let offer: LiveOffer | null = null;
let seconds = 0;
/** When the answer was asked for, on both of the browser's clocks. */
let asked = { wall: 0, steady: 0 };
let askedAt = -Infinity;
let asking = false;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Time since the answer was asked for. The steady clock can stop while a laptop sleeps and the wall clock can be set back, so the longer one counts. */
const elapsed = () => Math.max(Date.now() - asked.wall, performance.now() - asked.steady);

function tick() {
  if (!offer) return;
  const left = msLeft(offer, elapsed());
  if (left <= 0) show(null);
  else if (Math.floor(left / 1000) !== seconds) { seconds = Math.floor(left / 1000); emit(); }
}

function show(next: LiveOffer | null) {
  const left = next ? msLeft(next, elapsed()) : 0;
  offer = left > 0 ? next : null;
  seconds = Math.floor(left / 1000);
  if (offer && !timer) timer = setInterval(tick, 1000);
  if (!offer && timer) { clearInterval(timer); timer = null; }
  emit();
}

async function ask() {
  // Every part of the page asks as it appears; one answer serves them all. A later page asks again (signing in changes it).
  if (asking || performance.now() - askedAt < 3000) return;
  asking = true;
  askedAt = performance.now();
  const at = { wall: Date.now(), steady: performance.now() };
  try {
    const res = await fetch("/api/offer", { method: "POST", cache: "no-store" });
    const v = (res.ok ? await res.json() : null) as OfferView | null;
    asked = at;
    show(v && (v.status === "open" || v.status === "claimed") ? v : null);
  } catch {
    show(null);
  } finally {
    asking = false;
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (!listeners.size && timer) { clearInterval(timer); timer = null; }
  };
}

/** The live offer, or null: none, still asking, or run out. Re-renders only when that changes. */
export function useVisitOffer(): LiveOffer | null {
  useEffect(() => {
    // The page kept its last answer while no part of the offer was on screen: catch up before asking again.
    if (offer) show(offer);
    void ask();
  }, []);
  return useSyncExternalStore(subscribe, () => offer, () => null);
}

/** Whole seconds left on the live offer, once a second. */
export function useSecondsLeft(): number {
  return useSyncExternalStore(subscribe, () => seconds, () => 0);
}
