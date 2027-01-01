// When the first-visit offer's pop-up (OfferPopup.tsx) opens, and what it turns
// into. It opens by itself once per offer and per browser, the first time a page
// shows the open offer with nothing over it. Closed, it stays closed: the offer
// is still on the page (Launch.tsx). If the time runs out while it is open it
// says so instead of vanishing, so a press meant for its button can't land on
// the page behind it.

/** closed: not on screen. open: the offer with its clock. ended: it was open when the time ran out. */
export type PopupView = "closed" | "open" | "ended";

export type PopupFacts = {
  /** The server says this visitor's offer is open (visitOfferClock.ts useVisitOffer). */
  offerOpen: boolean;
  /** This browser has already been shown the pop-up for this offer. */
  shown: boolean;
  /** Nothing covers the page: no intro film is due here, or it is over. */
  pageClear: boolean;
  /** The offer's own time is up (timeUp), as against an offer that went with time still on its clock. */
  ranOut: boolean;
};

/** What the pop-up is next. Pure. Closing it by hand is the caller's own step to "closed". */
export function nextView(view: PopupView, f: PopupFacts): PopupView {
  if (view === "closed") return f.offerOpen && !f.shown && f.pageClear ? "open" : "closed";
  if (view === "ended") return "ended";
  if (f.offerOpen) return "open";
  // With time still on the clock the offer was claimed or used elsewhere, or the server couldn't be asked.
  return f.ranOut ? "ended" : "closed";
}

/** The clock is read a moment after it changes, so a reading can be this much younger than the second it shows. */
const READ_LAG_MS = 250;

/**
 * Whether the offer's time is up, from the last time its clock was read: it showed `seconds` whole seconds,
 * `ageMs` ago. How long ago counts, not what was last drawn: a page that slept through the end (a phone
 * switched to another app) never drew its last seconds.
 */
export function timeUp(seconds: number, ageMs: number): boolean {
  return ageMs + READ_LAG_MS >= seconds * 1000;
}

const KEY = "socia:offer-popup";
/** The offer this page has shown the pop-up for, whatever the browser's storage does. */
let shownHere: number | null = null;

/** Whether this browser was shown the pop-up for the offer that ends at `endsAt`. */
export function popupShown(endsAt: number): boolean {
  if (shownHere === endsAt) return true;
  try {
    return localStorage.getItem(KEY) === String(endsAt);
  } catch {
    return false;
  }
}

export function rememberPopup(endsAt: number) {
  shownHere = endsAt;
  try {
    localStorage.setItem(KEY, String(endsAt));
  } catch {
    /* storage blocked: it may open once more on another page, never twice on this one */
  }
}
