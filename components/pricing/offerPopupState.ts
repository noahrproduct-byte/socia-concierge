// When the first-visit offer's pop-up (OfferPopup.tsx) opens, and what it turns
// into. It opens by itself once per offer and per browser, the first time a page
// shows the open offer with nothing over it. Closed, it stays closed: the offer
// is still on the page (Launch.tsx). If the time runs out while it is open it
// says so instead of vanishing, so a press meant for its button can't land on
// the page behind it.

/** closed: not on screen. open: the offer with its clock. ended: it was open when the time ran out. */
export type PopupView = "closed" | "open" | "ended";

/** The clock reads this many seconds or fewer on its last tick before the offer goes. */
export const ENDED_WITHIN_SECONDS = 3;

export type PopupFacts = {
  /** The server says this visitor's offer is open (visitOfferClock.ts useVisitOffer). */
  offerOpen: boolean;
  /** This browser has already been shown the pop-up for this offer. */
  shown: boolean;
  /** Nothing covers the page: no intro film is due here, or it is over. */
  pageClear: boolean;
  /** Whole seconds the clock read the last time the offer was open. */
  lastSeconds: number;
};

/** What the pop-up is next. Pure. Closing it by hand is the caller's own step to "closed". */
export function nextView(view: PopupView, f: PopupFacts): PopupView {
  if (view === "closed") return f.offerOpen && !f.shown && f.pageClear ? "open" : "closed";
  if (view === "ended") return "ended";
  if (f.offerOpen) return "open";
  // The offer went with time still on the clock: it was claimed or used elsewhere, or the server couldn't be asked.
  return f.lastSeconds <= ENDED_WITHIN_SECONDS ? "ended" : "closed";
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
