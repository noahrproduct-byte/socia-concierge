// "Remember this" in the editor (./RememberPrompt.tsx) as the server first draws it. Where the feature is not on for
// the account, or the person may not answer for the brand (the cut's load says `remember: { on: false }`, or nothing),
// it draws nothing at all, whatever it is handed, so the editor is exactly what it was. Where it is on, it says what
// is saved and what the editor does with it before anything is chosen, and every control is a real button.

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RememberGateView, RememberOffer } from "@/lib/editingLearning/rememberPrompt";
import OFFERS from "./labRememberOffers.json";
import RememberPrompt, { REMEMBER_WORDS, RememberLive, type RememberControl } from "./RememberPrompt";

const [TOP] = OFFERS as unknown as RememberOffer[];
const CTL: RememberControl = { busy: null, note: null, retry: null, choose: async () => {}, notNow: () => {}, clearNote: () => {} };
const draw = (gate: RememberGateView | null | undefined, offer: RememberOffer | null = TOP, ctl: RememberControl = CTL) =>
  renderToStaticMarkup(createElement(RememberPrompt, { gate, offer, ctl }));
const live = (gate: RememberGateView | null | undefined, offer: RememberOffer | null, ctl: RememberControl = CTL) =>
  renderToStaticMarkup(createElement(RememberLive, { gate, offer, ctl }));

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

  it("one polite live region says the prompt when it appears, and the route's answer once saved; none where it is off", () => {
    expect(live({ on: true, confirmed: false }, TOP)).toBe(`<p class="sr-only" aria-live="polite" aria-atomic="true">${REMEMBER_WORDS.title} ${TOP.name}.</p>`);
    // Drawn, empty, before anything is offered, so what is put in it later is read out.
    expect(live({ on: true, confirmed: false }, null)).toBe('<p class="sr-only" aria-live="polite" aria-atomic="true"></p>');
    expect(live({ on: true, confirmed: false }, TOP, { ...CTL, note: { ok: true, text: "Saved as your style." } })).toContain(">Saved as your style.</p>");
    for (const gate of [undefined, null, { on: false } as const]) expect(live(gate, TOP)).toBe("");
    // A refusal is an alert of its own, not said twice.
    expect(draw({ on: true, confirmed: false }, TOP, { ...CTL, note: { ok: false, text: "No." } })).toContain('<p role="alert">No.</p>');
  });
});

describe("Remember this, while its choices wait", () => {
  const html = (held: "saving" | "unsaved" | null) => renderToStaticMarkup(createElement(RememberPrompt, { gate: { on: true, confirmed: false }, offer: TOP, ctl: CTL, held }));
  it("both choices are disabled while the editor saves or the cut has unsaved changes to the thing; Not now stays", () => {
    for (const held of ["saving", "unsaved"] as const) {
      const h = html(held);
      expect(h).toContain(`disabled="">${REMEMBER_WORDS.brand}</button>`);
      expect(h).toContain(`disabled="">${REMEMBER_WORDS.project}</button>`);
      expect(h).toContain(`<button type="button" class="ov-btn ghost small">${REMEMBER_WORDS.notNow}</button>`);
    }
    expect(html(null)).not.toContain("disabled");
  });
  it("with unsaved changes, says to save first", () => {
    expect(html("unsaved")).toContain("Save your changes first. What is remembered is the cut as saved.");
    expect(html("saving")).not.toContain("Save your changes first");
  });
});

describe("where the editor draws it (components/studio/ClipBuilder.tsx)", () => {
  const src = readFileSync(new URL("./ClipBuilder.tsx", import.meta.url), "utf8");
  it("with a tool panel open, first in the panel's own flow, right under the panel's head, brought into the panel's view", () => {
    const panel = src.indexOf('<div className="sd-tool" role="region"');
    const head = src.indexOf("<ToolHead ", panel);
    const next = src.indexOf("\n", src.indexOf("\n", head) + 1);
    expect(panel).toBeGreaterThan(0);
    expect(src.slice(src.indexOf("\n", head) + 1, next).trim()).toBe('{rememberSlot(Boolean(section)) === "panel" && <RememberPrompt gate={data.remember} offer={rememberOffer} ctl={rememberCtl} held={rememberWait} reveal />}');
  });
  it("with no panel open, under the editor's head beside a failed save; the live region always in one place outside both", () => {
    const head = src.indexOf('<div className="cbb-head">');
    const page = src.indexOf('{rememberSlot(Boolean(section)) === "page" && <RememberPrompt');
    const liveAt = src.indexOf("<RememberLive ");
    const main = src.indexOf('<div className="sd-main">');
    expect(head).toBeGreaterThan(0);
    expect([head < liveAt, liveAt < page, page < main]).toEqual([true, true, true]);
    expect(src.match(/<RememberPrompt /g)).toHaveLength(2);
    expect(src.match(/<RememberLive /g)).toHaveLength(1);
  });
});
