// Whether a preference for one of a brand's own kinds of video may be WRITTEN
// (./kindScope.ts for what a kind entry is). Server only: it reads a setting.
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

export const KINDS_NOT_ON = "Preferences for one kind of video are not switched on yet. Nothing was changed.";
export const kindsOn = (raw: string | undefined = process.env.EDITING_DNA_KINDS): boolean => raw === "1";
