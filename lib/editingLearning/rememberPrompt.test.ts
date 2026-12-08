// When the editor offers "Remember this" and what it says (./rememberPrompt.ts): which saves offer, once dismissed
// never again in the editor, never for SOCIA's own changes, never where the person may not answer for the brand or
// the feature is off, never a value the cut is no longer stored with, and every answer said as the route gave it.

import { describe, expect, it } from "vitest";
import type { Edl } from "@/lib/studioClips/types";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import { EMPTY_PROMPT, REMEMBER_WORDS, afterSave, closeOffer, promptLines, readAnswer, rememberAnnouncement, rememberHeld, rememberSlot, shownOffer, type RememberOffer } from "./rememberPrompt";
import OFFERS from "@/components/studio/labRememberOffers.json";

const [TOP, MIDDLE] = OFFERS as unknown as RememberOffer[];
const cut = (position: "top" | "middle" | "bottom" | "lower"): Edl => ({ segments: [{ id: "s1", clipId: "c", in: 0, out: 3, role: "opener", note: "" }], style: { ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, position } } } as unknown as Edl);
const save = (state = EMPTY_PROMPT, over: Partial<Parameters<typeof afterSave>[1]> = {}) =>
  afterSave(state, { allowed: true, saved: cut("top"), byHand: ["caption_position"], offers: [TOP], ...over });

describe("which saves offer Remember this", () => {
  it("a hand save of a thing the server offered, at the value the cut is stored with, is offered", () => {
    expect(shownOffer(save(), true)).toEqual(TOP);
  });

  it("never for a change SOCIA made: a save that named nothing by hand, or not this thing, offers nothing", () => {
    expect(save(EMPTY_PROMPT, { byHand: [] }).queue).toEqual([]);
    expect(save(EMPTY_PROMPT, { byHand: ["font"] }).queue).toEqual([]);
  });

  it("never where the person may not answer for the brand or the feature is off: nothing is queued, and what was queued is dropped", () => {
    expect(save(EMPTY_PROMPT, { allowed: false }).queue).toEqual([]);
    const queued = save();
    expect(save(queued, { allowed: false, offers: [] }).queue).toEqual([]);
    expect(shownOffer(queued, false)).toBeNull();
  });

  it("never a value the cut is no longer stored with: the route reads the stored value", () => {
    // The server's offer and the saved cut disagree: nothing is offered.
    expect(save(EMPTY_PROMPT, { saved: cut("middle") }).queue).toEqual([]);
    // A later save that leaves the thing elsewhere (SOCIA's own step, undo) drops the offer.
    expect(save(save(), { byHand: [], offers: [], saved: cut("lower") }).queue).toEqual([]);
    // An unreadable cut offers nothing.
    expect(save(EMPTY_PROMPT, { saved: null }).queue).toEqual([]);
  });

  it("one at a time; a newer hand change to the same thing replaces it in place", () => {
    const next = save(save(), { saved: cut("middle"), offers: [MIDDLE] });
    expect(next.queue).toEqual([MIDDLE]);
    expect(shownOffer(next, true)).toEqual(MIDDLE);
  });

  it("once dismissed or answered, the same thing at the same value is not offered again in this editor; another value is", () => {
    const closed = closeOffer(save(), TOP.key);
    expect(closed.queue).toEqual([]);
    expect(save(closed).queue).toEqual([]);
    expect(save(closed, { saved: cut("middle"), offers: [MIDDLE] }).queue).toEqual([MIDDLE]);
  });
});

describe("what the prompt says before the choice", () => {
  it("the level and what is done with it, for the editing style as it is, from the server's own words", () => {
    expect(promptLines(TOP, false)).toEqual({ label: TOP.scopes.brand.label, does: TOP.scopes.brand.does.notConfirmed, project: null });
    expect(promptLines(TOP, true).does).toBe(TOP.scopes.brand.does.confirmed);
    expect(promptLines(TOP, false).does).toMatch(/^Once you confirm your editing style, /);
  });

  it("for this project only, said apart where it is not the same thing for one project", () => {
    const odd: RememberOffer = { ...TOP, scopes: { ...TOP.scopes, project: { level: "saved", label: "Learned and saved, but not yet supported by the editor", does: { confirmed: "X.", notConfirmed: "Y." } } } };
    expect(promptLines(odd, false).project).toBe("Learned and saved, but not yet supported by the editor. Y.");
  });
});

describe("the route's answer", () => {
  it("saved only when the route says so, in its own sentence", () => {
    expect(readAnswer(200, { said: "Saved as your style. It is in your preferences now." })).toEqual({ ok: true, said: "Saved as your style. It is in your preferences now." });
    // A 200 with nothing to say is not said to be saved.
    expect(readAnswer(200, {}).ok).toBe(false);
  });

  it("a refusal is said in the route's own words and is final; a failure that may pass can be tried again", () => {
    const own = 'You already have a preference of your own about this ("Where the captions sit: the bottom"). Change or remove that one first.';
    expect(readAnswer(400, { error: own })).toEqual({ ok: false, error: own, final: true });
    expect(readAnswer(403, { error: "Only the workspace owner or an admin can change this brand's editing style." })).toMatchObject({ final: true });
    expect(readAnswer(404, { error: "Not found." })).toEqual({ ok: false, error: "My editing style is not available for this brand right now. Nothing was changed.", final: true });
    expect(readAnswer(429, { error: "You've reached the hourly limit." })).toMatchObject({ ok: false, final: false });
    // No answer at all: whether anything changed is not known, and it is not said either way.
    const none = readAnswer(0, null);
    expect(none.ok).toBe(false);
    expect(none).toMatchObject({ final: false });
  });
});

describe("where it sits and what is read out", () => {
  it("in the open tool panel when one is open (the panel lies over or beside the page), else under the editor's head", () => {
    expect(rememberSlot(true)).toBe("panel");
    expect(rememberSlot(false)).toBe("page");
  });
  it("the offer when it appears, the route's sentence once saved, nothing for a refusal (an alert says it)", () => {
    expect(rememberAnnouncement(TOP, null)).toBe(`${REMEMBER_WORDS.title} ${TOP.name}.`);
    expect(rememberAnnouncement(null, null)).toBe("");
    expect(rememberAnnouncement(TOP, { ok: true, text: "Saved." })).toBe("Saved.");
    expect(rememberAnnouncement(TOP, { ok: false, text: "No." })).toBe("");
  });
});

describe("when the choices wait", () => {
  it("while the editor saves, and while the cut in the editor has the thing at another value not saved yet", () => {
    expect(rememberHeld(TOP, { saving: false, current: cut("top") })).toBeNull();
    expect(rememberHeld(TOP, { saving: true, current: cut("top") })).toBe("saving");
    expect(rememberHeld(TOP, { saving: false, current: cut("middle") })).toBe("unsaved");
    expect(rememberHeld(TOP, { saving: false, current: null })).toBe("unsaved");
    // Changed and put back before saving: the cut has the value shown again, so nothing waits.
    expect(rememberHeld(TOP, { saving: false, current: { ...cut("top"), caption: "edited" } as Edl })).toBeNull();
  });
});
