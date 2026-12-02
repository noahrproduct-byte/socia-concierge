// Which style system decides the personal side of a cut (Noah, 2026-12-02):
//   "Preserve existing customer behavior until a customer confirms their new
//    Personal Editing DNA profile. Once confirmed, use the new Personal Editing
//    DNA system as the authoritative source of personal editing preferences.
//    Do not maintain two competing style decision systems for the same editing
//    request. Do not silently combine conflicting preferences."
//
// One answer per cut, decided here and nowhere else:
//   legacy  the cut is made exactly as before Phase 3: the style sheet the owner
//           approved, else the look read from the account's Reels
//           (lib/studioClips/styleTemplates.ts), and nothing from the profile
//   dna     the brand's confirmed Personal Editing DNA is the only source of
//           personal preferences; the legacy read is not applied beside it
//
// "dna" needs three things, all of them: the editing knowledge is switched on
// for the account (lib/editingKnowledge/flag.ts: the master switch AND the
// account list), the brand has a profile, and the customer confirmed it. While
// the feature is unfinished the switch keeps every customer on "legacy". Pure.

import type { DnaProfile } from "./types";

export type StyleAuthority = { governs: "legacy" | "dna"; reason: string };

export function styleAuthority(a: { enabled: boolean; profile: Pick<DnaProfile, "confirmedAt"> | null | undefined }): StyleAuthority {
  if (!a.enabled) return { governs: "legacy", reason: "Personal Editing DNA is not switched on for this account." };
  if (!a.profile) return { governs: "legacy", reason: "This brand has no editing profile yet." };
  if (!a.profile.confirmedAt) return { governs: "legacy", reason: "The customer has not confirmed this brand's editing profile." };
  return { governs: "dna", reason: "The customer confirmed this brand's editing profile." };
}
