import { NextResponse, after } from "next/server";
import { studioRequest } from "@/lib/studioClips/auth";
import { can, forbiddenCopy } from "@/lib/context";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { featureError } from "@/lib/planErrors";
import { deny } from "@/lib/planGuard";
import { errorResponse } from "@/lib/dbError";
import { createServiceClient } from "@/lib/supabase/service";
import { isMissing, noteLibraryChanged, readLibrary, readOpportunities, readSettings, SETUP_HINT } from "@/lib/autopilot/server";
import { cleanPosted, postKey, type PlanPosted } from "@/lib/planPosted";
import { ownRecentPosts } from "@/lib/ownPostsServer";

const POSTED_HINT = "Linking posts needs one more database column. Run supabase/autopilot-posted.sql in the Supabase SQL editor.";
import { createVideo, HOLD_COPY, precheck } from "@/lib/autopilot/create";
import { buildsGoingOut } from "@/lib/autopilot/goingOut";
import { verifyExportPath } from "@/lib/studioClips/exportToken";
import { OPEN_STATUSES, isOppStatus, oppFromRow } from "@/lib/autopilot/types";

export const runtime = "nodejs";
export const maxDuration = 300;

// One Autopilot opportunity of the active brand.
//   POST { action: "dismiss" }  -> not wanted: SOCIA stops suggesting it (kept, so the same idea isn't proposed again)
//   POST { action: "restore" }  -> back to the suggestions; the next look at the library decides its readiness again
//   POST { action: "make" }     -> make this ready idea now, because the customer asked (any mode but Off). Paid with the
//                                  usual credits for an AI-made video; not counted against the Autopilot budget. 202, made
//                                  in the background; the page and the bell show when it is ready.
//   POST { action: "link_post", posted } -> a made draft that went out outside SOCIA: the post it became, chosen by the
//                                  person (lib/planPosted.ts). A post from the brand's own account is checked here and
//                                  measured; a pasted link or no link is kept as reported, with no results. A draft
//                                  from the plan is linked in the Planner instead, so each video has one record.
//   POST { action: "unlink_post" } -> remove that link.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "That video idea does not exist." }, { status: 404 });
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx, viewerId } = r;
  if (!can(ctx, "draft")) return NextResponse.json({ error: forbiddenCopy("draft") }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { action?: unknown; posted?: unknown; path?: unknown } | null;
  const action = body?.action;
  if (action !== "dismiss" && action !== "restore" && action !== "make" && action !== "link_post" && action !== "unlink_post" && action !== "keep_file") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const ent = await getEntitlements(ctx.client, ctx.ownerId);
    if (!canUseFeature(ent, "autopilot")) return deny(featureError(ent.plan, "autopilot"));
    const svc = createServiceClient();
    if (!svc) return NextResponse.json({ error: "Autopilot is unavailable right now." }, { status: 503 });
    const wsId = ctx.workspace?.id ?? null;
    const q = svc.from("autopilot_opportunities").select("*").eq("user_id", ctx.ownerId).eq("id", id);
    const { data: row, error } = await (wsId ? q.eq("workspace_id", wsId) : q.is("workspace_id", null)).maybeSingle();
    if (error) throw error;
    if (!row) return NextResponse.json({ error: "That video idea does not exist." }, { status: 404 });
    const status = isOppStatus(row.status) ? row.status : "stale";
    const now = new Date().toISOString();
    if (action === "make") {
      if (status !== "ready" && status !== "failed") return NextResponse.json({ error: status === "creating" ? "SOCIA is already making this video." : "This idea isn't ready to make yet." }, { status: 409 });
      if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "SOCIA's AI isn't available right now. Nothing was charged." }, { status: 503 });
      const { settings } = await readSettings(svc, ctx.ownerId, wsId);
      if (settings.mode === "off") return NextResponse.json({ error: HOLD_COPY.mode }, { status: 409 });
      const lib = await readLibrary(svc, ctx.ownerId, wsId);
      const observations = new Map(lib.observations.map((o) => [o.clipId, o] as const));
      // Every reason not to start is answered now, before the 202: the button never shows progress that won't happen.
      const pre = await precheck({ svc, ownerId: ctx.ownerId, wsId, settings, observations, manual: { viewerId: r.viewerId } });
      if (!pre.ok) return NextResponse.json({ error: HOLD_COPY[pre.why] }, { status: pre.why === "credits" ? 402 : pre.why === "unread" ? 503 : 409 });
      after(async () => {
        const out = await createVideo({ svc, ownerId: ctx.ownerId, wsId, settings, observations, manual: { viewerId: r.viewerId } }, id);
        console.log("[autopilot] make", JSON.stringify({ opportunity: id, status: out.status, ...(out.status === "held" ? { why: out.why } : {}) }));
      });
      return NextResponse.json({ opportunity: oppFromRow({ ...row, status: "creating" }), started: true }, { status: 202 });
    }
    if (action === "keep_file") {
      // The finished file the card made in the person's browser (components/autopilot/AutopilotVideo.tsx), kept on the
      // video itself: never a Calendar post, so nothing lands in the Calendar and the plan's week stays as it was.
      const opp = oppFromRow(row);
      const path = typeof body?.path === "string" ? body.path : "";
      if (status !== "created" || !opp.buildId) return NextResponse.json({ error: "Only a video SOCIA has made has a file to keep." }, { status: 409 });
      if (!verifyExportPath(path, viewerId, opp.buildId)) return NextResponse.json({ error: "That media file is not yours." }, { status: 403 });
      const folder = path.slice(0, path.lastIndexOf("/"));
      const { data: listed, error: le } = await svc.storage.from("scheduled-media").list(folder, { limit: 100, search: path.slice(folder.length + 1) });
      if (le || !(listed ?? []).some((f: { name: string }) => `${folder}/${f.name}` === path)) return NextResponse.json({ error: "The video file didn't arrive, so it wasn't kept." }, { status: 409 });
      const at = new Date().toISOString();
      let { error: ue } = await svc.from("studio_builds").update({ render_path: path, render_status: "done", rendered_at: at, updated_at: at }).eq("id", opp.buildId).eq("user_id", ctx.ownerId);
      if (ue && /column|does not exist/i.test(ue.message ?? "")) ({ error: ue } = await svc.from("studio_builds").update({ render_path: path, render_status: "done", updated_at: at }).eq("id", opp.buildId).eq("user_id", ctx.ownerId));
      if (ue) throw ue;
      return NextResponse.json({ ok: true, url: svc.storage.from("scheduled-media").getPublicUrl(path).data.publicUrl });
    }
    if (action === "link_post" || action === "unlink_post") {
      if (status !== "created") return NextResponse.json({ error: "Only a video SOCIA has made can be linked to a post." }, { status: 409 });
      let posted: PlanPosted | null = null;
      if (action === "link_post") {
        const opp = oppFromRow(row);
        if (opp.planRef) return NextResponse.json({ error: "This video is in your plan. Mark it posted in the Planner, so it has one record." }, { status: 409 });
        if (opp.buildId) {
          // Only a post going out through SOCIA (scheduled, publishing, published) has its results read from there; a
          // Calendar draft doesn't, so a draft can still be linked to the post made outside SOCIA.
          const going = await buildsGoingOut(svc, ctx.ownerId, [opp.buildId]).catch(() => null);
          if (!going) return NextResponse.json({ error: "SOCIA couldn't check this video just now. Nothing was linked. Try again shortly." }, { status: 503 });
          if (going.has(opp.buildId)) return NextResponse.json({ error: "This video is scheduled or published through SOCIA, so its results are read from there." }, { status: 409 });
        }
        posted = cleanPosted({ ...(body?.posted && typeof body.posted === "object" ? body.posted : {}), at: now });
        if (!posted) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
        if (posted.source === "platform") {
          const own = await ownRecentPosts(ctx.client, ctx.ownerId, wsId, posted.platform === "youtube").catch(() => null);
          const key = postKey({ platform: posted.platform, mediaId: posted.mediaId });
          if (own?.taken.includes(key)) return NextResponse.json({ error: "That post is already linked to another video or was published by SOCIA." }, { status: 409 });
          const others = (await readOpportunities(svc, ctx.ownerId, wsId)).filter((o) => o.id !== id && o.posted?.source === "platform");
          if (others.some((o) => postKey({ platform: o.posted!.platform, mediaId: o.posted!.mediaId }) === key)) return NextResponse.json({ error: "That post is already linked to another Autopilot video." }, { status: 409 });
          // Measured only when the server finds it among this brand's own posts. Not found, or the posts couldn't be
          // read: kept as the person's report, with no results (never a measured link on the browser's word).
          const mine = own?.posts.find((p) => postKey(p) === key);
          if (!mine) {
            const { mediaId: _m, publishedAt: _p, ...rest } = posted;
            void _m; void _p;
            posted = { ...rest, source: "manual" };
          } else {
            // The platform's own publish time and link, not the browser's.
            const { publishedAt: _p, ...rest } = posted;
            void _p;
            posted = { ...rest, ...(mine.timestamp ? { publishedAt: mine.timestamp } : {}), ...(mine.permalink ? { url: mine.permalink } : {}) };
          }
        }
      }
      const { data, error: e4 } = await svc.from("autopilot_opportunities").update({ posted }).eq("id", id).eq("user_id", ctx.ownerId).select("*").single();
      if (e4) {
        if (isMissing(e4)) return NextResponse.json({ error: POSTED_HINT, setup: false }, { status: 503 });
        throw e4;
      }
      return NextResponse.json({ opportunity: oppFromRow(data) });
    }
    if (action === "dismiss") {
      if (status === "creating") return NextResponse.json({ error: "SOCIA is making this video right now. Delete the draft from Content Studio once it's ready." }, { status: 409 });
      if (status === "created") return NextResponse.json({ error: "This video is already made. Delete it from Content Studio if you don't want it." }, { status: 409 });
      const { data, error: e2 } = await svc.from("autopilot_opportunities").update({ status: "dismissed", decided_at: now, updated_at: now }).eq("id", id).eq("user_id", ctx.ownerId).select("*").single();
      if (e2) throw e2;
      return NextResponse.json({ opportunity: oppFromRow(data) });
    }
    if (status !== "dismissed" && status !== "failed" && !OPEN_STATUSES.has(status)) return NextResponse.json({ error: "Only a dismissed idea can be brought back." }, { status: 409 });
    // Back to "needs a look": the next discovery pass decides whether it is ready (the library is marked changed).
    const { data, error: e3 } = await svc.from("autopilot_opportunities").update({ status: "stale", reason: "Brought back. SOCIA will look at it again.", decided_at: now, updated_at: now, attempts: 0, last_error: null }).eq("id", id).eq("user_id", ctx.ownerId).select("*").single();
    if (e3) throw e3;
    await noteLibraryChanged(ctx.ownerId, wsId);
    return NextResponse.json({ opportunity: oppFromRow(data) });
  } catch (e) {
    if (isMissing(e)) return NextResponse.json({ error: SETUP_HINT, setup: false }, { status: 503 });
    return errorResponse("autopilot/opportunities/[id]", e);
  }
}
