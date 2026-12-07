import { NextResponse } from "next/server";
import { AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { aiFailure } from "@/lib/anthropic";
import { refuseCrossSite } from "@/lib/crossSite";
import { brandWorkspace } from "@/lib/context";
import { requireFeature } from "@/lib/planGuard";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate } from "@/lib/studioClips/auth";
import { accountContext } from "@/lib/studioClips/server";
import { breakDownOnce } from "@/lib/studioClips/referenceStore";
import { cleanBreakdown, referenceStyle, sanitizeReference, shotStats } from "@/lib/studioClips/reference";
import { directionFromReference } from "@/lib/studioClips/referenceSource";
import { readPresets } from "@/lib/studioClips/styleStore";

export const runtime = "nodejs";
export const maxDuration = 300;

// Learn my style, one video at a time (the browser sends up to three, each in its own request so no request
// carries more than one video's frames).
//   POST { reference } -> { name, style, direction, notes }
// The video arrives as what the browser measured (lib/studioClips/reference.ts); it is broken down the same way
// a reference for one cut is. What comes back is what SOCIA saw, in words, with the caption look and the
// direction the measurements support. No style is saved here: the person reads the sheet and approves it
// (POST /api/studio/style { action: "sheet" }). The breakdown itself is kept for 30 days for this brand only, by the
// video's identity, so the same video isn't paid for again (lib/studioClips/referenceStore.ts). Not counted as a video; an hourly
// limit covers the call.
export async function POST(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { reference?: unknown } | null;
  const reference = sanitizeReference(body?.reference);
  if (!reference) return NextResponse.json({ error: "SOCIA couldn't read that video. Try an MP4 under 3 minutes." }, { status: 400 });
  const { denied } = await requireFeature(ctx.client, ctx.ownerId, "auto_build");
  if (denied) return denied;
  const limited = await perUserLimit(ctx.ownerId, "studio-style-learn", 12, "videos studied for your style");
  if (limited) return limited;
  try {
    const acct = await accountContext(ctx.client, ctx.ownerId, brandWorkspace(ctx), ctx.workspace?.id ?? null);
    const { raw } = await breakDownOnce(reference, acct, { workspaceId: ctx.workspace?.id ?? null });
    const b = cleanBreakdown(raw, reference.durationSec);
    if (!b) return NextResponse.json({ error: "SOCIA couldn't break that video down. Try a clearer or shorter one." }, { status: 422 });
    const stats = shotStats(reference);
    const base = (await readPresets(ctx).catch(() => null))?.brand?.style;
    const notes = [
      stats.shots ? `${stats.shots} shots in ${Math.round(reference.durationSec)} seconds${stats.medianShotSec ? `, about ${stats.medianShotSec} s each` : ""}.` : null,
      b.hook ? `Opening: ${b.hook}` : null,
      b.pace ? `Pace: ${b.pace}` : null,
      b.transitions ? `Joins: ${b.transitions}` : null,
      b.textPattern !== "none" ? `Text: ${b.textPattern === "chapter" ? "one line per part" : "a line per shot"}, ${b.text.position}, ${b.text.uppercase ? "capitals" : "sentence case"}${b.captions ? ", with word-by-word captions" : ""}.` : b.captions ? "Text: word-by-word captions only." : null,
      b.ending ? `Ending: ${b.ending}` : null,
    ].filter((x): x is string => Boolean(x));
    return NextResponse.json({ name: reference.name, style: referenceStyle(b, base), direction: directionFromReference(reference), notes });
  } catch (e) {
    const kind = aiFailure("studio/style/learn", e);
    return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: kind === "rate_limited" ? 429 : 502 });
  }
}
