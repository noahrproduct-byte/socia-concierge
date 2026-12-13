import { NextResponse } from "next/server";
import { soundtrackOwned } from "@/lib/music/tracks";
import { storedMusicBlock } from "@/lib/studioClips/musicExport";
import { getEntitlements, releaseUsage } from "@/lib/entitlements";
import { requireFeature, requireUsage } from "@/lib/planGuard";
import { rateHit } from "@/lib/oauth/runtime";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { loadBuildRow, isOwnCutIdx } from "@/lib/studioClips/server";
import { signedExportPath, verifyExportPath } from "@/lib/studioClips/exportToken";
import { cutCounted, handOverCut } from "@/lib/studioClips/cutMeter";

export const runtime = "nodejs";

// The video is rendered in the browser; this is where the plan is enforced.
//   POST   -> SOCIA's cut counts one "video build" when it is handed over
//             (opened in the builder: lib/studioClips/cutMeter.ts), so here
//             only a cut not counted yet counts; the person's own edit
//             (Editor V1) never does: it costs SOCIA no AI and no server
//             render. Returns the signed storage path the browser uploads
//             the result to (its own uid prefix in scheduled-media). Saving
//             the draft requires that signature.
//             Before supabase/studio-cut-meter.sql has run, cuts aren't
//             tracked and every export of SOCIA's cut counts, as before.
//   DELETE { path } -> the render or upload failed afterwards: give back a
//             unit the export itself took (untracked cuts only), once per
//             issued path, and never for a path that was saved. A cut counted
//             when it was opened stays counted: the person has it.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx, viewerId } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  try {
    const row = await loadBuildRow(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (!row) return buildMissing(ctx, id);
    // The stored music is checked here, not taken from the browser: a cut whose music can't be served now isn't
    // exported (nothing counted, nothing signed).
    const musicBlock = row.edl?.soundtrack ? storedMusicBlock(await soundtrackOwned(ctx.client, row.edl.soundtrack, ctx.ownerId, row.project_id).catch(() => "unknown" as const)) : null;
    if (musicBlock) return NextResponse.json({ error: musicBlock }, { status: 409 });
    const path = signedExportPath(viewerId, id);
    if (!path) return NextResponse.json({ error: "Exporting isn't set up on this server." }, { status: 503 });
    if (isOwnCutIdx(row.opportunity_idx)) {
      const { denied } = await requireFeature(ctx.client, ctx.ownerId, "build_from_clips");
      if (denied) return denied;
      return NextResponse.json({ path, usage: null });
    }
    // A video Autopilot made was paid for in credits when it was made (lib/autopilot/create.ts): its file never counts again.
    if (await autopilotMade(ctx.client, ctx.ownerId, row.project_id)) return NextResponse.json({ path, usage: null });
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, "auto_build");
    if (denied) return denied;
    const handed = await handOverCut(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, row);
    if (!handed.ok) return handed.res;
    if (handed.tracked) return NextResponse.json({ path, usage: handed.usage });
    const u = await requireUsage(ctx.client, ctx.ownerId, "video_builds", { feature: "auto_build" });
    if (u.denied) return u.denied;
    return NextResponse.json({ path, usage: u.usage });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    console.error("[studio/export]", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "Couldn't start the export." }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx, viewerId } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { path?: unknown } | null;
  const path = typeof body?.path === "string" ? body.path : "";
  if (!verifyExportPath(path, viewerId, id)) return NextResponse.json({ error: "Nothing to give back for that export." }, { status: 400 });
  try {
    const row = await loadBuildRow(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (!row) return buildMissing(ctx, id);
    // The person's own edit counted nothing, so there is nothing to give back.
    if (isOwnCutIdx(row.opportunity_idx)) return NextResponse.json({ ok: true, refunded: false });
    // A render that was kept is not refunded.
    if ((row as { render_path?: string | null }).render_path === path) return NextResponse.json({ ok: true, refunded: false });
    // A video Autopilot made: its export counted nothing (POST above), so there is nothing to give back.
    if (await autopilotMade(ctx.client, ctx.ownerId, row.project_id)) return NextResponse.json({ ok: true, refunded: false });
    // Counted when it was opened, not by this export: nothing of the export's to give back.
    if ((await cutCounted(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id)) !== null) return NextResponse.json({ ok: true, refunded: false });
    // Once per issued path (atomic): a second DELETE for the same export does nothing.
    if ((await rateHit(`build-refund:${path}`, 7 * 24 * 3600, 1)) !== "ok") return NextResponse.json({ ok: true, refunded: false });
    await releaseUsage(ctx.client, await getEntitlements(ctx.client, ctx.ownerId), "video_builds");
    return NextResponse.json({ ok: true, refunded: true });
  } catch (e) {
    console.error("[studio/export] refund", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "Couldn't give the build back just now." }, { status: 500 });
  }
}

/** Whether the build's project is a video Autopilot made (studio_projects.autopilot = "video"). A failed read is "no". */
async function autopilotMade(client: Parameters<typeof loadBuildRow>[0], ownerId: string, projectId: string): Promise<boolean> {
  const { data, error } = await client.from("studio_projects").select("autopilot").eq("id", projectId).eq("user_id", ownerId).maybeSingle();
  return !error && (data as { autopilot?: string | null } | null)?.autopilot === "video";
}
