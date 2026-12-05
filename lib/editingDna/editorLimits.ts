// What SOCIA's editor does to shot lengths and to a cut's length whatever a
// brand's preferences say, after the editing model has proposed a cut
// (lib/studioClips/server.ts `paced`: house style, then pacing). Pure.
//
// Why this exists: a preference about pace or length is guidance for the
// editing model and sets nothing in the editor, and after the model has spoken
// the editor still shortens long shots and can trim the cut. A person who
// sets "the first shot lasts 8 to 10 seconds" must be told that before they
// set it (the consolidated review of 2026-12-05, finding A1; Noah: "Do not
// present a preference as supported simply because the profile can store it").
//
// The first version of this file read the limits from the editing styles' own
// pacing tables. The pacing pass does not use those for its longest lengths:
// it uses its global numbers and one allowance for two kinds of video
// (applyPacing, lib/studioClips/pacing.ts), so the numbers told to a person
// were not the editor's. `shotCapSec` below is that rule, written once more,
// and `editorLimits.test.ts` holds it to the pacing pass itself by running
// applyPacing on a cut for every editing style and every kind of video, with
// and without speech, for the opening shot and a later one. The length a cut
// is trimmed to is read from the house style's own table, which is the number
// applyHouseStyle uses, and the test runs that too.

import { HOUSE_GENRE_IDS, HOUSE_PACING, type HouseGenre } from "@/lib/studioClips/houseStyle";
import { PACING } from "@/lib/studioClips/pacing";

/** Every kind of video a cut can be, and none. */
export const CUT_KINDS: readonly (HouseGenre | undefined)[] = [undefined, ...HOUSE_GENRE_IDS];

/**
 * The longest the pacing pass leaves one shot, in seconds: by whether anyone speaks in it, whether it is the
 * opening shot, and the kind of video. The editing style does not enter into it.
 */
export function shotCapSec(kind: HouseGenre | undefined, speech: boolean, opener: boolean): number {
  const own = kind ? PACING.genreSilentMaxSec[kind] : undefined;
  const cap = speech ? Math.max(PACING.speechMaxSec, own ?? 0) : (own ?? PACING.silentMaxSec);
  return opener && !speech && !own ? Math.min(cap, PACING.openerMaxSec) : cap;
}

export type PaceLimits = {
  /** The longest a shot with no speech is left: the lowest and the highest across the kinds of video. */
  silent: readonly [number, number];
  /** The longest a shot with speech is left. */
  speech: readonly [number, number];
  /** The same two for the opening shot. */
  openerSilent: readonly [number, number];
  openerSpeech: readonly [number, number];
  /** The shortest an opening shot is left, where its clip has that much. */
  openerMinSec: number;
  /**
   * The longest a cut is left when it has a kind and was made without the person's own prompt, reference or
   * voiceover: the lowest and the highest of the kinds' own lengths (lib/studioClips/houseStyle.ts, rule 4).
   */
  lengthTop: readonly [number, number];
};

const span = (xs: number[]): readonly [number, number] => [Math.min(...xs), Math.max(...xs)];

export function editorPaceLimits(): PaceLimits {
  const over = (speech: boolean, opener: boolean) => span(CUT_KINDS.map((k) => shotCapSec(k, speech, opener)));
  return {
    silent: over(false, false),
    speech: over(true, false),
    openerSilent: over(false, true),
    openerSpeech: over(true, true),
    openerMinSec: PACING.openerMinSec,
    lengthTop: span(HOUSE_GENRE_IDS.map((k) => HOUSE_PACING[k].lengthSec[1])),
  };
}
