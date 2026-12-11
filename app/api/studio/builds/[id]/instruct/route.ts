import { NextResponse } from "next/server";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { buildPlayerData, clipRows } from "@/lib/studioClips/server";
import { applyOps, describeCut, keepSaidFinals, type InstructClip } from "@/lib/studioClips/instruct";
import { opsFor } from "@/lib/studioClips/instructModel";
import { askedGraphics } from "@/lib/studioClips/askedGraphics";
import type { Edl } from "@/lib/studioClips/types";

export const runtime = "nodejs";
export const maxDuration = 120;

// POST { instruction, edl } -> { edl, reply, done, skipped, regenerate }
// "Tell SOCIA what to change": the person's words (typed, or spoken and
// transcribed in the browser) about the cut they are looking at. The cut
// sent is the editor's working copy, so unsaved trims are respected; the
// result goes back to the editor as an undoable change and is saved when the
// person saves. Nothing is written here. Capped per user per hour.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { instruction?: string; edl?: Edl } | null;
  const instruction = typeof body?.instruction === "string" ? body.instruction.trim().slice(0, 600) : "";
  if (!instruction || !body?.edl || !Array.isArray(body.edl.segments) || !Array.isArray(body.edl.text)) return NextResponse.json({ error: "Say what to change, in a sentence or two." }, { status: 400 });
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
      return { id: s.clipId, position: s.position, durationSec: s.durationSec, words: s.words, moments: s.moments, shows: card ? [card.subject, card.action, card.setting].filter(Boolean).join("; ") : null };
    });
    const known = new Set(clips.map((c) => c.id));
    if (!body.edl.segments.every((s) => known.has(s.clipId))) return NextResponse.json({ error: "That cut uses footage that is no longer in this project. Reload the editor." }, { status: 409 });
    const description = describeCut(body.edl, clips);
    const { ops, reply, rejected } = await opsFor(instruction, description, ctx.ownerId);
    const result = applyOps(body.edl, keepSaidFinals(ops, instruction), clips);
    const skipped = rejected ? [...result.skipped, `${rejected} step${rejected === 1 ? "" : "s"} SOCIA proposed did not fit the editor and ${rejected === 1 ? "was" : "were"} left out`] : [...result.skipped];
    const done = [...result.done];
    let edl = result.edl;
    // Graphics asked for (an animation, a counter, a timer, a picture): the motion designer makes them now and
    // they go on the cut with the rest, so the request changes the video rather than being answered.
    // The graphics count against the same hourly cap as the editor's own graphics step.
    const graphicsCapped = result.graphics?.length ? await perUserLimit(ctx.ownerId, "studio_visuals", 30, "picture graphics") : null;
    if (graphicsCapped) skipped.push("the graphic you asked for: the hourly limit for graphics is reached. Ask again in an hour");
    if (result.graphics?.length && !graphicsCapped) {
      const ask = result.graphics.join("; ").slice(0, 800);
      const words = Object.fromEntries(data.sources.map((s) => [s.clipId, s.words]));
      const positions = Object.fromEntries(data.sources.map((s) => [s.clipId, s.position]));
      const made = await askedGraphics(edl, words, ask, ctx.ownerId, positions).catch((e) => {
        console.error("[studio] instruct graphics:", e instanceof Error ? e.message : e);
        return null;
      });
      if (made && made.made > 0) {
        edl = { ...edl, scenes: made.scenes };
        done.push(`${made.made} graphic${made.made === 1 ? "" : "s"} added: ${ask}. Change or remove ${made.made === 1 ? "it" : "them"} under Words`);
      } else {
        skipped.push(made ? `the graphic you asked for (${ask}): nothing in the video or your words gave SOCIA what to put on it, so nothing was made up. Say the figure or the words it should show` : `the graphic you asked for (${ask}) couldn't be made this time. Ask again`);
      }
    }
    return NextResponse.json({ edl, reply: reply || (done.length ? "Done." : "Nothing changed."), done, skipped, regenerate: result.regenerate, ...(result.regenerateAsk ? { regenerateAsk: result.regenerateAsk } : {}), changed: done.length > 0 && (Boolean(ops.length)) });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/instruct", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    // A provider or parsing fault is logged, never shown: the person gets what to do instead.
    console.error("[studio] instruct:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't apply that change this time. Say it another way, or make the change in the sections below." }, { status: 500 });
  }
}
