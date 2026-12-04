import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { can, resolveContext } from "@/lib/context";
import { canUseFeature, getEntitlements } from "@/lib/entitlements";
import { rateHit } from "@/lib/oauth/runtime";
import { TREND_LIMITS } from "@/lib/trendWatchLimits";
import { brandKeyOf, discoveryRow, refreshTrending } from "@/lib/trendWatchServer";

export const runtime = "nodejs";
export const maxDuration = 300;

// Discover's Refresh on Trending (P28.2): reads the brand's niche accounts, checks new Reels against its niche and
// watches up to five of the strongest new ones (lib/trendWatchServer.ts). One refresh per brand per cooldown and a
// daily number per account; Reels already watched are reused. Nothing is charged to the customer's credits.
export async function POST(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  if (!can(ctx, "draft")) return NextResponse.json({ error: "Only people in this workspace can refresh its trends." }, { status: 403 });
  if (!canUseFeature(await getEntitlements(ctx.client, ctx.ownerId), "niche_intelligence")) return NextResponse.json({ error: "Trending Reels are on a paid plan." }, { status: 403 });
  const brandKey = brandKeyOf(ctx);
  const now = new Date();
  const mins = TREND_LIMITS.manualCooldownMinutes;
  const cool = mins > 0 ? await rateHit(`tw:cool:${ctx.ownerId}:${brandKey}`, Math.round(mins * 60), 1) : "ok";
  if (cool !== "ok") {
    if (cool === "unavailable") return NextResponse.json({ error: "Trends can't be refreshed just now. Try again in a few minutes." }, { status: 503 });
    const row = await discoveryRow(ctx.ownerId, brandKey);
    const left = row?.refreshed_at ? Math.max(1, Math.ceil(mins - (now.getTime() - Date.parse(row.refreshed_at)) / 60_000)) : mins;
    return NextResponse.json({ error: `Trends were refreshed a moment ago. You can refresh again in ${left} minute${left === 1 ? "" : "s"}.` }, { status: 429 });
  }
  const day = await rateHit(`tw:refresh:${ctx.ownerId}:${now.toISOString().slice(0, 10)}`, 2 * 86_400, TREND_LIMITS.manualRefreshesPerAccountDay);
  if (day !== "ok") return NextResponse.json({ error: day === "unavailable" ? "Trends can't be refreshed just now. Try again in a few minutes." : "You've refreshed trends as often as you can today. They refresh again tomorrow." }, { status: day === "unavailable" ? 503 : 429 });
  try {
    const res = await refreshTrending(ctx, "manual", now);
    return NextResponse.json({ ok: res.ok, watched: res.watched, reused: res.reused, refreshedAt: now.toISOString() });
  } catch (e) {
    console.error("[discover/trending/refresh]", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "SOCIA couldn't refresh trends just now. Try again in a few minutes." }, { status: 502 });
  }
}
