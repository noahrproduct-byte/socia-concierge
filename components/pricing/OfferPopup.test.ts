// The first-visit offer's pop-up (OfferPopup.tsx): when it opens, what it turns into, and what it says.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OFFER_CREDITS, OFFER_FINE, OFFER_TERMS } from "@/lib/visitOffer";
import { nextView, popupShown, rememberPopup, timeUp, type PopupFacts } from "./offerPopupState";
import { OfferPopupBody, OfferPopupEnded, POPUP_ENDED_TEXT, POPUP_ENDED_TITLE, POPUP_TITLE } from "./OfferPopup";
import { introState, setIntroState } from "@/components/intro/introState";

const text = (m: string) => m.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const facts = (f: Partial<PopupFacts> = {}): PopupFacts => ({ offerOpen: true, shown: false, pageClear: true, ranOut: false, ...f });

describe("when the pop-up opens", () => {
  it("opens when the offer is open, this browser hasn't seen it and nothing covers the page", () => {
    expect(nextView("closed", facts())).toBe("open");
  });
  it("stays closed during the launch offer, for someone signed in, and when the server has no offer", () => {
    expect(nextView("closed", facts({ offerOpen: false }))).toBe("closed");
    expect(nextView("closed", facts({ offerOpen: false, ranOut: true }))).toBe("closed");
  });
  it("waits for the intro film", () => {
    expect(nextView("closed", facts({ pageClear: false }))).toBe("closed");
    expect(nextView("closed", facts({ pageClear: true }))).toBe("open");
  });
  it("opens once: closed by hand, or seen on another page, it stays closed", () => {
    expect(nextView("closed", facts({ shown: true }))).toBe("closed");
  });
  it("stays open while the clock runs, whatever was remembered when it opened", () => {
    expect(nextView("open", facts({ shown: true }))).toBe("open");
  });
});

describe("when the offer goes while it is open", () => {
  it("says the time ran out instead of vanishing", () => {
    expect(nextView("open", facts({ offerOpen: false, ranOut: true }))).toBe("ended");
  });
  it("closes when the offer went with time on the clock (claimed elsewhere, or no answer)", () => {
    expect(nextView("open", facts({ offerOpen: false, ranOut: false }))).toBe("closed");
  });
  it("keeps saying it ended until it is closed, and doesn't open again", () => {
    expect(nextView("ended", facts({ offerOpen: false, shown: true, ranOut: true }))).toBe("ended");
    expect(nextView("ended", facts({ shown: true }))).toBe("ended");
    expect(nextView("closed", facts({ offerOpen: false, shown: true, ranOut: true }))).toBe("closed");
  });
});

describe("whether the time is up, from the last reading of the clock", () => {
  it("is up when the clock ran down on screen", () => {
    expect(timeUp(0, 1000)).toBe(true);
    expect(timeUp(0, 0)).toBe(true);
    // The last second drawn was 0:01, read a few milliseconds after it changed.
    expect(timeUp(1, 996)).toBe(true);
  });
  it("is up when the page slept through the end and never drew the last seconds", () => {
    expect(timeUp(239, 400_000)).toBe(true);
    expect(timeUp(239, 239_000)).toBe(true);
  });
  it("is not up when the offer went with time left: another tab used it, or the server couldn't be asked", () => {
    expect(timeUp(299, 400)).toBe(false);
    expect(timeUp(239, 120_000)).toBe(false);
    expect(timeUp(2, 500)).toBe(false);
    expect(timeUp(1, 100)).toBe(false);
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
  it("shows the time it is given as a silent timer, and two real buttons", () => {
    const m = renderToStaticMarkup(createElement(OfferPopupBody, { seconds: 272, onClose: () => {} }));
    expect(m).toContain('role="timer"');
    expect(m).toContain('aria-live="off"');
    expect(text(m)).toContain("Time left to create your account: 4:32");
    expect(m).toMatch(/<a[^>]+href="\/(signup|waitlist)"[^>]*>Sign up free<\/a>/);
    expect(m).toMatch(/<button[^>]*>Not now<\/button>/);
  });
  it("shows the offer's terms beside the clock, not folded away; only the credits and the fine print open on request", () => {
    const m = renderToStaticMarkup(createElement(OfferPopupBody, { seconds: 272, onClose: () => {} }));
    const [shown, folded] = [m.slice(0, m.indexOf("<details")), m.slice(m.indexOf("<details"), m.indexOf("</details>"))];
    for (const term of OFFER_TERMS) expect(text(shown)).toContain(term);
    expect(text(folded)).toBe(`More terms ${OFFER_CREDITS} ${OFFER_FINE}`);
  });
  it("when the time ran out, says so and offers only to close", () => {
    const m = renderToStaticMarkup(createElement(OfferPopupEnded, { onClose: () => {} }));
    expect(text(m)).toBe(`${POPUP_ENDED_TEXT} Close`);
    expect(m).toContain('role="status"');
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
