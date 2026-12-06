// A confirmed length for the brand's videos, held on a cut (Phase 3, workstream
// D, item D1): the first thing a customer confirms about pace that changes a
// cut and is not only read by the editing model. Pure.
//
// Noah, 2026-12-05: "Continue toward ... meaningful editor integration."
//
// What it is. A customer's confirmed range for how long their videos run (the
// style path pacing.durationSec, set or confirmed on My editing style) reaches
// a cut as a decision of its knowledge package, like every confirmed
// preference (./retrieve.ts), and only once the editing profile is confirmed
// (lib/editingDna/cutAuthority.ts). Until this file, nothing in the editor
// aimed at it: the model read it as a line of guidance and the editor then
// shaped the cut by rules of its own.
//
// What the editor now does with it (lib/studioClips/server.ts):
//   - the cut's target length is the range, in place of the model's own and of
//     the usual length for its kind of video, so a cut that runs longer than
//     the top of the range is trimmed to it (lib/studioClips/edl.ts
//     trimToMax: shots are shortened from the end, never the opening one, and
//     none below the shortest a shot may be);
//   - on a cut made from a brief, a cut shorter than the bottom of the range
//     is filled toward it with more of the person's footage, as far as the
//     footage allows (lib/studioClips/reference.ts fillCut).
// The steps after that still run (joins, speech, the check of the cut), and
// they can let a sentence finish or tighten a pause, so the cut can end a
// little outside the range. What it really runs is said on the cut, with the
// range, in one note (lengthNote): nothing is claimed that was not measured.
//
// When it does NOT apply, and the cut is made exactly as before:
//   - the person asked for a length for this video, in their words or the
//     settings they chose (the current instruction beats a stored preference);
//   - they gave a reference video or a voiceover: the length is the
//     reference's or the voiceover's;
//   - the profile is not confirmed, the preference is not confirmed, or it was
//     decided by a rejection;
//   - the range is not one a cut can be held to (see usable);
//   - a cut that is made again from an existing one (regenerateBuild), which
//     reads no knowledge at all today.
// It is not skipped for a look the person chose (a ready-made style): a look is
// not a length.

import { decidedByRejection } from "./conflicts";
import { APPLIED_RANKS, LENGTH_PATH } from "./personalize";
import type { EditingContextPackage, Provenance } from "./types";

export const LENGTH_AIM = {
  /** A range whose top is under this is not held: no cut SOCIA makes is that short. */
  minTopSec: 3,
  /** ... and one whose top is over this is not held either: it is past anything the editor is asked to make. */
  maxTopSec: 600,
} as const;

export type LengthAim = { min: number; max: number; provenance: Provenance };

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A range a cut can be held to: two numbers in order, the top inside what the editor makes. */
function usable(v: unknown): { min: number; max: number } | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { min, max } = v as { min?: unknown; max?: unknown };
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (min < 0 || max < min || max < LENGTH_AIM.minTopSec || max > LENGTH_AIM.maxTopSec) return null;
  return { min, max };
}

/** The confirmed length range in a cut's knowledge, or null: decided by a confirmed preference or this project's instruction, not by a rejection. */
export function lengthAimOf(pkg: Pick<EditingContextPackage, "decisions"> | null | undefined): LengthAim | null {
  const d = pkg?.decisions.find((x) => x.path === LENGTH_PATH);
  if (!d || decidedByRejection(d) || !APPLIED_RANKS.includes(d.winner.rank) || d.winner.provenance.confidence !== "confirmed") return null;
  const range = usable(d.winner.value);
  return range ? { ...range, provenance: d.winner.provenance } : null;
}

/**
 * The length this cut is held to, or null when it is made as before. `askedSec`: the length the person asked for
 * this video, where they asked for one (lib/studioClips/profiles.ts askedSeconds over their words and the settings
 * they chose); `reference` and `voiceover`: whether they gave one.
 */
export function lengthAimFor(knowledge: { pkg: Pick<EditingContextPackage, "decisions"> } | null | undefined, cut: { askedSec: number | null; reference: boolean; voiceover: boolean }): LengthAim | null {
  if (!knowledge || cut.askedSec != null || cut.reference || cut.voiceover) return null;
  return lengthAimOf(knowledge.pkg);
}

const LENGTH_NOTE = /^Your editing style says your videos run /;
/** Whether a note on a cut is this file's. */
export const isLengthNote = (note: string): boolean => LENGTH_NOTE.test(note);

const span = (a: Pick<LengthAim, "min" | "max">) => (a.min === a.max ? `${r1(a.max)} seconds` : `${r1(a.min)} to ${r1(a.max)} seconds`);

/**
 * The one note a cut carries about its length, from what the cut really runs once every step is done. Inside the
 * range it says so. Outside it, it says by how the cut ended up there, without a reason it cannot know.
 */
export function lengthNote(aim: Pick<LengthAim, "min" | "max">, cutSec: number, opts: { /** Whether more footage was added to reach the range (a cut made from a brief). */ filled: boolean }): string {
  const runs = r1(cutSec);
  const lead = `Your editing style says your videos run ${span(aim)}.`;
  if (runs > r1(aim.max)) return `${lead} This cut runs ${runs} seconds: SOCIA trimmed it as far as its shots and their sentences allow.`;
  if (runs < r1(aim.min)) return opts.filled
    ? `${lead} This cut runs ${runs} seconds: that is as long as SOCIA could make it from this footage.`
    : `${lead} This cut runs ${runs} seconds, which is shorter: SOCIA trims a cut to your length, and does not add footage to a cut it suggested itself.`;
  return `${lead} SOCIA held this cut to that: it runs ${runs} seconds.`;
}
