// A start for a brand with no videos of its own to study (brief section 29, test 17: "uploaded references and
// chosen styles, kept apart from observed patterns"). Pure and browser-safe: what My editing style shows in that
// state, and what a ready-made style saves when it is picked.
//
// When: the last study ended having found no published video of the brand's own (its first step, retrieving,
// done with none), nothing is under way, and the brand has no video of its own listed from an earlier study. A
// brand never studied is not in this state (a study is what finds out), and a brand with any video of its own
// never is.
//
// A ready-made style (lib/studioClips/styleTemplates.ts STYLE_TEMPLATES, the ones the Video editor offers) is
// saved as the customer's own preferences, one for each of its choices the shared schema has a place for, through
// the one fixed translation of the editor's choices (lib/editingKnowledge/directionStyle.ts) and the preferences
// route's existing "add" (lib/editingDna/decisions.ts addPreference). Each is therefore exactly a preference the
// customer added by hand: stated, theirs, made in My editing style and so read by no cut until the profile is
// confirmed (./staging.ts), removable, with Phase 2's history. Choices with no place in the schema (music mood,
// what leads) and the style's written notes are not saved, and the screen says so before anything is saved.
//
// References: a reference is stored apart from the brand's own videos (./types.ts origin "selected_reference") and
// never counts as the brand's evidence. They are added by link and removed under Videos (./referenceVideos.ts); this
// part lists the ones there are and says where.

import { directionLabel, directionStyle } from "@/lib/editingKnowledge/directionStyle";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";
import { STYLE_TEMPLATES } from "@/lib/studioClips/styleTemplates";
import type { RunView } from "./runView";
import { count } from "./words";

/** True only in the state the start is for (see the head of this file). */
export function coldStart(v: { run: Pick<RunView, "underWay" | "steps">; counts: { own: number } }): boolean {
  if (v.run.underWay || v.counts.own > 0) return false;
  const found = v.run.steps.find((s) => s.step === "retrieving");
  return found?.state === "done" && found.done === 0;
}

/**
 * One preference a ready-made style saves: the body the preferences route takes, the choice it comes from in the
 * editor's words, and (worked out on the server, ./coldStartLevels.ts) what SOCIA's editor does with it once it is
 * the customer's: the level a preference they added by hand has at that place.
 */
export type StartingPreference = { choice: string; add: { category: StyleCategory; name: string; value: StyleSpec }; level?: { label: string; says: string } };
export type StartingStyle = {
  id: string;
  label: string;
  sub: string;
  saves: StartingPreference[];
  /** The style's choices the schema has no place for, in the editor's words. */
  notSaved: string[];
  /** The style holds written notes, which are not saved. */
  hasNotes: boolean;
};

/** Every ready-made style the Video editor offers, with what picking it here saves and what it does not. */
export function startingStyles(): StartingStyle[] {
  return STYLE_TEMPLATES.map((t) => {
    const saves: StartingPreference[] = [];
    const notSaved: string[] = [];
    for (const [key, value] of Object.entries(t.direction)) {
      const choice = directionLabel(key, value);
      if (!choice) continue;
      const style = directionStyle(key, value);
      if (!style) { notSaved.push(choice); continue; }
      const category = Object.keys(style)[0] as StyleCategory;
      // A copy: the translation's own objects are shared and never handed out to be changed.
      saves.push({ choice, add: { category, name: `${choice}, from the ${t.label} style`, value: JSON.parse(JSON.stringify(style)) as StyleSpec } });
    }
    return { id: t.id, label: t.label, sub: t.sub, saves, notSaved, hasNotes: t.notes.length > 0 };
  });
}

/** What My editing style says in this state. Sentence case, no dashes, nothing promised that is not done. */
export const COLD_START = {
  title: "Start without videos of your own",
  // The study reads a brand's Instagram videos (lib/editingDna/candidates.ts): none there, or Instagram not connected, ends the same way.
  lead: "The last study found no videos of this brand's own to study. It looks at the brand's Instagram videos, so a brand with none there, or with Instagram not connected, has nothing of its own for SOCIA to learn from yet. You can start from one of the editor's ready-made styles instead.",
  notReloaded: "The page could not be loaded again, so it may not show this until you load it again.",
  styleTitle: "Start from a ready-made style",
  styleLead: "These are the styles the Video editor offers. Picking one saves its choices as your own preferences, the same as adding them by hand. You can change or remove each one afterwards under Your preferences.",
  pick: "Ready-made style",
  // Shown above the list BEFORE anything is saved: it names what the button will save, and must not read as already done.
  saves: "What saving this style adds to your preferences",
  save: "Save as my preferences",
  /** Where the page was not handed the levels: nothing is claimed about what the editor does with it. */
  levelUnknown: "Said under Your preferences once saved",
  notConfirmed: "Nothing here is used until you confirm your editing style.",
  confirmed: "Your editing style is confirmed, so the next new cut reads these.",
  refTitle: "Reference videos",
  refLead: "A reference is a video you want SOCIA to learn from. It is kept apart from this brand's own videos and is never counted as what this brand does. No finding on this page is made from a reference yet.",
  refNone: "This brand has no reference videos.",
  /** Where references are added and removed (the Videos tab, components/editingStyle/ReferenceVideos.tsx). */
  refWhere: "Add a reference by its link, or remove one, under Videos. A video you give the Video editor as a reference is used for that one video and is not kept here.",
} as const;

/** The line under a style's choices that names what it holds and is not saved. Null when everything is saved. */
export function notSavedWords(s: Pick<StartingStyle, "notSaved" | "hasNotes">): string | null {
  const things = [...s.notSaved, ...(s.hasNotes ? ["the style's written notes"] : [])];
  if (!things.length) return null;
  return `Not saved, because your preferences have no place for ${things.length === 1 ? "it" : "them"}: ${things.join("; ")}.`;
}

/**
 * What is said once the saves are over, from what each request answered. `refused`: the choice and the route's own
 * sentence for each one not saved (a sentence that says a change may or may not have been made is kept as it is).
 */
export function startSavedWords(style: Pick<StartingStyle, "label" | "saves">, saved: number, refused: { choice: string; error: string }[], confirmed: boolean): string {
  const total = style.saves.length;
  const where = saved === 1 ? "It is under Your preferences." : "They are under Your preferences.";
  const head = saved === 0 ? `Nothing from the ${style.label} style was saved.`
    : saved === total ? `Saved ${count(saved, "preference")} from the ${style.label} style. ${where}`
    : `Saved ${saved} of ${count(total, "preference")} from the ${style.label} style. ${where}`;
  const why = refused.map((r) => `${r.choice}: ${r.error}`).join(" ");
  const use = saved === 0 ? "" : confirmed ? ` The next new cut reads ${saved === 1 ? "it" : "them"}.` : ` ${saved === 1 ? "It is not" : "None is"} used until you confirm your editing style.`;
  return `${head}${use}${why ? ` ${why}` : ""}`;
}
