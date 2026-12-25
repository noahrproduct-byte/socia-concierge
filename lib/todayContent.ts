// Today and the coming days for the brand in ctx: every planned post dated in the owner's time zone, with its status
// and next action (lib/contentStatus.ts) read from the plan, the Calendar and the editor. One rule picks which plan a
// day belongs to: the newest plan made for that day's week (lib/dailyRecs.ts planWeekStart, lib/planWeek.ts weekMade).
// Reads only; every read that fails leaves its facts out rather than failing the page. Server only.
// docs/plans/today-content-2026-12-20.md, phase 1.
import type { Ctx } from "./context";
import { can } from "./context";
import { scopeToWorkspace } from "./workspaces";
import { planWeekStart } from "./dailyRecs";
import { weekMade } from "./planWeek";
import { localDay, safeZone } from "./postingStreak";
import { publishDate } from "./filmingPlan";
import { calendarEntry } from "./planCalendar";
import { stateOf, type DestinationLite } from "./planOutcomes";
import type { ScheduledPost } from "./scheduling";
import type { Deliverable, PlanBeat } from "./schema";
import { contentStatus, kindOf, nextAction, STATUS_LABEL, type ContentKind, type ContentStatus, type StatusFacts, type StatusPost } from "./contentStatus";

const DAY = 86_400_000;
/** Today plus the next six days. */
export const DAYS_AHEAD = 7;
/** Plans read: enough to cover this week and next, even after a few remakes. */
const PLANS_READ = 12;

type PlanItem = Deliverable["weeklyPlan"][number];
type PlanRow = { id: string; created_at: string; data: { weeklyPlan?: PlanItem[]; weekOf?: string } | null };

export type ContentItem = {
  planId: string;
  /** The post's position in its plan (the Planner's and editor's `i`) and its stable id. */
  index: number;
  id: string | null;
  /** YYYY-MM-DD in the owner's zone. */
  date: string;
  day: string;
  title: string;
  hook: string;
  platform: string | null;
  format: string;
  /** Length in seconds, from the shot list; null when there is none. */
  seconds: number | null;
  kind: ContentKind;
  status: ContentStatus;
  label: string;
  next: string;
  shots: { ready: number; total: number } | null;
  /** The Calendar post this status was read from (draft, scheduled or published), when there is one. */
  postId: string | null;
  /** Every Calendar post that is this plan post: its own entry and the post the editor saved its video as
   *  (lib/homeWeek.ts keeps them off the week as separate posts). */
  postIds?: string[];
  /** The person's "Already posted" mark (lib/planPosted.ts), when there is one: the platform's post id when it was
   *  picked from the account's posts, and when it went out, when known (never when it was marked). */
  posted?: { mediaId: string | null; at: string | null; platform: string | null } | null;
  scheduledAt: string | null;
  /** Today's posts only: what the Today card shows and films (its shots, footage, and the post's own observed evidence). */
  detail?: {
    beats: PlanBeat[];
    footage: string | null;
    built: { project: string; clips: string[] } | null;
    /** the studio project holding its video, Build My Video's or Autopilot's */
    project: string | null;
    direction: string | null;
    editing: string | null;
    /** what the person typed for this post, sent as their words */
    words: string | null;
    /** numbers SOCIA read for this post's idea (EvidenceSplit.observed); empty when it has none */
    observed: string[];
    /** what SOCIA reads into those numbers (EvidenceSplit.reading); null when the plan has none */
    reading: string | null;
  };
};

export type TodayContent = {
  timeZone: string;
  today: string;
  /** Posts dated today, in plan order. */
  todayItems: ContentItem[];
  /** Posts dated tomorrow through six days ahead, soonest first. */
  upcoming: ContentItem[];
  /** This week, Monday to Sunday in the owner's zone (days already gone included), in date order. */
  week: ContentItem[];
  /** The Monday that week starts on (YYYY-MM-DD). */
  weekStart: string;
  /** A plan exists that covers today or a day ahead. */
  hasPlan: boolean;
  /** The plans today's posts come from, whole, so the Today card saves footage the way the Planner does. */
  plans: { id: string; weeklyPlan: PlanItem[] }[];
};

type CalRow = Pick<ScheduledPost, "id" | "plan_id" | "plan_day" | "status" | "created_at" | "scheduled_at" | "media_path" | "media_url" | "published_media_id"> & {
  plan_item_id?: string | null;
  review_status?: "waiting" | "approved" | "rejected" | null;
  ready_at?: string | null;
};
type BuildRow = { project_id: string; post_id: string | null; updated_at: string };

/** The Monday of the week holding a YYYY-MM-DD day. Pure. */
export const mondayOf = (iso: string) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const lengthOf = (beats?: PlanBeat[]) => {
  const end = beats?.length ? beats[beats.length - 1].to : null;
  return typeof end === "number" && end > 0 ? end : null;
};

/**
 * Which plan each date belongs to: the newest plan whose week holds it. Pure.
 * `plans` newest first; returns, per YYYY-MM-DD in [from, from + days), the plan and the items dated that day.
 */
export function datedItems(plans: PlanRow[], tz: string, from: string, days: number): { date: string; plan: PlanRow; index: number; item: PlanItem }[] {
  const weekOwner = new Map<string, PlanRow>();
  for (const p of plans) {
    const monday = new Date(planWeekStart(weekMade(p), tz) * DAY).toISOString().slice(0, 10);
    if (!weekOwner.has(monday)) weekOwner.set(monday, p);
  }
  const end = addDays(from, days);
  const out: { date: string; plan: PlanRow; index: number; item: PlanItem }[] = [];
  for (const [monday, plan] of weekOwner) {
    (plan.data?.weeklyPlan ?? []).forEach((item, index) => {
      const date = publishDate(item.day, monday);
      if (date && date >= from && date < end) out.push({ date, plan, index, item });
    });
  }
  return out.sort((a, b) => (a.date === b.date ? a.index - b.index : a.date < b.date ? -1 : 1));
}

function toPost(r: CalRow, dests: DestinationLite[], approval: StatusPost["approval"]): StatusPost {
  return {
    state: stateOf(r as ScheduledPost, dests.filter((d) => d.postId === r.id)),
    hasMedia: Boolean(r.media_path || r.media_url),
    scheduledAt: r.scheduled_at ?? null,
    review: r.review_status ?? null,
    approval,
    readyAt: r.ready_at ?? null,
    mediaId: r.published_media_id ?? null,
  };
}

/** A plan post's own Calendar entry: the one made for its id (your-Claude videos), else its plan day's. Pure. */
export function entryFor(planId: string, item: { id?: string; day: string }, rows: CalRow[]): CalRow | null {
  const live = rows.filter((r) => r.status !== "cancelled" && r.plan_id === planId);
  if (item.id) {
    const byId = live.filter((r) => r.plan_item_id === item.id).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
    if (byId) return byId;
  }
  // A row made for another post of the plan (by id) never stands in for this one.
  return calendarEntry(planId, item, live.filter((r) => !r.plan_item_id || r.plan_item_id === item.id));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function safe<T>(q: PromiseLike<{ data: T | null; error: any }>, fallback: T): Promise<T> {
  try {
    const { data, error } = await q;
    return error || data == null ? fallback : data;
  } catch {
    return fallback;
  }
}

const POST_COLS = "id, plan_id, plan_day, status, created_at, scheduled_at, media_path, media_url, published_media_id";
// Columns added by later migrations (claude-week.sql, team-work.sql): read when they exist, so a database that hasn't
// run them still gets every post rather than none.
const POST_COLS_LATER = `${POST_COLS}, plan_item_id, review_status, ready_at`;

async function readPosts(ctx: Ctx, by: "plan_id" | "id", ids: string[]): Promise<CalRow[]> {
  const q = (cols: string) => scopeToWorkspace(ctx.client.from("scheduled_posts").select(cols).eq("user_id", ctx.ownerId).in(by, ids), ctx.workspace?.id);
  try {
    const full = await q(POST_COLS_LATER);
    if (!full.error) return (full.data ?? []) as unknown as CalRow[];
  } catch { /* fall back below */ }
  return safe(q(POST_COLS) as unknown as PromiseLike<{ data: CalRow[] | null; error: unknown }>, [] as CalRow[]);
}

/** The video made for a post (Build My Video's project, or Autopilot's draft). */
const projectOf = (item: PlanItem) => item.built?.project ?? item.autopilot?.project ?? null;

export type EntryFacts = {
  /** What lib/contentStatus.ts reads for the post. */
  facts: StatusFacts;
  /** The post's own Calendar entry, and the post the editor saved its video as. */
  cal: CalRow | null;
  saved: CalRow | null;
};

/**
 * Every fact the status of these plan posts is read from, in one set of reads: their Calendar entries (by post id,
 * else plan day), the posts the editor saved their videos as, the destinations, and open or sent-back team
 * approvals. Home (todayContent below) and the Planner (GET /api/plans/[id]/outcomes) both read it, so a post has
 * one status everywhere. Every read that fails leaves its facts out. Returned in the order given.
 */
export async function statusFactsFor(ctx: Ctx, entries: { plan: { id: string }; item: PlanItem }[]): Promise<EntryFacts[]> {
  if (!entries.length) return [];
  const planIds = [...new Set(entries.map((d) => d.plan.id))];
  const rows = await readPosts(ctx, "plan_id", planIds);

  // Those drafts carry no plan link of their own, only studio_builds.post_id (lib/studioClips/server.ts markRendered).
  const projects = [...new Set(entries.flatMap((d) => { const p = projectOf(d.item); return p ? [p] : []; }))];
  const builds = projects.length
    ? await safe(ctx.client.from("studio_builds").select("project_id, post_id, updated_at").eq("user_id", ctx.ownerId).in("project_id", projects), [] as BuildRow[])
    : [];
  const builtPostIds = [...new Set(builds.flatMap((b) => (b.post_id ? [b.post_id] : [])))].filter((id) => !rows.some((r) => r.id === id));
  const builtPosts = builtPostIds.length
    ? (await readPosts(ctx, "id", builtPostIds)).filter((r) => r.status !== "cancelled")
    : [];
  const allRows = [...rows, ...builtPosts];

  const postIds = allRows.map((r) => r.id);
  const dests = postIds.length
    ? (await safe(ctx.client.from("post_destinations").select("post_id, platform, status, external_post_id, published_at, permalink").eq("user_id", ctx.ownerId).in("post_id", postIds), [] as { post_id: string; platform: string; status: string; external_post_id: string | null; published_at: string | null; permalink: string | null }[]))
      .map((d): DestinationLite => ({ postId: d.post_id, platform: d.platform as DestinationLite["platform"], status: d.status, externalPostId: d.external_post_id, publishedAt: d.published_at, permalink: d.permalink }))
    : [];
  // The latest team approval per post, when it is still open or was sent back.
  const approvals = postIds.length
    ? await safe(ctx.client.from("post_approvals").select("post_id, status, submitted_at").eq("user_id", ctx.ownerId).in("post_id", postIds).order("submitted_at", { ascending: false }), [] as { post_id: string; status: string; submitted_at: string }[])
    : [];
  const approvalOf = (postId: string): StatusPost["approval"] => {
    const s = approvals.find((a) => a.post_id === postId)?.status;
    return s === "pending" || s === "changes_requested" ? s : null;
  };
  const postOf = (r: CalRow | null | undefined) => (r ? toPost(r, dests, approvalOf(r.id)) : null);

  return entries.map(({ plan, item }) => {
    const cal = entryFor(plan.id, item, rows);
    const project = projectOf(item);
    const projectBuilds = project ? builds.filter((b) => b.project_id === project).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)) : [];
    // The newest saved cut whose post is still on the Calendar (a cancelled post was dropped above).
    const savedBuild = projectBuilds.find((b) => b.post_id && allRows.some((r) => r.id === b.post_id && r.status !== "cancelled"));
    const saved = savedBuild ? allRows.find((r) => r.id === savedBuild.post_id) ?? null : null;
    return { facts: { calendar: postOf(cal), buildPost: postOf(saved) }, cal, saved };
  });
}

/** The brand's time zone (Settings), or the default when none is set or it can't be read. */
export async function brandZone(ctx: Ctx): Promise<string> {
  const own = await safe(ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle(), null as { brand_detail?: { timezone?: string } } | null);
  return safeZone(own?.brand_detail?.timezone);
}

export async function todayContent(ctx: Ctx, now: Date = new Date()): Promise<TodayContent> {
  const tz = await brandZone(ctx);
  const today = localDay(now, tz)!;
  const weekStart = mondayOf(today);
  const empty: TodayContent = { timeZone: tz, today, todayItems: [], upcoming: [], week: [], weekStart, hasPlan: false, plans: [] };

  const plans = await safe(
    scopeToWorkspace(ctx.client.from("plans").select("id, data, created_at").eq("user_id", ctx.ownerId), ctx.workspace?.id).order("created_at", { ascending: false }).limit(PLANS_READ),
    [] as PlanRow[],
  );
  // From this week's Monday, so the week view has its days already gone, through six days after today.
  const back = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / DAY);
  const dated = datedItems(plans, tz, weekStart, back + DAYS_AHEAD);
  if (!dated.length) return empty;

  const read = await statusFactsFor(ctx, dated);
  const canApprove = can(ctx, "publish");
  const items = dated.map(({ date, plan, index, item }, k): ContentItem => {
    const { facts, cal, saved } = read[k];
    const project = projectOf(item);
    const r = contentStatus(item, facts, now);
    const shown = r.post === facts.calendar ? cal : saved;
    return {
      planId: plan.id,
      index,
      id: item.id ?? null,
      date,
      day: item.day,
      title: (item.title ?? item.hook ?? item.concept ?? "").trim(),
      hook: (item.hook ?? "").trim(),
      platform: item.platform ?? null,
      format: item.format ?? "",
      seconds: lengthOf(item.beats),
      kind: kindOf(item),
      status: r.status,
      label: STATUS_LABEL[r.status],
      next: nextAction(r, { now, timeZone: tz, canApprove, format: item.format }),
      shots: r.shots,
      postId: r.post ? shown?.id ?? null : null,
      postIds: [cal?.id, saved?.id].filter((x): x is string => Boolean(x)),
      posted: item.posted ? { mediaId: item.posted.mediaId ?? null, at: item.posted.publishedAt ?? null, platform: item.posted.platform ?? null } : null,
      scheduledAt: r.post?.scheduledAt ?? null,
      ...(date === today ? { detail: {
        beats: item.beats ?? [],
        footage: item.footage ?? null,
        built: item.built ?? null,
        project,
        direction: item.direction ?? null,
        editing: item.editing ?? null,
        words: item.words ?? null,
        observed: (item.evidenceSplit?.observed ?? []).filter((l) => typeof l === "string" && l.trim()).slice(0, 2),
        reading: typeof item.evidenceSplit?.reading === "string" && item.evidenceSplit.reading.trim() ? item.evidenceSplit.reading.trim() : null,
      } } : {}),
    };
  });

  return {
    timeZone: tz,
    today,
    todayItems: items.filter((i) => i.date === today),
    upcoming: items.filter((i) => i.date > today),
    week: items.filter((i) => i.date < addDays(weekStart, 7)),
    weekStart,
    hasPlan: items.some((i) => i.date >= today),
    // The plans behind this week's posts (today's included), so a week chip can link to its own post builder.
    plans: [...new Map(dated.filter((d) => d.date < addDays(weekStart, 7)).map((d) => [d.plan.id, { id: d.plan.id, weeklyPlan: d.plan.data?.weeklyPlan ?? [] }])).values()],
  };
}
