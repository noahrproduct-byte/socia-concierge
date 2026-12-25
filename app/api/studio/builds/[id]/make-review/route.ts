import { NextResponse } from "next/server";
import { cutAfter, cutReceived, noteStep, recordFor, withSteps } from "@/lib/studioTrace/record";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, clipRows, markQc } from "@/lib/studioClips/server";
import { playlistForEdit, trackProfiles } from "@/lib/music/tracks";
import type { InstructClip } from "@/lib/studioClips/instruct";
import { offFaceMeasured } from "@/lib/studioClips/placeShots";
import { storedAskedOf } from "@/lib/studioClips/briefParts";
import { cutRefusal, jpegData, soundIn } from "@/lib/studioClips/reviewInput";
import { QC_VERSION } from "@/lib/studioClips/autoQc";
import { blocking, coversPlan, FILE_FRAMES, LOOK_FRAMES, lookPlan, MAX_FRAMES_CHARS, type MakeIssue } from "@/lib/studioClips/makeReview";
import { clearLines } from "@/lib/studioClips/lineClear";
import { applyOwnFixes } from "@/lib/studioClips/makeReviewFix";
import { lookAsk } from "@/lib/studioClips/makeReviewAsk";
import { craftOn } from "@/lib/editingCraft/flag";
import { lookAtMade, makeReviewOn } from "@/lib/studioClips/makeReviewModel";
import type { Edl } from "@/lib/studioClips/types";

export const runtime = "nodejs";
export const maxDuration = 180;

/** Every look is a paid call with images: one video takes at most 4 (makeReviewLoop.ts), so this is two goes at one cut an hour. */
const LOOKS_PER_BUILD_HOUR = 8, LOOKS_PER_HOUR = 40;

// POST { edl, stage: "draft" | "file", whole?, asked?, frames: [{ t, why, data }], sound?, before?: { issues, applied } }
//   -> { issues, applied, edl? } | { off: true }
// SOCIA watches the whole video it made (lib/studioClips/makeReview.ts), drawn before the export or read from the
// finished file, and works out its own corrections. Nothing is saved here: the corrected cut goes back to the screen
// that is making the video, which stores it through the cut's own save and has it looked at again.
export const POST = withSteps("auto_check", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  if (!makeReviewOn(ctx.ownerId)) return NextResponse.json({ off: true });
  const body = (await req.json().catch(() => null)) as { edl?: Edl; stage?: unknown; whole?: unknown; asked?: unknown; frames?: unknown; sound?: unknown; before?: unknown } | null;
  const refusal = cutRefusal(body?.edl);
  if (refusal || !body?.edl) return NextResponse.json({ error: refusal ?? "No cut to review." }, { status: 400 });
  const edl = body.edl;
  const stage = body.stage === "file" ? "file" as const : "draft" as const;
  const whole = stage === "draft" || body.whole !== false;
  const sent = (Array.isArray(body.frames) ? body.frames : []).slice(0, LOOK_FRAMES);
  const taken = sent.flatMap((f) => {
    const o = f as { t?: unknown; why?: unknown; data?: unknown } | null;
    const data = jpegData(o?.data);
    return !o || typeof o.t !== "number" || !Number.isFinite(o.t) || !data ? [] : [{ t: Math.max(0, o.t), why: typeof o.why === "string" ? o.why.slice(0, 60) : "a frame", data }];
  }).sort((a, b) => a.t - b.t);
  if (!taken.length) return NextResponse.json({ error: "No frames of the video were sent." }, { status: 400 });
  if (taken.reduce((n, f) => n + f.data.length, 0) > MAX_FRAMES_CHARS * 1.1) return NextResponse.json({ error: "Those frames are too large to review." }, { status: 413 });
  const sound = soundIn(body.sound);
  const before = beforeIn(body.before);
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  try {
    const wsId = ctx.workspace?.id ?? null;
    const data = await buildPlayerData(ctx.client, ctx.ownerId, wsId, id, true);
    if (!data) return buildMissing(ctx, id);
    const rows = await clipRows(ctx.client, data.build.projectId, ctx.ownerId).catch(() => []);
    const cards = new Map(rows.map((row) => [row.id, row.card]));
    const clips: InstructClip[] = data.sources.map((s) => {
      const card = cards.get(s.clipId);
      return { id: s.clipId, position: s.position, durationSec: s.durationSec, words: s.words, moments: s.moments, ...(s.heads ? { heads: s.heads, width: s.width, height: s.height } : {}), shows: card ? [card.subject, card.action, card.setting].filter(Boolean).join("; ") : null };
    });
    const known = new Set(clips.map((c) => c.id));
    if (!edl.segments.every((s) => known.has(s.clipId))) return NextResponse.json({ error: "That cut uses footage that is no longer in this project." }, { status: 409 });
    const song = edl.soundtrack ? (await trackProfiles(ctx.client, ctx.ownerId, wsId).catch(() => new Map())).get(edl.soundtrack.trackId) ?? null : null;
    // A cut this screen couldn't have sent is refused before any paid call.
    let built: ReturnType<typeof lookAsk>;
    try { built = lookAsk({ ...edl, read: data.build.edl?.read }, clips, { asked: typeof body.asked === "string" && body.asked.trim() ? body.asked.trim() : edl.brief ? storedAskedOf(edl.brief) ?? "" : "", frames: taken, sound, song, craft: craftOn(ctx.ownerId) }); } catch { return NextResponse.json({ error: "That cut couldn't be read." }, { status: 400 }); }
    const { ask, totalSec } = built;
    // Frames that don't cover the video can't speak for it: refused, so the screen says it wasn't checked.
    if (!coversPlan(lookPlan(edl, Object.fromEntries(clips.map((c) => [c.id, c.words])), whole ? LOOK_FRAMES : FILE_FRAMES), taken)) return NextResponse.json({ error: "Some of the video couldn't be seen." }, { status: 422 });
    const limited = await perUserLimit(ctx.ownerId, "studio_make_review", LOOKS_PER_HOUR, "checks of your videos") ?? await perUserLimit(`${ctx.ownerId}:${id}`, "studio_make_review", LOOKS_PER_BUILD_HOUR, "checks of this video", ctx.ownerId);
    if (limited) return limited;
    recordFor({ ownerId: ctx.ownerId, wsId, projectId: data.build.projectId, buildId: id });
    cutReceived(edl, { stage, frames: ask.frames.map((f) => f.label), sound: ask.sound });
    const look = await lookAtMade(ctx.ownerId, { stage, ...ask, before }, totalSec);
    // No answer to read is not a pass: the screen says the video wasn't checked.
    if (!look) return NextResponse.json({ error: "SOCIA couldn't read its own check of the video." }, { status: 502 });
    const wrong = blocking(look.issues).length > 0;
    noteStep("What SOCIA found", { summary: look.summary, issues: look.issues });
    let fixed: Edl | null = null, applied: string[] = [];
    // Corrections only for something that is wrong: a better idea alone never changes a video that works.
    if (wrong && look.ops.length) {
      const playlist = await playlistForEdit(ctx.client, ctx.ownerId, wsId).catch(() => undefined);
      const done = applyOwnFixes(edl, look.ops, clips, { playlist });
      applied = done.done.slice(0, 16);
      // A corrected cut goes through the same step that kept the first one off the person's face (placeShots.ts), when its
      // clips were measured; when they were not, its lines are still cleared of each other and of the graphics
      // (lineClear.ts), so a line the correction added is not left under another where it would never show.
      if (applied.length && done.edl.segments.length) fixed = cutAfter("SOCIA's corrections to its own video", offFaceMeasured(done.edl, data.sources)?.edl ?? clearLines(done.edl, Object.fromEntries(clips.map((c) => [c.id, c.words]))).edl, { applied, skipped: done.skipped });
      else applied = [];
    }
    // The editor's own automatic check is the same question asked again: the finished file was looked at, so it isn't run.
    // Not while the cut still waits for its designs: they come first, and the video they make is a new one to check.
    if (stage === "file" && !data.motionDesign) await markQc(ctx.client, ctx.ownerId, wsId, id, { v: QC_VERSION, at: new Date().toISOString(), looked: { frames: ask.frames.length, sound: ask.sound.length > 0 }, safe: before?.applied.slice(0, 12) ?? [], held: [] }).catch(() => undefined);
    return NextResponse.json({ issues: look.issues, applied, ...(fixed ? { edl: fixed } : {}) });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/make-review", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    console.error("[studio] make review:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SOCIA couldn't check the video this time." }, { status: 500 });
  }
});

/** What the look before found and did, as the screen sends it back: bounded, words only. */
function beforeIn(v: unknown): { issues: MakeIssue[]; applied: string[] } | null {
  const o = v as { issues?: unknown; applied?: unknown } | null;
  if (!o || !Array.isArray(o.issues)) return null;
  const issues = o.issues.slice(0, 20).flatMap((i) => {
    const x = i as Partial<MakeIssue> | null;
    return x && typeof x.what === "string" ? [{ severity: x.severity === "critical" ? "critical" as const : "major" as const, at: typeof x.at === "number" && Number.isFinite(x.at) ? x.at : null, what: x.what.slice(0, 240), cause: "" }] : [];
  });
  return { issues, applied: (Array.isArray(o.applied) ? o.applied : []).filter((a): a is string => typeof a === "string").slice(0, 16).map((a) => a.slice(0, 200)) };
}
