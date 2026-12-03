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
//     is kept is the state of one thing before the person touched it and its
//     state now, as the editor holds them. No reason is guessed.
//
// What is compared is a fixed list of things the editor has a setting for
// (FEEDBACK_KINDS). Each has one state per cut: a small value read straight
// from the cut. A thing the list does not name is not recorded, and is not
// said to be unchanged.
//
// A cut is saved many times while a person works on it, so what is kept for a
// thing is its NET change on that cut: its state before the person's first
// change and its state now. Undoing a change back to where it started removes
// the record (netChanges below): the person did not, in the end, change it.

import type { Edl } from "@/lib/studioClips/types";

export const FEEDBACK_KINDS = [
  "font", "caption_font", "text_background", "brand_colour",
  "caption_style", "caption_position", "caption_size", "caption_highlight", "caption_animation", "captions_shown",
  "transitions", "opening_shot", "length", "shots",
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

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
  // Null: the cut has no words to caption, so there is nothing to show or hide.
  captions_shown: { what: "whether captions are shown", path: null, read: (e) => (e.captions ? !e.captionsOff : null) },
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
  // The cut's length in seconds, to a tenth: the sum of its shots.
  length: { what: "the length", path: "pacing.durationSec", read: (e) => (e.segments.length ? round1(e.segments.reduce((t, s) => t + Math.max(0, s.out - s.in), 0)) : null) },
  shots: { what: "the number of shots", path: null, read: (e) => e.segments.length },
};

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

/** What is kept for one thing on one cut: where it started and where it is now. */
export type NetChange = { kind: FeedbackKind; from: FeedbackValue; to: FeedbackValue; changes: number };
export type NetOp =
  | { op: "insert"; kind: FeedbackKind; path: string | null; from: FeedbackValue; to: FeedbackValue }
  | { op: "update"; kind: FeedbackKind; to: FeedbackValue; changes: number }
  /** The person put it back where it started: in the end they did not change it. */
  | { op: "delete"; kind: FeedbackKind };

/**
 * What to write after a save, given what is already kept for the cut. A thing changed for the first time is kept with
 * the state it had before; changed again, only where it is now moves; brought back to where it started, its record
 * goes. Pure.
 */
export function netChanges(kept: readonly NetChange[], steps: readonly FeedbackStep[]): NetOp[] {
  const by = new Map(kept.map((k) => [k.kind, k]));
  const ops: NetOp[] = [];
  for (const s of steps) {
    const had = by.get(s.kind);
    if (!had) { ops.push({ op: "insert", kind: s.kind, path: s.path, from: s.from, to: s.to }); continue; }
    if (sameValue(had.from, s.to)) ops.push({ op: "delete", kind: s.kind });
    else if (!sameValue(had.to, s.to)) ops.push({ op: "update", kind: s.kind, to: s.to, changes: had.changes + 1 });
  }
  return ops;
}
