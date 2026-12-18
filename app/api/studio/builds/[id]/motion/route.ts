import { NextResponse } from "next/server";
import { headSpans } from "@/lib/studioClips/heads";
import { cutAfter, recordFor, withSteps } from "@/lib/studioTrace/record";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { rateHit } from "@/lib/oauth/runtime";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, isOwnCutIdx, loadBuildRow, markMotionRun, writeMotionScenes } from "@/lib/studioClips/server";
import { isMakeSave, motionDue, runOf } from "@/lib/motionSpec/run";
import { carriedDesigns } from "@/lib/motionSpec/carry";
import { craftOn } from "@/lib/editingCraft/flag";
import { designCraft, graphicsCraft } from "@/lib/editingCraft/guide";
import { cleanRead } from "@/lib/editingCraft/read";
import { storedAskedOf } from "@/lib/studioClips/briefParts";
import { explore, execute, exploreInput, motionScenes, motionSpecOn, placeMotion, reviewMoments, revise, type Executed, type MotionFrame } from "@/lib/motionSpec/server";
import { picked } from "@/lib/motionSpec/prompts";
import { FRAMES_PER_MOMENT, REVIEW_MOMENTS } from "@/lib/motionSpec/review";
import type { EdlScene } from "@/lib/studioClips/scenes";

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
// POST { step: "skip" } -> { done: true }: the person chose no graphics for this video.
// With by: "make" the make screen runs the steps itself, before SOCIA's check of the finished video (STUDIO_CRAFT).
// Where the cut has got to is on it (lib/motionSpec/run.ts): a design runs once, a reload or second tab waits for it
// and takes its result, and a design whose review is due is reviewed even after a reload. A step that fails is over:
// the cut is never designed (or paid for) twice; the automatic check then runs as it would without designs.
// Off unless STUDIO_MOTION_SPEC is "1", or "accounts" with this owner listed in STUDIO_MOTION_SPEC_ACCOUNTS (lib/motionSpec/
// server.ts motionSpecOn): every step is a paid Opus call.

/** Designs and reviews in one hour per account (a team shares them), on top of the plan's monthly AI ceiling (lib/rateLimit.ts AI_BUCKETS). */
const PER_HOUR = 6;
const MAX_FRAME_CHARS = 200_000;
/** How long a step's claim on a cut holds (socia_rate_hit, shared by every server process): it stops two
 *  requests at once. The nightly clean-up of counters (supabase/ai-assistants.sql) can drop it after a day, so the cut's own
 *  record is what keeps a step from being paid for again later. */
const CLAIM_SECONDS = 30 * 24 * 3600;
/** The latest a waiting request stops waiting, from the request's own start: a clean answer well inside maxDuration. */
const WAIT_UNTIL_MS = 280_000;

export const POST = withSteps("motion_design", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const begun = Date.now();
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  if (!motionSpecOn(ctx.ownerId)) return NextResponse.json({ off: true });
  const body = (await req.json().catch(() => null)) as { step?: unknown; frames?: unknown; by?: unknown } | null;
  const step = body?.step === "review" ? "review" : body?.step === "design" ? "design" : body?.step === "skip" ? "skip" : null;
  if (!step) return NextResponse.json({ error: "Say which step: design, review or skip." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  const wsId = ctx.workspace?.id ?? null;
  const now = () => new Date().toISOString();
  // Another request has the step: wait for the cut to move on (lib/motionSpec/run.ts), then hand back what it is.
  const waitPast = async (state: "wait" | "review") => {
    const started = Date.now();
    while (Date.now() - begun < WAIT_UNTIL_MS - 6000) {
      await new Promise((res) => setTimeout(res, 4000));
      const cur = await loadBuildRow(ctx.client, ctx.ownerId, wsId, id);
      if (!cur?.edl) break;
      const due = motionDue(cur.edl);
      // The other request claimed but has not started (refused by the hourly limit, say): it will not; stop waiting.
      if (due === "design") { if (Date.now() - started > 20_000) break; continue; }
      if (due === state) continue;
      // Waiting on a design: its moments, now due their review, or nothing (it left the cut clean or failed).
      if (state === "wait") return NextResponse.json(due === "review" ? { edl: cur.edl } : { done: true });
      // Waiting on a review: the reviewed cut.
      return NextResponse.json(runOf(cur.edl)?.state === "done" ? { edl: cur.edl } : { done: true });
    }
    return NextResponse.json({ done: true });
  };
  let paying = false;
  try {
    const data = await buildPlayerData(ctx.client, ctx.ownerId, wsId, id, true);
    if (!data) return buildMissing(ctx, id);
    const row = await loadBuildRow(ctx.client, ctx.ownerId, wsId, id);
    const edl = row?.edl;
    if (!edl) return buildMissing(ctx, id);
    // SOCIA's own cut only (the person's own cuts are never designed over), for both steps.
    if (isOwnCutIdx(row.opportunity_idx)) return NextResponse.json({ done: true });
    const due = motionDue(edl);
    // The person chose no graphics: nothing is designed, now or when the video is opened in the editor. Free.
    if (step === "skip") {
      if (due === "design" && data.motionDesign) await markMotionRun(ctx.client, ctx.ownerId, wsId, id, { state: "skipped", at: now() });
      return NextResponse.json({ done: true });
    }
    if (step === "design") {
      // Made again after it was designed: the designs already paid for go back on the footage they were drawn for. Free.
      if (due == null && body?.by === "make" && craftOn(ctx.ownerId) && isMakeSave(edl) && runOf(edl)?.state === "done") {
        const was = (edl.scenes ?? []).some((s) => s.motion) ? null : [...(row.edl_history ?? [])].reverse().find((h) => (h.scenes ?? []).some((s) => s.motion));
        const back = was ? carriedDesigns(was, edl) : [];
        if (!back.length) return NextResponse.json({ done: true });
        const clips = data.sources.map((s) => ({ id: s.clipId, words: s.words ?? null, durationSec: s.durationSec }));
        const out = await writeMotionScenes(ctx.client, ctx.ownerId, wsId, id, edl, placeMotion(edl, back, clips), { state: "done", at: now() }, Object.fromEntries(clips.map((c) => [c.id, c.words])));
        return NextResponse.json(out ? { edl: out, made: back.length } : { done: true });
      }
      // Designed already (a reload between the steps): the editor goes on to the review. Under way: wait for it.
      if (due === "review") return NextResponse.json({ edl });
      if (due === "wait") return await waitPast("wait");
      // Never started, on a cut SOCIA made, unchecked and changed by nobody since (lib/studioClips/server.ts motionWanted).
      if (due !== "design" || !data.motionDesign) return NextResponse.json({ done: true });
    } else if (due !== "review") return NextResponse.json({ done: true });
    const frames: MotionFrame[] = step === "review" ? framesOf(body?.frames) : [];
    if (step === "review" && !frames.length) return NextResponse.json({ error: "No frames of the designed moments were sent." }, { status: 400 });
    // The hourly limit first: a request it turns away must not use up the cut's one claim.
    const limited = await perUserLimit(ctx.ownerId, "motion_spec", PER_HOUR, "SOCIA's designed moments");
    if (limited) return limited;
    // Claimed once per cut and step before any paid call, in the database: a second tab, a reload or another server
    // process pays nothing and waits for the first one's result instead.
    const claim = await rateHit(`build:${id}:motion_${step}`, CLAIM_SECONDS, 1);
    if (claim === "unavailable") return NextResponse.json({ error: "SOCIA can't check this video's design step just now. Try again in a minute.", code: "rate_unavailable" }, { status: 503 });
    if (claim === "limited") return await waitPast(step === "design" ? "wait" : "review");
    // From here the step is paid for and recorded on the cut: it ends designed or done, never started again.
    paying = true;
    recordFor({ ownerId: ctx.ownerId, wsId, projectId: data.build.projectId, buildId: id }, step === "review" ? "motion_review" : "motion_design");
    cutAfter("Cut to design for", edl);
    if (step === "design") await markMotionRun(ctx.client, ctx.ownerId, wsId, id, { state: "running", at: now() });

    const clips = data.sources.map((s) => ({ id: s.clipId, words: s.words ?? null, durationSec: s.durationSec }));
    const words = Object.fromEntries(clips.map((c) => [c.id, c.words]));
    const read = cleanRead(edl.read);
    const x = exploreInput(edl, clips, { asked: edl.brief ? storedAskedOf(edl.brief) ?? "" : "", heads: headSpans(edl, data.sources), ...(craftOn(ctx.ownerId) ? { craft: { choose: graphicsCraft(read), draw: designCraft(read) } } : {}) });
    const call = { ownerId: ctx.ownerId };

    if (step === "design") {
      const moments = await explore(x, call);
      // In parallel; one that fails (an overloaded call) costs only itself: the others, paid for, still count.
      const tried = await Promise.allSettled(moments.filter((m) => picked(m)).map((m) => execute(m, x, call)));
      const done: Executed[] = tried.flatMap((t) => (t.status === "fulfilled" ? [t.value] : []));
      if (!done.length && tried.length) throw (tried[0] as PromiseRejectedResult).reason;
      const scenes = motionScenes(done);
      const out = scenes.length ? await writeMotionScenes(ctx.client, ctx.ownerId, wsId, id, edl, placeMotion(edl, scenes, clips), { state: "designed", at: now() }, words) : null;
      if (!out) await markMotionRun(ctx.client, ctx.ownerId, wsId, id, { state: "done", at: now() });
      paying = false;
      cutAfter("Placed the designed moments", out ?? edl, done.map((d) => ({ at: d.moment.at, why: d.moment.why, made: Boolean(d.spec), tries: d.tries, errors: d.errors })));
      return NextResponse.json({ ...(out ? { edl: out } : { done: true }), made: out ? scenes.length : 0, moments: moments.map((m) => ({ at: m.at, end: m.end, why: m.why, pick: picked(m)?.idea ?? "leave the footage clean" })) });
    }

    // Review: what the frames show of each moment not reviewed yet; one revision where asked, the validator deciding.
    const designed = (edl.scenes ?? []).filter((s) => s.motion);
    const due2 = designed.filter((s) => !s.motion!.reviewed).slice(0, REVIEW_MOMENTS);
    // Frames are matched to moments by time (ids are the stored cut's, and a save renumbers them).
    const inMoment = (f: MotionFrame) => due2.find((s) => f.t >= s.atSec! - 0.05 && f.t <= s.atSec! + s.dur + 0.05);
    const seen = frames.flatMap((f) => { const s = inMoment(f); return s ? [{ ...f, seq: s.id }] : []; });
    const verdicts = seen.length ? await reviewMoments(due2, seen, Object.fromEntries(due2.map((s) => [s.id, s.motion!.why ?? ""])), call, x.craft?.draw) : [];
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
    const out = verdicts.length ? await writeMotionScenes(ctx.client, ctx.ownerId, wsId, id, edl, placeMotion(edl, next, clips, { replace: false }), { state: "done", at: now() }, words) : null;
    if (!out) await markMotionRun(ctx.client, ctx.ownerId, wsId, id, { state: "done", at: now() });
    paying = false;
    cutAfter("Designed moments after their review", out ?? edl, { verdicts });
    return NextResponse.json({ ...(out ? { edl: out } : { done: true }), verdicts });
  } catch (e) {
    // A step that failed after it started is over: it is never started (or paid for) again.
    if (paying) await markMotionRun(ctx.client, ctx.ownerId, wsId, id, { state: "done", at: now() }).catch(() => undefined);
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/motion", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    console.error("[studio] motion spec:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: step === "review" ? "SOCIA couldn't review the designed moments this time." : "SOCIA couldn't design the moments this time." }, { status: 500 });
  }
});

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
