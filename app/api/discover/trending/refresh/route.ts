import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { can, resolveContext } from "@/lib/context";
import { canUseFeature, getEntitlements } from "@/lib/entitlements";
import { rateHit } from "@/lib/oauth/runtime";
import { TREND_LIMITS } from "@/lib/trendWatchLimits";
import { brandKeyOf, refreshTrending, startManual, undoManual } from "@/lib/trendWatchServer";

export const runtime = "nodejs";
export const maxDuration = 300;

// Discover's Refresh on Trending (P28.2): reads the brand's niche accounts on Instagram afresh, checks new Reels
// against its niche and watches up to five of the strongest new ones (lib/trendWatchServer.ts). One refresh per
// brand per cooldown, counted from the last one that started; a daily number per account. A refresh that can't
// go ahead gives its cooldown back. Reels already watched are reused. Nothing is charged to the customer's credits.
const BUSY = "Trends can't be refreshed just now. Try again in a few minutes.";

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
  const started = await startManual(ctx.ownerId, brandKey, now);
  if (!started.ok) {
    if (started.waitMinutes == null) return NextResponse.json({ error: BUSY }, { status: 503 });
    const m = started.waitMinutes;
    return NextResponse.json({ error: `Trends were refreshed recently. You can refresh again in ${m} minute${m === 1 ? "" : "s"}.` }, { status: 429 });
  }
  const day = await rateHit(`tw:refresh:${ctx.ownerId}:${now.toISOString().slice(0, 10)}`, 2 * 86_400, TREND_LIMITS.manualRefreshesPerAccountDay);
  if (day !== "ok") {
    await undoManual(ctx.ownerId, brandKey, started.previous);
    return NextResponse.json({ error: day === "unavailable" ? BUSY : "You've refreshed trends as often as you can today. You can refresh again tomorrow." }, { status: day === "unavailable" ? 503 : 429 });
  }
  try {
    const res = await refreshTrending(ctx, "manual", now, Date.now() + 240_000);
    if (res.reason === "not_connected" || res.reason === "no_accounts" || res.reason === "nothing_read" || res.reason === "read_failed") {
      // Nothing to read here gives the cooldown back; Instagram not answering keeps it, so retries don't pile up.
      if (res.reason === "not_connected" || res.reason === "no_accounts") await undoManual(ctx.ownerId, brandKey, started.previous);
      const note = res.reason === "not_connected"
        ? "Instagram isn't connected for this brand, so there was nothing new to read."
        : res.reason === "no_accounts"
          ? "This brand has no accounts in its niche to read yet. Add competitors and refresh again."
          : "Instagram didn't answer for this brand's niche accounts just now. Try again later.";
      return NextResponse.json({ ok: true, updated: false, note });
    }
    return NextResponse.json({ ok: true, updated: true, watched: res.watched, reused: res.reused, updatedAt: res.updatedAt });
  } catch (e) {
    console.error("[discover/trending/refresh]", (e as Error)?.message ?? e);
    await undoManual(ctx.ownerId, brandKey, started.previous);
    return NextResponse.json({ error: "SOCIA couldn't refresh trends just now. Try again in a few minutes." }, { status: 502 });
  }
}
