// Everything Home and its Goals and platforms page show, read for the brand in context (moved from
// app/(app)/dashboard/page.tsx, 2026-12-21, so both pages read it the same way). Server only.
import { loadPlanOutcome } from "@/lib/planOutcomesLoad";
import { redirect } from "next/navigation";
import { planStage, planStatus, type PlanRow } from "@/lib/planStage";
import { getViewer } from "@/lib/supabase/server";
import { resolveContext, brandWorkspace, can } from "@/lib/context";
import { todayContent } from "@/lib/todayContent";
import { footageAccessFor } from "@/lib/planPermissionsServer";
import { myTasks } from "@/lib/teamWorkServer";
import { trialReelsByMedia } from "@/lib/publishing/db";
import { scopeToWorkspace } from "@/lib/workspaces";
import { getProfile } from "@/lib/profile";
import { igConfigured } from "@/lib/instagram";
import { getFbSnapshot } from "@/lib/facebookSync";
import { getFacebookInsights } from "@/lib/facebookInsights";
import { cachedLive, oldestFetch } from "@/lib/liveCache";
import { getIgSnapshot, readDailySnapshots } from "@/lib/instagramSync";
import { getYouTubeAnalytics } from "@/lib/youtubeData";
import type { DailySnapshot } from "@/lib/dashboardMetrics";
import { median } from "@/lib/metrics";
import { interactionsTotal } from "@/lib/engagement";
import type { DashboardData } from "@/components/dashboard/Dashboard";
import { buildFacebookAnalytics } from "@/lib/metrics/facebook";
import { buildTikTokAnalytics, trustedTtVideos, type TtConnRow } from "@/lib/metrics/tiktok";
import { instagramSummary, facebookSummary, youtubeSummary, tiktokSummary } from "@/lib/platformSummaries";
import {
  RANGES, rangeDays, clampRangeId, DAY_MS, postCards, rankPosts, buildKpis, buildSeries, buildInsights, buildFocus, buildGoals, buildUpcoming, formatOf, displayTitle,
} from "@/lib/overview";
import { getEntitlements, maxHistoryDays, canUseFeature } from "@/lib/entitlements";
import { minPlanWithFeature, pricingHref, PLANS } from "@/lib/plans";
import { destinationOutcomes, loadWaitingComments, loadStudioNext, todayFacts } from "@/lib/dailyRecsLoad";
import { loadRepurposeAndReposts } from "@/lib/repurposeLoad";
import { readRepostSettings } from "@/lib/smartRepostServer";
import type { RepostPick } from "@/lib/smartRepost";
import type { Candidate } from "@/lib/repurpose";
import type { TodayCardProps } from "@/components/TodayCard";
import type { TtVideo } from "@/lib/tiktokAuth";
import type { Deliverable } from "@/lib/schema";
import type { ScheduledPost } from "@/lib/scheduling";
import { captionlessLabels } from "@/lib/publishing/postLabelLoad";
import { coverOf, type CalendarItem, type Competitors, type PlanDayItem } from "@/lib/overviewVisual";
import { listTracked } from "@/lib/trackedCompetitors";
import { competitorScopeId } from "@/lib/workspaces";
import { intelFor } from "@/lib/intel/profileLoad";
import { opportunitiesFrom } from "@/lib/intel/opportunitiesLoad";
import { anglesGap, nicheToTry, worksByAngle } from "@/lib/intel/angles";
import { locationTokens } from "@/lib/competitorPatterns";
import { isOwnAccount, ownAccounts } from "@/lib/ownAccounts";
import { buildAccountSample } from "@/lib/intel/accountSample";
import { usualViewsTile, type UsualTile } from "@/lib/reelPace";
import { growthBriefing, goalLine, nextActions, recentLearning, whatWorks, worksGap } from "@/lib/intel/overview";
import { listInsights } from "@/lib/intel/insightStore";
import { postsUsingFinding } from "@/lib/intel/findingUse";
import { listGoals } from "@/lib/growthStore";
import { currentFor } from "@/lib/briefing";
import { engagementRateOf } from "@/lib/engagement";
import { goingOutSoon, homeWeek } from "@/lib/homeWeek";
import { goalPostsPerWeek } from "@/lib/metrics";
import { GOAL_PLATFORM_NAME, formatGoalValue, goalMetric, goalProgress, type GoalPlatform } from "@/lib/growth";


// The dashboard answers: what should I do today, and how am I doing across
// EVERY connected platform, not just Instagram. Every figure is computed from
// the account's own rows; nothing here is a sample. One component renders
// every state (nothing connected, other platforms only, Instagram live).
export async function loadDashboard(searchParams: Promise<{ ig?: string; range?: string }>): Promise<DashboardData> {
  const { supabase, user } = await getViewer();
  if (!user) redirect("/login");
  const ctx = await resolveContext(supabase, user.id);
  // Today on Home: today's planned posts and the coming week, read from stored data only (lib/todayContent.ts). Started
  // first so it reads alongside the platform reads; a failed read leaves the section out, never the page.
  const todayP = todayContent(ctx).catch((e) => { console.error("[dashboard] today:", (e as Error)?.message ?? e); return null; });

  const { ig, range: rangeParam } = await searchParams;
  const justConnected = ig === "connected";

  // Loads start as early as their inputs allow and are awaited together, so
  // the page waits for the slowest read rather than for each in turn.
  const wsId = ctx.workspace?.id ?? null;
  const fbP = getFbSnapshot(ctx.client, ctx.ownerId, wsId ?? undefined).catch(() => null);
  const ttP = scopeToWorkspace(
    ctx.client.from("tiktok_connections").select("username, display_name, avatar_url, is_verified, follower_count, likes_count, video_count, videos, last_synced_at, refresh_expires_at, plan_suspended_at").eq("user_id", ctx.ownerId),
    wsId,
  ).limit(1).then((r) => (r.data ?? [])[0] ?? null, () => null);
  // This week and what goes out next (lib/homeWeek.ts): every Calendar post from nine days back on, read on its own so
  // a month of older drafts can't crowd tomorrow's post out of the list above's 200 rows.
  // A read that fails is null, never an empty Calendar: Home then claims nothing about what is or isn't scheduled.
  type NearRow = { id: string; scheduled_at: string; status: string; caption: string | null; published_media_id: string | null };
  const nearP: Promise<NearRow[] | null> = Promise.resolve(scopeToWorkspace(
    ctx.client.from("scheduled_posts").select("id, scheduled_at, status, caption, published_media_id").eq("user_id", ctx.ownerId).neq("status", "cancelled")
      .gte("scheduled_at", new Date(Date.now() - 9 * DAY_MS).toISOString()),
    wsId,
  ).order("scheduled_at", { ascending: true }).limit(1000)).then((r) => (r.error ? null : ((r.data ?? []) as NearRow[])), () => null);
  // Scheduled posts and the latest plan.
  const schedPlansP = Promise.all([
    scopeToWorkspace(
      ctx.client.from("scheduled_posts").select("*").eq("user_id", ctx.ownerId).neq("status", "cancelled")
        .gte("scheduled_at", new Date(Date.now() - 30 * DAY_MS).toISOString()),
      wsId,
    ).order("scheduled_at", { ascending: true }).limit(200),
    scopeToWorkspace(
      ctx.client.from("plans").select("id, data, created_at, client_handle").eq("user_id", ctx.ownerId),
      wsId,
    ).order("created_at", { ascending: false }).limit(1),
  ]);

  // Competitors preview: tracked Instagram accounts whose public numbers SOCIA
  // has already read (Business Discovery, cached 6 hours), compared on the
  // two measures both sides publish: median likes + comments per post, and
  // followers. No live calls here; an account without a cached read is simply left out.
  const compP: Promise<Omit<Competitors, "you"> | null> = (async () => {
    try {
      const cwid = await competitorScopeId(ctx.client, wsId ?? undefined);
      const [tracked, own] = await Promise.all([
        listTracked<{ platform: string; handle: string }>(ctx.client, ctx.ownerId, "platform, handle", { byAdded: true, workspaceId: cwid }),
        ownAccounts(ctx.client, ctx.ownerId),
      ]);
      const theirs = tracked.filter((t) => !isOwnAccount(own, { handle: t.handle }));
      const ig = theirs.filter((t) => t.platform === "instagram").map((t) => t.handle.toLowerCase()).slice(0, 6);
      if (!ig.length) return { tracked: theirs.length, rows: [] };
      const { data } = await ctx.client.from("ig_competitor_snapshots").select("handle, display_name, profile_picture, median_engagement, followers").eq("user_id", ctx.ownerId).in("handle", ig);
      const rows = ((data ?? []) as { handle: string; display_name: string | null; profile_picture: string | null; median_engagement: number | null; followers: number | null }[])
        .filter((r) => r.median_engagement != null || r.followers != null)
        .map((r) => ({ handle: r.handle, name: r.display_name ?? `@${r.handle}`, avatar: r.profile_picture, engagement: r.median_engagement != null ? Number(r.median_engagement) : null, followers: r.followers != null ? Number(r.followers) : null }));
      return { tracked: theirs.length, rows };
    } catch {
      return null; // competitor tables absent: the card says so
    }
  })();

  // Plan posts handed to the viewer (lib/teamWorkServer); none without a team.
  const tasksP = myTasks(ctx).catch(() => ({ tasks: [], enabled: false }));

  // The shared intelligence store and the brand's goals (both empty before their migrations).
  const intelP = Promise.all([
    listInsights(ctx, { limit: 30 }).catch(() => ({ tableReady: false, insights: [] })),
    listInsights(ctx, { status: "superseded", limit: 5 }).catch(() => ({ tableReady: false, insights: [] })),
    listGoals(ctx).catch(() => ({ tableReady: false, goals: [] })),
  ]);
  const [profile, ent] = await Promise.all([getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)), getEntitlements(ctx.client, ctx.ownerId)]);
  const igConnected = profile?.account_connected ?? false;
  // The niche's hooks and topics for "What's working", from reads SOCIA already stored (no platform call).
  const brandLocation = profile?.brand_detail?.location ?? null;
  // The brand's saved intelligence profile (lib/intel/profileLoad.ts): the niche read and the ranked competitors.
  const profileP = competitorScopeId(ctx.client, wsId ?? undefined).then((cwid) => intelFor({ client: ctx.client, ownerId: ctx.ownerId, scopeId: cwid }, { need: "saved", location: brandLocation })).catch(() => null);
  const nicheP = canUseFeature(ent, "niche_intelligence")
    ? profileP.then((p) => p?.niche ?? null)
    : Promise.resolve(null);
  // Daily recommendations (Growth+): the two reads only the Today card needs
  // start now, alongside the platform reads.
  const recsOn = canUseFeature(ent, "daily_recommendations");
  const todayExtrasP = recsOn
    ? Promise.all([
        canUseFeature(ent, "comment_replies") ? loadWaitingComments(ctx.client, ctx.ownerId, wsId) : Promise.resolve(null),
        canUseFeature(ent, "build_from_clips") ? loadStudioNext(ctx.client, ctx.ownerId, wsId) : Promise.resolve(null),
      ])
    : Promise.resolve([null, null] as const);

  // Range (per-plan clamp), needed before fetching ranged platform data.
  const maxDays = maxHistoryDays(ent);
  const requestedId = RANGES.some((r) => r.id === rangeParam) ? (rangeParam as string) : "30";
  const rangeId: string = clampRangeId(requestedId, maxDays);
  const days = rangeDays(rangeId);
  const rangeLabel = RANGES.find((r) => r.id === rangeId)?.label ?? "Last 30 days";
  const now = new Date();

  // Live platform reads, reused for a few minutes per workspace and range
  // (lib/liveCache.ts). A guest's reads are kept apart from the owner's.
  const scope = [wsId, ctx.isOwner ? "owner" : `guest:${ctx.viewerId}`];
  const ytP = cachedLive(
    ctx.ownerId, ["yt", ...scope, days],
    () => getYouTubeAnalytics(ctx.client, ctx.ownerId, days, { workspaceId: wsId ?? undefined }),
    (v) => v.note == null, // a degraded read (live call failed) is not reused
  ).catch(() => null);
  const fbInsightsP = fbP.then((f) =>
    f?.status === "connected"
      ? cachedLive(ctx.ownerId, ["fb-insights", ...scope, f.page_id, days], () => getFacebookInsights(ctx.client, ctx.ownerId, days, wsId ?? undefined), (v) => v.available).catch(() => null)
      : null,
  );
  const snapP = igConnected ? getIgSnapshot(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null) : Promise.resolve(null);
  // Instagram's stored daily rows; the table may not exist yet, in which case
  // the series render their empty states.
  const dailyRowsP: Promise<DailySnapshot[]> = snapP.then(
    (sn) => (sn && sn.followers_count != null
      ? readDailySnapshots<DailySnapshot>(ctx.client, ctx.ownerId, sn.ig_user_id ?? null, "day, followers, reach, views, followers_gained, source").catch(() => [] as DailySnapshot[])
      : []),
    () => [],
  );

  // Every platform, in parallel. null/absent when not connected.
  const [snap, fb, ytC, ttRow, fbInsightsC, dailyRows] = await Promise.all([snapP, fbP, ytP, ttP, fbInsightsP, dailyRowsP]);
  const yt = ytC?.value ?? null;
  const live = Boolean(snap && snap.followers_count != null);
  // How old the reused live reads on this page are (null when none were used).
  const updatedAt = oldestFetch(ytC, fbInsightsC);
  const fbConnected = fb?.status === "connected";
  const ttConnected = Boolean(ttRow);
  const since = now.getTime() - days * DAY_MS;

  // Per-platform summaries. Each uses the platform's OWN native metrics; nothing is faked.
  const fbSummary = facebookSummary(fb, fbConnected && fb ? buildFacebookAnalytics({ snap: fb, snapshots: [], days, rangeLabel, now, insights: fbInsightsC?.value ?? null }) : null);
  const ytSummary = youtubeSummary(yt);
  const ttSummary = tiktokSummary(ttConnected ? ttRow : null, ttConnected && ttRow ? buildTikTokAnalytics({ row: ttRow, days, rangeLabel, now }) : null);

  // Repurposing (Growth+): the best recent posts not yet on the other platforms,
  // and, when the brand turned smart reposting on, its evergreen picks (lib/smartRepost.ts).
  const repurposeP: Promise<{ repurpose: Candidate[]; reposts: RepostPick[] }> = canUseFeature(ent, "repurposing")
    ? readRepostSettings(ctx.client, ctx.ownerId, wsId).then(({ settings }) => loadRepurposeAndReposts(ctx.client, ctx.ownerId, wsId, {
        igMedia: live ? snap!.media ?? [] : null,
        fbPosts: fbConnected ? fb!.posts : null,
        ttVideos: ttConnected ? trustedTtVideos(ttRow as TtConnRow).videos : null,
        now: now.getTime(),
        repost: settings,
      })).catch(() => ({ repurpose: [], reposts: [] }))
    : Promise.resolve({ repurpose: [], reposts: [] });

  const [schedRes, plansRes] = await schedPlansP;
  const scheduled = (schedRes.data ?? []) as ScheduledPost[];
  const labels = await captionlessLabels(ctx.client, ctx.ownerId, scheduled);
  const upcoming = buildUpcoming(scheduled, 4, labels);
  // The 7-day strip: calendar posts around this week (the viewer's own week
  // is cut in the browser, in their time zone), with their titles.
  const calendar: CalendarItem[] = scheduled
    .filter((p) => Math.abs(new Date(p.scheduled_at).getTime() - now.getTime()) <= 9 * DAY_MS)
    .map((p) => ({ id: p.id, at: p.scheduled_at, status: p.status, mediaType: p.media_type, title: displayTitle(p.caption) === "(no caption)" ? labels?.get(p.id) ?? "Untitled post" : displayTitle(p.caption), mediaUrl: p.media_url, planId: p.plan_id, mediaId: p.published_media_id }));
  const planRow = plansRes.data?.[0] as { id: string; data: Deliverable; created_at: string } | undefined;
  const latestPlan = planRow ? { id: planRow.id, data: planRow.data, created_at: planRow.created_at } : null;

  // The Today card: the facts for Growth and up, an upgrade line below that.
  const failedIds = scheduled.filter((p) => p.status === "failed").map((p) => p.id);
  const [[waiting, studioNext], { repurpose, reposts }, mine, outcomes] = await Promise.all([todayExtrasP, repurposeP, tasksP, recsOn ? destinationOutcomes(ctx.client, ctx.ownerId, failedIds) : Promise.resolve(undefined)]);
  const lockedPlan = minPlanWithFeature("daily_recommendations");
  const today: TodayCardProps = recsOn
    ? {
        facts: todayFacts({
          plan: latestPlan, scheduled,
          igMedia: live ? snap!.media ?? [] : null,
          fbPosts: fbConnected ? fb!.posts : null,
          ttVideos: ttConnected ? trustedTtVideos(ttRow as TtConnRow).videos : null,
          comments: waiting, studio: studioNext, now: now.getTime(), outcomes,
        }),
      }
    : { locked: { planName: PLANS[lockedPlan].name, href: pricingHref(lockedPlan) } };

  // ---- Instagram-specific parts, only when Instagram data is live ----
  const media = live ? snap!.media ?? [] : [];
  let kpis: DashboardData["kpis"] = null;
  let series: DashboardData["series"] = null;
  let top: DashboardData["top"] = [];
  let posts: DashboardData["posts"] = [];
  let insights: DashboardData["insights"] = [];
  let baseline: number | null = null;
  let usualViews: UsualTile | null = null;
  let igSummary = instagramSummary(null);
  if (live) {
    baseline = median(media.map(interactionsTotal));
    posts = postCards(media, baseline);
    // Trial Reels SOCIA published are labelled from its own record.
    const trials = await trialReelsByMedia(ctx.client, ctx.ownerId, posts.map((p) => p.id));
    for (const p of posts) p.trial = trials.get(p.id) ?? null;
    top = rankPosts(posts, "views", 8);
    usualViews = usualViewsTile(posts, snap!.media_read_at ?? null);
    const kpisAll = buildKpis({ media, daily: dailyRows, followers: snap!.followers_count ?? null, days });
    kpis = (["views", "reach", "engagement_rate", "followers", "posts"] as const).map((id) => kpisAll.find((k) => k.id === id)!);
    // Posts count on the day they went out where the brand is: its own time zone, else the owner's.
    const tz = profile?.brand_detail?.timezone ?? (ctx.workspace ? (await getProfile(ctx.client, ctx.ownerId, null).catch(() => null))?.brand_detail?.timezone : null) ?? null;
    series = {
      views: buildSeries("views", media, dailyRows, days, new Date(), tz),
      engagement: buildSeries("engagement", media, dailyRows, days, new Date(), tz),
      followers: buildSeries("followers", media, dailyRows, days, new Date(), tz),
    };
    const brand = profile?.brand_detail ?? null;
    insights = buildInsights({ media, baseline, location: brand?.location ?? null, handle: snap!.username ?? null });
    igSummary = instagramSummary({
      username: snap!.username ?? null, followers: snap!.followers_count ?? null, views: series.views, engagement: series.engagement,
      postsInRange: media.filter((m) => m.timestamp && new Date(m.timestamp).getTime() >= since).length,
    });
  }

  const brand = profile?.brand_detail ?? null;
  const focus = buildFocus(latestPlan);
  // What became of the latest plan: posted, measured against the median, skipped.
  // Its videos still on the way (not turned down, not yet posted) are the Dashboard's "Your plan" rows.
  let planRows: PlanRow[] = [];
  if (latestPlan) {
    let states: (string | null)[] = [];
    try {
      const outcome = await loadPlanOutcome(ctx.client, ctx.ownerId, wsId, latestPlan, now);
      if (focus) focus.outcomeLine = outcome.summary.line;
      states = outcome.items.map((it) => it?.state ?? null);
    } catch {
      if (focus) focus.outcomeLine = null;
    }
    if (now.getTime() - Date.parse(latestPlan.created_at) < 14 * DAY_MS && Array.isArray(latestPlan.data?.weeklyPlan)) {
      planRows = latestPlan.data.weeklyPlan
        .map((it, index) => ({ index, title: it.title ?? it.hook ?? it.concept, day: it.day.replace(/\s*\(.*\)$/, ""), stage: planStage(it, states[index]), status: planStatus(it, states[index]), animated: Boolean(it.animated), off: it.decision?.status === "rejected" || states[index] === "published" || Boolean(it.posted) }))
        .filter((r) => !r.off)
        .map(({ off: _off, ...r }) => r)
        .slice(0, 6);
    }
  }

  const follRows = dailyRows.filter((d) => d.followers != null && d.day >= new Date(Date.now() - 30 * DAY_MS).toISOString().slice(0, 10));
  const followerDelta30 = follRows.length >= 2 ? follRows[follRows.length - 1].followers! - follRows[0].followers! : null;
  const { goals, trackers } = buildGoals({
    goalsText: profile?.goals ?? null, plan: latestPlan, scheduled, media,
    frequency: brand?.strategist?.frequency ?? null, followerDelta30,
  });

  // Your side of the competitor comparison, on the same definition: median
  // likes + comments over your last 12 posts.
  const recent12 = [...media].filter((m) => m.timestamp).sort((a, b) => Date.parse(b.timestamp!) - Date.parse(a.timestamp!)).slice(0, 12);
  const yourLC = recent12.length >= 3 ? median(recent12.map((m) => (m.like_count ?? 0) + (m.comments_count ?? 0))) : null;
  const comp = await compP;
  // The latest plan's week, for the strip, only while that plan is this week's.
  const planIsThisWeek = Boolean(latestPlan && now.getTime() - Date.parse(latestPlan.created_at) < 7 * DAY_MS);
  const planWeek: PlanDayItem[] | null = planIsThisWeek && Array.isArray(latestPlan?.data?.weeklyPlan)
    ? latestPlan!.data.weeklyPlan.map((w) => ({ day: w.day, format: w.format, title: w.title ?? w.concept }))
    : null;
  // The most recent post on any connected platform SOCIA reads, for the priority line.
  const lastIg = media.reduce<string | null>((acc, m) => (m.timestamp && (!acc || m.timestamp > acc) ? m.timestamp : acc), null);
  // The person's first name, only if their sign-in account carries one.
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName = [meta.first_name, meta.full_name, meta.name].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  const firstName = rawName ? rawName.trim().split(/\s+/)[0].slice(0, 40) : null;

  // ---- intelligence sections: briefing, what works, next actions, goals, learning ----
  const [activeIntel, endedIntel, goalsRes] = await intelP;
  const sample = buildAccountSample({
    now,
    ig: live ? { username: snap!.username, name: snap!.name, biography: snap!.biography, followers: snap!.followers_count, media } : null,
    fb: fbConnected && fb ? { name: fb.page_name, followers: fb.followers_count, posts: fb.posts ?? [] } : null,
    yt: yt ? { title: yt.channel.title, handle: yt.channel.handle, subscribers: yt.channel.subscribers, videos: yt.topVideos ?? [] } : null,
    tt: ttConnected && ttRow ? { username: (ttRow.username as string | null) ?? null, followers: (ttRow.follower_count as number | null) ?? null, videos: trustedTtVideos(ttRow as TtConnRow).videos } : null,
  });
  const works = whatWorks(sample);
  const niche = await nicheP;
  const loc = locationTokens(brandLocation);
  const angles = worksByAngle(sample, { loc, niche: niche?.signals });
  const summaries = [igSummary, fbSummary, ytSummary, ttSummary];
  const connectedPlatforms = summaries.filter((x) => x.connected).map((x) => x.platform as GoalPlatform);
  const extras = {
    days,
    igEngagementRate: live ? engagementRateOf(media.filter((m) => m.timestamp && new Date(m.timestamp).getTime() >= since), snap!.followers_count ?? null).value : null,
    igPostsPerWeek: live ? goalPostsPerWeek(media.map((m) => m.timestamp), 30, now.getTime()) : null,
    ttPostsPerWeek: ttConnected && Array.isArray(ttRow?.videos) ? goalPostsPerWeek((ttRow!.videos as TtVideo[]).map((v) => v.createdAt), 30, now.getTime()) : null,
  };
  const goalRows = goalsRes.goals.map((g) => {
    const m = goalMetric(g.metric);
    const cur = currentFor(g, summaries, extras);
    const value = m?.measuredOn.length ? cur.value : g.current_value ?? null;
    const prog = goalProgress(g, value, now);
    return {
      id: g.id ?? g.metric,
      primary: g.kind === "primary",
      label: `${m?.label ?? g.metric}${g.platforms.length ? ` on ${g.platforms.map((x) => GOAL_PLATFORM_NAME[x]).join(" and ")}` : ""}`,
      current: value != null ? formatGoalValue(g.metric, value) : null,
      target: formatGoalValue(g.metric, g.target),
      start: g.baseline != null ? formatGoalValue(g.metric, g.baseline) : null,
      share: prog.share,
      remaining: prog.remaining != null && !prog.reached ? formatGoalValue(g.metric, prog.remaining) : null,
      due: g.due_date ? new Date(`${g.due_date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null,
      daysLeft: prog.daysLeft,
      reached: prog.reached,
      note: m?.measuredOn.length ? (cur.why ?? prog.missing) : prog.missing,
    };
  });
  const primaryGoal = goalRows.find((g) => g.primary) ?? null;
  const growth = profile?.brand_detail?.growth ?? null;
  const briefing = growthBriefing({
    brandName: profile?.brand_name ?? (live ? snap!.username : null) ?? null,
    niche: profile?.niche ?? null,
    growth,
    sample,
    works,
    insights: activeIntel.insights,
    goalLine: goalLine(growth, primaryGoal ? { label: primaryGoal.label, current: primaryGoal.current, remaining: primaryGoal.remaining, due: primaryGoal.due } : null),
  });
  const goalPlatformMissing = goalsRes.goals.flatMap((g) => g.platforms).find((x) => !connectedPlatforms.includes(x)) ?? null;
  const actions = nextActions({
    insights: activeIntel.insights,
    connectedCount: connectedPlatforms.length,
    goalPlatformMissing,
    planThisWeek: Boolean(latestPlan && now.getTime() - Date.parse(latestPlan.created_at) < 7 * DAY_MS),
    // The same rule and the same Calendar read as Home's "next post" line (lib/homeWeek.ts), never the few rows Next up keeps.
    // When that read failed nothing is known, so "Schedule your next post" is not offered (1 stands for "unknown").
    scheduledSoon: await nearP.then((rows) => (rows ? goingOutSoon(rows.map((r) => ({ at: r.scheduled_at, status: r.status, mediaId: r.published_media_id })), now).length : 1)),
    trackedCompetitors: comp?.tracked ?? 0,
  });
  const learning = recentLearning({ planOutcome: focus?.outcomeLine ?? null, planAt: latestPlan?.created_at ?? null, active: activeIntel.insights, ended: endedIntel.insights, now });

  // What SOCIA has learned (Home): the strongest active findings, each with the latest plan's posts that cite it
  // (lib/intel/findingUse.ts; plans made before 2026-12-21 cite none, so no "Now used for" line).
  // A plan made more than two weeks ago is no longer what SOCIA is using, so it shows no "Now used for" line.
  const planIsCurrent = Boolean(latestPlan?.created_at && now.getTime() - Date.parse(latestPlan.created_at) <= 14 * 86400000);
  const learned = activeIntel.insights.slice(0, 6).map((i) => ({
    id: i.id,
    title: i.title,
    observation: i.observation,
    at: i.createdAt,
    metrics: i.metrics.filter((m) => m.value != null).slice(0, 3),
    action: i.recommendation?.action ?? null,
    usedFor: postsUsingFinding(planIsCurrent ? latestPlan?.data : null, i).slice(0, 2).map((p) => ({ title: p.title, day: p.day.replace(/\s*\(.*\)$/, "") })),
  }));

  const todayPlan = await todayP;
  const timed = media.filter((m) => m.timestamp).map((m) => ({ id: m.id ?? m.timestamp!, t: m.timestamp!, e: interactionsTotal(m), format: formatOf(m), cover: coverOf(m.thumbnail_url ?? m.media_url, m.media_type === "VIDEO" && !m.thumbnail_url) }));
  // This week's Calendar and Instagram posts beside the plan's, each once, and what goes out next (lib/homeWeek.ts),
  // from every Calendar post read above rather than the few the Next up list keeps.
  const near = await nearP;
  // Names for captionless posts the 200-row read above didn't reach.
  const nearLabels = near ? await captionlessLabels(ctx.client, ctx.ownerId, near.filter((r) => !scheduled.some((p) => p.id === r.id))).catch(() => new Map<string, string>()) : null;
  const titleOf = (r: NearRow) => (displayTitle(r.caption ?? "") === "(no caption)" ? labels?.get(r.id) ?? nearLabels?.get(r.id) ?? "Untitled post" : displayTitle(r.caption ?? ""));
  const week = near ? homeWeek({
    weekStart: todayPlan?.weekStart ?? null,
    timeZone: todayPlan?.timeZone ?? "UTC",
    now,
    chips: todayPlan?.week ?? [],
    calendar: near.map((p) => ({ id: p.id, at: p.scheduled_at, status: p.status, title: titleOf(p), mediaId: p.published_media_id })),
    timed,
  }) : null;
  const d: DashboardData = {
    rangeLabel, maxDays, updatedAt,
    live,
    handle: live ? snap!.username ?? null : null,
    justConnected,
    connectHref: igConfigured() ? "/api/auth/instagram/start" : "/settings#accounts",
    kpis, series,
    summaries: [igSummary, fbSummary, ytSummary, ttSummary],
    insights, top, posts, baseline, usualViews,
    // When Instagram last answered the posts read: the views above are as of then (null when unknown).
    mediaReadAt: live ? snap!.media_read_at ?? null : null,
    focus, upcoming, goals, trackers,
    timed,
    homeWeek: week,
    today,
    repurpose,
    reposts,
    firstName,
    lastPost: lastIg ? { platform: "Instagram", at: lastIg } : null,
    competitors: comp ? { ...comp, you: { engagement: yourLC, followers: live ? snap!.followers_count ?? null : null } } : null,
    calendar,
    planWeek,
    tasks: mine.tasks,
    tasksStaged: "stages" in mine ? Boolean(mine.stages) : false,
    todayPlan,
    // What a Member may film on today's posts (lib/planPermissions.ts FootageAccess), so Home offers only what a save
    // keeps; null for the owner and admins.
    todayAccess: todayPlan ? await footageAccessFor(ctx, todayPlan.todayItems.map((i) => i.planId)).catch(() => ({})) : null,
    canApprove: can(ctx, "publish"),
    learned,
    plan: latestPlan && planRows.length ? { id: latestPlan.id, items: latestPlan.data.weeklyPlan, rows: planRows } : null,
    // Growth opportunities: the saved profile against the account's own posts, in code (no platform call, no model).
    opportunities: opportunitiesFrom(await profileP, media, profile?.brand_detail ?? null),
    intel: {
      briefing,
      works,
      worksGap: works.length ? undefined : worksGap(sample),
      angles,
      anglesGap: angles.length ? undefined : anglesGap(sample, loc),
      nicheToTry: nicheToTry(sample, niche?.signals, { loc }),
      nicheRead: niche ? { reels: niche.signals.reelsRead, accounts: niche.signals.accounts } : null,
      nicheOn: canUseFeature(ent, "niche_intelligence"),
      themes: growth?.understanding?.themes ?? [],
      postsRead: sample.posts.length,
      actions,
      goals: goalRows,
      goalsReady: goalsRes.tableReady,
      learning,
      storeReady: activeIntel.tableReady,
    },
  };

  return d;
}
