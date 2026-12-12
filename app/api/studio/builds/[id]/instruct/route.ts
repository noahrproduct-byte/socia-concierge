import { NextResponse } from "next/server";
import { asksNumberEach, numberEachShot } from "@/lib/studioClips/numberedPick";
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
  // typed: the person's own words when the instruction carries more (the editor's settings); "" when SOCIA wrote the request.
  // noRemake: this cut can't be made again from here ("manual": the person's own edit; "first": the cut is being made now).
  const body = (await req.json().catch(() => null)) as { instruction?: string; edl?: Edl; typed?: string; noRemake?: "manual" | "first" } | null;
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
    let regenerate = result.regenerate;
    // A remake that can't happen here is never reported as done.
    if (regenerate && body.noRemake) {
      for (let i = done.length - 1; i >= 0; i--) if (done[i].startsWith("SOCIA makes")) done.splice(i, 1);
      skipped.push(body.noRemake === "manual" ? "making the cut again: this is your own edit, which SOCIA doesn't remake. Make that change on the timeline" : "making the cut again: open Tell SOCIA once the cut is made and ask for it there");
      regenerate = null;
    }
    const typed = typeof body.typed === "string" ? body.typed.slice(0, 600) : instruction;
    // The model's reply was written before anything here: it is replaced when part of the request was not done here.
    let graphicsLeft = Boolean(result.regenerate && body.noRemake);
    // SOCIA's own text (typed "" from the prompt path) never switches graphics on, even if the model asks for them.
    const graphicsAsked = body.typed === "" ? [] : result.graphics ?? [];
    // Graphics asked for (an animation, a counter, a timer, a picture): the motion designer makes them now and
    // they go on the cut with the rest, so the request changes the video rather than being answered.
    // The graphics count against the same hourly cap as the editor's own graphics step.
    // Graphics with a remake would be replaced by the new cut: they are asked for again once it is made.
    if (graphicsAsked.length && regenerate) skipped.push(`the graphic you asked for (${graphicsAsked.join("; ")}): ask for it again once the new cut is made`);
    // "A number on each clip": every shot numbered 1 to N exactly (numberedPick.ts), no motion designer and no cap needed.
    // Only the asks that are about numbering: any other graphic in the same request still goes to the motion designer.
    const numberAsks = graphicsAsked.filter((a) => asksNumberEach(a) || asksNumberEach(typed) && /\bnumber/i.test(a));
    const before = edl.scenes ?? [];
    const numbered = numberAsks.length && !regenerate ? numberEachShot(edl, `${numberAsks.join(". ")}. ${typed}`) : edl;
    const otherAsks = numbered === edl ? graphicsAsked : graphicsAsked.filter((a) => !numberAsks.includes(a));
    const graphicsCapped = otherAsks.length && !regenerate ? await perUserLimit(ctx.ownerId, "studio_visuals", 30, "picture graphics") : null;
    if (graphicsCapped) graphicsLeft = true;
    if (graphicsCapped) skipped.push("the graphic you asked for: the hourly limit for graphics is reached. Ask again in an hour");
    if (numbered !== edl) {
      edl = numbered;
      const replaced = before.filter((g) => !(g.kind === "counter" && /^\d{1,2}$/.test(g.text))).length;
      done.push(`numbered every clip, 1 to ${new Set((numbered.scenes ?? []).map((g) => g.text)).size}, each on its own shot${replaced ? `, in place of the ${replaced === 1 ? "graphic" : `${replaced} graphics`} that ${replaced === 1 ? "was" : "were"} on the cut` : ""}`);
      // The numbers take every shot: another graphic would sit on top of one, so it is answered, not made.
      if (otherAsks.length) skipped.push(`the other graphic you asked for (${otherAsks.join("; ")}): the numbers are on every shot, so there is no room for it. Remove a number, or ask for it without the numbers`);
    } else if (otherAsks.length && !graphicsCapped && !regenerate) {
      const ask = otherAsks.join("; ").slice(0, 800);
      const words = Object.fromEntries(data.sources.map((s) => [s.clipId, s.words]));
      const positions = Object.fromEntries(data.sources.map((s) => [s.clipId, s.position]));
      const made = await askedGraphics(edl, words, ask, typed, ctx.ownerId, positions).catch((e) => {
        console.error("[studio] instruct graphics:", e instanceof Error ? e.message : e);
        return null;
      });
      if (made && made.made > 0) {
        edl = { ...edl, scenes: made.scenes };
        done.push(`${made.made} graphic${made.made === 1 ? "" : "s"} added: ${ask}. Change or remove ${made.made === 1 ? "it" : "them"} under Words`);
      } else {
        graphicsLeft = true;
        skipped.push(made ? `the graphic you asked for (${ask}): nothing in the video or your words gave SOCIA what to put on it, so nothing was made up. Say the figure or the words it should show` : `the graphic you asked for (${ask}) couldn't be made this time. Ask again`);
      }
    }
    // The model's reply was written before the graphics were tried: when they weren't made, the reply says so instead.
    const said = graphicsLeft ? (done.length ? "Done, except what is listed below." : "Nothing changed: see below.") : reply || (done.length ? "Done." : "Nothing changed.");
    return NextResponse.json({ edl, reply: said, done, skipped, regenerate, ...(regenerate && result.regenerateAsk ? { regenerateAsk: result.regenerateAsk } : {}), changed: done.length > 0 && Boolean(ops.length) });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/instruct", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    // A provider or parsing fault is logged, never shown: the person gets what to do instead.
    console.error("[studio] instruct:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't apply that change this time. Say it another way, or make the change in the sections below." }, { status: 500 });
  }
}
