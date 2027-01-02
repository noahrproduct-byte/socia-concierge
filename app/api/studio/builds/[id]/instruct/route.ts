import { NextResponse } from "next/server";
import { cutAfter, cutReceived, recordFor, withSteps } from "@/lib/studioTrace/record";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, clipRows } from "@/lib/studioClips/server";
import { describeCut, type InstructClip } from "@/lib/studioClips/instruct";
import { runInstruct } from "@/lib/studioClips/instructRun";
import { opsFor } from "@/lib/studioClips/instructModel";
import { askedBefore, asksOf } from "@/lib/studioClips/askHistory";
import { craftOn } from "@/lib/editingCraft/flag";
import { hidesOf } from "@/lib/studioClips/oneClip";
import { playlistForEdit } from "@/lib/music/tracks";
import { noteLesson } from "@/lib/studioClips/lessons";
import type { Edl } from "@/lib/studioClips/types";

export const runtime = "nodejs";
export const maxDuration = 120;

// POST { instruction, edl } -> { edl, reply, done, skipped, regenerate }
// "Tell SOCIA what to change": the person's words (typed, or spoken and
// transcribed in the browser) about the cut they are looking at. The cut
// sent is the editor's working copy, so unsaved trims are respected; the
// result goes back to the editor as an undoable change and is saved when the
// person saves. Nothing is written here. Capped per user per hour.
export const POST = withSteps("instruct", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  // typed: the person's own words when the instruction carries more (the editor's settings); "" when SOCIA wrote the request.
  // noRemake: this cut can't be made again from here ("manual": the person's own edit; "first": the cut is being made now;
  // "remade": it has just been made again for this same request, and only what is left of it is to be done).
  const body = (await req.json().catch(() => null)) as { instruction?: string; edl?: Edl; typed?: string; noRemake?: "manual" | "first" | "remade" | /** the storyboard, which doesn't start a new cut: the rest is done and that part is said to be left */ "later"; chip?: boolean; /** the make screen: all the person typed for this video, read for footage they don't want seen (STUDIO_CRAFT) */ own?: string } | null;
  const instruction = typeof body?.instruction === "string" ? body.instruction.trim().slice(0, 600) : "";
  // The person's words read only for what must not be seen: no change of the cut was asked for here.
  const only = !instruction && body?.noRemake === "first" && typeof body.own === "string" && Boolean(body.own.trim()) && craftOn(ctx.ownerId);
  if ((!instruction && !only) || !body?.edl || !Array.isArray(body.edl.segments) || !Array.isArray(body.edl.text)) return NextResponse.json({ error: "Say what to change, in a sentence or two." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  const limited = await perUserLimit(ctx.ownerId, "studio_instruct", 60, "edit instructions");
  if (limited) return limited;
  try {
    const data = await buildPlayerData(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id, true);
    if (!data) return buildMissing(ctx, id);
    // What SOCIA saw in each clip it has watched (its card), so a request about the picture can be followed.
    const cards = new Map((await clipRows(ctx.client, data.build.projectId, ctx.ownerId).catch(() => [])).map((row) => [row.id, row.card]));
    const clips: InstructClip[] = data.sources.map((s) => {
      const card = cards.get(s.clipId);
      return { id: s.clipId, position: s.position, durationSec: s.durationSec, words: s.words, moments: s.moments, ...(s.heads ? { heads: s.heads, width: s.width, height: s.height } : {}), shows: card ? [card.subject, card.action, card.setting].filter(Boolean).join("; ") : null };
    });
    const known = new Set(clips.map((c) => c.id));
    if (!body.edl.segments.every((s) => known.has(s.clipId))) return NextResponse.json({ error: "That cut uses footage that is no longer in this project. Reload the editor." }, { status: 409 });
    // The playlist for Tell SOCIA's "add a second song", read on every request (a song can be asked for by its name alone):
    // ids, names and stored paths, never signed here and never sent to the model. A failed read is undefined, not empty.
    const playlist = await playlistForEdit(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null).catch(() => undefined);
    // Only SOCIA's own step while the video is being made ("first"): what a person asks for later is their edit.
    if (body.noRemake === "first") recordFor({ ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, projectId: data.build.projectId, buildId: id });
    cutReceived(body.edl, { instruction });
    const own = body.noRemake === "first" && typeof body.own === "string" && craftOn(ctx.ownerId) ? body.own.trim() : "";
    const unseen = own ? { typed: own, hidden: hidesOf(data.build.edl), shows: [...cards.values()].flatMap((c) => (c?.moments ?? []).map((m) => m.label)) } : undefined;
    if (only) {
      const { unseen: told } = await opsFor("Change nothing in the cut: ops is []. Answer only what is asked below.", describeCut(body.edl, clips), ctx.ownerId, unseen);
      return NextResponse.json({ edl: body.edl, reply: "", done: [], skipped: [], regenerate: null, changed: false, ...(told ? { unseen: told } : {}) });
    }
    const run = await runInstruct({ ownerId: ctx.ownerId, edl: body.edl, clips, instruction, ...(unseen ? { unseen } : {}), typed: typeof body.typed === "string" ? body.typed : undefined, noRemake: body.noRemake, playlist, person: body.noRemake !== "first" && body.typed !== "", ...(body.noRemake !== "first" ? { // What is left of a request isn't shown to the model as one already finished.
      earlier: askedBefore(asksOf(data.build.edl).filter((a, i, all) => !(body.noRemake === "remade" && i === all.length - 1 && a.said.replace(/\s+/g, " ").trim() === instruction.replace(/\s+/g, " ").trim()))) } : {}) });
    cutAfter("Did what was asked", run.edl, { done: run.done, skipped: run.skipped });
    // The person's own correction on a cut SOCIA made, kept so the brand's next cut does it unasked (lessons.ts).
    if (run.changed && body.noRemake !== "first" && body.noRemake !== "remade" && body.typed !== "" && !body.chip) await noteLesson(ctx.ownerId, ctx.workspace?.id ?? null, id, typeof body.typed === "string" ? body.typed : instruction);
    return NextResponse.json(run);
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/instruct", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    // A provider or parsing fault is logged, never shown: the person gets what to do instead.
    console.error("[studio] instruct:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't apply that change this time. Say it another way, or make the change in the sections below." }, { status: 500 });
  }
});
