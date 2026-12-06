// What is staged on the My Editing Style screen, and when it takes effect
// (Noah, 2026-12-05): "Changes made while preparing an unconfirmed Personal
// Editing DNA profile must remain staged until the customer confirms the
// profile. Do not allow profile preparation to silently change existing
// editing behavior. Once a profile is confirmed, customers should be able to
// modify individual preferences and apply them by explicitly saving the
// changes, without reconfirming the entire profile." Pure.
//
// Two things make that true, and neither touches a preference a cut already
// reads:
//   - what is MADE on the screen (an answer, a range added or changed) carries
//     one of the screen's own sources, and a cut under the existing behaviour
//     does not read those (./cutAuthority.ts HELD_UNTIL_CONFIRMED);
//   - what is TAKEN OUT or REPLACED on the screen is not removed or changed.
//     It gets a mark (./store.ts setAsidePreference), and a cut leaves a
//     marked preference unread only while the confirmed profile governs it.
// So before confirmation a cut is made exactly as before, whatever was done
// on the screen; after it, both halves apply together to the next cut; and
// taking the confirmation back returns every cut to what it was.
//
// A preference that was itself made on the screen is not staged this way:
// no cut reads it before confirmation, so removing it changes nothing then,
// and after confirmation removing it is the customer's explicit act.

import type { Preference } from "@/lib/editingKnowledge/types";
import type { SetAsideMark } from "./store";

type Row = Pick<Preference, "id" | "status">;

/**
 * The marks that hold: the preference they name is still part of the brand, and a "replaced" mark's replacement
 * is too. A replacement the customer has since removed no longer stands in for anything, so what it replaced
 * comes back by itself.
 */
export function marksInForce(marks: SetAsideMark[], preferences: Row[]): SetAsideMark[] {
  const active = new Set(preferences.filter((p) => p.status === "active").map((p) => p.id));
  return marks.filter((m) => active.has(m.preferenceId) && (m.reason === "removed" || (m.replacedBy != null && active.has(m.replacedBy))));
}

/** The ids a cut governed by the confirmed profile leaves unread. */
export const setAsideIds = (marks: SetAsideMark[], preferences: Row[]): string[] => marksInForce(marks, preferences).map((m) => m.preferenceId).sort();

/**
 * How one preference stands on the screen:
 *   used      a cut reads it today
 *   held      made on the screen; read once the profile is confirmed
 *   leaving   set aside while the profile is not confirmed: still read today, not read once it is confirmed
 *   set_aside set aside under a confirmed profile: no longer read
 */
export type Standing = "used" | "held" | "leaving" | "set_aside";
export function standingOf(p: { madeHere: boolean; setAside: boolean }, confirmed: boolean): Standing {
  // One made on the screen is read by no cut before confirmation, so set aside it is never "still used today".
  if (p.setAside) return confirmed || p.madeHere ? "set_aside" : "leaving";
  return p.madeHere && !confirmed ? "held" : "used";
}
