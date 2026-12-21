import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { resolveContext, can, forbiddenCopy } from "@/lib/context";
import { pinOf } from "@/lib/workspacePin";
import { refuseOtherWorkspace } from "@/lib/workspacePinGuard";
import { automaticAiOn, setAutomaticAi } from "@/lib/backgroundAi/load";

export const runtime = "nodejs";

// "Automatic niche research" for the active brand (lib/backgroundAi): whether SOCIA's scheduled AI work (the weekly
// niche research, and plans an admin forces) runs for it on its own. On by default.
//   GET            -> { on }
//   POST { on }    -> { on } owner or admin only; it changes the brand
// Automatic replies and automatic trend discovery have their own switches and are not changed here.

async function context(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return { error: crossSite };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  return { ctx: await resolveContext(supabase, user.id) };
}

export async function GET(req: Request) {
  const c = await context(req);
  if (c.error) return c.error;
  // Unknown is not "on": a read that fails says so, and the page shows the error instead of a value.
  try {
    return NextResponse.json({ on: await automaticAiOn(c.ctx!), workspace: pinOf(c.ctx!) });
  } catch (e) {
    console.error("[automatic-ai]", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "SOCIA couldn't read this setting just now." }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const c = await context(req);
  if (c.error) return c.error;
  const ctx = c.ctx!;
  if (!can(ctx, "manage_workspace")) return NextResponse.json({ error: forbiddenCopy("manage_workspace") }, { status: 403 });
  const moved = refuseOtherWorkspace(req, ctx);
  if (moved) return moved;
  const body = (await req.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof body?.on !== "boolean") return NextResponse.json({ error: "Say whether automatic AI analysis is on or off." }, { status: 400 });
  if (!(await setAutomaticAi(ctx, body.on))) return NextResponse.json({ error: "SOCIA couldn't save that just now. Try again in a minute." }, { status: 503 });
  return NextResponse.json({ on: body.on });
}
