import { redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import CalendarBoard, { type CalPost, type CalItem, type OutsidePost, type CalDestination, type CalResult, type PublishInfo } from "@/components/CalendarBoard";
import { trialOf } from "@/lib/publishing/trial";
import type { DestinationSettings } from "@/lib/publishing/types";
import { loadDestinationsLite, loadMeasureSources, resultsForPosts } from "@/lib/planOutcomesLoad";
import { postForItem } from "@/lib/planOutcomes";
import { cleanPosted, plannedDateOf, PLATFORM_WORD } from "@/lib/planPosted";
import type { Deliverable } from "@/lib/schema";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getIgSnapshot, getActiveConnection } from "@/lib/instagramSync";
import { PUBLISH_SCOPE } from "@/lib/igPublish";
import { serviceConfigured, createServiceClient } from "@/lib/supabase/service";
import { approvalItems, approvalRole, approvalsEnabled } from "@/lib/approvals";
import CalendarApprovals from "@/components/CalendarApprovals";
import ClaudeWeekReview from "@/components/ClaudeWeekReview";
import { listForReview } from "@/lib/claudeWeek/server";
import { getEntitlements, checkFeature } from "@/lib/entitlements";
import type { ScheduledPost } from "@/lib/scheduling";
import { resolveContext, brandWorkspace, can, forbiddenCopy } from "@/lib/context";
import { getProfile } from "@/lib/profile";
import { scopeToWorkspace } from "@/lib/workspaces";
import { PLANS, type PlanId } from "@/lib/plans";
import type { PlanError } from "@/lib/planErrors";
import { postLabel, type LabelSource } from "@/lib/publishing/postLabel";
import { teamWorkFor, workspacePeople } from "@/lib/teamWorkServer";
import { shortName } from "@/lib/teamWork";

export const metadata = { title: "Calendar | SOCIA" };

/** A Member's answer in the shape the board already renders for a plan answer:
 *  the sentence, then one quiet link. Publishing is owner/admin only. */
function roleNotice(plan: PlanId): PlanError {
  return {
    error: forbiddenCopy("publish"),
    code: "feature_locked", plan, planName: PLANS[plan].name,
    requiredPlan: null, requiredPlanName: null,
    cta: "Workspace settings", href: "/settings",
  };
}

type DestinationRow = {
  id: string;
  post_id: string;
  platform: CalDestination["platform"];
  account_id: string;
  status: CalDestination["status"];
  scheduled_at: string | null;
  error_message: string | null;
  permalink: string | null;
  settings: DestinationSettings | null;
};

/** The destinations of these posts, grouped by post id. Before the publishing
 *  migration the table does not exist (42P01 / PGRST205 / "schema cache"):
 *  that, like any other failure here, yields no destinations and every row
 *  renders through the legacy Instagram path. */
async function loadDestinations(supabase: SupabaseClient, userId: string, postIds: string[], labels: Map<string, LabelSource[]>): Promise<Map<string, CalDestination[]>> {
  const out = new Map<string, CalDestination[]>();
  if (!postIds.length) return out;
  try {
    const { data, error } = await supabase
      .from("post_destinations")
      .select("id, post_id, platform, account_id, status, scheduled_at, error_message, permalink, settings")
      .eq("user_id", userId)
      .in("post_id", postIds)
      .order("scheduled_at", { ascending: true, nullsFirst: false });
    if (error || !data) return out;
    for (const r of data as DestinationRow[]) {
      const d: CalDestination = {
        id: r.id, postId: r.post_id, platform: r.platform, accountId: r.account_id, status: r.status,
        scheduledAt: r.scheduled_at, errorMessage: r.error_message, permalink: r.permalink,
        trial: trialOf(r.platform, r.settings),
      };
      out.set(r.post_id, [...(out.get(r.post_id) ?? []), d]);
      if (r.status !== "cancelled") labels.set(r.post_id, [...(labels.get(r.post_id) ?? []), { platform: r.platform, settings: r.settings }]);
    }
  } catch {
    // no destinations: the calendar still renders every row
  }
  return out;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const { supabase, user } = await getViewer();
  if (!user) redirect("/login");
  // The active Brand Workspace: its owner's data, read through ctx.client.
  const ctx = await resolveContext(supabase, user.id);

  // Real post timestamps + engagement; the client buckets them in the
  // viewer's own time zone.
  let posts: CalPost[] = [];
  let igUsername: string | null = null;
  let connected = false;
  try {
    const snap = await getIgSnapshot(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null);
    connected = Boolean(snap);
    igUsername = snap?.username ?? null;
    posts = (snap?.media ?? [])
      .filter((m) => m.timestamp)
      .map((m) => ({ t: m.timestamp!, e: (m.like_count ?? 0) + (m.comments_count ?? 0) }));
  } catch {
    // the calendar renders without audience intelligence
  }

  // The user's queue (recent past kept so published/failed posts stay visible)
  // and what we know about whether the publisher can actually post.
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const wsId = ctx.workspace?.id ?? null;
  const [{ data: rows }, conn, { data: heartbeat }, ent] = await Promise.all([
    scopeToWorkspace(
      ctx.client
        .from("scheduled_posts")
        .select("*")
        .eq("user_id", ctx.ownerId)
        .neq("status", "cancelled")
        .gte("scheduled_at", since),
      wsId,
    )
      .order("scheduled_at", { ascending: true })
      .limit(400),
    getActiveConnection(ctx.client, ctx.ownerId, "ig_user_id, scopes", ctx.workspace?.id ?? null),
    ctx.client.from("publisher_heartbeat").select("ran_at").eq("id", 1).maybeSingle(),
    getEntitlements(ctx.client, ctx.ownerId),
  ]);
  const scopes = (conn as { scopes?: unknown } | null)?.scopes;
  // The owner's plan decides whether anything can leave the calendar at all,
  // and then the viewer's role (a Member keeps drafts; owner/admin publish).
  // The server enforces both in the schedule and publish routes, this only explains.
  const scheduling = checkFeature(ent, "scheduling");
  const roleOk = can(ctx, "publish");
  const publish: PublishInfo = {
    canPublish: Array.isArray(scopes) ? scopes.includes(PUBLISH_SCOPE) : null,
    configured: serviceConfigured() && Boolean(process.env.CRON_SECRET),
    lastRunAt: (heartbeat as { ran_at?: string } | null)?.ran_at ?? null,
    canSchedule: scheduling.ok && roleOk,
    planError: !scheduling.ok ? scheduling.error : roleOk ? null : roleNotice(ent.plan),
  };

  // Multi-destination items carry their destination rows; legacy rows carry none.
  const scheduledRows = (rows ?? []) as ScheduledPost[];
  const labelSources = new Map<string, LabelSource[]>();
  const destinations = await loadDestinations(ctx.client, ctx.ownerId, scheduledRows.map((r) => r.id), labelSources);
  // Published posts carry how they did against the account's own median
  // (lib/postResults): measured from stored platform data, "measuring" until
  // the platform reports the post.
  let results = new Map<string, CalResult>();
  try {
    const lite = await loadDestinationsLite(ctx.client, scheduledRows.map((r) => r.id));
    const sources = await loadMeasureSources(ctx.client, ctx.ownerId, wsId, scheduledRows, lite);
    results = resultsForPosts(scheduledRows, lite, sources);
  } catch {
    results = new Map();
  }
  // Who made each post and what is marked ready for review, once more than one person works here (lib/teamWorkServer).
  const twSvc = await teamWorkFor(ctx).catch(() => null);
  const people = twSvc ? await workspacePeople(twSvc, ctx, user.email ?? null).catch(() => []) : [];
  const byId = new Map(people.map((p) => [p.userId, p]));
  const teamOf = (r: ScheduledPost): CalItem["team"] => {
    if (people.length < 2) return undefined;
    const row = r as ScheduledPost & { created_by?: string | null; ready_at?: string | null };
    const by = row.created_by ? byId.get(row.created_by) : undefined;
    return { by: by ? (by.isYou ? "You" : shortName(by.label)) : null, byFull: by?.label ?? null, ready: Boolean(row.ready_at) && r.status === "draft" };
  };
  // Planned videos the person marked as posted outside SOCIA (the Planner's Already posted, lib/planPosted.ts): a
  // Calendar draft for one is labelled, never changed; one with no Calendar entry shows on its day, read only.
  const outside: OutsidePost[] = [];
  const postedDrafts = new Set<string>();
  try {
    let q = ctx.client.from("plans").select("id, data, created_at").eq("user_id", ctx.ownerId);
    if (wsId) q = q.eq("workspace_id", wsId);
    const { data: plans } = await q.gte("created_at", since).order("created_at", { ascending: false }).limit(12);
    for (const pl of (plans ?? []) as { id: string; data: Deliverable; created_at: string }[]) {
      const live = scheduledRows.filter((r) => r.plan_id === pl.id);
      for (const it of pl.data?.weeklyPlan ?? []) {
        const mark = cleanPosted(it.posted);
        if (!mark) continue;
        const cal = postForItem(it, live);
        if (cal && (cal.status === "draft" || cal.status === "failed")) { postedDrafts.add(cal.id); continue; }
        if (cal) continue; // scheduled or published by SOCIA: the Calendar entry already says so
        // The platform's date when there is one; a mark with no date sits on its planned day, not the day it was marked.
        const planned = plannedDateOf(pl.created_at, it.day);
        outside.push({ key: `${pl.id}:${it.id ?? it.day}`, at: mark.publishedAt ?? (planned && planned.getTime() <= Date.parse(mark.at) ? planned.toISOString() : mark.at), title: it.title ?? it.hook, url: mark.url ?? null, platform: mark.platform ? PLATFORM_WORD[mark.platform] : null, verified: mark.source === "platform" });
      }
    }
  } catch {
    // the Calendar still shows its own posts
  }
  const scheduled: CalItem[] = scheduledRows.map((r) => {
    const ds = destinations.get(r.id);
    const result = results.get(r.id) ?? null;
    return { ...r, ...(ds ? { destinations: ds } : {}), result, label: postLabel(r.caption, labelSources.get(r.id)), team: teamOf(r), ...(postedDrafts.has(r.id) ? { postedOutside: true } : {}) };
  });

  // Videos the person's Claude made for the weekly plan, waiting for review (lib/claudeWeek).
  const handedIn = await listForReview(ctx).catch(() => []);
  // The days the person said they can film (lib/routine.ts), marked on the week.
  const filming = (await getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null))?.brand_detail?.growth?.routine?.filming ?? [];
  const board = (
    <>
      {handedIn.length > 0 && <ClaudeWeekReview items={handedIn} canApprove={roleOk} />}
      <CalendarBoard
        posts={posts}
        igUsername={igUsername}
        connected={connected}
        scheduled={scheduled}
        userId={user.id}
        publish={publish}
        filming={filming}
        outside={outside}
      />
    </>
  );

  // Approvals (Pro): the owner and Admins get "Needs approval", Members "My submissions".
  const apRole = approvalRole(ctx, checkFeature(ent, "approval_workflow").ok);
  const svc = createServiceClient();
  if (apRole && svc && (await approvalsEnabled(svc))) {
    const items = await approvalItems(svc, ctx.ownerId, wsId, apRole === "approve" ? { role: "approve" } : { role: "submit", viewerId: ctx.viewerId }).catch(() => []);
    return (
      <CalendarApprovals role={apRole} items={items} initialTab={view === "approvals" ? "approvals" : "calendar"}>
        {board}
      </CalendarApprovals>
    );
  }
  return board;
}
