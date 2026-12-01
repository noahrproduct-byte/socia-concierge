// The editing knowledge switch, account by account (Phase 2 plan, "Feature flag";
// P25.1, Noah 2026-12-01: "a narrow account-specific rollout mechanism").
// Server only.
//
// One function answers "is editing knowledge on for this cut": editingKnowledgeFor.
// It is on only when BOTH hold:
//   1. the master switch: EDITING_KNOWLEDGE=1 on the server (read inline at the
//      moment of use, like lib/tiktokAuth.ts). Off, nothing is read, not even
//      the account list, and the editor sends the model exactly what it sent
//      before (lib/studioClips/opportunityEdl.parity.test.ts). Changing it needs a
//      redeploy. It can no longer turn the system on for every customer by itself.
//   2. the account that owns the brand is on the list
//      (public.editing_knowledge_accounts, supabase/editing-knowledge-rollout.sql),
//      read with the service role on every cut, no cache: adding or removing a
//      row takes effect on the next cut, with no redeploy. The table has row
//      level security on and no policy, and is revoked from anon and
//      authenticated, so no customer session can read or write it.
//
// The account is the brand's owner as the database records it
// (workspaces.owner_id), not a value from the request: a team member in a listed
// owner's brand gets it; the same person in a brand of an owner who is not listed
// does not. If the caller's owner and the workspace's owner differ, it is off.
// Anything that cannot be read is off (fails closed).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/**
 * The master switch alone. Never decides a cut by itself: use editingKnowledgeFor.
 * Exported for the admin page, which shows the server's setting.
 */
export function editingKnowledgeMasterOn(): boolean {
  return process.env.EDITING_KNOWLEDGE?.trim() === "1";
}

export type EditingKnowledgeReason =
  | "master_off" // EDITING_KNOWLEDGE is not 1 on this server
  | "no_brand" // the cut has no brand or no owner
  | "no_server_access" // no service-role client, so the list cannot be read
  | "brand_not_found" // no workspace has that id
  | "owner_mismatch" // the workspace belongs to another account than the caller's owner
  | "read_failed" // the workspace or the list could not be read
  | "not_listed" // the owner is not on the list
  | "listed"; // on

export type EditingKnowledgeAccess = { on: boolean; reason: EditingKnowledgeReason; why: string };

export const ACCESS_WHY: Record<EditingKnowledgeReason, string> = {
  master_off: "EDITING_KNOWLEDGE is not 1 on this server, so it is off for every account.",
  no_brand: "The cut has no brand.",
  no_server_access: "The service-role key is not set on this server, so the account list cannot be read.",
  brand_not_found: "No workspace has this id.",
  owner_mismatch: "This brand belongs to a different account than the one the cut was made for.",
  read_failed: "The brand or the account list could not be read.",
  not_listed: "The brand's owner is not on the editing knowledge account list.",
  listed: "EDITING_KNOWLEDGE is 1 on this server and the brand's owner is on the editing knowledge account list.",
};

const answer = (reason: EditingKnowledgeReason): EditingKnowledgeAccess => ({ on: reason === "listed", reason, why: ACCESS_WHY[reason] });

/**
 * Whether the AI editor reads the editing knowledge for this brand. `svc` is the
 * service-role client (null: not configured, off). `brand.ownerId` is the
 * caller's workspace owner (lib/context.ts ownerId), `brand.wsId` the brand.
 * The two reads run one after the other and only when the master switch is on.
 */
export async function editingKnowledgeFor(svc: Supa | null, brand: { ownerId: string | null | undefined; wsId: string | null | undefined }): Promise<EditingKnowledgeAccess> {
  if (!editingKnowledgeMasterOn()) return answer("master_off");
  if (!brand.ownerId || !brand.wsId) return answer("no_brand");
  if (!svc) return answer("no_server_access");
  try {
    const ws = await svc.from("workspaces").select("owner_id").eq("id", brand.wsId).maybeSingle();
    if (ws.error) {
      console.error("[editing-knowledge] the brand could not be read for the rollout check; off:", ws.error.message);
      return answer("read_failed");
    }
    const owner = (ws.data as { owner_id?: string } | null)?.owner_id;
    if (!owner) return answer("brand_not_found");
    if (owner !== brand.ownerId) return answer("owner_mismatch");
    const row = await svc.from("editing_knowledge_accounts").select("user_id").eq("user_id", owner).maybeSingle();
    if (row.error) {
      console.error("[editing-knowledge] the account list could not be read; off:", row.error.message);
      return answer("read_failed");
    }
    return answer((row.data as { user_id?: string } | null)?.user_id === owner ? "listed" : "not_listed");
  } catch (e) {
    console.error("[editing-knowledge] the rollout check failed; off:", (e as Error)?.message ?? e);
    return answer("read_failed");
  }
}
