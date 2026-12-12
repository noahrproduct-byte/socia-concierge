import { NextResponse } from "next/server";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT } from "@/lib/studioClips/auth";
import { requireFeature } from "@/lib/planGuard";
import { createProject } from "@/lib/studioClips/server";
import { errorResponse } from "@/lib/dbError";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

// POST -> a Content Studio project for footage added from Autopilot ({ id }). The clips then go up through the same
// Studio routes as any upload (/api/studio/clips, then /understand); the project is marked so the Autopilot job
// finishes the analysis if the browser closes before it starts. Growth and up, like the rest of Autopilot.
export async function POST() {
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx, viewerId } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  try {
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, "autopilot");
    if (denied) return denied;
    const day = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const row = await createProject(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, viewerId, `Footage added ${day}`);
    // The mark is optional: before supabase/autopilot.sql the column is missing and the project is an ordinary one.
    const svc = createServiceClient();
    if (svc) await svc.from("studio_projects").update({ autopilot: "footage" }).eq("id", row.id).eq("user_id", ctx.ownerId).then(() => null, () => null);
    return NextResponse.json({ id: row.id });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("autopilot/footage", e);
  }
}
