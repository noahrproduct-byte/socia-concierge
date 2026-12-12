import { NextResponse, after } from "next/server";
import { studioRequest } from "@/lib/studioClips/auth";
import { can, forbiddenCopy } from "@/lib/context";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { featureError } from "@/lib/planErrors";
import { deny } from "@/lib/planGuard";
import { errorResponse } from "@/lib/dbError";
import { createServiceClient } from "@/lib/supabase/service";
import { isMissing, noteLibraryChanged, readLibrary, readSettings, SETUP_HINT } from "@/lib/autopilot/server";
import { createVideo, videoCredits } from "@/lib/autopilot/create";
import { creditBalance } from "@/lib/credits/ledger";
import { OPEN_STATUSES, isOppStatus, oppFromRow } from "@/lib/autopilot/types";

export const runtime = "nodejs";
export const maxDuration = 300;

// One Autopilot opportunity of the active brand.
//   POST { action: "dismiss" }  -> not wanted: SOCIA stops suggesting it (kept, so the same idea isn't proposed again)
//   POST { action: "restore" }  -> back to the suggestions; the next look at the library decides its readiness again
//   POST { action: "make" }     -> make this ready idea now, because the customer asked (any mode but Off). Paid with the
//                                  usual credits for an AI-made video; not counted against the Autopilot budget. 202, made
//                                  in the background; the page and the bell show when it is ready.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "That video idea does not exist." }, { status: 404 });
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  if (!can(ctx, "draft")) return NextResponse.json({ error: forbiddenCopy("draft") }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { action?: unknown } | null;
  const action = body?.action;
  if (action !== "dismiss" && action !== "restore" && action !== "make") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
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
      const balance = await creditBalance(ctx.ownerId, ent).catch(() => null);
      if (balance != null && balance < videoCredits()) return NextResponse.json({ error: `This needs ${videoCredits()} credits and your balance is ${balance}. Nothing was charged.` }, { status: 402 });
      const { settings } = await readSettings(svc, ctx.ownerId, wsId);
      if (settings.mode === "off") return NextResponse.json({ error: "Turn on Autopilot first." }, { status: 409 });
      const lib = await readLibrary(svc, ctx.ownerId, wsId);
      const observations = new Map(lib.observations.map((o) => [o.clipId, o] as const));
      after(async () => {
        const out = await createVideo({ svc, ownerId: ctx.ownerId, wsId, settings, observations, manual: { viewerId: r.viewerId } }, id);
        console.log("[autopilot] make", JSON.stringify({ opportunity: id, status: out.status, ...(out.status === "held" ? { why: out.why } : {}) }));
      });
      return NextResponse.json({ opportunity: oppFromRow({ ...row, status: "creating" }), started: true }, { status: 202 });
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
