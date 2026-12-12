// Request plumbing shared by the Build-from-Clips routes: who is asking, in
// which workspace, and whether their role may change things.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext, can, forbiddenCopy, type Ctx } from "@/lib/context";

export type StudioRequest = { ok: true; ctx: Ctx; viewerId: string } | { ok: false; res: NextResponse };

export async function studioRequest(): Promise<StudioRequest> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, res: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  const ctx = await resolveContext(supabase, user.id);
  return { ok: true, ctx, viewerId: user.id };
}

/** Creating projects, adding clips, running analysis, editing and exporting make drafts: every role in the workspace (BUG-26). Scheduling stays "publish". */
export function requireMutate(ctx: Ctx): NextResponse | null {
  return can(ctx, "draft") ? null : NextResponse.json({ error: forbiddenCopy("draft") }, { status: 403 });
}

/** Postgres "relation does not exist": supabase/studio.sql has not been run. */
export const isMissingTable = (e: unknown): boolean => /relation .* does not exist|PGRST205|Could not find the table/i.test((e as Error)?.message ?? String(e));

export const MIGRATION_HINT = "Build from Clips needs its database tables. Run supabase/studio.sql in the Supabase SQL editor.";

/** The plain "not found" answer for a project. */
const NO_PROJECT = "That project does not exist.";

/**
 * What to say when a project can't be found in the active workspace. The active workspace is one setting for the
 * whole account (profiles.active_workspace_id), so switching it in another tab, on another device or from another
 * session leaves an open Studio tab holding a project the server no longer looks in. Until 2026-11-29 that said
 * "That project does not exist" (Noah uploaded three clips in Socia, the account was moved to Salvo's Pizza, and every
 * step after the upload failed with it). The owner is now told which workspace the video is in and how to get back;
 * the clips are untouched. Anyone else, and a project that really is gone, gets the plain answer: a member is never
 * told the name of a workspace they may not be in.
 */
export function projectMissing(ctx: Ctx, id: string): Promise<NextResponse> {
  return missingIn(ctx, "studio_projects", id, NO_PROJECT);
}

/** The same for one video (a build): "That build does not exist" when the account was moved to another workspace mid-edit. */
export function buildMissing(ctx: Ctx, id: string): Promise<NextResponse> {
  return missingIn(ctx, "studio_builds", id, "That build does not exist.");
}

async function missingIn(ctx: Ctx, table: "studio_projects" | "studio_builds", id: string, notFound: string): Promise<NextResponse> {
  const plain = NextResponse.json({ error: notFound }, { status: 404 });
  if (!ctx.isOwner || !ctx.workspace) return plain;
  try {
    const { data } = await ctx.client.from(table).select("workspace_id").eq("user_id", ctx.ownerId).eq("id", id).limit(1);
    const row = (data ?? [])[0] as { workspace_id: string | null } | undefined;
    if (!row || row.workspace_id === ctx.workspace.id) return plain;
    const { data: ws } = row.workspace_id ? await ctx.client.from("workspaces").select("name").eq("id", row.workspace_id).eq("owner_id", ctx.ownerId).maybeSingle() : { data: null };
    return NextResponse.json({ error: otherWorkspaceCopy((ws as { name?: string } | null)?.name ?? null, ctx.workspace.name), code: "other_workspace" }, { status: 404 });
  } catch {
    return plain;
  }
}

/** The message for a video that is in another workspace than the one the account is on now. */
export function otherWorkspaceCopy(itsWorkspace: string | null, activeWorkspace: string): string {
  const there = itsWorkspace ? `your ${itsWorkspace} workspace` : "another of your workspaces";
  const back = itsWorkspace ? `Switch back to ${itsWorkspace}` : "Switch back to it";
  return `This video is in ${there}, but your account is now on ${activeWorkspace}. The workspace was switched in another tab or on another device. ${back} in the menu at the top, then try again. Your clips are still there.`;
}
