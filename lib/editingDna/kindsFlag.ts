// Whether a brand's style can be answered for one of its own kinds of video
// (Phase 3, Personal Editing DNA, slice "kinds"). Pure; safe on the server only
// (it reads the server's setting).
//
// EDITING_DNA_KINDS is read at the moment of use, like EDITING_DNA_LOOK
// (./studyLook.ts studyLookOn): "1" is on, anything else (unset included) is
// off. Off, nothing by kind can be answered: the preferences route refuses a
// body that names a kind with KINDS_OFF and changes nothing, and the screen
// shows a kind's findings read only. A kind's findings are shown either way;
// they are counting over what is already stored.
//
// On, an answer for a kind is still refused by the database until the owner
// runs supabase/editing-dna-kinds.sql (the check on editing_preferences.formats
// refuses every kind entry before it); the refusal is said with the same
// sentence (./decisions.ts).

import { CUTS_NAME_KINDS } from "@/lib/editingKnowledge/kindScope";

/** The server's setting, read at the moment of use. On only when it is exactly 1. */
export function kindsOn(raw: string | undefined = process.env.EDITING_DNA_KINDS): boolean {
  return raw?.trim() === "1";
}

/**
 * Whether any cut names a kind of video now: a place that starts a cut passes one (kindScope.ts CUTS_NAME_KINDS),
 * and the setting is on (with it off, the brief route ignores a kind). The screen's level sentences follow this and
 * nothing else, so they never promise a reading no cut makes.
 */
export const cutsNameKinds = (raw: string | undefined = process.env.EDITING_DNA_KINDS): boolean => CUTS_NAME_KINDS.brief && kindsOn(raw);

/** Said for any answer, or change of numbers, for one kind of video while that is not switched on, or while the database refuses it. */
export const KINDS_OFF = "Answers for one kind of video are not switched on yet. Nothing was changed.";
/**
 * Said where one of the three choices for a conflict (keep mine, use discovered, customize) is sent for one kind of
 * video: the choice is kept by path for the whole brand (editing_dna_kept), so it is not made for one kind.
 */
export const KIND_BRAND_ONLY = "Keeping your own preference, using what SOCIA found in its place and setting your own numbers are for the brand as a whole, not for one kind of video. Nothing was changed.";
