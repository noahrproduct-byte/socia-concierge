import { loadPlanOutcomes } from "@/lib/planOutcomesLoad";
import { ownRecentPosts } from "@/lib/ownPostsServer";
import { postKey } from "@/lib/planPosted";
import { newMarks, postedConflict } from "@/lib/planCalendar";
import type { ScheduledPost } from "@/lib/scheduling";
import { ownedFootage } from "@/lib/guidedCreationServer";
import { keepAutopilotDraft, sanitizePlanItems, withItemIds } from "@/lib/planItems";
import { keepFrames } from "@/lib/storyboardDraw";
import { summaryOf, type PlanOutcomeSummary } from "@/lib/planOutcomes";
import type { Deliverable } from "@/lib/schema";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext, can } from "@/lib/context";
import { scopeToWorkspace } from "@/lib/workspaces";
import { dbErrorResponse } from "@/lib/dbError";
import { refuseChange, refuseStart, myAssignments, othersShots } from "@/lib/planPermissionsServer";
import { footageAdded } from "@/lib/teamWorkServer";
import { footageChanges, mergeMemberFootage, PLAN_COPY } from "@/lib/planPermissions";

export const runtime = "nodejs";

// Returns the active workspace owner's saved plans (newest first). The
// explicit user_id filter matters: a member reads through the service-role
// client, where Row Level Security does not narrow the rows for them.
export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ plans: [] });
    const ctx = await resolveContext(supabase, user.id);

    const { data, error } = await scopeToWorkspace(
      ctx.client
        .from("plans")
        .select("id, client_handle, niche, platform, data, created_at")
        .eq("user_id", ctx.ownerId),
      ctx.workspace?.id,
    )
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) return NextResponse.json({ plans: [] });
    const plans = (data ?? []) as Array<{ id: string; data: Deliverable; created_at: string }>;
    // What became of each plan (on the Calendar, published, measured). Best
    // effort: the list still renders if the outcome read fails.
    let outcomes: PlanOutcomeSummary[] = [];
    try {
      const map = await loadPlanOutcomes(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, plans);
      outcomes = [...map.values()].map(summaryOf);
    } catch {
      outcomes = [];
    }
    // What the viewer may do with these plans (lib/planPermissions.ts), so the Planner offers only what the server
    // allows: the owner and admins everything; a member changes only plans they made, and starts one only for a week
    // with none. The server checks again on every change.
    let access: { canChange: Record<string, boolean>; startRefused: string | null } = { canChange: Object.fromEntries(plans.map((p) => [p.id, true])), startRefused: null };
    if (!can(ctx, "manage_plans")) {
      const makers = await scopeToWorkspace(ctx.client.from("plans").select("id, created_by").eq("user_id", ctx.ownerId).in("id", plans.map((p) => p.id)), ctx.workspace?.id);
      const mine = new Set(((makers.error ? [] : makers.data ?? []) as { id: string; created_by: string | null }[]).filter((r) => r.created_by === ctx.viewerId).map((r) => r.id));
      access = { canChange: Object.fromEntries(plans.map((p) => [p.id, mine.has(p.id)])), startRefused: (await refuseStart(ctx, null).catch(() => null))?.error ?? null };
    }
    return NextResponse.json({ plans, outcomes, access });
  } catch {
    // table may not exist yet — return empty history rather than erroring
    return NextResponse.json({ plans: [] });
  }
}

// Apply a change to one saved plan (the Content Plan's "Apply change" from a
// SOCIA proposal). Only the weekly plan is editable; the audit stays as built.
export async function PATCH(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  let body: { id?: string; weeklyPlan?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!body.id || !Array.isArray(body.weeklyPlan)) return NextResponse.json({ error: "id and weeklyPlan required." }, { status: 400 });
  const { data: cur, error: readErr } = await scopeToWorkspace(
    ctx.client.from("plans").select("id, data").eq("id", body.id).eq("user_id", ctx.ownerId),
    ctx.workspace?.id,
  ).maybeSingle();
  if (readErr || !cur) return NextResponse.json({ error: "Plan not found." }, { status: 404 });
  // Storyboard drawings finish on the server; a page holding an older copy of the plan doesn't drop them.
  const stored = ((cur.data as Deliverable | null)?.weeklyPlan ?? []) as Deliverable["weeklyPlan"];
  // A member changes only a plan they made. On the owner's or an admin's plan they may only add footage to the posts
  // and shots handed to them: the saved plan is the stored one with just that footage copied over
  // (lib/planPermissions.ts), so nothing else on it can change, however the request is written.
  if (!can(ctx, "manage_plans") && (await refuseChange(ctx, body.id))) {
    const mine = await myAssignments(ctx, body.id, stored);
    if (!mine.length) return NextResponse.json({ error: PLAN_COPY.change, code: "plan_protected" }, { status: 403 });
    const incoming = withItemIds(sanitizePlanItems(body.weeklyPlan));
    const others = await othersShots(ctx, body.id);
    // Who has which shot couldn't be read: nothing is saved rather than risk writing over a teammate's footage.
    if (!others) return NextResponse.json({ error: "SOCIA couldn't check who films which shot just now. Try again in a moment." }, { status: 503 });
    // Built on the plan as stored a moment ago, and written only if it is still exactly that: a change the owner, an
    // admin or SOCIA saved meanwhile is never undone by this footage save. Started again on a fresh read otherwise.
    let base = cur.data as Record<string, unknown>;
    for (let attempt = 0; attempt < 3; attempt++) {
      const was = ((base as Deliverable | null)?.weeklyPlan ?? []) as Deliverable["weeklyPlan"];
      const merged = mergeMemberFootage(sanitizePlanItems(was), incoming, mine, was, others);
      // "footage_moved": a teammate gave the video its footage first; the Planner reloads the plan (lib/planPermissions.ts).
      if (!merged.ok) return NextResponse.json({ error: merged.error, code: merged.error === PLAN_COPY.reload ? "footage_moved" : "plan_protected" }, { status: 403 });
      const weeklyPlan = await ownedFootage(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, merged.weeklyPlan);
      const again = await scopeToWorkspace(ctx.client.from("plans").select("id, data").eq("id", body.id).eq("user_id", ctx.ownerId), ctx.workspace?.id).maybeSingle();
      if (again.error || !again.data) return NextResponse.json({ error: "Plan not found." }, { status: 404 });
      if (JSON.stringify(again.data.data) !== JSON.stringify(base)) {
        base = again.data.data as Record<string, unknown>;
        continue;
      }
      const { data: rows, error } = await scopeToWorkspace(
        ctx.client.from("plans").update({ data: { ...base, weeklyPlan } }).eq("id", body.id).eq("user_id", ctx.ownerId),
        ctx.workspace?.id,
      ).select("id, client_handle, niche, platform, data, created_at");
      if (error) return dbErrorResponse("plans", error);
      if (!rows?.length) return NextResponse.json({ error: "SOCIA couldn't save the footage on the plan. Try again." }, { status: 500 });
      await footageAdded(ctx, body.id, footageChanges(was, weeklyPlan));
      return NextResponse.json({ plan: rows[0] });
    }
    return NextResponse.json({ error: "The plan was being changed at the same moment. Reload it and add your footage again." }, { status: 409 });
  }
  // Footage a post points at (Guided Creation) is kept only where this owner and workspace hold it.
  const weeklyPlan = await ownedFootage(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, keepAutopilotDraft(keepFrames(withItemIds(sanitizePlanItems(body.weeklyPlan)), stored), stored));
  if (!weeklyPlan.length) return NextResponse.json({ error: "The plan needs at least one day with a concept." }, { status: 400 });
  // "Already posted" is refused for a video SOCIA is still set to publish (a stale tab or a teammate may not know it
  // was scheduled): marking it would leave the publication running and the video could go out twice.
  // A mark is new when the stored plan holds no mark like it (when it was made, and what it links): this works for
  // plans saved before items had ids too, so an unrelated edit never re-checks, or demotes, an existing mark.
  const newlyPosted = newMarks(weeklyPlan, stored);
  if (newlyPosted.length) {
    const { data: live } = await scopeToWorkspace(
      ctx.client.from("scheduled_posts").select("id, plan_id, plan_day, status, created_at").eq("user_id", ctx.ownerId).eq("plan_id", body.id).in("status", ["scheduled", "publishing"]),
      ctx.workspace?.id,
    );
    const blocked = postedConflict(body.id, newlyPosted, (live ?? []) as ScheduledPost[]);
    if (blocked) return NextResponse.json({ error: `${blocked.day} is scheduled to publish from the Calendar. Cancel or move it there first, then mark it posted.`, refused: blocked.posted!.at }, { status: 409 });
  }
  // "Confirmed by the platform" only when the post really is one of this brand's own: anything else is kept as the
  // person's report (the link stays, the post id goes).
  if (newlyPosted.some((it) => it.posted?.source === "platform")) {
    const own = await ownRecentPosts(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, newlyPosted.some((it) => it.posted?.platform === "youtube")).catch(() => null);
    const mine = new Set((own?.posts ?? []).map((p) => postKey(p)));
    // When the brand's posts can't be read just now, the mark is left as chosen (it was picked from that same list).
    for (const it of own?.posts.length ? newlyPosted : []) {
      if (it.posted?.source === "platform" && !mine.has(postKey({ platform: it.posted.platform, mediaId: it.posted.mediaId }))) {
        const { mediaId: _m, ...rest } = it.posted;
        void _m;
        it.posted = { ...rest, source: "manual" };
      }
    }
  }
  const data = { ...(cur.data as Record<string, unknown>), weeklyPlan };
  const { data: rows, error } = await scopeToWorkspace(
    ctx.client.from("plans").update({ data }).eq("id", body.id).eq("user_id", ctx.ownerId),
    ctx.workspace?.id,
  ).select("id, client_handle, niche, platform, data, created_at");
  if (error) return dbErrorResponse("plans", error);
  if (!rows?.length) return NextResponse.json({ error: "The change was applied on screen but could not be saved to the plan. Run the latest supabase/schema.sql (plans update policy) to enable saving." }, { status: 403 });
  // Footage added to a video or shot handed to the viewer records when (lib/teamWorkServer.ts footageAdded).
  await footageAdded(ctx, body.id, footageChanges(stored, weeklyPlan));
  return NextResponse.json({ plan: rows[0] });
}
