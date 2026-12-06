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
// What the editor now does with it, and where (lib/studioClips/server.ts
// buildOpportunity): on a post SOCIA suggests from the brand's footage, the
// cut's target length is the range, in place of the model's own and of the
// usual length for its kind of video, so a cut that runs longer than the top
// of the range is trimmed toward it (lib/studioClips/edl.ts trimToMax: shots
// are shortened from the end, never the opening one, and none below the
// shortest a shot may be). The steps after that still run (joins, speech, the
// check of the cut) and can change its length, so the cut can end outside the
// range. What it really runs is said on the cut, with the range, in one note
// written after the last step (lengthNote): the two numbers and nothing else,
// because no reason for a difference holds for every cut.
//
// Only there. A suggested post is the one cut for which nobody asked anything,
// so there is no request the stored length could override. It is NOT held on:
//   - any cut made from a brief (buildFromBrief), whoever wrote the brief.
//     What a person asks for a video beats a stored preference, and whether a
//     brief speaks of the video's length cannot be told without guessing at
//     its words ("a one minute video", "make it short", "a quick teaser").
//     Two narrower rules were tried and both were shown to override a
//     request: reading digits of seconds only (a review reproduced the stored
//     range overriding all three of those), and holding it where the person
//     typed and chose nothing (a brief SOCIA writes on another screen, from
//     Ask SOCIA or a planned post, arrives with nothing typed and still
//     carries what the person asked for there). On a brief cut the stored
//     length stays what it was before this file: guidance for the editing
//     model, which reads it beside the brief;
//   - a cut made again from an existing one (regenerateBuild), which reads no
//     knowledge at all today;
//   - a profile or a preference that is not confirmed, or one decided by a
//     rejection;
//   - a range that is not one a cut can be held to (see usable).
// A shorter cut is not lengthened: a suggested post has no fill step.
//
// It never adds a model call: whether the model is asked again for a very
// short cut is decided from the cut as it would be shaped with no range
// (lib/studioClips/server.ts edlWithFloor).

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

/** Whether a note on a cut is this file's (the pattern lives with the cut's other notes, lib/studioClips/edl.ts, which drops it when a cut is saved after an edit). */
export const isLengthNote = (note: string): boolean => STYLE_LENGTH_NOTE.test(note);

const span = (a: Pick<LengthAim, "min" | "max">) => (a.min === a.max ? `${r1(a.max)} seconds` : `${r1(a.min)} to ${r1(a.max)} seconds`);

/**
 * The one note a cut carries about its length: the range, and what the finished cut runs. Only that. An earlier
 * wording gave a reason ("as long as SOCIA could make it from this footage", "trimmed as far as its shots allow"),
 * and neither holds for every cut: later steps can lengthen a cut that was trimmed, and a cut can be short for
 * reasons the editor does not record. So it says where the cut ended up, which is measured, and no why.
 */
export function lengthNote(aim: Pick<LengthAim, "min" | "max">, cutSec: number): string {
  const runs = r1(cutSec);
  const lead = `Your editing style says your videos run ${span(aim)}.`;
  if (runs > r1(aim.max)) return `${lead} This cut runs ${runs} seconds, which is longer.`;
  if (runs < r1(aim.min)) return `${lead} This cut runs ${runs} seconds, which is shorter.`;
  return `${lead} This cut runs ${runs} seconds.`;
}
