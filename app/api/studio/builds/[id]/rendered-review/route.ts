import { NextResponse } from "next/server";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, clipRows } from "@/lib/studioClips/server";
import { describeCut, type InstructClip } from "@/lib/studioClips/instruct";
import { timeline } from "@/lib/studioClips/timeline";
import { cutEvents } from "@/lib/studioClips/audioOps";
import { storedAskedOf } from "@/lib/studioClips/briefParts";
import { RENDER, type SoundRead } from "@/lib/studioClips/renderCheck";
import { MAX_FRAMES, soundEvidence, type RenderedReview } from "@/lib/studioClips/renderedReviewPlan";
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

// POST { edl, frames: [{ t, why, data }], sound: [{ rmsDb, peakDb }] } -> RenderedReview | { off: true }
// The review of the video the browser just exported (lib/studioClips/renderedReview.ts): the frames it took from the
// file and the sound it measured, judged with the cut and the footage SOCIA watched. Nothing is written or changed
// here: the editor shows the notes, and a fix runs only when the person sends it to Tell SOCIA.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  if (!renderedReviewOn()) return NextResponse.json({ off: true });
  const body = (await req.json().catch(() => null)) as { edl?: Edl; frames?: unknown; sound?: unknown } | null;
  if (!body?.edl || !Array.isArray(body.edl.segments) || !Array.isArray(body.edl.text)) return NextResponse.json({ error: "No cut to review." }, { status: 400 });
  // The cut goes into a paid prompt: one a real editor sends is far inside these.
  if (!body.edl.segments.length || body.edl.segments.length > MAX_SEGMENTS || body.edl.text.length > MAX_LINES || JSON.stringify(body.edl).length > MAX_EDL_CHARS) return NextResponse.json({ error: "That cut is too large to review." }, { status: 400 });
  const frames: ReviewFrame[] = (Array.isArray(body.frames) ? body.frames : []).slice(0, MAX_FRAMES).flatMap((f) => {
    const o = f as { t?: unknown; why?: unknown; data?: unknown } | null;
    if (!o || typeof o.t !== "number" || !Number.isFinite(o.t) || typeof o.data !== "string") return [];
    const data = o.data.replace(/^data:image\/jpeg;base64,/, "");
    // A JPEG's base64 starts "/9j/": anything else would be sent under the wrong type and refused after a paid try.
    if (!data.startsWith("/9j/") || data.length > MAX_FRAME_CHARS || !/^[A-Za-z0-9+/=]+$/.test(data)) return [];
    return [{ t: Math.max(0, o.t), why: typeof o.why === "string" ? o.why.slice(0, 80) : "a frame", data }];
  });
  if (!frames.length) return NextResponse.json({ error: "No frames of the video were sent." }, { status: 400 });
  const sound: SoundRead | null = Array.isArray(body.sound) ? (body.sound as unknown[]).slice(0, MAX_WINDOWS).map((w) => {
    const o = w as { rmsDb?: unknown; peakDb?: unknown } | null;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-120, Math.min(6, v)) : -120);
    return { rmsDb: n(o?.rmsDb), peakDb: n(o?.peakDb) };
  }) : null;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  // Its own bucket, so reviews never use up Tell SOCIA's allowance; the editor asks for at most two a session.
  const limited = await perUserLimit(ctx.ownerId, "studio_rendered_review", REVIEWS_PER_HOUR, "reviews of your videos");
  if (limited) return limited;
  try {
    const data = await buildPlayerData(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id, true);
    if (!data) return buildMissing(ctx, id);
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
    let totalSec: number, evidence: string[], asked: string, description: string;
    try {
      totalSec = timeline(body.edl).durationSec;
      const spoken = (cutEvents(body.edl, clips).spoken ?? []).map((w) => ({ start: w.t, end: w.end }));
      evidence = soundEvidence(sound, body.edl, spoken, RENDER.windowSec);
      asked = body.edl.brief ? storedAskedOf(body.edl.brief) ?? "" : "";
      description = describeCut(body.edl, clips);
    } catch { return NextResponse.json({ error: "That cut couldn't be read. Reload the editor." }, { status: 400 }); }
    const notes = await reviewRendered({ ownerId: ctx.ownerId, asked, description, sound: evidence, frames, totalSec });
    // Only what was really given is claimed: the frames sent, and the sound when it was measured.
    const out: RenderedReview = { looked: { frames: frames.length, sound: evidence.length > 0 }, notes };
    return NextResponse.json(notes.length ? out : { ...out, looked: { frames: 0, sound: false } });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/rendered-review", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    console.error("[studio] rendered review:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SOCIA couldn't review the video this time." }, { status: 500 });
  }
}
