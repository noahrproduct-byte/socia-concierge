// What Discover shows, assembled on the server: the competitors tracked, accounts like them,
// and the Reels worth copying (app/(app)/discover/page.tsx). Shared with the Dashboard's
// "Going viral in your niche" (app/api/dashboard/viral), so both show the same Reels. Server only.
import { rankRoster } from "@/lib/intel/rankLoad";
import { keyOf } from "@/lib/intel/rank";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getProfile } from "@/lib/profile";
import { brandKind, viralSource } from "@/lib/discoverRules";
import type { Tracked } from "@/components/competitors/types";
import type { DiscoverAccount, DiscoverData } from "@/components/discover/types";
import { getIgSnapshot } from "@/lib/instagramSync";
import { channelStats, ytConfigured, type YtStats } from "@/lib/youtube";
import { youtubeRecentUploads } from "@/lib/youtubeData";
import { isStyleSource, isYoutubeTwin, nicheVetted, sameCreatorName } from "@/lib/discovery";
import { cell, absent } from "@/lib/competitorRollup";
import { competitorScopeId } from "@/lib/workspaces";
import { type CompetitorRow } from "@/lib/competitorIntel";
import { igCompetitorRows, igRowStale, type IgCompetitor } from "@/lib/igCompetitorData";
import { median } from "@/lib/metrics";
import { isViralFor, provenReels, rankTrendingReels } from "@/lib/trendSignals";
import type { NichePost } from "@/lib/nicheTrends";
import { igPosts, ytPosts } from "@/lib/trendSignalsLoad";
import { getEntitlements, getLimit, canUseFeature, upgradeFor } from "@/lib/entitlements";
import { isOwnAccount, ownAccounts, type OwnAccounts } from "@/lib/ownAccounts";
import { listTracked } from "@/lib/trackedCompetitors";
import { resolveContext, brandWorkspace, can } from "@/lib/context";
import { noteBrandOpened } from "@/lib/backgroundAi/load";
import { scheduleBackground } from "@/lib/background";
import { createServiceClient } from "@/lib/supabase/service";
import { dismissedHandles } from "@/lib/competitorAutoPick";
import { fitOf, reelKey, reelVerdictOf, tooSmallToSuggest, mainPlatform, sameStyle, styleKey, styleStale, styleWord, triedRecently, type AccountStyle, type StyleMemory } from "@/lib/discoverStyle";
import { readStyleMemory } from "@/lib/discoverStyleLoad";
import { STYLE_SOURCES_READ, SUGGESTIONS_READ } from "@/lib/discoverRead";
import { signRefUrl } from "@/lib/studioClips/refToken";
import { feedPage, mergeFeed, withRelated, type FeedReel, type FeedSource } from "@/lib/discoverFeed";
import { recentPool, trendingFor, trendingPool } from "@/lib/discoverTrending";
import { adaptedKeys } from "@/lib/discoverAdaptServer";
import { nicheHandlesFrom, trendNicheOf } from "@/lib/discoverIntel";
import { discoverHandles } from "@/lib/discoverRead";
import { aiBudgetDenied } from "@/lib/aiSpend";
import { brandKeyOf, discoveryRow, noteSeen, readWatches } from "@/lib/trendWatchServer";
import { rankNiche, termsDue, toJudge } from "@/lib/trendNiche";
import { openAutoSlots, qualifies } from "@/lib/competitorTopUp";
import type { BrandDetail } from "@/lib/profile";
import type { ProvenReel } from "@/lib/trendSignals";
import { isPlatformMediaUrl } from "@/lib/fetchGuard";
import { pauseFor } from "@/lib/backgroundAi/load";
import { pauseLine, pauseState } from "@/lib/backgroundAi/rule";


// Discover (Noah, 2026-11-14): the competitors the person tracks at the top, the
// Reels of theirs worth copying, and accounts like them to track next, on the
// platform the brand mostly uses. The honesty contract is unchanged: numbers
// come from the platforms (YouTube's public API, Instagram Business Discovery),
// an account never read says so, and nothing is estimated. Instagram is read
// in the background (app/api/discover/read), so this page shows what is saved
// and never waits on Instagram.

const SUGGESTIONS_SHOWN = 24;
/** Niche Reels (Recommended for you draws on all three lists). */
const NICHE_REELS = 30;
/** Viral Reels from businesses like the brand anywhere, or in its own style. */
const STYLE_REELS = 30;
/** The competitors' viral Reels. */
const COMPETITOR_REELS = 30;

/** Everything the Discover page shows, for the viewer's active Brand Workspace. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadDiscoverData(supabase: SupabaseClient<any, any, any>, user: { id: string }): Promise<DiscoverData> {
  // Everything below reads the ACTIVE Brand Workspace, which may belong to
  // someone who invited this person: data helpers take (ctx.client, ctx.ownerId).
  const ctx = await resolveContext(supabase, user.id);
  // Opening Discover or the Dashboard is using the brand (lib/backgroundAi): recorded at most once a day, after the response.
  scheduleBackground("brand opened", () => noteBrandOpened(ctx));
  const now = new Date();
  const since = now.getTime() - 60 * 86_400_000;

  const [ent, snap, cwid, profile, ownFound, memory, ytRecent] = await Promise.all([
    getEntitlements(ctx.client, ctx.ownerId),
    getIgSnapshot(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null).catch(() => null),
    competitorScopeId(ctx.client, ctx.workspace?.id),
    getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null),
    ownAccounts(ctx.client, ctx.ownerId).catch(() => null),
    readStyleMemory(ctx).catch((): StyleMemory => ({ own: null, accounts: {}, tried: {}, fit: {}, copyFrom: [], copyFound: {}, nicheFound: {}, reels: {} })),
    youtubeRecentUploads(ctx.client, ctx.ownerId, 25, ctx.workspace?.id ?? undefined).catch(() => []),
  ]);
  // Every account the owner has connected: never shown, suggested or counted as a competitor.
  const mine: OwnAccounts = ownFound ?? { keys: new Set(), ids: new Set(), handles: [] };
  if (snap?.username) mine.keys.add(snap.username.toLowerCase().replace(/[^a-z0-9]/g, ""));
  if (snap?.ig_user_id) mine.ids.add(String(snap.ig_user_id));

  // Where the brand mostly posts: suggestions come from there.
  const main = mainPlatform({
    instagram: (snap?.media ?? []).filter((m) => m.timestamp && Date.parse(m.timestamp) >= since).length,
    youtube: ytRecent.filter((v) => v.publishedAt && Date.parse(v.publishedAt) >= since).length,
  });
  const suggestOn = main ?? "instagram";
  const limit = getLimit(ent, "competitors");

  // ---- who is tracked, and who could be ------------------------------------
  const [trackedAll, suggestedRows, dismissed, runAt, contentRows] = await Promise.all([
    listTracked<Tracked>(ctx.client, ctx.ownerId, "platform, handle, added_at, added_by, pick_reason", { byAdded: true, workspaceId: cwid })
      .catch(() => listTracked<Tracked>(ctx.client, ctx.ownerId, "platform, handle, added_at", { byAdded: true, workspaceId: cwid }))
      .catch(() => [] as Tracked[]),
    (async () => {
      try {
        let dq = ctx.client
          .from("discovered_accounts")
          .select("platform, handle, display_name, profile_image, profile_url, followers, location, classification, relevance_score, relevance_reasons, data_source")
          .eq("user_id", ctx.ownerId).eq("platform", suggestOn);
        if (cwid) dq = dq.eq("workspace_id", cwid);
        const { data } = await dq.order("relevance_score", { ascending: false }).limit(60);
        // YouTube search results count only once they passed the niche check (lib/nicheCheck.ts).
        return ((data ?? []) as Record<string, unknown>[]).filter(nicheVetted);
      } catch { return []; } // discovery tables may not exist yet
    })(),
    (async () => {
      const svc = createServiceClient();
      return svc ? (await dismissedHandles(svc, ctx.ownerId, cwid)) ?? new Set<string>() : new Set<string>();
    })(),
    (async () => {
      try {
        let rq = ctx.client.from("discovery_runs").select("ran_at").eq("user_id", ctx.ownerId);
        if (cwid) rq = rq.eq("workspace_id", cwid);
        return ((await rq.maybeSingle()).data?.ran_at as string | null) ?? null;
      } catch { return null; }
    })(),
    // Reels and Shorts SOCIA's niche research found (lib/discoveryRun.ts), for the few niche Reels under the competitors'.
    (async () => {
      try {
        let cq = ctx.client
          .from("discovered_content")
          .select("content_url, platform, account_name, account_handle, title, thumbnail_url, views, likes, comments, published_at, content_type, multiplier, relevance_score, data_source")
          .eq("user_id", ctx.ownerId).eq("platform", suggestOn);
        if (cwid) cq = cq.eq("workspace_id", cwid);
        const { data } = await cq.order("relevance_score", { ascending: false }).limit(80);
        return ((data ?? []) as Record<string, unknown>[]).filter(nicheVetted);
      } catch { return [] as Record<string, unknown>[]; } // no discovery yet
    })(),
  ]);
  // The brand's own style from its covers; until SOCIA has read them (or with no account connected), the
  // person's choice to post animated videos stands in, so animated accounts and viral animated Reels still lead.
  const animatedChosen = (profile?.brand_detail as { animated?: { on?: boolean } } | null | undefined)?.animated?.on === true;
  const ownForMatch: AccountStyle | null = memory.own ?? (animatedChosen ? { style: "animated", share: 1, n: 0, at: now.toISOString() } : null);
  const g = profile?.brand_detail?.growth;
  const brandIs = brandKind({ accountType: g?.account_type ?? null, name: profile?.brand_name ?? null, niche: profile?.niche ?? null, about: [profile?.brand_detail?.description, g?.business?.offer] });
  const viralFrom = viralSource(brandIs, ownForMatch && ownForMatch.style !== "mixed" ? ownForMatch.style : null);
  const tracked = trackedAll.filter((t) => !isOwnAccount(mine, { handle: t.handle })).slice(0, Math.max(limit, 1));
  const trackedKeys = new Set(tracked.map((t) => `${t.platform}:${t.handle.toLowerCase()}`));
  const candidates = suggestedRows
    .filter((r) => r.handle && !trackedKeys.has(`${r.platform}:${String(r.handle).toLowerCase()}`) && !dismissed.has(String(r.handle).toLowerCase()))
    .filter((r) => !isOwnAccount(mine, { handle: r.handle as string, name: (r.display_name as string) ?? null }));
  // Accounts already judged off (lib/discoverStyle.ts fitOf) don't take a place: the next ones get read and shown.
  const judgedOff = (r: Record<string, unknown>) => fitOf(memory, styleKey(String(r.platform), String(r.handle)), now) === "off";
  // For a brand that copies its own kind anywhere, those accounts are suggestions too (Noah, 2026-11-17: "suggest more accounts").
  const suggested = candidates.filter((r) => (!isStyleSource(r) || viralFrom === "kind") && !judgedOff(r)).slice(0, SUGGESTIONS_READ);
  // Accounts research found for their Reels' style, any topic (Noah, 2026-11-16): Reels to copy, never suggested.
  const styleRows = candidates.filter((r) => isStyleSource(r) && r.platform === "instagram").slice(0, STYLE_SOURCES_READ);

  // ---- what the platforms say about them -----------------------------------
  // The copy list (accounts the brand copies Reels from, lib/discoverStyle.ts) and the accounts found from it.
  const trackedIg = new Set(tracked.filter((t) => t.platform === "instagram").map((t) => t.handle.toLowerCase()));
  const copyList = memory.copyFrom.filter((h) => !trackedIg.has(h));
  const copyFoundList = Object.keys(memory.copyFound).filter((h) => !trackedIg.has(h) && !copyList.includes(h));
  // Accounts found from the ones SOCIA read in the niche (lib/discoverRead.ts nicheFound): suggestions once judged.
  const suggestedIg = new Set(suggested.filter((r) => r.platform === "instagram").map((r) => String(r.handle).toLowerCase()));
  const nicheFoundList = suggestOn === "instagram"
    ? Object.keys(memory.nicheFound).filter((h) => !trackedIg.has(h) && !dismissed.has(h) && !suggestedIg.has(h) && !copyList.includes(h) && !isOwnAccount(mine, { handle: h }))
    : [];
  const igHandles = [...tracked.filter((t) => t.platform === "instagram").map((t) => t.handle), ...suggested.filter((r) => r.platform === "instagram").map((r) => String(r.handle)), ...styleRows.map((r) => String(r.handle)), ...copyList, ...copyFoundList, ...nicheFoundList];
  const ytHandles = [...tracked.filter((t) => t.platform === "youtube").map((t) => t.handle), ...suggested.filter((r) => r.platform === "youtube").map((r) => String(r.handle))].slice(0, 20);
  const [igRes, ytRes] = await Promise.all([
    igHandles.length
      ? igCompetitorRows(ctx.client, ctx.ownerId, igHandles, false, { max: igHandles.length, cacheOnly: true }).catch(() => ({ enabled: false, reason: null as string | null, competitors: [] as IgCompetitor[] }))
      : igCompetitorRows(ctx.client, ctx.ownerId, [], false).catch(() => ({ enabled: false, reason: null as string | null, competitors: [] as IgCompetitor[] })),
    ytHandles.length && ytConfigured()
      ? Promise.all(ytHandles.map((h) => channelStats(h).catch(() => ({ handle: h, found: false } as YtStats))))
      : Promise.resolve([] as YtStats[]),
  ]);
  const ig = new Map(igRes.competitors.map((c) => [c.handle.toLowerCase(), c]));
  const yt = new Map(ytRes.map((r) => [r.handle.toLowerCase(), r]));

  const styleOf = (platform: string, handle: string): AccountStyle | null => memory.accounts[styleKey(platform, handle)] ?? null;

  const build = (platform: string, handle: string, sg: Record<string, unknown> | null, t: Tracked | null): DiscoverAccount => {
    const p: "instagram" | "youtube" | "facebook" = platform === "youtube" ? "youtube" : platform === "facebook" ? "facebook" : "instagram";
    const id = `${p}:${handle.toLowerCase()}`;
    const reasons = (sg?.relevance_reasons as string[] | undefined) ?? [];
    const why = t?.pick_reason ?? reasons[0] ?? null;
    const style = styleOf(p, handle);
    const base = {
      id, platform: p, handle, isYou: false, tracked: Boolean(t), classification: (sg?.classification as string) ?? (t ? "direct_competitor" : null),
      location: (sg?.location as string) ?? null, reasons, match: (sg?.relevance_score as number) ?? null, momentum: absent("unavailable"),
      addedBy: t ? (t.added_by === "socia" ? "socia" as const : "you" as const) : null, style: styleWord(style), sameStyle: sameStyle(style, ownForMatch), why,
    };
    if (p === "instagram") {
      const c = ig.get(handle.toLowerCase());
      const live = c?.found ? c : null;
      // Tried in the last day: show what came back rather than "Reading" (the read waits a day either way).
      const recent = triedRecently(memory, styleKey(p, handle), now);
      const miss = recent ? memory.tried[styleKey(p, handle)]?.miss : undefined;
      const postsRead = live ? igPosts(live) : [];
      const n = postsRead.length || null;
      const views = postsRead.map((x) => x.views).filter((v): v is number => v != null);
      const row: CompetitorRow = {
        ...base, name: (live?.displayName ?? (sg?.display_name as string) ?? `@${handle}`).replace(/\s+/g, " ").trim(),
        avatar: live?.profilePicture ?? (sg?.profile_image as string) ?? null, url: (sg?.profile_url as string) ?? `https://instagram.com/${handle}`,
        audience: live ? cell(live.followers ?? null, "public_api") : (sg?.followers as number) != null ? cell(sg!.followers as number, "public_api") : absent(igRes.enabled ? "unknown" : "connection_needed"),
        engagement: live ? cell(live.engagementRate ?? null, "calculated", n) : absent("unknown"),
        cadence: live ? cell(live.postsPerWeek ?? null, "calculated", n) : absent("unknown"),
        medianViews: views.length ? cell(median(views), "public_api", views.length) : absent("unavailable"),
        topFormat: null, description: live?.biography ?? null, postsCount: live?.mediaCount ?? null,
        posts: postsRead, postsSource: postsRead.length ? "instagram_discovery" : null,
        postsGate: !igRes.enabled ? "connection_needed" : postsRead.length ? null : (miss ?? c?.reasonKind) === "not_business" ? "not_business" : (miss ?? c?.reasonKind) === "not_found" ? "not_found" : "unavailable",
      };
      return { ...base, ...row, reading: igRes.enabled && !recent && (!live || igRowStale(live, now) || (live.media?.length ? styleStale(style, now) : false)) };
    }
    if (p === "youtube") {
      const s = yt.get(handle.toLowerCase());
      const live = s?.found ? s : null;
      const postsRead = live ? ytPosts(live) : [];
      const n = postsRead.length || null;
      const row: CompetitorRow = {
        ...base, name: (live?.title ?? (sg?.display_name as string) ?? `@${handle}`).replace(/\s+/g, " ").trim(),
        avatar: live?.avatar ?? (sg?.profile_image as string) ?? null, url: live?.url ?? (sg?.profile_url as string) ?? `https://youtube.com/@${handle}`,
        audience: live ? cell(live.subscribers ?? null, "public_api") : absent("unknown"),
        engagement: live ? cell(live.engagementRate ?? null, "calculated", n) : absent("unknown"),
        cadence: live ? cell(live.uploadsPerWeek ?? null, "calculated", n) : absent("unknown"),
        medianViews: live ? cell(live.medianViews ?? null, "public_api", n) : absent("unknown"),
        topFormat: null, description: live?.description ?? null, postsCount: live?.videoCount ?? null,
        posts: postsRead, postsSource: postsRead.length ? "youtube_api" : null,
        postsGate: postsRead.length ? null : ytConfigured() ? (live ? "unavailable" : "not_found") : "unavailable",
      };
      return { ...base, ...row, reading: false };
    }
    const row: CompetitorRow = {
      ...base, name: ((sg?.display_name as string) ?? `@${handle}`).replace(/\s+/g, " ").trim(), avatar: (sg?.profile_image as string) ?? null,
      url: (sg?.profile_url as string) ?? `https://facebook.com/${handle}`, audience: absent("unavailable"), engagement: absent("unavailable"),
      cadence: absent("unavailable"), medianViews: absent("unavailable"), topFormat: null, description: null, postsCount: null, posts: [], postsSource: null, postsGate: "unavailable",
    };
    return { ...base, ...row, reading: false };
  };

  // The competitors in SOCIA's ranking order (lib/intel/rank.ts): priority accounts first, then business and
  // audience fit, growth, how their Reels do and how makeable their videos are; each with its reasons.
  const ranked = await rankRoster({ client: ctx.client, ownerId: ctx.ownerId, scopeId: cwid, detail: (profile?.brand_detail ?? null) as BrandDetail | null, now }).catch(() => []);
  const rankAt = new Map(ranked.map((r, i) => [r.key, { i, r }]));
  const competitors = tracked.map((t) => {
    const a = build(t.platform, t.handle, suggestedRows.find((r) => r.platform === t.platform && String(r.handle).toLowerCase() === t.handle.toLowerCase()) ?? null, t);
    const hit = rankAt.get(keyOf(t.platform, t.handle));
    return hit ? { ...a, rank: { pinned: hit.r.pinned, reasons: hit.r.reasons } } : a;
  }).sort((a, b) => (rankAt.get(keyOf(a.platform, a.handle))?.i ?? 1e9) - (rankAt.get(keyOf(b.platform, b.handle))?.i ?? 1e9));
  // Suggestions SOCIA could read and that are doing well lead; ones it couldn't read follow, never above them.
  // Fit (lib/discoverStyle.ts, from Noah's training examples): each suggested account is judged a
  // competitor (suggested, Reels shown), niche (Reels shown, never suggested: a creator showing tools
  // like the brand's) or off (neither: an NFL commentator for a social media app). Not yet judged still
  // shows as a suggestion; the background read judges it.
  const fitFor = (a: { platform: string; handle: string }) => fitOf(memory, styleKey(a.platform, a.handle), now);
  const foundNiche = new Set(nicheFoundList);
  const judged = [
    ...suggested.map((r) => build(String(r.platform), String(r.handle), r, null)),
    ...nicheFoundList.map((h) => build("instagram", h, { relevance_reasons: [`Mentioned by @${memory.nicheFound[h]?.from ?? "an account you might track"}`] }, null)),
  ];
  // An Instagram handle guessed from a YouTube creator counts only once Instagram returned it under a matching name.
  const twinNames = new Map(suggested.filter(isYoutubeTwin).map((r) => [String(r.handle).toLowerCase(), String(r.display_name ?? "")]));
  const twinOk = (a: { platform: string; handle: string; posts: unknown[] }) => {
    const h = a.handle.toLowerCase();
    if (a.platform !== "instagram" || !twinNames.has(h)) return true;
    return a.posts.length > 0 && sameCreatorName(ig.get(h)?.displayName ?? null, twinNames.get(h) ?? null);
  };
  const suggestions = judged
    // Accounts judged a neighbouring niche are suggested too, after the rest, except for an app: there they are
    // creators showing tools, worth copying but not competing (Discover training, 2026-11-16).
    // An account found through a mention shows only once judged: it was never searched for.
    .filter((a) => { const v = fitFor(a); return (v === "competitor" || (v == null && !foundNiche.has(a.handle.toLowerCase())) || (v === "niche" && !brandIs.app)) && !tooSmallToSuggest(a.audience.value) && twinOk(a); })
    .sort((a, b) => Number(fitFor(b) === "competitor") - Number(fitFor(a) === "competitor") || Number(fitFor(a) === "niche") - Number(fitFor(b) === "niche") || Number(b.posts.length > 0) - Number(a.posts.length > 0) || Number(b.sameStyle) - Number(a.sameStyle) || (b.match ?? 0) - (a.match ?? 0))
    .slice(0, SUGGESTIONS_SHOWN);

  // ---- the Reels worth copying: only from the competitors tracked --------
  const allReels = rankTrendingReels(competitors.map((r) => ({ platform: r.platform, name: r.name, handle: r.handle, avatar: r.avatar, posts: r.posts })), [], now);
  // Reels made the way the brand makes its own come first (Noah: "if an account is posting only animated videos, then it should look for animated videos").
  const same = new Set(competitors.filter((c) => c.sameStyle).map((c) => c.handle.toLowerCase()));
  // Per-Reel check (lib/discoverStyle.ts ReelVerdict): a Reel judged not copyable for this brand is never shown,
  // and one judged copyable carries its own "Make yours" line. Not yet judged still shows; the read judges it.
  const verdictFor = (url: string) => reelVerdictOf(memory, url);
  const copyable = <T extends { url: string }>(list: T[]) => list.filter((r) => verdictFor(r.url)?.ok !== false);
  const withMake = <T extends { url: string }>(list: T[]) => list.map((r) => { const v = verdictFor(r.url); return v?.make ? { ...r, make: v.make } : r; });
  const ordered = copyable(dedupeReels([...allReels.filter((r) => same.has((r.accountHandle ?? "").toLowerCase())), ...allReels.filter((r) => !same.has((r.accountHandle ?? "").toLowerCase()))]));
  // Creators also count a Reel that broke out for its account (lib/trendSignals.ts isViralFor); businesses keep 15K.
  const viral = (r: { views: number | null; multiplier?: number | null }) => isViralFor(!brandIs.business, r);
  // Only Reels past VIRAL_MIN_VIEWS show; the best of those first, never filled with weaker ones.
  const reelsToCopy = withMake(provenReels(ordered.filter(viral), { max: COMPETITOR_REELS, perAccount: 3, fill: true }));

  // A few from the niche under them (Noah: "most of the reels should be from the competitors, but there should also be some from just like niches"):
  // the suggested accounts SOCIA read, and Reels its niche research found, never a competitor's or the brand's own.
  const competitorKeys = new Set(competitors.map((c) => c.handle.toLowerCase()));
  const notOurs = (handle: string | null, name: string | null) =>
    !(handle && competitorKeys.has(handle.toLowerCase())) && !isOwnAccount(mine, { handle, name });
  const FORMAT: Record<string, string> = { short: "Short", video: "Video", reel: "Reel" };
  const content: NichePost[] = contentRows
    .filter((r) => notOurs((r.account_handle as string) ?? null, (r.account_name as string) ?? null))
    .map((r) => ({
      url: String(r.content_url), platform: String(r.platform), accountName: (r.account_name as string) ?? null, accountHandle: (r.account_handle as string) ?? null,
      title: (r.title as string) ?? null, thumb: (r.thumbnail_url as string) ?? null,
      views: (r.views as number) ?? null, likes: (r.likes as number) ?? null, comments: (r.comments as number) ?? null,
      publishedAt: (r.published_at as string) ?? null, multiplier: r.multiplier != null ? Number(r.multiplier) : null,
      relevanceScore: (r.relevance_score as number) ?? 0, tags: [],
      format: r.content_type ? FORMAT[String(r.content_type)] ?? null : null,
      why: null, dataSource: String(r.data_source ?? "web_research"),
    }));
  // Only from accounts judged to fit the niche: a Reel from research is kept only when its account is one of them.
  const fitting = judged.filter((a) => { const v = fitFor(a); return a.posts.length > 0 && (v === "competitor" || v === "niche") && notOurs(a.handle, a.name) && twinOk(a); });
  const fittingHandles = new Set(fitting.map((a) => a.handle.toLowerCase()));
  const nicheAll = rankTrendingReels(
    fitting.map((r) => ({ platform: r.platform, name: r.name, handle: r.handle, avatar: r.avatar, posts: r.posts })),
    content.filter((c) => c.accountHandle && fittingHandles.has(c.accountHandle.replace(/^@/, "").toLowerCase())), now,
  ).filter((r) => notOurs(r.accountHandle, r.accountName));
  const nicheList = copyable(dedupeReels(nicheAll));
  // Reels from accounts whose videos are made the way the brand's are come first (Noah: "what I look like, match it").
  const likeMine = (handle: string | null) => Boolean(handle && [...judged, ...competitors].some((a) => a.sameStyle && a.handle.toLowerCase() === handle.replace(/^@/, "").toLowerCase()));
  const nicheReels = withMake(provenReels(nicheList.filter(viral), { max: NICHE_REELS, perAccount: 3, fill: true })
    .sort((a, b) => Number(likeMine(b.accountHandle)) - Number(likeMine(a.accountHandle)))
    .map((r, i) => ({ ...r, id: `N${i + 1}` })));

  // Reels to copy for their style, any topic (Noah, 2026-11-16): the accounts on the copy list, the ones
  // SOCIA found from them, and research's style sources. Found and research accounts count only when their
  // covers read as the brand's own style; the copy list is the person's own choice. A Reel counts when it
  // took off for its account or reached past the account's followers, and the furthest-reaching come first
  // (moe.dev: 2.6K followers, a Reel at 75K).
  const styleAccounts = styleRows.map((r) => build(String(r.platform), String(r.handle), r, null));
  // A business that isn't an app copies the same kind of business anywhere, whatever their videos look like
  // (lib/discoverRules.ts viralSource); otherwise research's accounts count only in the brand's own style.
  const copyAccounts = copyList.map((h) => ({ ...build("instagram", h, null, null), copy: "you" as const }));
  const foundAccounts = copyFoundList.map((h) => ({ ...build("instagram", h, null, null), copy: "found" as const, copyVia: memory.copyFound[h]?.from ?? null }));
  const usedHandles = new Set([...competitors, ...fitting].map((a) => a.handle.toLowerCase()));
  const copyPool = [...copyAccounts, ...foundAccounts.filter((a) => a.sameStyle), ...styleAccounts.filter((a) => viralFrom === "kind" || a.sameStyle)]
    .filter((a) => a.posts.length && !usedHandles.has(a.handle.toLowerCase()) && notOurs(a.handle, a.name));
  const followersOf = new Map(copyPool.map((a) => [a.handle.toLowerCase(), a.audience.value ?? null]));
  const reach = (r: { views: number | null; accountHandle: string | null }) => {
    const f = followersOf.get((r.accountHandle ?? "").toLowerCase());
    return r.views != null && f ? r.views / f : null;
  };
  const styleAll = dedupeReels(rankTrendingReels(copyPool.map((r) => ({ platform: r.platform, name: r.name, handle: r.handle, avatar: r.avatar, posts: r.posts })), [], now));
  const sameLook = new Set(copyPool.filter((a) => a.sameStyle).map((a) => a.handle.toLowerCase()));
  const styleReels = provenReels(copyable(styleAll).filter(viral), { max: 60, perAccount: 3, fill: true })
    .sort((a, b) => Number(sameLook.has((b.accountHandle ?? "").toLowerCase())) - Number(sameLook.has((a.accountHandle ?? "").toLowerCase())) || (reach(b) ?? -1) - (reach(a) ?? -1))
    .slice(0, STYLE_REELS)
    .map((r, i) => ({ ...r, id: `S${i + 1}` }));

  const ownStale = Boolean(snap?.media?.length) && styleStale(memory.own, now) && !triedRecently(memory, "own", now);
  // "Make a video like this": a Reel whose file official data gives is offered as the reference, its link signed for this viewer.
  const withRef = <T extends ProvenReel>(list: T[]): T[] => list.map((r) => { const t = r.video && isPlatformMediaUrl(r.video) ? signRefUrl(user.id, r.video) : null; return t ? { ...r, refToken: t } : r; });
  // ---- the two feeds (lib/discoverFeed.ts): every relevant Reel in one ranked list, then what's taking off in the niche
  const copyHandles = new Set([...copyList, ...copyFoundList].map((h) => h.toLowerCase()));
  const tag = (list: ProvenReel[], source: FeedSource): FeedReel[] => list.map((r) => ({ ...r, source }));
  const styleSource = (r: ProvenReel): FeedSource => (copyHandles.has((r.accountHandle ?? "").toLowerCase()) ? "copy" : viralFrom === "kind" ? "similar" : "style");
  // The same pool and filters the Trending route pages through, so its pages line up with this first one.
  const [viralPool, recent, nicheAccounts] = await Promise.all([
    trendingPool(now), recentPool(now, { ownerId: ctx.ownerId }),
    discoverHandles(ctx, memory, now).catch(() => ({ tracked: [] as string[], suggested: [] as string[] })),
  ]);
  const pool = trendingFor(viralPool, { mine });
  // Trending (lib/trendNiche.ts): recent Reels judged in this brand's niche, with a lifecycle status counted from
  // Instagram's numbers, early ones first. Judged in the background read; nothing unjudged shows.
  // The same niche accounts the "Load more" route uses (app/api/discover/trending), so its pages line up.
  const nicheIn = trendNicheOf((profile?.brand_detail ?? null) as BrandDetail | null, profile?.niche ?? null, profile?.brand_name ?? null,
    nicheHandlesFrom(nicheAccounts.tracked, [...nicheAccounts.suggested, ...Object.keys(memory.nicheFound)], memory, now));
  const recentForBrand = trendingFor(recent.reels, { mine });
  const brandKey = brandKeyOf(ctx);
  const [discovery, firstPass, trendPause] = await Promise.all([
    discoveryRow(ctx.ownerId, brandKey).catch(() => null),
    Promise.resolve(rankNiche(recentForBrand, recent.obs, { ...nicheIn, covered: recent.covered }, now)),
    pauseFor(ctx, "trend_watch").catch(() => null),
  ]);
  // What SOCIA saw in the Reels it watched (shared by every brand), shown on their cards.
  const watches = (await readWatches(firstPass.niche.map((r) => reelKey(r.url) ?? r.url)).catch(() => null))?.ok;
  const trendRanked = watches?.size ? rankNiche(recentForBrand, recent.obs, { ...nicheIn, covered: recent.covered, watches }, now) : firstPass;
  await noteSeen(ctx.ownerId, brandKey, discovery, now).catch(() => undefined);
  const trendingFirst = feedPage(trendRanked.reels, 0);
  // The background read checks Reels against the niche only when it can: the AI is set up and the owner's
  // monthly AI allowance isn't used up. Only then does the page say it is checking.
  const trendCanJudge = nicheIn.business.length > 0 && canUseFeature(ent, "niche_intelligence") && Boolean(process.env.ANTHROPIC_API_KEY)
    && !(await aiBudgetDenied(ctx.ownerId).catch(() => null));
  const trendNeedsJudging = trendCanJudge && (termsDue(nicheIn.store, nicheIn.profile, now) || toJudge(recentForBrand, recent.obs, nicheIn, now, 1).length > 0);
  // A Reel in Trending isn't shown again in Recommended.
  const trendingKeys = new Set(trendRanked.reels.map((r) => reelKey(r.url) ?? r.url));
  const recommendedAll = withRelated(
    mergeFeed([tag(reelsToCopy, "competitor"), tag(nicheReels, "niche"), withMake(styleReels).map((r) => ({ ...r, source: styleSource(r) }))], now),
    pool, profile?.niche ?? null, now,
  ).filter((r) => !trendingKeys.has(reelKey(r.url) ?? r.url));
  // SOCIA adds accounts next to the person's own (lib/competitorTopUp.ts): read again when a place is open and a
  // suggestion could fill it. The read adds it; nothing here changes the roster.
  const autoNow = tracked.filter((t) => t.added_by === "socia").length;
  const autoOpen = openAutoSlots(tracked.length - autoNow, autoNow, limit) > 0
    && suggestions.some((a) => {
      const vids = a.posts.filter((p) => p.format === "Reel" || p.format === "Short");
      const views = vids.map((p) => p.views).filter((v): v is number => v != null);
      return qualifies({
        handle: a.handle, name: a.name, fit: fitFor(a), followers: a.audience.value ?? null, medianViews: views.length >= 3 ? median(views) : null,
        engagement: a.engagement.value ?? null, postsPerWeek: a.cadence.value ?? null,
        recentReels: vids.filter((p) => !p.publishedAt || Date.parse(p.publishedAt) >= now.getTime() - 60 * 86_400_000).length,
        breakouts: 0, sameStyle: a.sameStyle, app: brandIs.app,
      });
    });

  const data: DiscoverData = {
    now: now.toISOString(),
    igEnabled: igRes.enabled, igReason: igRes.enabled ? null : (igRes.reason ?? null), ytConfigured: ytConfigured(),
    main, ownStyle: styleWord(ownForMatch), viralFrom, viralWho: brandIs.business ? "businesses" : "creators", limit,
    tracked, competitors, suggestions,
    reelsToCopy: withRef(reelsToCopy),
    nicheReels: withRef(nicheReels),
    styleReels: withRef(withMake(styleReels)),
    recommended: withRef(recommendedAll),
    trending: withRef(trendingFirst.reels),
    trendingNext: trendingFirst.next,
    trendingWaiting: trendCanJudge && igRes.enabled ? trendRanked.waiting : 0,
    trendAuto: discovery?.auto === true,
    trendUpdatedAt: discovery?.refreshed_at ?? null,
    // Automatic discovery paused while nobody used the brand (lib/backgroundAi): the last run's decision, cleared
    // when someone opens the brand. The owner's own switch for it is shown beside it; the general one doesn't apply.
    trendPaused: discovery?.auto === true ? pauseLine(pauseState(null, trendPause, false), { what: "Automatic trend updates" }) : null,
    trendCanManage: can(ctx, "manage_workspace"),
    adapted: await adaptedKeys(ctx, (profile?.brand_detail ?? null) as BrandDetail | null, profile?.niche ?? null, profile?.brand_name ?? null).catch(() => []),
    copyFrom: [...copyAccounts, ...foundAccounts],
    reelsRead: { reels: allReels.length, accounts: new Set(allReels.map((r) => (r.accountHandle ?? r.accountName).toLowerCase())).size },
    needsRead: igRes.enabled && (ownStale || trendNeedsJudging || autoOpen || [...competitors, ...suggestions, ...styleAccounts, ...copyAccounts, ...foundAccounts].some((a) => a.reading) || judged.some((a) => a.posts.length > 0 && fitFor(a) == null && !tooSmallToSuggest(a.audience.value))
      || [...reelsToCopy, ...nicheReels, ...styleReels].some((r) => reelKey(r.url) != null && !verdictFor(r.url))),
    lastRun: runAt,
    niche: profile?.niche ?? null,
    nicheAccess: canUseFeature(ent, "niche_intelligence"),
    nicheUpgrade: upgradeFor(ent, "niche_intelligence"),
  };

  return data;
}

/** One Reel per account and opening line: an account that posts the same video twice shows once (the first, best ranked). */
function dedupeReels<T extends { accountHandle: string | null; accountName: string; title: string | null }>(reels: T[]): T[] {
  const seen = new Set<string>();
  return reels.filter((r) => {
    const line = (r.title ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60);
    if (!line) return true;
    const key = `${(r.accountHandle ?? r.accountName).toLowerCase()}|${line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
