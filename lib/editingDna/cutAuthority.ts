// Which style system decides the personal side of ONE cut, read from the
// database (./authority.ts holds the rule; this reads what it needs). Server
// only.
//
// Asked once when a cut is made, and the answer is handed to everything in
// that cut that needs it, so no part of one cut can see "the existing
// behaviour" while another sees "Personal Editing DNA".
//
// Anything that cannot be read, or is not read in time, is "the existing
// behaviour": the account switch off or unreadable, no server access, no
// brand, a profile that cannot be read, a database that does not answer. With the switch off nothing of Personal Editing DNA is read at all.

import { CUT_RETRIEVAL_TIMEOUT_MS, type HeldBack } from "@/lib/editingKnowledge/cut";
import { editingKnowledgeFor, editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { styleAuthority, type StyleAuthority } from "./authority";
import { DECISION_SOURCE } from "./decisions";
import { getProfile, listSetAside } from "./store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export const AUTHORITY_UNREADABLE = "The brand's editing profile could not be read, so this cut is made as before.";
export const AUTHORITY_SLOW = "The brand's editing profile was not read in time, so this cut is made as before.";

/**
 * `timeoutMs`: how long the answer may take before it is "the existing behaviour". The same limit the cut's own
 * knowledge has (lib/editingKnowledge/cut.ts CUT_RETRIEVAL_TIMEOUT_MS), so asking never holds a cut, or the editor's
 * style panel, up for longer than the knowledge system already could. With the server's setting off the answer is
 * given at once and nothing is read.
 */
export async function personalStyleFor(access: Supa | null | (() => Supa | null), brand: { ownerId: string; wsId: string | null | undefined }, opts: { timeoutMs?: number } = {}): Promise<StyleAuthority> {
  const off = () => styleAuthority({ enabled: false, profile: null });
  // With the server's setting off nothing is needed: not even the server's own access is made (`access` may be a
  // function that makes it, called only past this line).
  if (!editingKnowledgeMasterOn()) return off();
  const decide = async (): Promise<StyleAuthority> => {
    try {
      const svc: Supa | null = typeof access === "function" ? access() : access;
      if (!svc || !brand.wsId || !brand.ownerId) return off();
      if (!(await editingKnowledgeFor(svc, { ownerId: brand.ownerId, wsId: brand.wsId })).on) return off();
      const got = await getProfile({ client: svc, ownerId: brand.ownerId, workspace: { id: brand.wsId } });
      if (!got.ok) return { governs: "legacy", reason: AUTHORITY_UNREADABLE };
      const decided = styleAuthority({ enabled: true, profile: got.data });
      if (decided.governs !== "dna") return decided;
      // The confirmed profile governs: what the customer set aside on the screen is part of it. If the marks cannot
      // be read the cut is not made with a profile that is missing a part; it is made as before.
      const marks = await listSetAside({ client: svc, ownerId: brand.ownerId, workspace: { id: brand.wsId } });
      if (!marks.ok) return { governs: "legacy", reason: AUTHORITY_UNREADABLE };
      return { ...decided, setAside: marks.data.map((m) => ({ preferenceId: m.preferenceId, replacedBy: m.replacedBy })) };
    } catch {
      return { governs: "legacy", reason: AUTHORITY_UNREADABLE };
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<StyleAuthority>((resolve) => { timer = setTimeout(() => resolve({ governs: "legacy", reason: AUTHORITY_SLOW }), opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS); });
  try { return await Promise.race([decide(), late]); } finally { clearTimeout(timer); }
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

/**
 * What a cut governed by the confirmed profile does not read from the brand's preferences: the ones the customer
 * set aside in My Editing Style (taken out, or replaced by another that is still in use). The other half of
 * staging (./staging.ts): under the existing behaviour these marks change nothing and the preferences are read as
 * they always were.
 */
export const SET_ASIDE = {
  inventory: "D63",
  what: "preferences set aside in My Editing Style",
  reason: "the customer took them out or replaced them in My Editing Style, and has confirmed the brand's editing profile",
} as const;

/** Which preferences one cut leaves unread, from the one decision made for that cut (personalStyleFor). */
export function holdBackFor(personal: StyleAuthority): HeldBack | null {
  if (personal.governs !== "dna") return HELD_UNTIL_CONFIRMED;
  return personal.setAside?.length ? { sources: [], marks: personal.setAside, ...SET_ASIDE } : null;
}
