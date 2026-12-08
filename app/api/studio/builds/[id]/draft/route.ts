import { NextResponse } from "next/server";
import { soundtrackOwned } from "@/lib/music/tracks";
import { storedMusicBlock } from "@/lib/studioClips/musicExport";
import { requireFeature } from "@/lib/planGuard";
import { getActiveConnection } from "@/lib/instagramSync";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildFeature, loadBuildRow, markRendered, isOwnCutIdx } from "@/lib/studioClips/server";
import { isOwnPath } from "@/lib/storagePaths";
import { verifyExportPath } from "@/lib/studioClips/exportToken";
import { dbErrorResponse, errorResponse } from "@/lib/dbError";
import { isMissingColumnError } from "@/lib/workspaces";
import { stampPostAuthor } from "@/lib/teamWorkServer";

export const runtime = "nodejs";

// POST { path, durationSec, caption } — the rendered video is in storage:
// save it as a DRAFT post in the Calendar (never scheduled or published from
// here; the person reviews it in Create Post) and record the render on the
// build. The path must be the one this browser was given (its own uid prefix).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx, viewerId } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { path?: string; durationSec?: number; caption?: string } | null;
  // The path must be one the export step signed: proof the video build was counted.
  if (!body?.path || !isOwnPath(body.path, [viewerId]) || !verifyExportPath(body.path, viewerId, id)) return NextResponse.json({ error: "That media file is not yours." }, { status: 403 });
  try {
    const row = await loadBuildRow(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (!row) return buildMissing(ctx, id);
    // A cut whose stored music can't be served now is not saved as a draft: checked here, not taken from the browser.
    const musicBlock = row.edl?.soundtrack ? storedMusicBlock(await soundtrackOwned(ctx.client, row.edl.soundtrack, ctx.ownerId, row.project_id).catch(() => "unknown" as const)) : null;
    if (musicBlock) return NextResponse.json({ error: musicBlock }, { status: 409 });
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, buildFeature(isOwnCutIdx(row.opportunity_idx)));
    if (denied) return denied;

    const conn = (await getActiveConnection(ctx.client, ctx.ownerId, "ig_user_id", ctx.workspace?.id ?? null)) as { ig_user_id?: string } | null;
    const { data: pub } = ctx.client.storage.from("scheduled-media").getPublicUrl(body.path);

    // A post already planned for this build (Plan These Posts) keeps its day: the video goes onto that draft.
    if (row.post_id) {
      const { data: cur } = await ctx.client.from("scheduled_posts").select("id, status").eq("id", row.post_id).eq("user_id", ctx.ownerId).maybeSingle();
      if ((cur as { status?: string } | null)?.status === "draft") {
        const { error } = await ctx.client.from("scheduled_posts").update({
          media_path: body.path, media_url: pub.publicUrl, media_type: "REELS",
          caption: (body.caption ?? row.caption ?? "").slice(0, 2200), updated_at: new Date().toISOString(),
        }).eq("id", row.post_id).eq("user_id", ctx.ownerId);
        if (error) return dbErrorResponse("studio/draft", error);
        await markRendered(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id, { path: body.path, durationSec: typeof body.durationSec === "number" ? body.durationSec : null, postId: row.post_id });
        return NextResponse.json({ postId: row.post_id, planned: true });
      }
    }
    // A placeholder slot a day out, on the hour: the person picks the real time in Create Post.
    const when = new Date(Date.now() + 24 * 3600_000);
    when.setUTCMinutes(0, 0, 0);
    const draft: Record<string, unknown> = {
      user_id: ctx.ownerId,
      ig_user_id: conn?.ig_user_id ?? null,
      scheduled_at: when.toISOString(),
      caption: (body.caption ?? row.caption ?? "").slice(0, 2200),
      media_type: "REELS",
      media_path: body.path,
      media_url: pub.publicUrl,
      status: "draft",
    };
    let ins = ctx.workspace
      ? await ctx.client.from("scheduled_posts").insert({ ...draft, workspace_id: ctx.workspace.id }).select("id").single()
      : await ctx.client.from("scheduled_posts").insert(draft).select("id").single();
    if (ins.error && ctx.workspace && isMissingColumnError(ins.error)) ins = await ctx.client.from("scheduled_posts").insert(draft).select("id").single();
    if (ins.error) return dbErrorResponse("studio/draft", ins.error);
    const postId = (ins.data as { id: string }).id;
    await stampPostAuthor(ctx.client, ctx.ownerId, postId, ctx.viewerId);
    await markRendered(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id, { path: body.path, durationSec: typeof body.durationSec === "number" ? body.durationSec : null, postId });
    return NextResponse.json({ postId });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/builds/[id]/draft", e);
  }
}
