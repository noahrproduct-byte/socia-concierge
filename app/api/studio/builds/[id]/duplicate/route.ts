import { NextResponse } from "next/server";
import { requireFeature } from "@/lib/planGuard";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildFeature, duplicateBuild, isManualBuild } from "@/lib/studioClips/server";
import { errorResponse } from "@/lib/dbError";

export const runtime = "nodejs";

// POST -> { buildId }: a copy of this cut in the same project (lib/studioClips/duplicateCut.ts). Same footage, no
// file copied, no render, no post: it is an editable cut that is not scheduled or published. Needs the plan feature
// the source cut needs, and counts nothing (an edit by the person).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  try {
    const own = await isManualBuild(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (own === null) return buildMissing(ctx, id);
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, buildFeature(own));
    if (denied) return denied;
    const copy = await duplicateBuild(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (!copy) return buildMissing(ctx, id);
    return NextResponse.json({ buildId: copy });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/builds/[id]/duplicate", e);
  }
}
