// Everything SOCIA Manager's briefing shows, read in one go with the readers Home, Analytics and the Planner already
// use: no model call and nothing stored. A reader that fails leaves its part out; it never becomes a zero. Server only.
import { nicheScopeId, type Ctx } from "../context";
import { libraryReadOn } from "../library/flags";
import { playbookText } from "../nicheScan/run";
import { canUseFeature, checkFeature, type Entitlements } from "../entitlements";
import { readNow } from "../briefingLoad";
import { currentFor } from "../briefing";
import { scopeToWorkspace, competitorScopeId } from "../workspaces";
import { createServiceClient } from "../supabase/service";
import { approvalItems, approvalRole } from "../approvals";
import { listGoals } from "../growthStore";
import { GOAL_PLATFORM_NAME, formatGoalValue, goalMetric, goalProgress, type Goal, type GoalPlatform } from "../growth";
import { buildAccountSample, type AccountSample } from "../intel/accountSample";
import { listInsights } from "../intel/insightStore";
import { nextActions, recentLearning, whatWorks, worksGap } from "../intel/overview";
import { loadPlanOutcome } from "../planOutcomesLoad";
import { listTracked } from "../trackedCompetitors";
import { destinationOutcomes, loadStudioNext, loadWaitingComments, todayFacts } from "../dailyRecsLoad";
import { dailyRecommendations, planWeekStart } from "../dailyRecs";
import { captionlessLabels } from "../publishing/postLabelLoad";
import { displayTitle } from "../overview";
import { trustedTtVideos } from "../metrics/tiktok";
import { weekMade } from "../planWeek";
import { isTimeZone } from "../weeklyPlanJob";
import type { ScheduledPost } from "../scheduling";
import type { Deliverable } from "../schema";
import type { TtVideo } from "../tiktokAuth";
import { loadGrowth } from "../growthEngine/load";
import { mayEdit, readState } from "./store";
import { countsFrom, focusFrom, knowsFrom, performanceFrom, postsFrom, progressFrom, recommendationsFrom, sinceFrom, strategyFrom, weekFrom, type ManagerData, type PostView, type ProgressView } from "./overview";
import { threadTitle } from "./thread";

/** Each post's picture and link, keyed "platform:id" as the account sample names them. */
function pictures(src: Read["src"]): Map<string, { thumb: string | null; url: string | null }> {
  const out = new Map<string, { thumb: string | null; url: string | null }>();
  (src.ig?.media ?? []).forEach((m, i) => out.set(`instagram:${m.id ?? `ig${i}`}`, { thumb: m.thumbnail_url ?? (m.media_type === "VIDEO" ? null : m.media_url ?? null), url: m.permalink ?? null }));
  (src.yt?.topVideos ?? []).forEach((v) => out.set(`youtube:${v.videoId}`, { thumb: v.thumb ?? null, url: `https://www.youtube.com/watch?v=${v.videoId}` }));
  videosOf(src).forEach((v) => out.set(`tiktok:${v.id}`, { thumb: v.cover ?? null, url: v.url ?? null }));
  (src.fb?.snap.posts ?? []).forEach((p, i) => out.set(`facebook:${p.id ?? `fb${i}`}`, { thumb: p.full_picture ?? null, url: p.permalink_url ?? null }));
  return out;
}

const DAY = 86_400_000;
type PlanRow = { id: string; data: Deliverable; created_at: string };

type Read = Awaited<ReturnType<typeof readNow>>;

const videosOf = (src: Read["src"]): TtVideo[] => (src.tt ? trustedTtVideos(src.tt as Parameters<typeof trustedTtVideos>[0]).videos : []);

export function sampleOf(src: Read["src"]): AccountSample {
  const { ig, fb, yt, tt } = src;
  return buildAccountSample({
    now: src.now,
    ig: ig ? { username: ig.snap.username, name: ig.snap.name, biography: ig.snap.biography, followers: ig.snap.followers_count, media: ig.media } : null,
    fb: fb ? { name: fb.snap.page_name, followers: fb.snap.followers_count, posts: fb.snap.posts ?? [] } : null,
    yt: yt ? { title: yt.channel.title, handle: yt.channel.handle, subscribers: yt.channel.subscribers, videos: yt.topVideos ?? [] } : null,
    tt: tt ? { username: (tt.username as string | null) ?? null, followers: (tt.follower_count as number | null) ?? null, videos: videosOf(src) } : null,
  });
}

/** The main goal and where it stands, worded as Home words it. */
function goalView(goals: Goal[], read: Read): ProgressView["goal"] {
  const g = goals.find((x) => x.kind === "primary") ?? goals[0];
  if (!g) return null;
  const m = goalMetric(g.metric), cur = currentFor(g, read.rows, read.x);
  const value = m?.measuredOn.length ? cur.value : g.current_value ?? null;
  const p = goalProgress(g, value, read.src.now);
  return {
    label: `${m?.label ?? g.metric}${g.platforms.length ? ` on ${g.platforms.map((x) => GOAL_PLATFORM_NAME[x]).join(" and ")}` : ""}`,
    current: value != null ? formatGoalValue(g.metric, value) : null, target: formatGoalValue(g.metric, g.target), share: p.share,
    remaining: p.remaining != null && !p.reached ? formatGoalValue(g.metric, p.remaining) : null,
    due: g.due_date ? new Date(`${g.due_date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null,
    note: m?.measuredOn.length ? cur.why ?? p.missing : p.missing,
  };
}

export async function loadManager(ctx: Ctx, ent: Entitlements, opts: { firstName?: string | null; tz?: string | null } = {}): Promise<ManagerData> {
  const wsId = ctx.workspace?.id ?? null, client = ctx.client, owner = ctx.ownerId;
  const role = approvalRole(ctx, checkFeature(ent, "approval_workflow").ok);
  const svc = role ? createServiceClient() : null;
  const recsOn = canUseFeature(ent, "daily_recommendations");
  const [state, read, goals, active, ended, sched, plans, waitingTeam, tracked, comments, studio, drafts, lastSeen] = await Promise.all([
    readState(ctx),
    readNow(ctx, ent),
    listGoals(ctx).then((r) => r.goals, () => [] as Goal[]),
    listInsights(ctx, { limit: 30 }).then((r) => r.insights, () => []),
    listInsights(ctx, { status: "superseded", limit: 5 }).then((r) => r.insights, () => []),
    scopeToWorkspace(client.from("scheduled_posts").select("*").eq("user_id", owner).neq("status", "cancelled").gte("scheduled_at", new Date(Date.now() - 30 * DAY).toISOString()), wsId)
      .order("scheduled_at", { ascending: true }).limit(200).then((r: { data: unknown }) => (r.data ?? []) as ScheduledPost[]),
    scopeToWorkspace(client.from("plans").select("id, data, created_at").eq("user_id", owner), wsId)
      .order("created_at", { ascending: false }).limit(1).then((r: { data: unknown }) => (r.data ?? []) as PlanRow[]),
    role && svc ? approvalItems(svc, owner, wsId, role === "approve" ? { role: "approve" } : { role: "submit", viewerId: ctx.viewerId }).then((l) => l.filter((x) => x.status === "pending").length, () => 0) : Promise.resolve(0),
    competitorScopeId(client, wsId ?? undefined).then((id) => listTracked(client, owner, "handle", { workspaceId: id })).then((l) => l.length, () => 1),
    recsOn && canUseFeature(ent, "comment_replies") ? loadWaitingComments(client, owner, wsId) : Promise.resolve(null),
    recsOn && canUseFeature(ent, "build_from_clips") ? loadStudioNext(client, owner, wsId) : Promise.resolve(null),
    scopeToWorkspace(client.from("scheduled_posts").select("id", { count: "exact", head: true }).eq("user_id", owner).eq("status", "draft"), wsId)
      .then((r: { count: number | null; error: unknown }) => (r.error ? null : r.count ?? 0), () => null),
    // When this person last talked to their manager (their own conversation row).
    client.from("conversations").select("updated_at").eq("user_id", ctx.viewerId).eq("title", threadTitle(wsId)).order("updated_at", { ascending: false }).limit(1)
      .then((r: { data: { updated_at: string }[] | null }) => r.data?.[0]?.updated_at ?? null, () => null),
  ]);
  const now = read.src.now;
  const wanted = opts.tz ?? state.detail.timezone ?? read.src.profile?.brand_detail?.timezone ?? null;
  const tz = wanted && isTimeZone(wanted) ? wanted : "UTC";
  const plan = plans[0] ?? null;
  const [outcome, labels, destinations, growth, nicheResearch] = await Promise.all([
    plan?.data?.weeklyPlan?.length ? loadPlanOutcome(client, owner, wsId, plan as Parameters<typeof loadPlanOutcome>[3], now).catch(() => null) : Promise.resolve(null),
    captionlessLabels(client, owner, sched).catch(() => new Map<string, string>()),
    recsOn ? destinationOutcomes(client, owner, sched.filter((p) => p.status === "failed").map((p) => p.id)) : Promise.resolve(undefined),
    loadGrowth(ctx, ent, read.src, { goal: state.detail.growth?.main_goal ?? null, strategy: state.detail.strategy?.v === 1 ? state.detail.strategy : null })
      .catch((e) => { console.error("[manager] growth", (e as Error)?.message ?? e); return null; }),
    // With LIBRARY_READ on, the Manager reads the same niche research the Planner and the editor do: this brand's own
    // playbook, never another brand's (no fallback to the owner's default brand). Off: nothing is read.
    libraryReadOn() ? playbookText(createServiceClient() ?? client, nicheScopeId(ctx)).catch(() => "") : Promise.resolve(""),
  ]);
  const upcoming = sched.filter((p) => Date.parse(p.scheduled_at) > now.getTime() && ["scheduled", "publishing"].includes(p.status)).slice(0, 4)
    .map((p) => ({ id: p.id, at: p.scheduled_at, status: p.status, title: displayTitle(p.caption) === "(no caption)" ? labels.get(p.id) ?? "Untitled post" : displayTitle(p.caption) }));

  const sample = sampleOf(read.src), works = whatWorks(sample);
  // Instagram's ages are measured when its numbers were read, never from today (lib/reelPace.ts).
  const posts = postsFrom(sample, pictures(read.src)), performance = performanceFrom(posts, now, read.src.ig ? { instagram: read.src.ig.snap.media_read_at ?? null } : undefined);
  const connected = read.rows.filter((r) => r.connected).map((r) => r.platform as GoalPlatform);
  const week = weekFrom({ plan, outcome, upcoming, teamWaiting: waitingTeam, now, tz });
  const strategy = strategyFrom(state, works, connected.length ? worksGap(sample) : null);
  const progress = progressFrom({ rows: read.rows, range: read.src.rangeLabel, outcome, goal: goalView(goals, read), learning: recentLearning({ planOutcome: null, planAt: null, active, ended, now }) });
  const today = recsOn
    ? dailyRecommendations(todayFacts({ plan, scheduled: sched, igMedia: read.src.ig?.media ?? null, fbPosts: read.src.fb?.snap.posts ?? null, ttVideos: read.src.tt ? videosOf(read.src) : null, comments, studio, now: now.getTime(), outcomes: destinations }), now, tz).recs
    : [];
  const actions = nextActions({
    insights: active, connectedCount: connected.length,
    goalPlatformMissing: goals.flatMap((g) => g.platforms).find((p) => !connected.includes(p)) ?? null,
    planThisWeek: Boolean(plan && planWeekStart(weekMade(plan), tz) + 7 > Math.floor(now.getTime() / DAY)),
    scheduledSoon: upcoming.filter((u) => Date.parse(u.at) - now.getTime() < 3 * DAY).length,
    trackedCompetitors: tracked,
  });
  return {
    brand: state.brand_name ?? ctx.workspace?.name ?? null, firstName: opts.firstName ?? null, canEdit: mayEdit(ctx),
    connected: connected.map((p) => GOAL_PLATFORM_NAME[p]),
    today: new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now),
    focus: focusFrom(week, strategy, connected.length),
    strategy, week,
    progress,
    recommendations: recommendationsFrom(today, actions, week),
    knows: knowsFrom(state),
    posts: posts.slice(0, 12), performance,
    counts: countsFrom({ drafts, approvals: Boolean(role), scheduled: sched.filter((p) => Date.parse(p.scheduled_at) > now.getTime() && p.status === "scheduled").length, week, progress }),
    since: sinceFrom(lastSeen, posts, performance, now),
    growth,
    ...(nicheResearch ? { nicheResearch } : {}),
  };
}

/** One of the brand's own recent posts, as SOCIA read it from the platform; null when it isn't among them. */
export async function findPost(ctx: Ctx, ent: Entitlements, platform: string, id: string): Promise<PostView | null> {
  const read = await readNow(ctx, ent);
  return postsFrom(sampleOf(read.src), pictures(read.src)).find((p) => p.platform === platform && p.id === id) ?? null;
}

/** The {platform, id} a request names, or null. */
export function postKey(v: unknown): { platform: string; id: string } | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return typeof o.platform === "string" && typeof o.id === "string" && /^(instagram|facebook|youtube|tiktok)$/.test(o.platform) && o.id.length > 0 && o.id.length <= 80 ? { platform: o.platform, id: o.id } : null;
}
