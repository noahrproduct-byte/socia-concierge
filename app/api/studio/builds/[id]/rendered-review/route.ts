import { NextResponse } from "next/server";
import { cutAfter, cutReceived, recordFor, withSteps } from "@/lib/studioTrace/record";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, clipRows, markQc, reviewClips } from "@/lib/studioClips/server";
import { trackProfiles, playlistForEdit } from "@/lib/music/tracks";
import { opsFor } from "@/lib/studioClips/instructModel";
import { applySafeFixes, fixesInstruction, QC_VERSION, type QcRecord } from "@/lib/studioClips/autoQc";
import { describeCut, type InstructClip } from "@/lib/studioClips/instruct";
import { timeline } from "@/lib/studioClips/timeline";
import { cutEvents } from "@/lib/studioClips/audioOps";
import { storedAskedOf } from "@/lib/studioClips/briefParts";
import { RENDER, type SoundRead } from "@/lib/studioClips/renderCheck";
import { evidenceOf, MAX_FRAMES, soundEvidence, timelineEvents, type RenderedReview } from "@/lib/studioClips/renderedReviewPlan";
import { renderedReviewOn, reviewRendered, type ReviewFrame } from "@/lib/studioClips/renderedReview";
import type { Edl } from "@/lib/studioClips/types";

export const runtime = "nodejs";
export const maxDuration = 120;

/** A frame is a JPEG FRAME_WIDTH wide: well under this many base64 characters. */
const MAX_FRAME_CHARS = 200_000;
const MAX_SEGMENTS = 80, MAX_LINES = 40, MAX_EDL_CHARS = 200_000;
/** Each review is a paid call with images. */
const REVIEWS_PER_HOUR = 10;
/** The sound: one window per RENDER.windowSec, for at most five minutes. */
const MAX_WINDOWS = Math.ceil(300 / RENDER.windowSec);

// POST { edl, frames: [{ t, why, data, role?, seq? }], sound?: [{ rmsDb, peakDb }], mode?: "export" | "auto" }
//   -> RenderedReview (+ qc in auto mode) | { off: true }
// export: the review of the video the browser just exported, from frames of the file and its measured sound. Nothing
//   is changed here: the editor shows the notes, and a fix runs only when the person sends it to Tell SOCIA.
// auto:   SOCIA's own check of a video it made, from frames the editor drew from the composition (no export): once per
//   video (the record on the cut, lib/studioClips/autoQc.ts, claimed before any paid call), only on a cut SOCIA made,
//   and fixes worked out only while the cut is still exactly as stored. Nothing is saved here: the corrected cut goes
//   back to the editor, which takes it only if nothing changed meanwhile and saves it through its own save.
export const POST = withSteps("auto_check", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  if (!renderedReviewOn(ctx.ownerId)) return NextResponse.json({ off: true });
  const body = (await req.json().catch(() => null)) as { edl?: Edl; frames?: unknown; sound?: unknown; mode?: unknown } | null;
  const auto = body?.mode === "auto";
  if (!body?.edl || !Array.isArray(body.edl.segments) || !Array.isArray(body.edl.text)) return NextResponse.json({ error: "No cut to review." }, { status: 400 });
  // The cut goes into a paid prompt: one a real editor sends is far inside these.
  if (!body.edl.segments.length || body.edl.segments.length > MAX_SEGMENTS || body.edl.text.length > MAX_LINES || JSON.stringify(body.edl).length > MAX_EDL_CHARS) return NextResponse.json({ error: "That cut is too large to review." }, { status: 400 });
  const frames: ReviewFrame[] = (Array.isArray(body.frames) ? body.frames : []).slice(0, MAX_FRAMES).flatMap((f) => {
    const o = f as { t?: unknown; why?: unknown; data?: unknown; role?: unknown; seq?: unknown } | null;
    if (!o || typeof o.t !== "number" || !Number.isFinite(o.t) || typeof o.data !== "string") return [];
    const data = o.data.replace(/^data:image\/jpeg;base64,/, "");
    // A JPEG's base64 starts "/9j/": anything else would be sent under the wrong type and refused after a paid try.
    if (!data.startsWith("/9j/") || data.length > MAX_FRAME_CHARS || !/^[A-Za-z0-9+/=]+$/.test(data)) return [];
    return [{ t: Math.max(0, o.t), why: typeof o.why === "string" ? o.why.slice(0, 80) : "a frame", data, ...(o.role === "sequence" && typeof o.seq === "string" ? { role: "sequence" as const, seq: o.seq.slice(0, 60) } : { role: "still" as const }) }];
  });
  if (!frames.length) return NextResponse.json({ error: "No frames of the video were sent." }, { status: 400 });
  const sound: SoundRead | null = Array.isArray(body.sound) ? (body.sound as unknown[]).slice(0, MAX_WINDOWS).map((w) => {
    const o = w as { rmsDb?: unknown; peakDb?: unknown } | null;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-120, Math.min(6, v)) : -120);
    return { rmsDb: n(o?.rmsDb), peakDb: n(o?.peakDb) };
  }) : null;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  // Its own bucket, so reviews never use up Tell SOCIA's allowance; the editor asks for at most two a session.
  try {
    const wsId = ctx.workspace?.id ?? null;
    const data = await buildPlayerData(ctx.client, ctx.ownerId, wsId, id, true);
    if (!data) return buildMissing(ctx, id);
    // The automatic check runs once, on a cut SOCIA made (autoQc is set only then): asked again, it answers what it
    // found, and uses up no review.
    if (auto && !data.autoQc) return NextResponse.json({ done: true, qc: data.build.edl?.qc ?? null });
    const limited = await perUserLimit(ctx.ownerId, "studio_rendered_review", REVIEWS_PER_HOUR, "reviews of your videos");
    if (limited) return limited;
    // What SOCIA saw in each clip when it watched the footage, reused: the review watches nothing again.
    const rows = await clipRows(ctx.client, data.build.projectId, ctx.ownerId).catch(() => []);
    const cards = new Map(rows.map((row) => [row.id, row.card]));
    const clips: InstructClip[] = data.sources.map((s) => {
      const card = cards.get(s.clipId);
      return { id: s.clipId, position: s.position, durationSec: s.durationSec, words: s.words, moments: s.moments, shows: card ? [card.subject, card.action, card.setting].filter(Boolean).join("; ") : null };
    });
    const known = new Set(clips.map((c) => c.id));
    if (!body.edl.segments.every((s) => known.has(s.clipId))) return NextResponse.json({ error: "That cut uses footage that is no longer in this project. Reload the editor." }, { status: 409 });
    // A cut the editor couldn't have sent is refused before any paid call.
    let totalSec: number, evidence: string[], asked: string, description: string, events: string[];
    const song = body.edl.soundtrack ? (await trackProfiles(ctx.client, ctx.ownerId, wsId).catch(() => new Map())).get(body.edl.soundtrack.trackId) ?? null : null;
    try {
      totalSec = timeline(body.edl).durationSec;
      const spoken = (cutEvents(body.edl, clips).spoken ?? []).map((w) => ({ start: w.t, end: w.end }));
      evidence = soundEvidence(sound, body.edl, spoken, RENDER.windowSec);
      asked = body.edl.brief ? storedAskedOf(body.edl.brief) ?? "" : "";
      description = describeCut(body.edl, clips);
      events = timelineEvents(body.edl, song);
    } catch { return NextResponse.json({ error: "That cut couldn't be read. Reload the editor." }, { status: 400 }); }
    const ev = evidenceOf(frames, evidence.length > 0, Boolean(song));
    // The automatic check is part of making the video; a review of an export the person asked for is not.
    if (auto) recordFor({ ownerId: ctx.ownerId, wsId, projectId: data.build.projectId, buildId: id });
    cutReceived(body.edl, { frames: frames.length, sound: evidence });
    // The video is claimed before the paid call: a second tab, a reopen or a failure never pays for it again.
    const started = new Date().toISOString();
    if (auto) await markQc(ctx.client, ctx.ownerId, wsId, id, { v: QC_VERSION, at: started, looked: { frames: 0, sound: false }, safe: [], held: [], pending: true });
    const notes = await reviewRendered({ ownerId: ctx.ownerId, asked, description, sound: evidence, events, frames, totalSec, evidence: ev, source: auto ? "composition" : "export" });
    // Only what was really given is claimed: the frames sent, and the sound when it was measured.
    const looked = notes.length ? { frames: frames.length, sound: evidence.length > 0 } : { frames: 0, sound: false };
    const out: RenderedReview = { looked, notes };
    if (!auto) return NextResponse.json(out);

    // The automatic check: fixes only on the cut exactly as stored (the person hasn't changed it). They are not saved
    // here: the editor takes them as one undo step only if its cut is still the one it sent, and saves them itself.
    const same = stable(comparable(data.build.edl!)) === stable(comparable(body.edl));
    const instruction = fixesInstruction(notes);
    let qc: QcRecord = { v: QC_VERSION, at: started, looked, safe: [], held: [], ...(same ? {} : { skippedForEdits: true as const }) };
    let edl: Edl | null = null;
    if (same && instruction) {
      // One call to turn the fixes into Tell SOCIA's operations; never repeated for this video.
      const { ops } = await opsFor(instruction, description, ctx.ownerId);
      const playlist = await playlistForEdit(ctx.client, ctx.ownerId, wsId).catch(() => undefined);
      const fixed = applySafeFixes(body.edl, ops, clips, reviewClips(rows), { playlist });
      qc = { ...qc, safe: fixed.applied.slice(0, 12), held: fixed.held.slice(0, 8) };
      cutAfter("Automatic check fixes", fixed.edl, { applied: fixed.applied, held: fixed.held });
      if (fixed.applied.length) edl = fixed.edl;
    }
    await markQc(ctx.client, ctx.ownerId, wsId, id, qc);
    return NextResponse.json({ ...out, qc, ...(edl ? { edl } : {}) });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/rendered-review", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    console.error("[studio] rendered review:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SOCIA couldn't review the video this time." }, { status: 500 });
  }
});

/** The whole cut but the server's own record and decision line: any other difference means it has changed. */
// The server's own records (the check's, how SOCIA decided, where the motion design has got to) are never edits.
const comparable = (e: Edl) => { const { qc: _q, decision: _d, motionRun: _m, ...rest } = e as Edl & { qc?: unknown; decision?: unknown; motionRun?: unknown }; void _q; void _d; void _m; return rest; };
/** JSON with keys in order and nothing undefined, so the same cut always reads the same. */
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x));
