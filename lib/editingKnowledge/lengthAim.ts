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
//     has more of the person's footage added toward it
//     (lib/studioClips/reference.ts fillCut, with the bottom of the range as
//     its floor in place of the usual one). The fill does not always reach it:
//     it adds each clip's best moment and runs shots on a little, and a later
//     check can take a repeated moment out again.
// The steps after that still run (joins, speech, the check of the cut), and
// they can let a sentence finish or tighten a pause, so the cut can end a
// little outside the range. What it really runs is said on the cut, with the
// range, in one note written after the last step (lengthNote): the two numbers
// and nothing else, because no reason for a difference holds for every cut.
//
// When it does NOT apply, and the cut is made exactly as before:
//   - the person said anything of their own for this video: words they wrote,
//     or settings they chose. What a person asks for a video beats a stored
//     preference, and whether their words speak of its length cannot be told
//     without guessing at them ("a one minute video", "make it short", "a
//     quick teaser" name no number a reader of digits would find). A first
//     version read only digits of seconds, and a review showed the stored
//     range then overriding all three. So nothing is read: with any words or
//     chosen settings of the person's, the stored length stays what it was
//     before this file, guidance for the editing model, which reads both.
//     It applies to the posts SOCIA suggests from the footage, and to a brief
//     SOCIA wrote with nothing typed or chosen by the person;
//   - they gave a reference video or a voiceover: the length is the
//     reference's or the voiceover's;
//   - the profile is not confirmed, the preference is not confirmed, or it was
//     decided by a rejection;
//   - the range is not one a cut can be held to (see usable);
//   - a cut that is made again from an existing one (regenerateBuild), which
//     reads no knowledge at all today.
// It is not skipped for a look the person chose (a ready-made style): a look is
// not a length.

import { STYLE_LENGTH_NOTE } from "@/lib/studioClips/edl";
import { decidedByRejection } from "./conflicts";
import { APPLIED_RANKS, LENGTH_PATH } from "./personalize";
import type { EditingContextPackage, Provenance } from "./types";

export const LENGTH_AIM = {
  /** A range whose top is under this is not held: no cut SOCIA makes is that short. */
  minTopSec: 3,
  /** ... and the longest a range's top may be: the longest length a customer can set on My editing style (lib/editingDna/ownRange.ts), so no range they can make is left out for being long. */
  maxTopSec: 3600,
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
 * The length this cut is held to, or null when it is made as before. `ownWords`: whether the person said anything
 * of their own for this video, in words or in settings they chose (lib/studioClips/briefParts.ts settingsOf);
 * `reference` and `voiceover`: whether they gave one. Any of the three and the stored length is not held.
 */
export function lengthAimFor(knowledge: { pkg: Pick<EditingContextPackage, "decisions"> } | null | undefined, cut: { ownWords: boolean; reference: boolean; voiceover: boolean }): LengthAim | null {
  if (!knowledge || cut.ownWords || cut.reference || cut.voiceover) return null;
  return lengthAimOf(knowledge.pkg);
}

/** Whether a note on a cut is this file's (the pattern lives with the cut's other notes, lib/studioClips/edl.ts, which drops it when a cut is saved after an edit). */
export const isLengthNote = (note: string): boolean => STYLE_LENGTH_NOTE.test(note);

const span = (a: Pick<LengthAim, "min" | "max">) => (a.min === a.max ? `${r1(a.max)} seconds` : `${r1(a.min)} to ${r1(a.max)} seconds`);

/**
 * The one note a cut carries about its length: the range, and what the finished cut runs. Only that. An earlier
 * wording gave a reason ("as long as SOCIA could make it from this footage", "trimmed as far as its shots allow"),
 * and neither holds for every cut: the fill can stop short of what the footage has, and later steps can lengthen a
 * cut that was trimmed. So it says where the cut ended up, which is measured, and no why.
 */
export function lengthNote(aim: Pick<LengthAim, "min" | "max">, cutSec: number): string {
  const runs = r1(cutSec);
  const lead = `Your editing style says your videos run ${span(aim)}.`;
  if (runs > r1(aim.max)) return `${lead} This cut runs ${runs} seconds, which is longer.`;
  if (runs < r1(aim.min)) return `${lead} This cut runs ${runs} seconds, which is shorter.`;
  return `${lead} This cut runs ${runs} seconds.`;
}
