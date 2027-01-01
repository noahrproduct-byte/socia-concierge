import { NextResponse } from "next/server";
import { cutAfter, cutReceived, runSteps } from "@/lib/studioTrace/record";
import { getEntitlements, checkFeature } from "@/lib/entitlements";
import { requireFeature } from "@/lib/planGuard";
import { can } from "@/lib/context";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { toldOf } from "@/lib/editingCraft/read";
import { buildFeature, buildPlayerData, isManualBuild, saveBuildEdl } from "@/lib/studioClips/server";
import type { Edl } from "@/lib/studioClips/types";
import { cleanAsk } from "@/lib/studioClips/askHistory";
import { readPresets } from "@/lib/studioClips/styleStore";
import { errorResponse } from "@/lib/dbError";
import { handOverCut, isAutopilotBuild } from "@/lib/studioClips/cutMeter";
import { createServiceClient } from "@/lib/supabase/service";
import { handKinds } from "@/lib/editingDna/feedback";
import { CutChanged, savedBy } from "@/lib/motionSpec/run";
import { noteEdit } from "@/lib/editingDna/feedbackStore";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { editingStyleLinked } from "@/lib/editingDna/page";
import { rememberGate } from "@/lib/editingLearning/rememberGate";
import { rememberOffers } from "@/lib/editingLearning/rememberOffer";
import type { RememberOffer } from "@/lib/editingLearning/rememberPrompt";

export const runtime = "nodejs";

// One build: SOCIA's first cut (Make This Video, Growth/Pro, feature
// auto_build) or the person's own edit of their clips (Editor V1, every plan,
// feature build_from_clips).
//   GET          -> BuildPlayerData: the EDL, the guide and signed clip sources for the Player
//   PATCH { edl } -> the person's edit, re-validated (cuts snap to word/pause
//                    boundaries, nothing outside a clip) and saved; previous
//                    version kept for undo; guide re-rendered from the same EDL
//                    `by`: "make" or "socia" when SOCIA saves by itself (lib/motionSpec/run.ts runAfterSave)
//                    `designs: "none"`: the make screen, when the person chose no graphics (STUDIO_CRAFT): none are designed for this video
//                    `asked`: the make screen, what the person typed this time: footage they say not to show is kept out (STUDIO_CRAFT)
//                    `seen`: the animations this screen has shown: one it never had is not taken off by its save (STUDIO_CRAFT)
//                    `unseen`: what SOCIA's reading of those words said to hide or show again (the instruct step's answer)
//                    `ask`: the request to SOCIA this save carries out, kept in the video's history (lib/studioClips/askHistory.ts)
//                    `over: "mine"`: only where the stored cut is still the make screen's own; 409 when somebody changed it since
//   The editor's "Remember this" (roadmap 7c, lib/editingLearning/rememberPrompt.ts): GET says whether it is offered
//   (`remember`, the gate of lib/editingLearning/rememberGate.ts; absent where it is off); a PATCH that names things
//   changed by hand answers with what of them could be remembered (`rememberOffers`), under the same account check. Neither saves anything about the brand's style: only
//   the person's choice does, through app/api/editing-dna/learned/remember.

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  try {
    const ent = await getEntitlements(ctx.client, ctx.ownerId);
    const manual = await isManualBuild(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (manual == null) return buildMissing(ctx, id);
    const feature = buildFeature(manual);
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, feature, ent);
    if (denied) return denied;
    // Opening SOCIA's cut is when it counts (once): lib/studioClips/cutMeter.ts. A video Autopilot made was paid in
    // credits when it was made, so opening it (the editor, or the Autopilot card making its file) never counts again.
    if (manual || !(await isAutopilotBuild(ctx.client, ctx.ownerId, id))) {
      const handed = await handOverCut(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, { id, opportunity_idx: manual ? -1 : 0 });
      if (!handed.ok) return handed.res;
    }
    const data = await buildPlayerData(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id, checkFeature(ent, feature).ok && can(ctx, "draft"));
    if (!data) return buildMissing(ctx, id);
    const [presets, remember] = await Promise.all([readPresets(ctx).catch(() => ({ brand: null, templates: [] })), rememberGate(ctx)]);
    data.presets = presets;
    data.canManageBrand = can(ctx, "manage_workspace");
    // Absent where it is off (a Member, the feature off for the account): the editor reads a missing key as off.
    if (remember.on) data.remember = remember;
    return NextResponse.json(data);
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/builds/[id]", e);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { edl?: Edl; byHand?: unknown; by?: unknown; over?: unknown; designs?: unknown; asked?: unknown; seen?: unknown; unseen?: unknown; ask?: unknown } | null;
  if (!body?.edl || !Array.isArray(body.edl.segments)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const manual = await isManualBuild(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id);
    if (manual == null) return buildMissing(ctx, id);
    const { denied } = await requireFeature(ctx.client, ctx.ownerId, buildFeature(manual));
    if (denied) return denied;
    const handed = await handOverCut(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, { id, opportunity_idx: manual ? -1 : 0 });
    if (!handed.ok) return handed.res;
    // What a person changed by hand in the editor is kept as evidence for the brand's editing style
    // (lib/editingDna/feedbackStore.ts), only on an account Personal Editing DNA is switched on for. Many things save a
    // cut through this route, most of them SOCIA's own steps; only a save that names things changed by hand (`byHand`,
    // a list of the kinds in lib/editingDna/feedback.ts, which the video editor alone sends) is handed to the recorder,
    // and only those things are recorded. It never fails or changes the save, makes no server access with the
    // server's setting off, and keeps the save waiting 1.5 seconds at most.
    const kinds = handKinds(body.byHand);
    const ask = cleanAsk(body.ask);
    // What of those could be remembered: worked out from the save itself (no model), only for someone who may answer
    // for the brand on a server with the setting on, and only where the feature is on for this account: the same
    // check as the GET's gate and the remember route (lib/editingDna/page.ts editingStyleLinked), asked only when the
    // save has something to offer, beside the recorder, within its 1.5 seconds; a failure or a late answer is "no".
    const offerable = kinds.length > 0 && can(ctx, "manage_workspace") && editingKnowledgeMasterOn();
    let offers: RememberOffer[] = [];
    const build = await saveBuildEdl(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id, body.edl, kinds.length
      ? async (saved) => {
        const found = offerable ? rememberOffers(saved, kinds) : [];
        const [, on] = await Promise.all([
          noteEdit(() => createServiceClient(), { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, buildId: id, kinds, ...saved }),
          found.length ? editingStyleLinked(ctx).catch(() => false) : Promise.resolve(false),
        ]);
        if (on) offers = found;
      }
      : undefined, kinds.length ? undefined : savedBy(body.by), body.over === "mine" ? "mine" : undefined, { ...(Array.isArray(body.seen) ? { seen: body.seen.filter((x): x is string => typeof x === "string" && x.length < 24).slice(0, 60) } : {}), noDesigns: body.designs === "none", ...(ask ? { ask } : {}), ...(body.unseen && typeof body.unseen === "object" ? { unseen: toldOf(body.unseen) } : {}), asked: typeof body.asked === "string" ? body.asked.slice(0, 4000) : null });
    // The save that ends SOCIA's making of the video: its first one, with nothing changed by hand. Later saves are the person's edits.
    if (!manual && !kinds.length && build.historyLength === 1) {
      const sent = body.edl;
      await runSteps("save", { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, projectId: build.projectId, buildId: id }, async () => { cutReceived(sent); cutAfter("Checked and saved", build.edl); });
    }
    return NextResponse.json(offers.length ? { ...build, rememberOffers: offers } : build);
  } catch (e) {
    if (e instanceof CutChanged) return NextResponse.json({ error: e.message, changed: true }, { status: 409 });
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/builds/[id]", e);
  }
}
