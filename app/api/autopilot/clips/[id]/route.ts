import { NextResponse } from "next/server";
import { studioRequest } from "@/lib/studioClips/auth";
import { can, forbiddenCopy } from "@/lib/context";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { featureError } from "@/lib/planErrors";
import { deny } from "@/lib/planGuard";
import { errorResponse } from "@/lib/dbError";
import { createServiceClient } from "@/lib/supabase/service";
import { isMissing, setClipFeedback, SETUP_HINT } from "@/lib/autopilot/server";
import { isVerdict } from "@/lib/autopilot/observations";

export const runtime = "nodejs";

// PATCH { verdict: "good" | "weak" | "skip" | null } -> the customer's word on a clip of the active brand, kept on every
// copy of the same footage. weak: SOCIA prefers other footage and suggests a retake; skip: never used by Autopilot.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "That clip does not exist." }, { status: 404 });
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  if (!can(ctx, "draft")) return NextResponse.json({ error: forbiddenCopy("draft") }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { verdict?: unknown } | null;
  const verdict = body?.verdict === null ? null : isVerdict(body?.verdict) ? body!.verdict : undefined;
  if (verdict === undefined) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const ent = await getEntitlements(ctx.client, ctx.ownerId);
    if (!canUseFeature(ent, "autopilot")) return deny(featureError(ent.plan, "autopilot"));
    const svc = createServiceClient();
    if (!svc) return NextResponse.json({ error: "Autopilot is unavailable right now." }, { status: 503 });
    const ok = await setClipFeedback(svc, ctx.ownerId, ctx.workspace?.id ?? null, id, verdict);
    if (!ok) return NextResponse.json({ error: "That clip does not exist." }, { status: 404 });
    return NextResponse.json({ ok: true, verdict });
  } catch (e) {
    if (isMissing(e)) return NextResponse.json({ error: SETUP_HINT, setup: false }, { status: 503 });
    return errorResponse("autopilot/clips/[id]", e);
  }
}
