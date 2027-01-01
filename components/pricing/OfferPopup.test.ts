// The first-visit offer's pop-up (OfferPopup.tsx): when it opens, what it turns into, and what it says.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OFFER_CREDITS, OFFER_FINE, OFFER_TERMS } from "@/lib/visitOffer";
import { ENDED_WITHIN_SECONDS, nextView, popupShown, rememberPopup, type PopupFacts } from "./offerPopupState";
import { OfferPopupBody, OfferPopupEnded, POPUP_ENDED_TEXT, POPUP_ENDED_TITLE, POPUP_TITLE } from "./OfferPopup";
import { introState, setIntroState } from "@/components/intro/introState";

const text = (m: string) => m.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const facts = (f: Partial<PopupFacts> = {}): PopupFacts => ({ offerOpen: true, shown: false, pageClear: true, lastSeconds: 272, ...f });

describe("when the pop-up opens", () => {
  it("opens when the offer is open, this browser hasn't seen it and nothing covers the page", () => {
    expect(nextView("closed", facts())).toBe("open");
  });
  it("stays closed during the launch offer, for someone signed in, and when the server has no offer", () => {
    expect(nextView("closed", facts({ offerOpen: false }))).toBe("closed");
  });
  it("waits for the intro film", () => {
    expect(nextView("closed", facts({ pageClear: false }))).toBe("closed");
    expect(nextView("closed", facts({ pageClear: true }))).toBe("open");
  });
  it("opens once: closed by hand, or seen on another page, it stays closed", () => {
    expect(nextView("closed", facts({ shown: true }))).toBe("closed");
  });
  it("stays open while the clock runs, whatever was remembered when it opened", () => {
    expect(nextView("open", facts({ shown: true, lastSeconds: 1 }))).toBe("open");
  });
});

describe("when the offer goes while it is open", () => {
  it("says the time ran out instead of vanishing", () => {
    for (let s = 0; s <= ENDED_WITHIN_SECONDS; s++) expect(nextView("open", facts({ offerOpen: false, lastSeconds: s }))).toBe("ended");
  });
  it("closes when the offer went with time on the clock (claimed elsewhere, or no answer)", () => {
    expect(nextView("open", facts({ offerOpen: false, lastSeconds: ENDED_WITHIN_SECONDS + 1 }))).toBe("closed");
  });
  it("keeps saying it ended until it is closed, and doesn't open again", () => {
    expect(nextView("ended", facts({ offerOpen: false, shown: true }))).toBe("ended");
    expect(nextView("ended", facts({ shown: true }))).toBe("ended");
    expect(nextView("closed", facts({ offerOpen: false, shown: true }))).toBe("closed");
  });
});

describe("remembering that it was shown", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
  });
  it("is per offer", () => {
    expect(popupShown(300_000)).toBe(false);
    rememberPopup(300_000);
    expect(popupShown(300_000)).toBe(true);
    expect(popupShown(900_000)).toBe(false);
    expect(store.get("socia:offer-popup")).toBe("300000");
  });
  it("holds on this page when the browser's storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(popupShown(700_000)).toBe(false);
    rememberPopup(700_000);
    expect(popupShown(700_000)).toBe(true);
  });
});

describe("what it says", () => {
  it("names the offer in its title, in sentence case, with no em dash", () => {
    expect(POPUP_TITLE).toBe("First-visit offer: 50% off your first 3 months");
    for (const t of [POPUP_TITLE, POPUP_ENDED_TITLE, POPUP_ENDED_TEXT]) expect(t).not.toMatch(/[\u2014\u2013]/);
  });
  it("shows the server's time left as a silent timer, what to do, every term, and two real buttons", () => {
    const m = renderToStaticMarkup(createElement(OfferPopupBody, { seconds: 272, onClose: () => {} }));
    expect(m).toContain('role="timer"');
    expect(m).toContain('aria-live="off"');
    const t = text(m);
    expect(t).toContain("Time left to create your account: 4:32");
    for (const term of [...OFFER_TERMS, OFFER_CREDITS, OFFER_FINE]) expect(t).toContain(term);
    expect(t).toContain("All terms");
    expect(m).toMatch(/<a[^>]+href="\/(signup|waitlist)"[^>]*>Sign up free<\/a>/);
    expect(m).toMatch(/<button[^>]*>Not now<\/button>/);
  });
  it("when the time ran out, says so and offers only to close", () => {
    const m = renderToStaticMarkup(createElement(OfferPopupEnded, { onClose: () => {} }));
    expect(text(m)).toBe(`${POPUP_ENDED_TEXT} Close`);
    expect(m).not.toContain("timer");
    expect(m).not.toContain("<a ");
  });
});

describe("the intro film's state", () => {
  it("starts unknown, and tells whoever listens when the film plays and ends", () => {
    expect(introState.get()).toBe("unknown");
    const seen: string[] = [];
    const stop = introState.subscribe(() => seen.push(introState.get()));
    setIntroState("playing");
    setIntroState("playing");
    setIntroState("done");
    stop();
    setIntroState("playing");
    expect(seen).toEqual(["playing", "done"]);
  });
});
