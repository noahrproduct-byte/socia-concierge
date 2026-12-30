import { createServiceClient } from "@/lib/supabase/service";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext, brandWorkspace, can, forbiddenCopy } from "@/lib/context";
import { getProfile } from "@/lib/profile";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { sendCommentDraft, skipCommentDraft, redraftComment } from "@/lib/commentDrafts";
import { brandVoiceFrom } from "@/lib/commentBrand";
import { perUserLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 30;

type Body = { id?: string; action?: "send" | "skip" | "redraft"; text?: string };

// Act on one draft: send (approved, possibly edited), skip, or ask for another
// suggestion. Only `send` reaches a platform, and only with the text the
// person approved.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const ent = await getEntitlements(ctx.client, ctx.ownerId);
  if (!canUseFeature(ent, "comment_replies")) return NextResponse.json({ error: "AI comment replies are on Growth and up." }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as Body;
  if (!body.id || !body.action) return NextResponse.json({ error: "Missing id or action." }, { status: 400 });

  // Sending replies publicly as the brand, and skipping changes the shared
  // inbox: both are publishing, which Members can't do. Members may still ask
  // for another suggestion.
  if ((body.action === "send" || body.action === "skip") && !can(ctx, "publish")) {
    return NextResponse.json({ error: forbiddenCopy("publish") }, { status: 403 });
  }
  if (body.action !== "send" && body.action !== "skip" && body.action !== "redraft") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const wsId = ctx.workspace?.id ?? null;

  if (body.action === "send") {
    const text = (body.text ?? "").trim();
    if (!text) return NextResponse.json({ error: "The reply is empty." }, { status: 400 });
    if (text.length > 2000) return NextResponse.json({ error: "The reply is too long." }, { status: 400 });
    // The service client only looks for a reply SOCIA already sent to this comment from another account or workspace.
    const r = await sendCommentDraft(ctx.client, ctx.ownerId, body.id, text, wsId, createServiceClient());
    return NextResponse.json(r, { status: r.ok ? 200 : 422 });
  }
  if (body.action === "skip") {
    // Refused for a reply that went out or is being sent: the answer says which, so the inbox can show it.
    return NextResponse.json(await skipCommentDraft(ctx.client, ctx.ownerId, body.id, wsId));
  }
  // redraft
  const profile = await getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx));
  // Each redraft is an AI call with no allowance of its own: an hourly ceiling per account.
  const limited = await perUserLimit(ctx.ownerId, "comment_redraft", 20, "new reply suggestions");
  if (limited) return limited;
  const r = await redraftComment(ctx.client, ctx.ownerId, body.id, brandVoiceFrom(profile, ctx.workspace?.name ?? null), wsId);
  // A refusal (the reply went out, is being sent, or the row changed) carries the row under `row`: `draft` here is the suggestion's text.
  if (r && "ok" in r) return NextResponse.json({ ok: false, error: r.error, alreadySent: r.alreadySent ?? false, sending: r.sending ?? false, row: r.draft ?? null, draft: null, skip: false });
  return NextResponse.json({ ok: Boolean(r && (r.text || r.skip)), draft: r?.text ?? null, skip: r?.skip ?? false });
}
