import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { can, forbiddenCopy, resolveContext } from "@/lib/context";
import { canUseFeature, getEntitlements } from "@/lib/entitlements";
import { brandKeyOf, setDiscovery } from "@/lib/trendWatchServer";

export const runtime = "nodejs";

// Automatic trend discovery for this brand, On or Off (P28.2; off until the customer turns it on). Only the
// workspace owner or an admin changes it.  POST { auto: boolean } -> { auto }
export async function POST(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  if (!can(ctx, "manage_workspace")) return NextResponse.json({ error: forbiddenCopy("manage_workspace") }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { auto?: unknown } | null;
  if (typeof body?.auto !== "boolean") return NextResponse.json({ error: "Say whether to turn it on or off." }, { status: 400 });
  if (body.auto && !canUseFeature(await getEntitlements(ctx.client, ctx.ownerId), "niche_intelligence")) return NextResponse.json({ error: "Trending Reels are on a paid plan." }, { status: 403 });
  const now = new Date().toISOString();
  const saved = await setDiscovery(ctx.ownerId, brandKeyOf(ctx), body.auto ? { auto: true, seen_at: now } : { auto: false });
  if (!saved) return NextResponse.json({ error: "That couldn't be saved just now. Try again in a minute." }, { status: 503 });
  return NextResponse.json({ auto: body.auto });
}
