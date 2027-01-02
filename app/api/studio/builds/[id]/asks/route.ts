import { NextResponse } from "next/server";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildFeature, goBackBefore, isManualBuild, noteAsk, storedBuild } from "@/lib/studioClips/server";
import { cleanAsk } from "@/lib/studioClips/askHistory";
import { requireFeature } from "@/lib/planGuard";
import { errorResponse } from "@/lib/dbError";

export const runtime = "nodejs";

// The history of what was asked of SOCIA on a video (lib/studioClips/askHistory.ts). A request that changed it is
// written by the save or the remake that did; this route keeps the rest.
// GET                    -> the build as stored, without its clips' links: the editor looking whether a new cut has arrived
// POST { entry }         -> the build: a request that left the video as it was
// POST { before, id }    -> the build, put back to just before request `before`; 409 when that version is no longer kept
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r, wsId = ctx.workspace?.id ?? null;
  try {
    const manual = await isManualBuild(ctx.client, ctx.ownerId, wsId, id);
    if (manual == null) return buildMissing(ctx, id);
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, buildFeature(manual));
    if (denied) return denied;
    const build = await storedBuild(ctx.client, ctx.ownerId, wsId, id);
    return build ? NextResponse.json(build) : buildMissing(ctx, id);
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/builds/asks", e);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { entry?: unknown; before?: unknown; id?: unknown } | null;
  // Only a request that left the video as it was: one that changed it is written by the save that did.
  const sent = cleanAsk(body?.entry), entry = sent?.state === "nothing" ? sent : null;
  const before = typeof body?.before === "string" ? body.before : null;
  const own = typeof body?.id === "string" && /^[\w-]{6,40}$/.test(body.id) ? body.id : null;
  if (body?.entry !== undefined ? !entry : !(before && own)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const wsId = ctx.workspace?.id ?? null;
  try {
    const manual = await isManualBuild(ctx.client, ctx.ownerId, wsId, id);
    if (manual == null) return buildMissing(ctx, id);
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, buildFeature(manual));
    if (denied) return denied;
    if (entry) return NextResponse.json(await noteAsk(ctx.client, ctx.ownerId, wsId, id, entry));
    const build = await goBackBefore(ctx.client, ctx.ownerId, wsId, id, before!, own!);
    return build ? NextResponse.json(build) : NextResponse.json({ error: "That version is no longer kept, so the video stays as it is." }, { status: 409 });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/builds/asks", e);
  }
}
