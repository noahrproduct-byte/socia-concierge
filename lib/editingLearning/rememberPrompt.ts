// When the video editor offers "Remember this" (roadmap 7c), and what it shows. Pure, and read in the browser: it
// imports nothing but the editor's own list of things (lib/editingDna/feedback.ts) and the words for an answer.
//
// The rules (docs/editing-knowledge/README.md, "Learning: from edits and from results"):
//   - Offered only where the person may answer for the brand and the feature is on for the account: `allowed`, the
//     editor's copy of the route's own gate (lib/editingLearning/rememberGate.ts). Not allowed, nothing is offered,
//     and whatever was queued is dropped.
//   - Offered only after a save that named things changed by the person's own hand (the editor's `byHand`, the same
//     list the hand-edit record is kept from), and only for those things: never for a change SOCIA made.
//   - Offered only for what the server said the route can keep (./rememberOffer.ts): its offers come with the save.
//   - The value offered is the value the cut is stored with: the route reads it from there. A save that leaves the
//     thing at another value (a later hand change, SOCIA's own step, undo) drops the offer or replaces it.
//   - One at a time: the oldest waiting is shown; a newer hand change to the same thing replaces it in place.
//   - Once dismissed or answered, the same thing at the same value is not offered again while the editor is open.

import { FEEDBACK_THINGS, sameValue, type FeedbackKind, type FeedbackValue } from "@/lib/editingDna/feedback";
import { callError } from "@/lib/editingDna/words";
import type { Edl } from "@/lib/studioClips/types";
import type { RememberScope } from "./rememberRequest";

/** What the server says about one change the person may ask to remember (./rememberOffer.ts). */
export type RememberOffer = {
  kind: FeedbackKind;
  /** The value as the cut stores it. */
  value: FeedbackValue;
  /** The thing and its value, as one key: a dismissal is kept by it. */
  key: string;
  /** What is saved, by the name it is saved under: "Where the captions sit: the top". */
  name: string;
  /** For each scope: the level's label, and what is done with it once saved, for a confirmed and an unconfirmed editing style. */
  scopes: Record<RememberScope, { level: string; label: string; does: { confirmed: string; notConfirmed: string } }>;
};

/** The editor's copy of the route's gate, from the cut's own load: `confirmed`, whether the brand's editing style is confirmed. */
export type RememberGateView = { on: true; confirmed: boolean } | { on: false };

/** The prompt's own words (components/studio/RememberPrompt.tsx); everything else it says is the server's. */
export const REMEMBER_WORDS = {
  title: "Remember this change?",
  brand: "For this brand",
  project: "For this project only",
  notNow: "Not now",
  saving: "Saving",
  close: "Close",
} as const;

/**
 * Where the prompt sits. It appears right after a save, usually of a change made in the open tool panel, so with a
 * panel open it is drawn first in the panel's own flow, under the panel's head: the panel lies over the page below
 * 1100px (a sheet from the bottom) and beside it above, so a prompt under the editor's head would be covered or far
 * from the control. With no panel open it is drawn under the editor's head, where a failed save is said.
 */
export const rememberSlot = (panelOpen: boolean): "panel" | "page" => (panelOpen ? "panel" : "page");

/** What the polite live region says: the answer once there is one, else the offer shown now, else nothing. */
export function rememberAnnouncement(offer: RememberOffer | null, note: { ok: boolean; text: string } | null): string {
  if (note) return note.ok ? note.text : "";
  return offer ? `${REMEMBER_WORDS.title} ${offer.name}.` : "";
}

export type PromptState = { queue: RememberOffer[]; dismissed: string[] };
export const EMPTY_PROMPT: PromptState = { queue: [], dismissed: [] };

const valueOn = (kind: FeedbackKind, edl: Edl): FeedbackValue | undefined => {
  try { return FEEDBACK_THINGS[kind].read(edl); } catch { return undefined; }
};
const stillStored = (o: RememberOffer, edl: Edl): boolean => {
  const v = valueOn(o.kind, edl);
  return v !== undefined && sameValue(v, o.value);
};

/**
 * The prompt after a save went through. `saved`: the cut as the server stored it. `byHand`: what the save named as
 * changed by the person's own hand (empty for a save SOCIA made). `offers`: what the server said could be remembered
 * of those (none where it said nothing).
 */
export function afterSave(state: PromptState, a: { allowed: boolean; saved: Edl | null | undefined; byHand: readonly FeedbackKind[]; offers: readonly RememberOffer[] | null | undefined }): PromptState {
  if (!a.allowed || !a.saved || !Array.isArray(a.saved.segments)) return { queue: [], dismissed: state.dismissed };
  const saved = a.saved;
  let queue = state.queue.filter((o) => stillStored(o, saved));
  for (const o of a.offers ?? []) {
    if (!o || !a.byHand.includes(o.kind) || state.dismissed.includes(o.key) || !stillStored(o, saved)) continue;
    const at = queue.findIndex((q) => q.kind === o.kind);
    if (at >= 0) queue = queue.map((q, i) => (i === at ? o : q));
    else queue = [...queue, o];
  }
  return { queue, dismissed: state.dismissed };
}

/** The one offer shown now, or none. */
export const shownOffer = (state: PromptState, allowed: boolean): RememberOffer | null => (allowed ? state.queue[0] ?? null : null);

/**
 * Whether the prompt's choices wait: the route saves the value the cut is stored with, so a choice is not taken while
 * the editor is saving ("saving") or while the cut in the editor has the thing at another value than the one shown,
 * not saved yet ("unsaved"). `current`: the cut as it is in the editor now. The route also refuses a value that changed.
 */
export function rememberHeld(o: RememberOffer, a: { saving: boolean; current: Edl | null | undefined }): "saving" | "unsaved" | null {
  if (a.saving) return "saving";
  if (!a.current || !Array.isArray(a.current.segments) || !stillStored(o, a.current)) return "unsaved";
  return null;
}

/** The offer is closed (dismissed, or answered either way): it is not offered again while the editor is open. */
export function closeOffer(state: PromptState, key: string): PromptState {
  return { queue: state.queue.filter((o) => o.key !== key), dismissed: state.dismissed.includes(key) ? state.dismissed : [...state.dismissed, key] };
}

/** What the prompt says before the person chooses, for the editing style as it is (confirmed or not). */
export function promptLines(o: RememberOffer, confirmed: boolean): { label: string; does: string; project: string | null } {
  const which = confirmed ? "confirmed" : "notConfirmed";
  const brand = o.scopes.brand, project = o.scopes.project;
  // For this project only, the route adds that it is used for this project's videos only; anything else said apart.
  const projectSays = project.level === brand.level && project.does[which].startsWith(brand.does[which]) ? null : `${project.label}. ${project.does[which]}`;
  return { label: brand.label, does: brand.does[which], project: projectSays };
}

/** The route's answer, as the prompt says it. Nothing is said to be saved until the route says so. */
export type RememberAnswer = { ok: true; said: string } | { ok: false; error: string; final: boolean };
export function readAnswer(status: number, json: unknown): RememberAnswer {
  const j = (json && typeof json === "object" ? json : {}) as { said?: unknown; error?: unknown };
  if (status >= 200 && status < 300 && typeof j.said === "string" && j.said.trim()) return { ok: true, said: j.said };
  // A refusal (the value cannot be kept, it contradicts a preference of the customer's own, a Member, switched off) is
  // final: asking again gives the same answer. A failed connection, a limit or a server failure may be tried again.
  const final = status === 400 || status === 401 || status === 403 || status === 404;
  return { ok: false, error: callError(status, j.error, true), final };
}
