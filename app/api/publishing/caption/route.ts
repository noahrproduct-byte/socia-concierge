import { NextResponse } from "next/server";
import { anthropic, modelFor, effortFor, aiFailureKind, AI_UNAVAILABLE_COPY } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { recordAiUsage } from "@/lib/aiUsage";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseUrl } from "@/lib/supabase/env";
import { resolveContext } from "@/lib/context";
import { requireUsage } from "@/lib/planGuard";
import { buildCaptionContext, knownLocations, type CaptionInput } from "@/lib/publishing/captionContext";
import { assembleCaption, describeClaim, hashtagMax, unverifiedClaims, type CaptionParts } from "@/lib/publishing/captionRules";
import { CAPTION_SYSTEM, captionPromptText, captionSchema, type CaptionAction, type CaptionCurrent } from "@/lib/publishing/captionPrompt";
import { CAPABILITIES } from "@/lib/publishing/capabilities";
import type { Platform } from "@/lib/publishing/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST — Generate Caption in Create Post. The browser sends what it saw and
// heard in the media (sampled frames, the automatic transcript, the measured
// sound) and the post's settings; the server adds only what SOCIA has stored
// and verified (lib/publishing/captionContext.ts), asks the model for the
// caption, then checks every specific claim against those facts. A claim
// nothing supports goes back for one rewrite; if it survives, the person
// sees it flagged. Refinements (shorter, more engaging, new ask, new
// hashtags) rewrite the current caption with the same facts.

type Action = CaptionAction;
const ACTIONS: Action[] = ["generate", "regenerate", "shorten", "engaging", "professional", "cta", "hashtags"];
const PLATFORMS: Platform[] = ["instagram", "facebook", "tiktok", "youtube"];

type Current = CaptionCurrent;
type Body = Partial<Omit<CaptionInput, "studio">> & {
  studio?: { observed?: unknown; goal?: unknown; hook?: unknown; cta?: unknown; onscreen?: unknown } | null;
  action?: string;
  perPlatform?: boolean;
  media?: { kind?: string; count?: number; durationSec?: number | null };
  frames?: unknown[];
  frameTimes?: unknown[];
  imageUrls?: unknown[];
  audio?: string | null;
  understanding?: string;
  purpose?: string;
  current?: Current[];
  ctaGoal?: string;
};

const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const strs = (v: unknown, n: number, each = 60) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, each)).filter(Boolean).slice(0, n) : []);

/** The longest caption every platform in the list accepts. */
function charLimit(platforms: Platform[]): number {
  const maxes = platforms.flatMap((p) => CAPABILITIES[p].formats.map((f) => f.caption.max));
  return maxes.length ? Math.min(...maxes) : 2200;
}




type ModelOut = { understanding: string; purpose: string; captions: Current[] };
type Img = { type: "image"; source: { type: "base64"; media_type: "image/jpeg"; data: string } | { type: "url"; url: string } };

async function callModel(system: string, content: (Img | { type: "text"; text: string })[], targets: string[], ownerId: string): Promise<{ out: ModelOut | null; refused: boolean }> {
  const model = modelFor("caption");
  const params = {
    model, max_tokens: TASKS.caption.maxTokens, system,
    output_config: { format: { type: "json_schema", schema: captionSchema(targets) }, ...effortFor(model, TASKS.caption.effort) },
    messages: [{ role: "user", content }],
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  recordAiUsage(ownerId, "caption", res, { task: "caption" });
  if (res.stop_reason === "refusal") return { out: null, refused: true };
  const block = res.content.find((b) => b.type === "text");
  try {
    const raw = block && "text" in block ? JSON.parse(block.text) : null;
    if (!raw || !Array.isArray(raw.captions)) return { out: null, refused: false };
    return { out: raw as ModelOut, refused: false };
  } catch {
    return { out: null, refused: false };
  }
}

// GET ?collaborators=a,b — the business locations this post may name, so
// the composer can ask which one it is about before writing.
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const collaborators = (new URL(req.url).searchParams.get("collaborators") ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 3);
  const locations = await knownLocations(ctx, collaborators).catch(() => []);
  return NextResponse.json({ locations: locations.map((l) => ({ location: l.location, why: l.why, workspace: l.workspace })) });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });

  let body: Body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const action: Action = ACTIONS.includes(body.action as Action) ? (body.action as Action) : "generate";
  const refine = action !== "generate";

  const destinations = (Array.isArray(body.destinations) ? body.destinations : [])
    .filter((d) => d && PLATFORMS.includes(d.platform) && typeof d.accountId === "string")
    .slice(0, 10)
    .map((d) => ({ platform: d.platform, accountId: d.accountId }));
  const platforms = Array.from(new Set(destinations.map((d) => d.platform)));
  const perPlatform = Boolean(body.perPlatform) && platforms.length > 0;
  const targets = perPlatform ? platforms : ["all"];
  const forTarget = (t: string): Platform[] => (t === "all" ? (platforms.length ? platforms : ["instagram"]) : [t as Platform]);

  const current = (Array.isArray(body.current) ? body.current : [])
    .filter((c) => c && targets.includes(c.target))
    .map((c) => ({ target: c.target, hook: str(c.hook, 400), body: str(c.body, 2200), cta: str(c.cta, 300), hashtags: strs(c.hashtags, 10) }));
  if (refine && action !== "regenerate" && !current.length) return NextResponse.json({ error: "Generate a caption first." }, { status: 400 });

  const input: CaptionInput = {
    postId: str(body.postId, 64) || null,
    destinations,
    draft: str(body.draft, 2200),
    notes: str(body.notes, 1200),
    collaborators: strs(body.collaborators, 3, 31),
    userTags: strs(body.userTags, 20, 31),
    planId: str(body.planId, 64) || null,
    planDay: str(body.planDay, 40) || null,
    transcript: str(body.transcript, 4000) || null,
    location: str(body.location, 120) || null,
    studio: body.studio && typeof body.studio === "object"
      ? { observed: str(body.studio.observed, 800), goal: str(body.studio.goal, 120), hook: str(body.studio.hook, 200), cta: str(body.studio.cta, 200), onscreen: strs(body.studio.onscreen, 6, 120) }
      : null,
  };
  const facts = await buildCaptionContext(ctx, input);

  // ---- The media, as the browser saw and heard it --------------------------------
  const kind = ["video", "image", "carousel"].includes(body.media?.kind ?? "") ? (body.media!.kind as "video" | "image" | "carousel") : "none";
  const count = Math.max(0, Math.min(20, Number(body.media?.count) || 0));
  const duration = typeof body.media?.durationSec === "number" && Number.isFinite(body.media.durationSec) ? Math.round(body.media.durationSec) : null;
  const frames = refine ? [] : strs(body.frames, 8, 600_000).filter((f) => /^[A-Za-z0-9+/=]+$/.test(f));
  const times = Array.isArray(body.frameTimes) ? body.frameTimes.filter((t): t is number => typeof t === "number").slice(0, frames.length) : [];
  const storagePrefix = `${getSupabaseUrl()}/storage/v1/object/public/scheduled-media/`;
  const urls = refine || frames.length ? [] : strs(body.imageUrls, 10, 1000).filter((u) => u.startsWith(storagePrefix));
  const audio = str(body.audio, 400);

  const { mediaSection, text } = captionPromptText({
    action, kind, count, duration, frames: frames.length, times, images: urls.length, transcript: input.transcript, audio,
    perPlatform, targets, everyPlatform: forTarget("all"), current, understanding: str(body.understanding, 600), purpose: str(body.purpose, 300),
    ctaGoal: str(body.ctaGoal, 80), factsPrompt: facts.prompt,
  });
  const content: (Img | { type: "text"; text: string })[] = [
    ...frames.map((data): Img => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
    ...urls.map((url): Img => ({ type: "image", source: { type: "url", url } })),
    { type: "text", text },
  ];

  const u = await requireUsage(ctx.client, ctx.ownerId, "content_generation");
  if (u.denied) return u.denied;

  try {
    const first = await callModel(CAPTION_SYSTEM, content, targets, ctx.ownerId);
    if (first.refused) { await u.release(); return NextResponse.json({ error: "SOCIA declined this one. Try adding a note about the post." }, { status: 422 }); }
    if (!first.out) { await u.release(); return NextResponse.json({ error: "SOCIA returned no caption. Try again." }, { status: 502 }); }

    // The corpus includes the transcript and the user's words; the model's own
    // reading of the frames is not evidence for a price or a time.
    const check = (out: ModelOut) => out.captions.filter((c) => targets.includes(c.target)).map((c) => {
      const ps = forTarget(c.target);
      const parts: CaptionParts = { hook: str(c.hook, 400), body: str(c.body, 2200), cta: str(c.cta, 300), hashtags: strs(c.hashtags, 12) };
      const { text, hashtags } = assembleCaption(parts, hashtagMax(ps));
      const claims = unverifiedClaims(text, facts.corpus, facts.handles);
      const limit = charLimit(ps);
      return { target: c.target, parts: { ...parts, hashtags }, text, claims, over: [...text].length > limit ? limit : null };
    });

    let out = first.out;
    let checked = check(out);
    const needsFix = checked.filter((c) => c.claims.length || c.over);
    if (needsFix.length) {
      const fixes = needsFix.map((c) => `- ${c.target}: ${[...c.claims.map(describeClaim), c.over ? `it is over ${c.over} characters; shorten it` : ""].filter(Boolean).join("; ")}.`).join("\n");
      const repairText = [facts.prompt, mediaSection, `# Captions to fix (JSON)\n${JSON.stringify(out.captions)}`, `# Task\nThese captions contain things SOCIA can't verify or are too long:\n${fixes}\nRemove each unverified item or replace it with something the brief actually says. Change nothing else. Return all captions, and "understanding" and "purpose" as given.`].join("\n\n");
      const second = await callModel(CAPTION_SYSTEM, [{ type: "text", text: repairText }], targets, ctx.ownerId).catch(() => null);
      if (second?.out?.captions?.length) {
        const again = check(second.out);
        // Keep the rewrite only where it is no worse than the original.
        const merged = checked.map((c) => {
          const r = again.find((x) => x.target === c.target);
          return r && r.claims.length + (r.over ? 1 : 0) <= c.claims.length + (c.over ? 1 : 0) ? r : c;
        });
        checked = merged;
        out = { ...out, understanding: second.out.understanding || out.understanding, purpose: second.out.purpose || out.purpose };
      }
    }

    if (!checked.length) { await u.release(); return NextResponse.json({ error: "SOCIA returned no caption. Try again." }, { status: 502 }); }
    const captions = targets
      .map((t) => checked.find((c) => c.target === t))
      .filter((c): c is (typeof checked)[number] => c != null)
      .map((c) => ({
        target: c.target,
        platforms: forTarget(c.target),
        text: c.text,
        parts: c.parts,
        warnings: [...c.claims.map((x) => `Check before posting: ${describeClaim(x)}.`), ...(c.over ? [`Over the ${c.over}-character limit.`] : [])],
      }));
    return NextResponse.json({
      understanding: str(out.understanding, 600),
      purpose: str(out.purpose, 300),
      captions,
      facts: facts.facts,
      gaps: facts.gaps,
      usage: u.usage,
    });
  } catch (err) {
    await u.release();
    const k = aiFailureKind(err);
    console.error("[caption]", (err as Error)?.message ?? err);
    return NextResponse.json({ error: AI_UNAVAILABLE_COPY[k], kind: k }, { status: k === "rate_limited" ? 429 : 502 });
  }
}
