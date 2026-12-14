import { NextResponse } from "next/server";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { rateHit } from "@/lib/oauth/runtime";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, isOwnCutIdx, loadBuildRow, writeMotionScenes } from "@/lib/studioClips/server";
import { storedAskedOf } from "@/lib/studioClips/briefParts";
import { explore, execute, exploreInput, motionScenes, motionSpecOn, placeMotion, reviewMoments, revise, type Executed, type MotionFrame } from "@/lib/motionSpec/server";
import { picked } from "@/lib/motionSpec/prompts";
import { FRAMES_PER_MOMENT, REVIEW_MOMENTS } from "@/lib/motionSpec/review";
import type { EdlScene } from "@/lib/studioClips/scenes";
import type { Edl } from "@/lib/studioClips/types";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST { step: "design" } -> { edl, made, moments } | { off: true } | { done: true }
//   SOCIA designs the cut's moments (lib/motionSpec: explore, then execute; every spec through the validator) and
//   writes them to the stored cut as its own step (over covered footage they replace SOCIA's older cards, and the stage
//   still fills what they leave bare: placeMotion), only while the stored cut is unchanged. Once, on a cut SOCIA made,
//   as the editor first opens it, before the automatic check (so the check sees them).
// POST { step: "review", frames: [{ t, why, data, seq? }] } -> { edl, verdicts } | { off: true } | { done: true }
//   Frames of each designed moment, drawn from the composition in the editor: one review, keep, remove or one
//   revision each, written the same way. A moment is reviewed once.
// Off unless STUDIO_MOTION_SPEC is "1" (unset in production): every step is a paid Opus call.

/** Designs and reviews in one hour per person, on top of the plan's monthly AI ceiling (lib/rateLimit.ts AI_BUCKETS). */
const PER_HOUR = 6;
const MAX_FRAME_CHARS = 200_000;
/** How long a step's claim on a cut holds (socia_rate_hit, shared by every server process): longer than a step runs. */
const CLAIM_SECONDS = 1800;
/** How long a request that finds the step claimed waits for the first one's result (inside maxDuration). */
const WAIT_MS = 200_000;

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
  try {
    const data = await buildPlayerData(ctx.client, ctx.ownerId, wsId, id, true);
    if (!data) return buildMissing(ctx, id);
    const row = await loadBuildRow(ctx.client, ctx.ownerId, wsId, id);
    const edl = row?.edl;
    if (!edl) return buildMissing(ctx, id);
    const designed = (edl.scenes ?? []).filter((s) => s.motion);
    // SOCIA's own cut only (the person's own cuts are never designed over), for both steps.
    if (isOwnCutIdx(row.opportunity_idx)) return NextResponse.json({ done: true });
    // Design once, on a cut SOCIA made that is still due its first check and never saved since (no history: every
    // card on it is SOCIA's, so replacing cards over covers never touches one the person made); review once.
    if (step === "design" && (!data.motionDesign || designed.length || row.edl_history?.length)) return NextResponse.json({ done: true });
    if (step === "review" && !designed.some((s) => !s.motion!.reviewed)) return NextResponse.json({ done: true });
    const frames: MotionFrame[] = step === "review" ? framesOf(body?.frames) : [];
    if (step === "review" && !frames.length) return NextResponse.json({ error: "No frames of the designed moments were sent." }, { status: 400 });
    // Claimed once per cut and step before any paid call, in the database: a second tab, a reload or another server
    // process pays nothing. It waits for the first one's result instead and takes it, so its editor neither starts the
    // automatic check on the cut without the designs nor saves over them. A failed step is not retried (it never
    // pays twice); the automatic check then runs as it would without designs.
    const claim = await rateHit(`build:${id}:motion_${step}`, CLAIM_SECONDS, 1);
    if (claim === "unavailable") return NextResponse.json({ error: "SOCIA can't check this video's design step just now. Try again in a minute.", code: "rate_unavailable" }, { status: 503 });
    if (claim === "limited") {
      const settled = (e: Edl) => (step === "design" ? (e.scenes ?? []).some((s) => s.motion) : !(e.scenes ?? []).some((s) => s.motion && !s.motion.reviewed));
      for (const started = Date.now(); Date.now() - started < WAIT_MS; ) {
        await new Promise((r) => setTimeout(r, 4000));
        const now = await loadBuildRow(ctx.client, ctx.ownerId, wsId, id);
        if (now?.edl && settled(now.edl)) return NextResponse.json({ edl: now.edl });
      }
      return NextResponse.json({ done: true });
    }
    const limited = await perUserLimit(ctx.ownerId, "motion_spec", PER_HOUR, "SOCIA's designed moments");
    if (limited) return limited;

    const clips = data.sources.map((s) => ({ id: s.clipId, words: s.words ?? null, durationSec: s.durationSec }));
    const x = exploreInput(edl, clips, { asked: edl.brief ? storedAskedOf(edl.brief) ?? "" : "" });
    const call = { ownerId: ctx.ownerId };

    if (step === "design") {
      const moments = await explore(x, call);
      // In parallel: each picked moment is its own one or two calls, so the step stays well inside maxDuration.
      // One that fails (an overloaded call) costs only itself: the others, paid for, still count.
      const tried = await Promise.allSettled(moments.filter((m) => picked(m)).map((m) => execute(m, x, call)));
      const done: Executed[] = tried.flatMap((t) => (t.status === "fulfilled" ? [t.value] : []));
      if (!done.length && tried.length) throw (tried[0] as PromiseRejectedResult).reason;
      const scenes = motionScenes(done);
      const out = scenes.length ? await writeMotionScenes(ctx.client, ctx.ownerId, wsId, id, edl, placeMotion(edl, scenes, clips)) : null;
      return NextResponse.json({ ...(out ? { edl: out } : {}), made: out ? scenes.length : 0, moments: moments.map((m) => ({ at: m.at, end: m.end, why: m.why, pick: picked(m)?.idea ?? "leave the footage clean" })) });
    }

    // Review: what the frames show of each moment not reviewed yet; one revision where asked, the validator deciding.
    const due = designed.filter((s) => !s.motion!.reviewed).slice(0, REVIEW_MOMENTS);
    // Frames are matched to moments by time (ids are the stored cut's, and a save renumbers them).
    const inMoment = (f: MotionFrame) => due.find((s) => f.t >= s.atSec! - 0.05 && f.t <= s.atSec! + s.dur + 0.05);
    const seen = frames.flatMap((f) => { const s = inMoment(f); return s ? [{ ...f, seq: s.id }] : []; });
    if (!seen.length) return NextResponse.json({ error: "None of the frames sent fall inside a designed moment." }, { status: 400 });
    const verdicts = await reviewMoments(due, seen, Object.fromEntries(due.map((s) => [s.id, s.motion!.why ?? ""])), call);
    // Revisions in parallel; one that fails leaves its moment as it was.
    const next = (await Promise.all(designed.map(async (s): Promise<EdlScene | null> => {
      const v = verdicts.find((y) => y.id === s.id);
      if (!v || s.motion!.reviewed) return s;
      if (v.verdict === "remove") return null;
      const revised = v.verdict === "revise" ? await revise(s, v.note, x, call).catch(() => null) : null;
      const kept = revised ?? s;
      return { ...kept, motion: { ...kept.motion!, reviewed: true } };
    }))).filter((s): s is EdlScene => s != null);
    // A removed moment leaves its stretch to the stage again (placeMotion's never-empty fill); the review replaces
    // no card (one over a moment now was put there since the design).
    const out = await writeMotionScenes(ctx.client, ctx.ownerId, wsId, id, edl, placeMotion(edl, next, clips, { replace: false }));
    return NextResponse.json({ ...(out ? { edl: out } : {}), verdicts });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/motion", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    console.error("[studio] motion spec:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: step === "review" ? "SOCIA couldn't review the designed moments this time." : "SOCIA couldn't design the moments this time." }, { status: 500 });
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
