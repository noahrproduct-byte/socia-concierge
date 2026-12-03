// Which style system decides the personal side of ONE cut, read from the
// database (./authority.ts holds the rule; this reads what it needs). Server
// only.
//
// Asked once when a cut is made, and the answer is handed to everything in
// that cut that needs it, so no part of one cut can see "the existing
// behaviour" while another sees "Personal Editing DNA".
//
// Anything that cannot be read is "the existing behaviour": the account
// switch off or unreadable, no server access, no brand, a profile that cannot
// be read. With the switch off nothing of Personal Editing DNA is read at all.

import { editingKnowledgeFor } from "@/lib/editingKnowledge/flag";
import { styleAuthority, type StyleAuthority } from "./authority";
import { DECISION_SOURCE } from "./decisions";
import { getProfile } from "./store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export const AUTHORITY_UNREADABLE = "The brand's editing profile could not be read, so this cut is made as before.";

export async function personalStyleFor(svc: Supa | null, brand: { ownerId: string; wsId: string | null | undefined }): Promise<StyleAuthority> {
  const off = () => styleAuthority({ enabled: false, profile: null });
  try {
    if (!svc || !brand.wsId || !brand.ownerId) return off();
    if (!(await editingKnowledgeFor(svc, { ownerId: brand.ownerId, wsId: brand.wsId })).on) return off();
    const got = await getProfile({ client: svc, ownerId: brand.ownerId, workspace: { id: brand.wsId } });
    if (!got.ok) return { governs: "legacy", reason: AUTHORITY_UNREADABLE };
    return styleAuthority({ enabled: true, profile: got.data });
  } catch {
    return { governs: "legacy", reason: AUTHORITY_UNREADABLE };
  }
}

/**
 * The look SOCIA read from the account's Reels (lib/videoStyle.ts), as a cut may use it. Under the existing behaviour:
 * as it is. Once the confirmed profile governs: only if the owner or an Admin saved it (confirmed_at, the same test
 * as the brand's Video style card); a read nobody saved is not handed to the cut as SOCIA's guidance or as its
 * starting look beside the profile. One rule for the route that makes a cut and the route that tells the editor
 * which style is in force.
 */
export function ownLookFor<T extends { confirmed_at?: string | null }>(personal: Pick<StyleAuthority, "governs">, read: T | null | undefined): T | null {
  if (!read) return null;
  return personal.governs === "dna" && !read.confirmed_at ? null : read;
}

/**
 * What a cut made under the existing behaviour does not read from the brand's
 * preferences: the ones that exist because of My Editing Style. They are the
 * customer's profile, and the profile governs nothing until the customer has
 * confirmed it (Noah, 2026-12-01: "Preserve existing customer behavior until a
 * customer confirms their new Personal Editing DNA profile"). Once it is
 * confirmed they are read like any other preference of the brand.
 */
export const HELD_UNTIL_CONFIRMED = {
  sources: Object.values(DECISION_SOURCE) as readonly string[],
  inventory: "D62",
  what: "preferences made in My Editing Style",
  reason: "the customer has not confirmed the brand's editing profile, so what they have set in My Editing Style is not used on a cut yet",
} as const;
