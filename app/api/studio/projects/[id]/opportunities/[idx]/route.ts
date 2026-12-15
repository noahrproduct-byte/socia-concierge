import { NextResponse } from "next/server";
import { recordBuild, recordFor, withSteps } from "@/lib/studioTrace/record";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { brandWorkspace, nicheScopeId } from "@/lib/context";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, projectMissing } from "@/lib/studioClips/auth";
import { getProjectRow, clipRows, loadBuild, buildOpportunity, accountContext, guideOnly } from "@/lib/studioClips/server";
import { AnalysisError } from "@/lib/studioClips/analysis";
import { requireFeature } from "@/lib/planGuard";
import { perUserLimit } from "@/lib/rateLimit";
import { errorResponse, publicMessage } from "@/lib/dbError";

export const runtime = "nodejs";
export const maxDuration = 300;

// One post opportunity's build (EDL + edit guide).
//   GET  -> StudioBuild | 404 when not built yet
//   POST -> builds it (once; later calls return the saved build). Covered by
//           the project's clip-build credit; no extra meter in Phase A, but
//           it needs Build from Clips on the plan and shares an hourly
//           ceiling with regenerations (each is an AI call).
// Both answer the guide, caption and notes only, on every plan: the cut itself
// reaches the browser through the video builder (GET /api/studio/builds/[id]),
// where it counts as one AI-made video (lib/studioClips/cutMeter.ts).

async function load(idParam: string, idxParam: string) {
  const idx = Number(idxParam);
  const r = await studioRequest();
  if (!r.ok) return { res: r.res } as const;
  if (!Number.isInteger(idx) || idx < 0) return { res: NextResponse.json({ error: "Unknown post." }, { status: 400 }) } as const;
  const project = await getProjectRow(r.ctx.client, r.ctx.ownerId, r.ctx.workspace?.id ?? null, idParam);
  if (!project) return { res: await projectMissing(r.ctx, idParam) } as const;
  if (!project.yield?.opportunities.some((o) => o.idx === idx)) return { res: NextResponse.json({ error: "That post is not in this project's results." }, { status: 404 }) } as const;
  return { r, idx, project } as const;
}


export async function GET(_req: Request, { params }: { params: Promise<{ id: string; idx: string }> }) {
  const { id, idx } = await params;
  try {
    const l = await load(id, idx);
    if ("res" in l) return l.res;
    const build = await loadBuild(l.r.ctx.client, l.r.ctx.ownerId, l.project.id, l.idx, await clipRows(l.r.ctx.client, l.project.id, l.r.ctx.ownerId));
    if (!build) return NextResponse.json({ error: "Not built yet." }, { status: 404 });
    return NextResponse.json(guideOnly(build));
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/projects/[id]/opportunities/[idx]", e);
  }
}

export const POST = withSteps("cut", async (_req: Request, { params }: { params: Promise<{ id: string; idx: string }> }) => {
  const { id, idx } = await params;
  try {
    const l = await load(id, idx);
    if ("res" in l) return l.res;
    const { ctx } = l.r;
    const forbidden = requireMutate(ctx);
    if (forbidden) return forbidden;
    const existing = await loadBuild(ctx.client, ctx.ownerId, l.project.id, l.idx, await clipRows(ctx.client, l.project.id, ctx.ownerId));
    if (existing) return NextResponse.json(guideOnly(existing));
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, "build_from_clips");
    if (denied) return denied;
    const limited = await perUserLimit(ctx.ownerId, "clip_edl", 40, "video edits");
    if (limited) return limited;
    const acct = await accountContext(ctx.client, ctx.ownerId, brandWorkspace(ctx), ctx.workspace?.id ?? null);
    recordFor({ ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, learnedFrom: acct.learnedFrom, projectId: l.project.id });
    const build = await buildOpportunity(ctx.client, { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, project: l.project, idx: l.idx, acct, knowledge: { patternScope: nicheScopeId(ctx) } });
    recordBuild(build.id);
    return NextResponse.json(guideOnly(build));
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const msg = e instanceof AnalysisError ? `${e.message} Try again.` : publicMessage("studio/projects/[id]/opportunities/[idx]", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
});
