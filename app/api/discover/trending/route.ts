import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext, brandWorkspace } from "@/lib/context";
import { getProfile, type BrandDetail } from "@/lib/profile";
import { nicheHandlesFrom, trendNicheOf } from "@/lib/discoverIntel";
import { discoverHandles } from "@/lib/discoverRead";
import { readStyleMemory } from "@/lib/discoverStyleLoad";
import { rankNiche } from "@/lib/trendNiche";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { ownAccounts } from "@/lib/ownAccounts";
import { getIgSnapshot } from "@/lib/instagramSync";
import { recentPool, trendingFor } from "@/lib/discoverTrending";
import { feedPage } from "@/lib/discoverFeed";
import { signRefUrl } from "@/lib/studioClips/refToken";
import { isPlatformMediaUrl } from "@/lib/fetchGuard";
import { readWatches } from "@/lib/trendWatchServer";
import { reelKey } from "@/lib/discoverStyle";

export const runtime = "nodejs";

// More of Discover's Trending feed (lib/trendNiche.ts): a page of recent Reels judged in this brand's niche, each
// with a lifecycle status counted from Instagram's numbers, early ones first; never the brand's own. The same
// order as the page's first page. No AI, no new reads.
//   GET ?offset=12 -> { reels, next }
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const ent = await getEntitlements(ctx.client, ctx.ownerId);
  if (!canUseFeature(ent, "niche_intelligence")) return NextResponse.json({ error: "Trending Reels are on a paid plan." }, { status: 403 });
  const offset = Math.max(0, Math.min(1000, Number(new URL(req.url).searchParams.get("offset")) || 0));
  const now = new Date();
  const [mine, snap, profile, memory] = await Promise.all([
    ownAccounts(ctx.client, ctx.ownerId).catch(() => null),
    getIgSnapshot(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null).catch(() => null),
    getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null),
    readStyleMemory(ctx).catch(() => null),
  ]);
  const handles = await discoverHandles(ctx, memory ?? undefined, now).catch(() => ({ tracked: [] as string[], suggested: [] as string[] }));
  const own = mine ?? { keys: new Set<string>(), ids: new Set<string>(), handles: [] };
  if (snap?.username) own.keys.add(snap.username.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const n = trendNicheOf((profile?.brand_detail ?? null) as BrandDetail | null, profile?.niche ?? null, profile?.brand_name ?? null,
    nicheHandlesFrom(handles.tracked, [...handles.suggested, ...Object.keys(memory?.nicheFound ?? {})], memory, now));
  const pool = await recentPool(now, { ownerId: ctx.ownerId });
  const forBrand = trendingFor(pool.reels, { mine: own });
  const first = rankNiche(forBrand, pool.obs, { ...n, covered: pool.covered }, now);
  const watches = (await readWatches(first.niche.map((r) => reelKey(r.url) ?? r.url)).catch(() => null))?.ok;
  const ranked = watches?.size ? rankNiche(forBrand, pool.obs, { ...n, covered: pool.covered, watches }, now) : first;
  const page = feedPage(ranked.reels, offset);
  const reels = page.reels.map((r) => { const t = r.video && isPlatformMediaUrl(r.video) ? signRefUrl(user.id, r.video) : null; return t ? { ...r, refToken: t } : r; });
  return NextResponse.json({ reels, next: page.next });
}
