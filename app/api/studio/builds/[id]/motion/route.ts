import { NextResponse } from "next/server";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, loadBuildRow, writeMotionScenes } from "@/lib/studioClips/server";
import { storedAskedOf } from "@/lib/studioClips/briefParts";
import { explore, execute, exploreInput, motionScenes, motionSpecOn, reviewMoments, revise, type Executed, type MotionFrame } from "@/lib/motionSpec/server";
import { picked } from "@/lib/motionSpec/prompts";
import { FRAMES_PER_MOMENT, REVIEW_MOMENTS } from "@/lib/motionSpec/review";
import type { EdlScene } from "@/lib/studioClips/scenes";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST { step: "design" } -> { edl, made, moments } | { off: true } | { done: true }
//   SOCIA designs the cut's moments (lib/motionSpec: explore, then execute; every spec through the validator) and
//   writes them to the stored cut as its own step, only while the stored cut is unchanged. Once, on a cut SOCIA made,
//   as the editor first opens it, before the automatic check (so the check sees them).
// POST { step: "review", frames: [{ t, why, data, seq? }] } -> { edl, verdicts } | { off: true } | { done: true }
//   Frames of each designed moment, drawn from the composition in the editor: one review, keep, remove or one
//   revision each, written the same way. A moment is reviewed once.
// Off unless STUDIO_MOTION_SPEC is "1" (unset in production): every step is a paid Opus call.

/** Designs and reviews in one hour per person, on top of the plan's monthly AI ceiling (lib/rateLimit.ts AI_BUCKETS). */
const PER_HOUR = 6;
const MAX_FRAME_CHARS = 200_000;
/** One step at a time per cut in this server: a second tab never pays for the same design. */
const running = new Set<string>();

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  if (!motionSpecOn()) return NextResponse.json({ off: true });
  const body = (await req.json().catch(() => null)) as { step?: unknown; frames?: unknown } | null;
  const step = body?.step === "review" ? "review" : body?.step === "design" ? "design" : null;
  if (!step) return NextResponse.json({ error: "Say which step: design or review." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  const wsId = ctx.workspace?.id ?? null;
  const claim = `${ctx.ownerId}:${id}`;
  if (running.has(claim)) return NextResponse.json({ done: true });
  running.add(claim);
  try {
    const data = await buildPlayerData(ctx.client, ctx.ownerId, wsId, id, true);
    if (!data) return buildMissing(ctx, id);
    const row = await loadBuildRow(ctx.client, ctx.ownerId, wsId, id);
    const edl = row?.edl;
    if (!edl) return buildMissing(ctx, id);
    const designed = (edl.scenes ?? []).filter((s) => s.motion);
    // Design once, on a cut SOCIA made that is still due its first check; review once, what was designed.
    if (step === "design" && (!data.motionDesign || designed.length)) return NextResponse.json({ done: true });
    if (step === "review" && !designed.some((s) => !s.motion!.reviewed)) return NextResponse.json({ done: true });
    const frames: MotionFrame[] = step === "review" ? framesOf(body?.frames) : [];
    if (step === "review" && !frames.length) return NextResponse.json({ error: "No frames of the designed moments were sent." }, { status: 400 });
    const limited = await perUserLimit(ctx.ownerId, "motion_spec", PER_HOUR, "SOCIA's designed moments");
    if (limited) return limited;

    const clips = data.sources.map((s) => ({ id: s.clipId, words: s.words ?? null, durationSec: s.durationSec }));
    const x = exploreInput(edl, clips, { asked: edl.brief ? storedAskedOf(edl.brief) ?? "" : "" });
    const call = { ownerId: ctx.ownerId };

    if (step === "design") {
      const moments = await explore(x, call);
      const done: Executed[] = [];
      for (const m of moments) if (picked(m)) done.push(await execute(m, x, call));
      const scenes = motionScenes(done);
      // Numbered as motionScenes numbers them: by place among the executed moments.
      const why = Object.fromEntries(done.map((d, i) => [`motion-${i + 1}`, d.moment.why]).filter((_, i) => done[i].spec));
      const out = scenes.length ? await writeMotionScenes(ctx.client, ctx.ownerId, wsId, id, edl, scenes) : null;
      return NextResponse.json({ ...(out ? { edl: out } : {}), made: out ? scenes.length : 0, why, moments: moments.map((m) => ({ at: m.at, end: m.end, why: m.why, pick: picked(m)?.idea ?? "leave the footage clean" })) });
    }

    // Review: what the frames show of each moment not reviewed yet; one revision where asked, the validator deciding.
    const due = designed.filter((s) => !s.motion!.reviewed).slice(0, REVIEW_MOMENTS);
    const verdicts = await reviewMoments(due, frames.filter((f) => !f.seq || due.some((s) => s.id === f.seq)), {}, call);
    const next: EdlScene[] = [];
    for (const s of designed) {
      const v = verdicts.find((y) => y.id === s.id);
      if (!v || s.motion!.reviewed) { next.push(s); continue; }
      if (v.verdict === "remove") continue;
      const revised = v.verdict === "revise" ? await revise(s, v.note, x, call) : null;
      const kept = revised ?? s;
      next.push({ ...kept, motion: { ...kept.motion!, reviewed: true } });
    }
    const out = await writeMotionScenes(ctx.client, ctx.ownerId, wsId, id, edl, next);
    return NextResponse.json({ ...(out ? { edl: out } : {}), verdicts });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/motion", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    console.error("[studio] motion spec:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SOCIA couldn't design the moments this time." }, { status: 500 });
  } finally {
    running.delete(claim);
  }
}

/** The frames sent, checked as the rendered review's are: JPEG base64 only, bounded. */
function framesOf(v: unknown): MotionFrame[] {
  return (Array.isArray(v) ? v : []).slice(0, REVIEW_MOMENTS * FRAMES_PER_MOMENT).flatMap((f) => {
    const o = f as { t?: unknown; why?: unknown; data?: unknown; seq?: unknown } | null;
    if (!o || typeof o.t !== "number" || !Number.isFinite(o.t) || typeof o.data !== "string") return [];
    const data = o.data.replace(/^data:image\/jpeg;base64,/, "");
    if (!data.startsWith("/9j/") || data.length > MAX_FRAME_CHARS || !/^[A-Za-z0-9+/=]+$/.test(data)) return [];
    return [{ t: Math.max(0, o.t), why: typeof o.why === "string" ? o.why.slice(0, 80) : "a frame", data, ...(typeof o.seq === "string" ? { seq: o.seq.slice(0, 40) } : {}) }];
  });
}
