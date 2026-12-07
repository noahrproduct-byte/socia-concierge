// "Remember this" in the editor (./RememberPrompt.tsx) as the server first draws it. Where the feature is not on for
// the account, or the person may not answer for the brand (the cut's load says `remember: { on: false }`, or nothing),
// it draws nothing at all, whatever it is handed, so the editor is exactly what it was. Where it is on, it says what
// is saved and what the editor does with it before anything is chosen, and every control is a real button.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RememberGateView, RememberOffer } from "@/lib/editingLearning/rememberPrompt";
import OFFERS from "./labRememberOffers.json";
import RememberPrompt, { REMEMBER_WORDS } from "./RememberPrompt";

const [TOP] = OFFERS as unknown as RememberOffer[];
const draw = (gate: RememberGateView | null | undefined, offer: RememberOffer | null = TOP) =>
  renderToStaticMarkup(createElement(RememberPrompt, { buildId: "b-1", gate, offer, onClose: () => {} }));

describe("Remember this, drawn", () => {
  it("draws nothing where the feature is off or the person may not answer for the brand, whatever it is handed", () => {
    for (const gate of [undefined, null, { on: false } as const]) expect(draw(gate), JSON.stringify(gate)).toBe("");
  });

  it("draws nothing with nothing to offer", () => {
    expect(draw({ on: true, confirmed: false }, null)).toBe("");
  });

  it("says what is saved, at its level, and what happens to it, before the choice; three real buttons", () => {
    const html = draw({ on: true, confirmed: false });
    expect(html).toContain(REMEMBER_WORDS.title);
    expect(html).toContain(TOP.name);
    expect(html).toContain(`${TOP.scopes.brand.label}.`);
    expect(html).toContain(TOP.scopes.brand.does.notConfirmed.replace(/'/g, "&#x27;"));
    expect(html.match(/<button type="button"/g)?.length).toBe(3);
    for (const w of [REMEMBER_WORDS.brand, REMEMBER_WORDS.project, REMEMBER_WORDS.notNow]) expect(html).toContain(`>${w}</button>`);
    // Nothing is said to be saved before the route has answered.
    expect(html).not.toMatch(/Saved/);
    expect(draw({ on: true, confirmed: true })).toContain(TOP.scopes.brand.does.confirmed.replace(/'/g, "&#x27;"));
  });

  it("its own words are sentence case, with no dashes as punctuation", () => {
    for (const w of Object.values(REMEMBER_WORDS)) {
      expect(w.charAt(0)).toBe(w.charAt(0).toUpperCase());
      expect(w.slice(1)).toBe(w.slice(1).toLowerCase());
      expect(w).not.toMatch(/[–—]| - /);
    }
  });
});
