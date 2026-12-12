// What SOCIA's editor does to a cut after the editing model has proposed it,
// whatever a brand's preferences say: the steps a person is told about before
// they set a range for length or pace (./ownRange.ts EDITOR_ACTS). Pure.
//
// Why this exists: a preference about pace or length is guidance for the
// editing model and sets nothing in the editor, and after the model has spoken
// the editor still reshapes the cut. A person who sets "the first shot lasts 8
// to 10 seconds" must be told that before they set it (the consolidated review
// of 2026-12-05, finding A1; Noah: "Do not present a preference as supported
// simply because the profile can store it").
//
// No final number is promised to a person: a cut passes through several steps
// (lib/studioClips/server.ts `paced`, `edlWithFloor`, `fillCut`, `finishCut`),
// and two attempts to name the editor's limits were each found false in review
// (see EDITOR_ACTS). What is kept here is the pacing pass's own rule for the
// longest it leaves one shot, because the docs state it and a test holds it to
// the pass (./editorLimits.test.ts). It is the limit of ONE step, not of the
// cut: later steps can run a shot on, join pieces of one take and move a cut
// to the end of a word.

import { HOUSE_GENRE_IDS, type HouseGenre } from "@/lib/studioClips/houseStyle";
import { PACING } from "@/lib/studioClips/pacing";

/** Every kind of video a cut can be, and none. */
export const CUT_KINDS: readonly (HouseGenre | undefined)[] = [undefined, ...HOUSE_GENRE_IDS];

/**
 * The longest the pacing pass (applyPacing) leaves one shot before it looks for a word or a pause to stop at, in
 * seconds: by whether anyone speaks in it, whether it is the opening shot, and the kind of video. The editing
 * style does not enter into it. Not the longest a shot can be in a finished cut.
 */
export function shotCapSec(kind: HouseGenre | undefined, speech: boolean, opener: boolean): number {
  const own = kind ? PACING.genreSilentMaxSec[kind] : undefined;
  const cap = speech ? Math.max(PACING.speechMaxSec, own ?? 0) : (own ?? PACING.silentMaxSec);
  return opener && !speech && !own ? Math.min(cap, PACING.openerMaxSec) : cap;
}
