import { NextResponse } from "next/server";
import { studioRequest, requireMutate } from "@/lib/studioClips/auth";
import { readCreativePlan, writeCreativePlan } from "@/lib/studioClips/creativePlanServer";
import { errorResponse } from "@/lib/dbError";

export const runtime = "nodejs";

// A studio project's creative plan (Guided Creation, lib/studioClips/creativePlan.ts).
//   GET -> { creativePlan: CreativePlan | null }
//   PUT { creativePlan } -> { ok, creativePlan } (sanitised; 503 { notSetUp } before supabase/creative-plan.sql)
// No AI and no credits.

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  try {
    return NextResponse.json({ creativePlan: await readCreativePlan(r.ctx.client, r.ctx.ownerId, r.ctx.workspace?.id ?? null, id) });
  } catch (e) {
    return errorResponse("studio/projects/[id]/creative-plan", e);
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const forbidden = requireMutate(r.ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { creativePlan?: unknown } | null;
  try {
    const w = await writeCreativePlan(r.ctx.client, r.ctx.ownerId, r.ctx.workspace?.id ?? null, id, body?.creativePlan);
    if (w.ok) return NextResponse.json({ ok: true, creativePlan: w.plan });
    if (w.reason === "invalid") return NextResponse.json({ error: "That plan has no shots to keep." }, { status: 400 });
    if (w.reason === "missing") return NextResponse.json({ error: "That video isn't available." }, { status: 404 });
    if (w.reason === "not_set_up") return NextResponse.json({ error: "Saving the plan with the video isn't set up yet.", notSetUp: true }, { status: 503 });
    return NextResponse.json({ error: "SOCIA couldn't save the plan just now." }, { status: 502 });
  } catch (e) {
    return errorResponse("studio/projects/[id]/creative-plan", e);
  }
}
