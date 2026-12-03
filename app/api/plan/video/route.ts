import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext, brandWorkspace } from "@/lib/context";
import { getProfile } from "@/lib/profile";
import { brandContext } from "@/lib/prompt";
import { requireUsage } from "@/lib/planGuard";
import { perUserLimit } from "@/lib/rateLimit";
import { AI_UNAVAILABLE_COPY, aiFailure } from "@/lib/anthropic";
import { isPlanChange, REFS_MAX, researchKey, sanitizeDirection, sanitizePlan, sanitizeRef, type WsPlan, type WsRef } from "@/lib/videoWorkspace";
import { keepResearch, planVideo, researchIdea, savedResearch } from "@/lib/videoWorkspaceServer";

export const runtime = "nodejs";
// Research reads the idea, searches, chooses and writes three timelines: about a minute, streamed stage by stage.
export const maxDuration = 300;

// Help me make a video (components/plan/VideoWorkspace.tsx), in stages:
//   POST { step: "research", idea }                                   -> NDJSON lines: { stage } as each real stage
//                                                                        starts, then { done: { refs, learned, directions,
//                                                                        note, sources, usage } } or { error, kind }; kept
//                                                                        research answers as plain JSON with cached: true
//   POST { step: "plan", idea, direction, refs, change?, current? }   -> { plan, usage }
// Each stage counts one content idea, given back when it fails. The same
// idea researched again within a day, for the same brand profile, comes back
// from SOCIA's storage (lib/videoWorkspaceServer.ts savedResearch), free, on
// any server; { fresh: true } researches it again and is counted.

const IDEA_MAX = 800;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const idea = typeof body?.idea === "string" ? body.idea.replace(/—/g, ",").trim().slice(0, IDEA_MAX) : "";
  if (idea.length < 6) return NextResponse.json({ error: "Say a little about the video you want to make first." }, { status: 400 });
  const step = body?.step === "plan" ? "plan" : "research";
  const wsId = ctx.workspace?.id ?? null;

  const profile = await getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null);
  const account = [
    `The business: ${profile?.brand_name ?? "unnamed"}${profile?.niche ? `, ${profile.niche}` : ""}.`,
    profile?.goals ? `What it wants from its posts: ${profile.goals}` : "",
    // The brand context speaks of "the owner"; the model writes to the person, so it never reads that word here.
    (brandContext(profile?.brand_detail) || "").replace(/\bthe owner\b/gi, "the business"),
  ].filter(Boolean).join("\n");

  const key = researchKey(idea, account);
  if (step === "research") {
    // "Research it again" asks for fresh research (and pays for it) even when the same idea was researched today.
    const hit = body?.fresh === true ? null : await savedResearch(ctx, user.id, key).catch(() => null);
    if (hit) return NextResponse.json({ ...hit, cached: true });
  }
  const limited = await perUserLimit(ctx.ownerId, "video_workspace", 30, "video research and plans");
  if (limited) return limited;

  const u = await requireUsage(ctx.client, ctx.ownerId, "content_ideas");
  if (u.denied) return u.denied;
  if (step === "research") {
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (o: unknown) => { try { controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`)); } catch { /* the person left */ } };
        try {
          const v = await researchIdea({ client: ctx.client, viewerId: user.id, ownerId: ctx.ownerId, idea, account, onStage: (stage) => send({ stage }) });
          await keepResearch(ctx, key, v);
          send({ done: { ...v, usage: u.usage } });
        } catch (err) {
          await u.release();
          if (err instanceof Error && /^SOCIA couldn't/.test(err.message)) send({ error: err.message });
          else { const kind = aiFailure("plan/video", err); send({ error: AI_UNAVAILABLE_COPY[kind], kind }); }
        }
        try { controller.close(); } catch { /* closed */ }
      },
    });
    return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
  }
  try {
    const refs = (Array.isArray(body?.refs) ? body!.refs : []).map(sanitizeRef).filter((r): r is WsRef => r != null).slice(0, REFS_MAX);
    const direction = sanitizeDirection(body?.direction, 0, new Set(refs.map((r) => r.key)));
    if (!direction) { await u.release(); return NextResponse.json({ error: "Choose a direction first." }, { status: 400 }); }
    const change = isPlanChange(body?.change) ? body!.change : null;
    const current: WsPlan | null = change ? sanitizePlan(body?.current) : null;
    if (change && !current) { await u.release(); return NextResponse.json({ error: "There's no plan to change yet." }, { status: 400 }); }
    const plan = await planVideo({ client: ctx.client, ownerId: ctx.ownerId, wsId, tz: profile?.brand_detail?.timezone ?? null, idea, account, direction, refs, change, current });
    return NextResponse.json({ plan, usage: u.usage });
  } catch (err) {
    await u.release();
    if (err instanceof Error && /^SOCIA couldn't/.test(err.message)) return NextResponse.json({ error: err.message }, { status: 502 });
    const kind = aiFailure("plan/video", err);
    return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: kind === "rate_limited" ? 429 : 502 });
  }
}
