import { NextResponse } from "next/server";
import { recordBuild, recordFor, withSteps } from "@/lib/studioTrace/record";
import { AI_UNAVAILABLE_COPY, aiFailureKind } from "@/lib/aiStatus";
import { requireFeature, requireUsage } from "@/lib/planGuard";
import { markCutCounted } from "@/lib/studioClips/cutMeter";
import { perUserLimit } from "@/lib/rateLimit";
import { brandWorkspace, nicheScopeId } from "@/lib/context";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, projectMissing } from "@/lib/studioClips/auth";
import { accountContext, buildFromBrief, getProjectRow, listBriefBuilds, guideOnly, wholeFromBrief } from "@/lib/studioClips/server";
import { wholeAsk } from "@/lib/studioClips/briefIntent";
import { sanitizeVoiceAsk } from "@/lib/studioClips/types";
import { breakDownOnce } from "@/lib/studioClips/referenceStore";
import { cleanBreakdown, cleanPrompt, referenceBrief, sanitizeReference, shotStats, PROMPT_MAX } from "@/lib/studioClips/reference";
import { joinText } from "@/lib/studioClips/briefParts";
import { edlStyleFromVideoStyle, sheetFromVideoStyle, styleLines, styleName, templateById } from "@/lib/studioClips/styleTemplates";
import { savedVideoStyle } from "@/lib/videoStyleLoad";
import { readPresets } from "@/lib/studioClips/styleStore";
import { errorResponse, publicMessage } from "@/lib/dbError";
import { createServiceClient } from "@/lib/supabase/service";
import { ownLookFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { chosenKind, kindsForRequest } from "@/lib/editingDna/cutKinds";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { saveStartedReference } from "@/lib/editingKnowledge/references/save";
import { scheduleBackground } from "@/lib/background";
import { planPost } from "@/lib/studioGuideLoad";
import { destinationOfPlanPost } from "@/lib/editingKnowledge/cutInputs";

export const runtime = "nodejs";
export const maxDuration = 300;

// Make a video from a prompt or a reference (Growth/Pro, like Make This Video).
//   GET  -> the project's cuts made from a brief: [{ id, title, referenceName, createdAt }]
//   POST { prompt?, reference? } -> one new cut over every understood clip that
//        follows the written brief and/or recreates the reference's structure,
//        pacing and text style. The reference arrives as what the browser
//        measured (length, cut times, a few frames, timed speech); the video
//        itself never reaches SOCIA and nothing of it is stored except the
//        written breakdown, on the cut and, for 30 days, for this brand only,
//        by the Reel's short code or the file's fingerprint, so the same video
//        isn't paid for again (lib/studioClips/referenceStore.ts). `kind` (optional): the kind of video the
//        person chose, honoured only as said where it is read below. `plan` (optional): { id, index } of the plan
//        post the editor was opened from; only its destination is read, from this brand's plan, and only by a cut
//        the decision step makes.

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

export const POST = withSteps("cut", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { prompt?: unknown; expanded?: unknown; chosen?: unknown; guide?: unknown; reference?: unknown; voiceover?: unknown; styleTemplate?: unknown; hasDirection?: unknown; kind?: unknown; plan?: unknown; check?: unknown; creativePlan?: unknown } | null;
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
    // Only when the prompt came with no other text: a request that carries SOCIA's version of the prompt, settings
    // the person chose or guidance is a cut, with those followed (wholeAsk). The same reach as before the split.
    const intent = wholeAsk({ prompt, expanded, chosen: chosenSent, guide: guideSent, hasReference: Boolean(reference) });
    if (intent.keepWhole && prompt) {
      const preset = (await readPresets(ctx).catch(() => null))?.brand ?? null;
      const acct = await accountContext(ctx.client, ctx.ownerId, brandWorkspace(ctx), ctx.workspace?.id ?? null).catch(() => undefined);
      recordFor({ ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, projectId: project.id, learnedFrom: acct?.learnedFrom });
      const build = await wholeFromBrief(ctx.client, { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, project, prompt, music: intent.music, tighten: intent.tighten, acct, preset, voiceover });
      recordBuild(build.id);
      return NextResponse.json({ build: guideOnly(build), breakdown: null, whole: true });
    }
    // A video from a brief is made by AI on the spot, so it counts one AI-made
    // video now (given back if it fails), not only when the cut is opened.
    const u = await requireUsage(ctx.client, ctx.ownerId, "video_builds", { feature: "auto_build" });
    if (u.denied) return u.denied;
    release = u.release;
    const acct = await accountContext(ctx.client, ctx.ownerId, brandWorkspace(ctx), ctx.workspace?.id ?? null);
    recordFor({ ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, projectId: project.id, learnedFrom: acct.learnedFrom });
    let ref: { name: string; breakdown: NonNullable<ReturnType<typeof cleanBreakdown>>; brief: string } | null = null;
    if (reference) {
      const { raw } = await breakDownOnce(reference, acct, { workspaceId: ctx.workspace?.id ?? null });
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
    const presets = await readPresets(ctx).catch(() => null);
    // Which style system governs the personal side of this cut, decided once and handed on to the build
    // (lib/editingDna/cutAuthority.ts). For every account Personal Editing DNA is not switched on for, and for every
    // brand whose customer has not confirmed a profile, it is the existing behaviour and nothing below changes. Once a
    // profile is confirmed, the look SOCIA read from the account's Reels by itself is not applied beside it while
    // nobody has saved it (no confirmed_at, the same test as the brand's Video style card): the two are never combined
    // on one cut. What a person chose is theirs and stays: a ready-made style, the sheet the owner approved, the
    // brand's saved look, and a video style the owner or an Admin saved.
    const personal = await personalStyleFor(() => createServiceClient(), { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null });
    const read = presets?.sheet ? null : await savedVideoStyle(ctx).catch(() => null);
    const own = ownLookFor(personal, read);
    const template = templateById(body?.styleTemplate);
    const inForce = template ?? presets?.sheet ?? sheetFromVideoStyle(own);
    // Whose the style is decides where its lines go. A ready-made style the person picked and the sheet the owner
    // approved are their choices: they go with the settings they chose, and stay in force (a "cut every pause" line
    // still sets the pace). A style SOCIA read from the account's videos by itself is SOCIA's guidance.
    const theirs = Boolean(template ?? presets?.sheet);
    const lines = reference ? "" : styleLines(inForce, { name: styleName(template, theirs), hasDirection: body?.hasDirection === true || /Creative direction:/.test([prompt, expanded, chosenSent, guideSent].filter(Boolean).join("\n")) }).slice(0, PROMPT_MAX);
    // Their style's lines go last in what they chose, after a blank line, under the style's name: the model follows
    // them and they set the pace, and the editor's rules about the person's own lines leave them out by that name
    // (lib/studioClips/briefParts.ts askedOf, styleTemplates.ts withoutStyleLines).
    const chosen = joinText(chosenSent, theirs ? lines : null);
    const guide = joinText(guideSent, theirs ? null : lines);
    const ownLook = edlStyleFromVideoStyle(own);
    const preset = presets?.brand ?? (ownLook ? { style: ownLook, width: 1080, height: 1920 } : null);
    // For the editing knowledge (EDITING_KNOWLEDGE=1 only): the look the person chose and the brand's pattern scope.
    // The brief's parts reach it from buildFromBrief, kept apart as above.
    // The kind of video the person said this cut is ("Kind of video" in Make a video your way), as a key: only where
    // one of the kinds offered to this person for this brand right now (lib/editingDna/cutKinds.ts: the setting on,
    // the confirmed profile governing, an owner or Admin, a kind with a preference in use). Anything else sent is
    // ignored without a word and the cut is made as before; nothing is read unless a kind was sent and the profile
    // governs. A kind is never read from the brief's words.
    const kind = typeof body?.kind === "string" && personal.governs === "dna" ? chosenKind(body.kind, await kindsForRequest(ctx, personal)) : null;
    // The public Reel the person started "make a video like this" from, by its code: read only by a cut the decision
    // step makes, which looks for the brand's reference row for it (lib/editingKnowledge/cutInputs.ts). Off, unread.
    // The plan post the editor was opened from (the Planner's "Open the editor"), by its plan id and place: its platform
    // and purpose are where the video is going. Read from this brand's own plan (planPost scopes to the workspace), and
    // only when a cut the decision step makes asks for it (CutKnowledgeInputs.destination); never from the words.
    const sentPlan = body?.plan as { id?: unknown; index?: unknown } | null | undefined;
    const planRef = sentPlan && typeof sentPlan.id === "string" && /^[0-9a-f-]{36}$/i.test(sentPlan.id) && Number.isInteger(sentPlan.index) && (sentPlan.index as number) >= 0 && (sentPlan.index as number) < 100 ? { id: sentPlan.id, index: sentPlan.index as number } : null;
    const destination = planRef ? async () => destinationOfPlanPost(await planPost(ctx, planRef.id, planRef.index)) : null;
    const knowledge = { lookChosen: Boolean(template), patternScope: nicheScopeId(ctx), personal, ...(kind ? { kind } : {}), ...(reference?.code ? { startedReel: reference.code } : {}), ...(destination ? { destination } : {}) };
    // check false: the make screen checks the cut against the request at the end of its own steps.
    const build = await buildFromBrief(ctx.client, { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, project, acct, prompt, expanded, chosen, guide, reference: ref, preset, voiceover, knowledge, check: body?.check !== false, plan: body?.creativePlan });
    release = null;
    recordBuild(build.id);
    // Already counted: opening it in the editor doesn't count it again (lib/studioClips/cutMeter.ts).
    await markCutCounted(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, build.id);
    // "Make a video like this" from a public Reel: the Reel's link as the brand's reference video, only for an account
    // the editing knowledge switch is on for (lib/editingKnowledge/references/save.ts saveStartedReference;
    // docs/editing-knowledge/README.md, "Competitive library"). After the answer is sent, so it never slows or fails
    // the cut; with EDITING_KNOWLEDGE not 1 (every server today) nothing is scheduled.
    if (reference?.code && ctx.workspace && editingKnowledgeMasterOn()) {
      const refCtx = { client: ctx.client, ownerId: ctx.ownerId, workspace: { id: ctx.workspace.id }, viewerId: ctx.viewerId };
      const code = reference.code;
      scheduleBackground("studio brief reference", () => saveStartedReference(refCtx, code, new Date(), { svc: createServiceClient() }));
    }
    return NextResponse.json({ build: guideOnly(build), breakdown: ref?.breakdown ?? null });
  } catch (e) {
    await release?.();
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    console.error("[studio/brief]", (e as Error)?.message ?? e);
    const kind = aiFailureKind(e);
    return NextResponse.json({ error: kind === "failed" ? publicMessage("studio/projects/[id]/brief", e, "SOCIA couldn't make that cut. Try again.") : AI_UNAVAILABLE_COPY[kind] }, { status: 500 });
  }
});
