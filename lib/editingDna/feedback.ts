// What a person changed on a cut by hand, kept as evidence (brief section 25,
// "Editing Feedback Foundation"). Pure: two versions of a cut in, the things
// that differ out. Nothing here stores, decides or learns.
//
// The rules the brief sets, and how they are kept:
//   - "A single manual change does not necessarily represent a permanent
//     preference": a change is recorded as a change on one cut, never as a
//     preference. Nothing reads these to set or alter a preference.
//   - "Do not implement uncontrolled automatic preference changes": there is
//     no path from here to the preference store.
//   - "Record other relevant feedback as evidence for future analysis": what
//     is kept is the state of one thing before a save and after it, as the
//     editor holds them. No reason is guessed.
//
// What is compared is a fixed list of things the editor has a setting for
// (FEEDBACK_KINDS). Each has one state per cut: a small value read straight
// from the cut. A thing the list does not name is not recorded, and is not
// said to be unchanged.
//
// This file says what one save changed (stepsBetween). Which of those changes
// count as a person's own hand work, and how the steps of many saves become
// one record per thing, are the store's and the table's (./feedbackStore.ts,
// supabase/editing-dna-feedback.sql).

import { edlDurationSec } from "@/lib/studioClips/edl";
import type { Edl } from "@/lib/studioClips/types";

export const FEEDBACK_KINDS = [
  "font", "caption_font", "text_background", "brand_colour",
  "caption_style", "caption_position", "caption_size", "caption_highlight", "caption_animation", "captions_shown",
  "transitions", "opening_shot", "length", "shots",
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
/** Each kind by its own name, so code that names one spells it here and nowhere else: KIND.font is "font". */
export const KIND = Object.fromEntries(FEEDBACK_KINDS.map((k) => [k, k])) as { readonly [K in FeedbackKind]: K };

/** A state as it is kept: a small value that can be compared and stored as it is. */
export type FeedbackValue = string | number | boolean | null | { [key: string]: string | number | boolean | null };

type Thing = {
  /** What it is, in words, for a sentence: "the font". */
  what: string;
  /** The style path the thing speaks to in the shared schema, when there is one. */
  path: string | null;
  /** The thing's state on a cut. Null: the cut does not have it (no style of its own, no captions to show, no shot). */
  read: (edl: Edl) => FeedbackValue;
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const lower = (s: string | undefined | null): string | null => (typeof s === "string" ? s.toLowerCase() : null);

export const FEEDBACK_THINGS: Record<FeedbackKind, Thing> = {
  font: { what: "the font", path: "typography.font", read: (e) => e.style?.font ?? null },
  // "same_as_text": the captions follow the video's font. Null: they have no face of their own set.
  caption_font: { what: "the captions' font", path: "captions.font", read: (e) => (e.style ? (e.style.captions.followFont ? "same_as_text" : e.style.captions.font ?? null) : null) },
  text_background: { what: "the text background", path: "typography.background", read: (e) => e.style?.textBox ?? null },
  brand_colour: { what: "the brand colour", path: "color.brandColors", read: (e) => lower(e.style?.accent) },
  caption_style: { what: "the caption style", path: "captions.style", read: (e) => e.style?.captions.preset ?? null },
  caption_position: { what: "where the captions sit", path: "captions.placement", read: (e) => e.style?.captions.position ?? null },
  caption_size: { what: "the caption size", path: "captions.sizeFrac", read: (e) => e.style?.captions.size ?? null },
  caption_highlight: { what: "the captions' highlight colour", path: "captions.highlight", read: (e) => lower(e.style?.captions.highlight) },
  // Null: the caption style's own way of coming in.
  caption_animation: { what: "how the captions come in", path: "captions.animation", read: (e) => e.style?.captions.animation ?? null },
  // True: the cut has captions. False: the person switched them off, which the editor stores as no captions and
  // `captionsOff` (lib/studioClips/edl.ts keeps exactly that through a save). Null: the cut has no words to caption
  // and nobody switched anything, so there is nothing to show or hide. A cut that has captions is "shown" whatever
  // else it carries: a leftover `captionsOff` beside captions (a voiceover added after they were switched off) does
  // not make them hidden.
  captions_shown: { what: "whether captions are shown", path: null, read: (e) => (e.captions ? true : e.captionsOff ? false : null) },
  // How each shot after the first comes in, counted by kind. A shot with none set is a hard cut. Null: one shot or none.
  transitions: {
    what: "the transitions", path: "transitions.preferred",
    read: (e) => {
      if (e.segments.length < 2) return null;
      const counts: Record<string, number> = {};
      for (const s of e.segments.slice(1)) { const k = s.transition ?? "cut"; counts[k] = (counts[k] ?? 0) + 1; }
      return Object.fromEntries(Object.keys(counts).sort().map((k) => [k, counts[k]]));
    },
  },
  // Which clip the cut opens on and where in it, to a tenth of a second.
  opening_shot: { what: "the opening shot", path: null, read: (e) => (e.segments[0] ? { clip: e.segments[0].clipId, from: round1(e.segments[0].in) } : null) },
  // The cut's length in seconds, to a tenth: how long the video plays, as the editor and the render count it
  // (lib/studioClips/edl.ts edlDurationSec). A shot that is sped up or slowed counts at its played length and a soft
  // join's overlap is taken off, so this is the length the person sees, not the footage the shots were cut from.
  length: { what: "the length", path: "pacing.durationSec", read: (e) => (e.segments.length ? round1(edlDurationSec(e)) : null) },
  shots: { what: "the number of shots", path: null, read: (e) => e.segments.length },
};

/**
 * How much footage the cut holds, in seconds to a tenth: the sum of what each shot was cut from, whatever speed it
 * plays at. Not the cut's length (that is `length` above). It answers one question only: whether a save changed how
 * much footage is in the cut (a trim, a shot added or taken out), as against a reorder, a split or a new join, which
 * can move the playing time by a few frames without the person changing the length. Never throws.
 */
export function footageSec(e: Edl | null | undefined): number | null {
  if (!e || !Array.isArray(e.segments) || !e.segments.length) return null;
  return round1(e.segments.reduce((t, s) => t + Math.max(0, (Number(s?.out) || 0) - (Number(s?.in) || 0)), 0));
}

/**
 * The things a save names as changed by the person's own hand, read from a request: the listed kinds in it, each
 * once, and nothing else. Anything that is not a list, or names nothing listed, is no kinds at all.
 */
export function handKinds(v: unknown): FeedbackKind[] {
  if (!Array.isArray(v)) return [];
  return FEEDBACK_KINDS.filter((k) => v.includes(k));
}

/** Whether two states are the same state. */
export function sameValue(a: FeedbackValue, b: FeedbackValue): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const [ka, kb] = [Object.keys(a).sort(), Object.keys(b).sort()];
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

export type FeedbackStep = { kind: FeedbackKind; path: string | null; from: FeedbackValue; to: FeedbackValue };

/** What one save changed: each listed thing whose state differs between the cut before the save and the cut as saved. Pure; never throws. */
export function stepsBetween(before: Edl | null | undefined, after: Edl | null | undefined): FeedbackStep[] {
  if (!before || !after || !Array.isArray(before.segments) || !Array.isArray(after.segments)) return [];
  const out: FeedbackStep[] = [];
  for (const kind of FEEDBACK_KINDS) {
    const t = FEEDBACK_THINGS[kind];
    let from: FeedbackValue, to: FeedbackValue;
    try { from = t.read(before); to = t.read(after); } catch { continue; }
    if (!sameValue(from, to)) out.push({ kind, path: t.path, from, to });
  }
  return out;
}
