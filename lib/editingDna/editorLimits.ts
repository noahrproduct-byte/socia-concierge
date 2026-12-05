// The limits SOCIA's editor keeps on shot lengths whatever a brand's
// preferences say (lib/studioClips/pacing.ts applyPacing, run on every cut
// SOCIA makes after the editing model has proposed it). Read from the editor's
// own tables, so what a person is told about them cannot drift from what the
// editor does. Pure.
//
// Why this exists: a preference about pace is guidance for the editing model
// and sets nothing in the editor, and after the model has spoken the editor
// still shortens long shots by these limits. A person who sets "the first
// shot lasts 8 to 10 seconds" must be told that before they set it (the
// consolidated review of 2026-12-05, finding A1; Noah: "Do not present a
// preference as supported simply because the profile can store it").

import { PACING } from "@/lib/studioClips/pacing";
import { EDIT_STYLES } from "@/lib/studioClips/profiles";

export type PaceLimits = {
  /** The longest an opening shot is left, in seconds: the lowest and the highest of the editing styles' own limits. */
  opener: readonly [number, number];
  /** The longest a shot with no speech is left. The high end is the longest any kind of video is allowed (a one-take). */
  silent: readonly [number, number];
  /** The longest a shot with speech is left. */
  speech: readonly [number, number];
};

const span = (xs: number[]): readonly [number, number] => [Math.min(...xs), Math.max(...xs)];

export function editorPaceLimits(): PaceLimits {
  const styles = Object.values(EDIT_STYLES).map((s) => s.pacing);
  return {
    opener: span([PACING.openerMaxSec, ...styles.map((p) => p.openerMaxSec)]),
    silent: span([PACING.silentMaxSec, ...styles.map((p) => p.silentMaxSec), ...Object.values(PACING.genreSilentMaxSec)]),
    speech: span([PACING.speechMaxSec, ...styles.map((p) => p.speechMaxSec)]),
  };
}
