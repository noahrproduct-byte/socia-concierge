"use client";
// Whether the intro film (IntroGate.tsx) is over the page right now. The film
// covers everything, so anything that opens by itself when a page loads (the
// first-visit offer's pop-up, components/pricing/OfferPopup.tsx) waits for it.
import { useSyncExternalStore } from "react";

/** unknown: no intro has said yet. playing: the film is on screen. done: it finished, was skipped, or wasn't due here. */
export type IntroState = "unknown" | "playing" | "done";

let state: IntroState = "unknown";
const listeners = new Set<() => void>();

export function setIntroState(next: Exclude<IntroState, "unknown">) {
  if (state === next) return;
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function useIntroState(): IntroState {
  return useSyncExternalStore(subscribe, () => state, () => "unknown");
}

/** The store without React, for its tests. */
export const introState = { get: () => state, subscribe };
