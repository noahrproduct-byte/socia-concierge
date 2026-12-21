import { projectLibraryPatch } from "@/lib/studioClips/projectLibrary";
import { isMissingColumnError } from "@/lib/workspaces";
import { NextResponse } from "next/server";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, projectMissing } from "@/lib/studioClips/auth";
import { loadProject, getProjectRow, updateProject, deleteProject } from "@/lib/studioClips/server";
import { readCreativePlan } from "@/lib/studioClips/creativePlanServer";
import { errorResponse } from "@/lib/dbError";

export const runtime = "nodejs";

// One project: everything the page renders (clips with signed thumbnails,
// progress while understanding, the Content Yield when ready).
//   GET            -> StudioProject & { creativePlan: CreativePlan | null }
//   PATCH { title } -> { ok }
//   DELETE         -> { ok } (footage removed from storage, rows cascade)

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  try {
    const project = await loadProject(r.ctx.client, r.ctx.ownerId, r.ctx.workspace?.id ?? null, id);
    if (!project) return projectMissing(r.ctx, id);
    // The plan the video was filmed from (Guided Creation), when it has one; null before supabase/studio-creative-plan.sql.
    const stored = await readCreativePlan(r.ctx.client, r.ctx.ownerId, r.ctx.workspace?.id ?? null, id).catch(() => null);
    const creativePlan = stored === "missing" ? null : stored;
    return NextResponse.json({ ...project, creativePlan });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/projects/[id]", e);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const forbidden = requireMutate(r.ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { title?: unknown; archived?: unknown; folder?: unknown } | null;
  const patch = projectLibraryPatch(body);
  if (!patch) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  try {
    const row = await getProjectRow(r.ctx.client, r.ctx.ownerId, r.ctx.workspace?.id ?? null, id);
    if (!row) return projectMissing(r.ctx, id);
    try {
      await updateProject(r.ctx.client, id, patch);
    } catch (e) {
      // Archive and folder need supabase/studio-project-library.sql; say so instead of failing quietly.
      if (("archived_at" in patch || "folder" in patch) && isMissingColumnError(e)) return NextResponse.json({ error: "Archiving and folders need a database update (supabase/studio-project-library.sql).", migration: true }, { status: 503 });
      throw e;
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse("studio/projects/[id]", e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const forbidden = requireMutate(r.ctx);
  if (forbidden) return forbidden;
  try {
    const ok = await deleteProject(r.ctx.client, r.ctx.ownerId, r.ctx.workspace?.id ?? null, id);
    if (!ok) return projectMissing(r.ctx, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse("studio/projects/[id]", e);
  }
}
