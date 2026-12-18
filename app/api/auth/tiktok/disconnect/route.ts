import { NextResponse } from "next/server";
import { dropExperimentPosts } from "@/lib/growthEngine/store";
import { createClient } from "@/lib/supabase/server";
import { revokeToken, ttAuthConfigured } from "@/lib/tiktokAuth";
import { resolveContext, can, forbiddenCopy } from "@/lib/context";
import { dropPlatformHistory } from "@/lib/platformSnapshots";
import { isMissingColumnError } from "@/lib/workspaces";

export const runtime = "nodejs";

// Remove the stored TikTok connection and revoke the grant at TikTok so it
// disappears from the user's "Manage app permissions" list too.
//
// The person acts inside their active Brand Workspace, which may belong to
// someone who invited them as an Admin: the row removed is the OWNER's, in
// that workspace, through ctx.client (the token is read server-side only and
// never returned). Disconnecting is owner/admin only.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const ctx = await resolveContext(supabase, user.id);
  if (!can(ctx, "connect")) return NextResponse.json({ error: forbiddenCopy("connect") }, { status: 403 });
  const db = ctx.client;
  const ownerId = ctx.ownerId;
  const wsId = ctx.workspace?.id ?? null;

  // Best effort revoke of this workspace's token (one account per workspace);
  // a failed filter falls back to the owner-wide read.
  let rows: { access_token?: string | null; open_id?: string | null }[] = [];
  try {
    const read = (withWs: boolean) => {
      let q = db.from("tiktok_connections").select("access_token, open_id").eq("user_id", ownerId);
      if (withWs && wsId) q = q.eq("workspace_id", wsId);
      return q;
    };
    let { data, error } = await read(true);
    if (error && wsId && isMissingColumnError(error)) ({ data, error } = await read(false));
    // Without the account's id its numbers couldn't be found again, so nothing is removed yet.
    if (error) throw error;
    rows = (data ?? []) as typeof rows;
    // Its experiment test posts' numbers, before the connection that finds them.
    await dropExperimentPosts(ownerId, "tiktok", rows.map((r) => r.open_id));
  } catch {
    return NextResponse.json({ error: "Couldn't disconnect right now. Try again." }, { status: 500 });
  }
  try {
    for (const row of rows) {
      if (row.access_token && ttAuthConfigured()) await revokeToken(row.access_token);
    }
  } catch {
    // revoke is best effort
  }

  // Delete this workspace's row; a failed filter (column missing) falls back
  // to the pre-workspaces owner-wide delete.
  let deleted = false;
  if (wsId) {
    const { error } = await db.from("tiktok_connections").delete().eq("user_id", ownerId).eq("workspace_id", wsId);
    // Only a missing workspace column widens the delete to every brand.
    if (error && !isMissingColumnError(error)) return NextResponse.json({ error: "Couldn't disconnect right now. Try again." }, { status: 500 });
    deleted = !error;
  }
  if (!deleted) {
    const { error } = await db.from("tiktok_connections").delete().eq("user_id", ownerId);
    if (error) {
      console.error("TikTok disconnect failed:", error.message);
      return NextResponse.json({ error: "Couldn't disconnect right now." }, { status: 500 });
    }
  }
  // Its daily history goes with it (privacy policy: disconnecting deletes it).
  await dropPlatformHistory(db, ownerId, "tiktok", rows.map((r) => r.open_id));

  // Drop TikTok from the OWNER's profile platform list (best effort).
  try {
    const { data: prof } = await db.from("profiles").select("platforms").eq("user_id", ownerId).maybeSingle();
    const platforms = (prof as { platforms?: string[] } | null)?.platforms;
    if (Array.isArray(platforms) && platforms.includes("TikTok")) {
      await db
        .from("profiles")
        .update({ platforms: platforms.filter((p) => p !== "TikTok"), updated_at: new Date().toISOString() })
        .eq("user_id", ownerId);
    }
  } catch {
    // cosmetic
  }

  return NextResponse.json({ ok: true });
}
