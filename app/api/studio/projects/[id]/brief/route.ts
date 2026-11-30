import { NextResponse } from "next/server";
import { AI_UNAVAILABLE_COPY, aiFailureKind } from "@/lib/aiStatus";
import { requireFeature, requireUsage } from "@/lib/planGuard";
import { markCutCounted } from "@/lib/studioClips/cutMeter";
import { perUserLimit } from "@/lib/rateLimit";
import { brandWorkspace } from "@/lib/context";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, projectMissing } from "@/lib/studioClips/auth";
import { accountContext, buildFromBrief, getProjectRow, listBriefBuilds, guideOnly, wholeFromBrief } from "@/lib/studioClips/server";
import { briefIntent, wholeAsk } from "@/lib/studioClips/briefIntent";
import { sanitizeVoiceAsk } from "@/lib/studioClips/types";
import { breakDownReference } from "@/lib/studioClips/analysis";
import { cleanBreakdown, cleanPrompt, referenceBrief, sanitizeReference, shotStats, PROMPT_MAX } from "@/lib/studioClips/reference";
import { joinText } from "@/lib/studioClips/briefParts";
import { edlStyleFromVideoStyle, sheetFromVideoStyle, styleLines, templateById } from "@/lib/studioClips/styleTemplates";
import { savedVideoStyle } from "@/lib/videoStyleLoad";
import { readPresets } from "@/lib/studioClips/styleStore";
import { errorResponse, publicMessage } from "@/lib/dbError";

export const runtime = "nodejs";
export const maxDuration = 300;

// Make a video from a prompt or a reference (Growth/Pro, like Make This Video).
//   GET  -> the project's cuts made from a brief: [{ id, title, referenceName, createdAt }]
//   POST { prompt?, reference? } -> one new cut over every understood clip that
//        follows the written brief and/or recreates the reference's structure,
//        pacing and text style. The reference arrives as what the browser
//        measured (length, cut times, a few frames, timed speech); the video
//        itself never reaches SOCIA and nothing of it is stored except the
//        written breakdown on the cut.

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  try {
    const project = await getProjectRow(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (!project) return projectMissing(ctx, id);
    return NextResponse.json({ builds: await listBriefBuilds(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, project.id) });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/projects/[id]/brief", e);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { prompt?: unknown; expanded?: unknown; chosen?: unknown; guide?: unknown; reference?: unknown; voiceover?: unknown; styleTemplate?: unknown; hasDirection?: unknown } | null;
  // "Add a voiceover" and what it should say: a voice only when the person asks (Noah, 2026-11-12).
  const voiceover = sanitizeVoiceAsk(body?.voiceover);
  // Four parts, kept apart by who said them (lib/studioClips/briefParts.ts): `prompt` is what the person typed and
  // nothing else; `expanded` is SOCIA's fuller version of it (the prompt improver); `chosen` is the settings they
  // chose; `guide` is SOCIA's own guidance. The model reads all four under their own headings. Only `prompt` can name
  // an editing style, and only `prompt` and `chosen` set the pace, the joins and the length. Sent as one text until
  // 2026-11-29, SOCIA's guide ("show the making in the order it happens") made every video from the one-screen
  // editor "food and process because your prompt asked for it".
  const prompt = cleanPrompt(body?.prompt);
  const expanded = cleanPrompt(body?.expanded);
  const chosenSent = cleanPrompt(body?.chosen);
  const guideSent = cleanPrompt(body?.guide);
  const reference = body?.reference != null ? sanitizeReference(body.reference) : null;
  if (body?.reference != null && !reference) return NextResponse.json({ error: "SOCIA couldn't read that reference video. Try an MP4 under 3 minutes." }, { status: 400 });
  if (!prompt && !expanded && !reference) return NextResponse.json({ error: "Write what you want, or add a reference video." }, { status: 400 });
  let release: (() => Promise<void>) | null = null;
  try {
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, "auto_build");
    if (denied) return denied;
    const limited = await perUserLimit(ctx.ownerId, "studio-brief", 20, "videos from a brief");
    if (limited) return limited;
    const project = await getProjectRow(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (!project) return projectMissing(ctx, id);
    // "add captions" and other finishing-only prompts keep the whole video and
    // only do that: no model call, nothing counted (lib/studioClips/briefIntent.ts).
    // Only when nothing the person chose for this video needs a cut (a length, a pace, a direction they set, a
    // ready-made style they picked): then it is a cut, and their settings are followed. "Cut every pause", ticked
    // on the screen or on the approved style sheet, is the one choice the whole video can follow, and it does.
    const template = templateById(body?.styleTemplate);
    let presets: Awaited<ReturnType<typeof readPresets>> | null | undefined;
    if (briefIntent(prompt, Boolean(reference)).keepWhole) presets = await readPresets(ctx).catch(() => null);
    const intent = wholeAsk({ prompt, chosen: chosenSent, hasReference: Boolean(reference), pickedStyle: Boolean(template), sheetCutsPauses: presets?.sheet?.cutPauses === true });
    if (intent.keepWhole && prompt) {
      const preset = presets?.brand ?? null;
      const acct = await accountContext(ctx.client, ctx.ownerId, brandWorkspace(ctx), ctx.workspace?.id ?? null).catch(() => undefined);
      const build = await wholeFromBrief(ctx.client, { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, project, prompt, chosen: chosenSent, music: intent.music, tighten: intent.tighten, acct, preset, voiceover });
      return NextResponse.json({ build: guideOnly(build), breakdown: null, whole: true });
    }
    // A video from a brief is made by AI on the spot, so it counts one AI-made
    // video now (given back if it fails), not only when the cut is opened.
    const u = await requireUsage(ctx.client, ctx.ownerId, "video_builds", { feature: "auto_build" });
    if (u.denied) return u.denied;
    release = u.release;
    const acct = await accountContext(ctx.client, ctx.ownerId, brandWorkspace(ctx), ctx.workspace?.id ?? null);
    let ref: { name: string; breakdown: NonNullable<ReturnType<typeof cleanBreakdown>>; brief: string } | null = null;
    if (reference) {
      const { raw } = await breakDownReference(reference, acct);
      const breakdown = cleanBreakdown(raw, reference.durationSec);
      if (!breakdown) {
        await release?.();
        return NextResponse.json({ error: "SOCIA couldn't break that reference down. Try a clearer or shorter video." }, { status: 422 });
      }
      ref = { name: reference.name, breakdown, brief: referenceBrief(breakdown, reference.durationSec, shotStats(reference), reference.cuts) };
    }
    // The style in force (lib/studioClips/styleTemplates.ts): a ready-made one the person picked, else the sheet
    // the owner approved, else the account's own, read from its Reels and its competitors'. Added here, after the
    // prompt's intent was read above. A reference video is its own style, so nothing is added to it.
    if (presets === undefined) presets = await readPresets(ctx).catch(() => null);
    const own = presets?.sheet ? null : await savedVideoStyle(ctx).catch(() => null);
    const inForce = template ?? presets?.sheet ?? sheetFromVideoStyle(own);
    // Whose the style is decides where its lines go. A ready-made style the person picked and the sheet the owner
    // approved are their choices: they go with the settings they chose, and stay in force (a "cut every pause" line
    // still sets the pace). A style SOCIA read from the account's videos by itself is SOCIA's guidance.
    const theirs = Boolean(template ?? presets?.sheet);
    const lines = reference ? "" : styleLines(inForce, { name: template ? `${template.label} style` : theirs ? "The style you approved" : "The style SOCIA read from this account's videos", hasDirection: body?.hasDirection === true || /Creative direction:/.test([prompt, expanded, chosenSent, guideSent].filter(Boolean).join("\n")) }).slice(0, PROMPT_MAX);
    const chosen = joinText(chosenSent, theirs ? lines : null);
    const guide = joinText(guideSent, theirs ? null : lines);
    const ownLook = edlStyleFromVideoStyle(own);
    const preset = presets?.brand ?? (ownLook ? { style: ownLook, width: 1080, height: 1920 } : null);
    const build = await buildFromBrief(ctx.client, { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, project, acct, prompt, expanded, chosen, guide, reference: ref, preset, voiceover });
    release = null;
    // Already counted: opening it in the editor doesn't count it again (lib/studioClips/cutMeter.ts).
    await markCutCounted(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, build.id);
    return NextResponse.json({ build: guideOnly(build), breakdown: ref?.breakdown ?? null });
  } catch (e) {
    await release?.();
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    console.error("[studio/brief]", (e as Error)?.message ?? e);
    const kind = aiFailureKind(e);
    return NextResponse.json({ error: kind === "failed" ? publicMessage("studio/projects/[id]/brief", e, "SOCIA couldn't make that cut. Try again.") : AI_UNAVAILABLE_COPY[kind] }, { status: 500 });
  }
}
