import { NextResponse } from "next/server";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT, buildMissing } from "@/lib/studioClips/auth";
import { finishedRepair, buildPlayerData, clipRows } from "@/lib/studioClips/server";
import type { InstructClip } from "@/lib/studioClips/instruct";
import { requestChecked } from "@/lib/studioClips/requestCheckRun";
import { cleanPlan } from "@/lib/studioClips/creativePlan";
import { scriptChecksFor } from "@/lib/assistant/editorBrief";
import { scriptLinesPut } from "@/lib/studioClips/scriptLinesFill";
import { graphicTimes } from "@/lib/studioClips/lineClear";
import type { Edl } from "@/lib/studioClips/types";
import { checkedAnswer, linesOneAtATime } from "@/lib/studioClips/oneAtATime";
import { cutAfter, cutReceived, recordFor, withSteps } from "@/lib/studioTrace/record";

export const runtime = "nodejs";
export const maxDuration = 120;

// POST { edl, asked } -> { edl, changed, items, notes }
// The request check (lib/studioClips/requestCheck.ts): the cut SOCIA has just made, checked against what the person
// asked for (their own words, `asked`) and the corrections they gave on the brand's earlier videos; what is missing is
// done with Tell SOCIA's engine before the person sees the cut. Nothing is written here: the make flow saves the cut.
export const POST = withSteps("check", async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { edl?: Edl; asked?: string; reference?: boolean } | null;
  const asked = typeof body?.asked === "string" ? body.asked.trim().slice(0, 1200) : "";
  if (!body?.edl || !Array.isArray(body.edl.segments) || !Array.isArray(body.edl.text)) return NextResponse.json({ error: "No cut to check." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  const limited = await perUserLimit(ctx.ownerId, "studio_instruct", 60, "edit instructions");
  if (limited) return limited;
  try {
    const data = await buildPlayerData(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, id, true);
    if (!data) return buildMissing(ctx, id);
    const rows = await clipRows(ctx.client, data.build.projectId, ctx.ownerId).catch(() => []);
    const cards = new Map(rows.map((row) => [row.id, row.card]));
    const clips: InstructClip[] = data.sources.map((s) => {
      const card = cards.get(s.clipId);
      return { id: s.clipId, position: s.position, durationSec: s.durationSec, words: s.words, moments: s.moments, ...(s.heads ? { heads: s.heads, width: s.width, height: s.height } : {}), shows: card ? [card.subject, card.action, card.setting].filter(Boolean).join("; ") : null };
    });
    const known = new Set(clips.map((c) => c.id));
    if (!body.edl.segments.every((s) => known.has(s.clipId))) return NextResponse.json({ error: "That cut uses footage that is no longer in this project. Reload the editor." }, { status: 409 });
    recordFor({ ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, projectId: data.build.projectId, buildId: id });
    cutReceived(body.edl, { asked });
    const checked = await requestChecked({ ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, edl: body.edl, clips, asked, reference: body.reference === true, plan: cleanPlan(data.build.edl?.brief?.plan, known), scriptLines: scriptChecksFor(data.build.edl?.brief) });
    cutAfter("Request check", checked.edl, { items: checked.items, notes: checked.notes });
    // A script's on-screen line the cut still lacks is put on inside its own beat, in time nothing else is on: no
    // model call (scriptLinesFill.ts scriptLinesPut). Before the parting and the repair, so they see the added lines.
    const words = Object.fromEntries(clips.map((c) => [c.id, c.words]));
    // A fault in this step never costs the person the check itself: the cut goes on as the check left it.
    const lines = ((): ReturnType<typeof scriptLinesPut<typeof checked>> => {
      try { return scriptLinesPut(checked, data.build.edl?.brief, graphicTimes(checked.edl, words)); }
      catch (e) { console.error("[studio] script lines:", e instanceof Error ? e.message : e); return { checked, filled: null, notes: () => [] }; }
    })();
    const lined = lines.checked;
    if (lined !== checked) cutAfter("Script lines put on", lined.edl, { added: lines.filled?.added, reworded: lines.filled?.reworded });
    // The finished-video review's one repair pass on the checked cut (finishedReview.ts): no model call.
    // Without the clips (a failed read) nothing can be measured, so nothing is repaired or said.
    // One line at a time in each place before the repair (oneAtATime.ts linesOneAtATime): the request check can put
    // lines back (a script's missing lines), and the repair parts two lines in one place by moving one elsewhere on the
    // frame, which leaves both up at once. This route is the make screen's, on the cut SOCIA has just made.
    const parted = linesOneAtATime(lined.edl, words);
    const repaired = rows.length ? finishedRepair(parted, rows, { moments: true }) : null;
    if (repaired) cutAfter("Finished-video repairs", repaired.edl, { notes: repaired.notes });
    const out = checkedAnswer(lined, parted, repaired);
    // What is said about the script's lines is read from the cut as it finally is, after the parting and the repair.
    const notes = lines.notes(out.edl);
    return NextResponse.json(notes.length ? { ...out, notes: [...out.notes, ...notes] } : out);
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    const kind = aiFailure("studio/builds/check", e);
    if (kind !== "failed") return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: 503 });
    console.error("[studio] check:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SOCIA couldn't check the cut this time." }, { status: 500 });
  }
});
