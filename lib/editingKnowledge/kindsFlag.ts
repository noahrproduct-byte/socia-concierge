// Whether a preference for one of a brand's own kinds of video may be WRITTEN
// (./kindScope.ts for what a kind entry is), and whether a cut made from a
// brief may name a kind (lib/editingDna/cutKinds.ts: off, nothing is offered
// and the brief route ignores a kind). Server only: it reads a setting.
//
// Read at the moment of use; "1" is on, anything else is off, and it is set
// nowhere. Off, the store refuses to write a kind entry (./store.ts), before
// the database is asked, so no row of that sort can be made through the
// product and nothing a person reads has to speak of one. This covers the
// product's own writes only: an owner's session may write its own rows to the
// table directly, and there only the database's check stops a kind entry. So
// supabase/editing-dna-kinds.sql, which lifts that check, must stay unrun
// until the screen words a kind row in every place. What READS a kind
// entry (retrieval, the screen's words for a row that already exists) does
// not ask this: a stored row is handled whatever this says.
//
// It is switched on only together with supabase/editing-dna-kinds.sql (which
// lets the database hold one) and the screen that words such a row in every
// place it can appear.

import { CUTS_NAME_KINDS } from "./kindScope";

export const KINDS_NOT_ON = "Preferences for one kind of video are not switched on yet. Nothing was changed.";
export const kindsOn = (raw: string | undefined = process.env.EDITING_DNA_KINDS): boolean => raw === "1";

/**
 * Whether cuts can name a kind of video now: a place that starts a cut passes one (./kindScope.ts CUTS_NAME_KINDS),
 * and the setting is on (with it off, the brief route ignores a kind). For one brand it holds only once its editing
 * profile is confirmed (the chooser offers no kind before: lib/editingDna/cutKinds.ts), which the view adds
 * (lib/editingDna/profileView.ts KindsOpts). The screen's level sentences and its lines about whether a cut reads a
 * preference follow these and nothing else; this is read by the routes and loaders and handed to the view as a boolean.
 */
export const cutsNameKinds = (raw: string | undefined = process.env.EDITING_DNA_KINDS): boolean => CUTS_NAME_KINDS.brief && kindsOn(raw);

/** Said for an answer, or a change of numbers, for one kind of video while that is not switched on, or while the database refuses the row (supabase/editing-dna-kinds.sql not run). */
export const KINDS_OFF = "Answers for one kind of video are not switched on yet. Nothing was changed.";
/**
 * Said where one of the three choices for a conflict (keep mine, use discovered, customize) is sent for one kind of
 * video: the choice is kept by path for the whole brand (editing_dna_kept), so it is not made for one kind.
 */
export const KIND_BRAND_ONLY = "Keeping your own preference, using what SOCIA found in its place and setting your own numbers are for the brand as a whole, not for one kind of video. Nothing was changed.";
