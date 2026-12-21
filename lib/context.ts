// Request context: who is looking, and whose workspace they are looking at.
//
// A person always acts inside their ACTIVE Brand Workspace. When that
// workspace is their own, everything reads and writes as before through
// their session. When it belongs to someone else (they were invited as an
// Admin or Member), the server acts AS THE OWNER through the service-role
// client: every data helper is called with (ctx.client, ctx.ownerId), and
// because those helpers already scope every query to the user id they are
// given, a member sees exactly the owner's workspace and nothing else. No RLS
// policy on any data table is widened, and tokens never reach a member's
// browser because the same server code paths run.
//
// Roles:
//   owner   everything
//   admin   everything in the workspace except plan/billing, deleting the
//           workspace, and changing roles or removing admins
//   member  view everything, use AI (charged to the owner), create drafts;
//           cannot publish, connect/disconnect accounts, or manage members
//
// Server only.

import { cache } from "react";
import { timedFn } from "@/lib/timing";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "./supabase/service";
import { getActiveWorkspace, type Workspace } from "./workspaces";
import { canUseFeature, getEntitlements } from "./entitlements";
import type { WorkspaceRole } from "./team";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export type Ctx = {
  /** The signed-in person. */
  viewerId: string;
  /** Whose data the app reads: the workspace owner (the viewer, unless they are a guest). */
  ownerId: string;
  workspace: Workspace | null;
  role: WorkspaceRole;
  /** The client every data helper should be called with. */
  client: Supa;
  isOwner: boolean;
};

async function resolveContextUncached(supabase: Supa, viewerId: string): Promise<Ctx> {
  const ws = await getActiveWorkspace(supabase, viewerId);
  const asSelf = (workspace: Workspace | null): Ctx => ({ viewerId, ownerId: viewerId, workspace, role: "owner", client: supabase, isOwner: true });
  if (!ws) return asSelf(null);
  if (ws.ownerId === viewerId) return asSelf(ws);
  // A guest in someone else's workspace. Without a service client the server
  // cannot read the owner's data, so the person falls back to their own.
  const svc = createServiceClient();
  if (!svc) return asSelf(null);
  // Guest access lasts only while the owner's plan includes a team: after a
  // downgrade or a cancelled trial the invited people fall back to their own
  // account instead of keeping service-role access to the owner's data.
  const ownerEnt = await getEntitlements(svc, ws.ownerId).catch(() => null);
  if (!ownerEnt || !canUseFeature(ownerEnt, "team")) return asSelf(null);
  return { viewerId, ownerId: ws.ownerId, workspace: ws, role: ws.role === "admin" ? "admin" : "member", client: svc, isOwner: false };
}

/**
 * Memoised per request render: the layout and the page ask for the same
 * context (same request client, same viewer), so the workspace lookups run
 * once. Outside a render (route handlers, jobs) it is a plain call.
 */
export const resolveContext = cache(timedFn("resolveContext", resolveContextUncached));

/**
 * The workspace whose brand fields (niche, brand_name, goals, brand_detail,
 * niche_detail) the app should read and write, or null to use the legacy
 * per-user profile. The DEFAULT workspace keeps using the profile row, so
 * existing single-workspace accounts behave exactly as before; only a second,
 * non-default brand owns its own brand identity. One seam for every brand
 * read/write to consult.
 */
export function brandWorkspace(ctx: Pick<Ctx, "workspace">): Workspace | null {
  return ctx.workspace && !ctx.workspace.isDefault ? ctx.workspace : null;
}

export type Action =
  | "draft"            // make content that stays a draft: upload clips, run the studio, edit and export a cut (members too)
  | "publish"          // schedule / publish content
  | "connect"          // connect or disconnect a social account
  | "invite"           // create invite links, revoke invites
  | "remove_member"    // remove a Member (admins can); removing an Admin is owner-only
  | "change_role"      // owner only
  | "billing"          // plan & billing
  | "delete_workspace" // owner only
  | "manage_workspace" // rename, brand profile
  | "delete_on_platform" // remove a published post from its platform (lib/platformDelete)
  | "assign_work"        // hand a plan post to someone (lib/teamWorkServer)
  | "manage_plans";      // start, replace and change any weekly plan (lib/planPermissions); a member only their own

const ROLE_ACTIONS: Record<WorkspaceRole, Set<Action>> = {
  owner: new Set(["draft", "publish", "connect", "invite", "remove_member", "change_role", "billing", "delete_workspace", "manage_workspace", "delete_on_platform", "assign_work", "manage_plans"]),
  admin: new Set(["draft", "publish", "connect", "invite", "remove_member", "manage_workspace", "delete_on_platform", "assign_work", "manage_plans"]),
  // A member makes drafts (the header of this file): the studio's uploads, cuts and exports are drafts until an owner or admin publishes them.
  member: new Set(["draft"]),
};

export function can(ctx: Pick<Ctx, "role">, action: Action): boolean {
  return ROLE_ACTIONS[ctx.role].has(action);
}

/** Plain sentence for a refused action, for a 403 body. */
export function forbiddenCopy(action: Action): string {
  switch (action) {
    case "draft": return "Only people in this workspace can make drafts here.";
    case "publish": return "Only the workspace owner or an admin can publish.";
    case "connect": return "Only the workspace owner or an admin can connect or disconnect accounts.";
    case "invite": return "Only the workspace owner or an admin can invite people.";
    case "remove_member": return "Only the workspace owner or an admin can remove members.";
    case "change_role": return "Only the workspace owner can change roles.";
    case "billing": return "Only the workspace owner can change the plan.";
    case "delete_workspace": return "Only the workspace owner can delete a workspace.";
    case "manage_workspace": return "Only the workspace owner or an admin can change workspace settings.";
    case "delete_on_platform": return "Only the workspace owner or an admin can delete a post from a platform.";
    case "assign_work": return "Only the workspace owner or an admin can hand out the plan's videos.";
    case "manage_plans": return "Only the workspace owner or an admin can change a plan someone else made.";
  }
}

/**
 * The key part for per-brand caches in niche_trends ("saved:<scope>",
 * "analysis:<scope>:<url>"). It always starts with the owner's id, which the
 * table's row policy requires; a non-default brand adds its workspace id. A
 * key of only the workspace id was refused for the owner's own session.
 */
export function nicheScopeId(ctx: Pick<Ctx, "ownerId" | "workspace">): string {
  const ws = brandWorkspace(ctx);
  return ws ? `${ctx.ownerId}:${ws.id}` : ctx.ownerId;
}
