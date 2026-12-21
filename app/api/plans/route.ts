import { loadPlanOutcomes } from "@/lib/planOutcomesLoad";
import { keepVersions } from "@/lib/planVersions";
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
import { can, resolveContext } from "@/lib/context";
import { memberMerge } from "@/lib/planEditRole";
import { scopeToWorkspace } from "@/lib/workspaces";
import { dbErrorResponse } from "@/lib/dbError";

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
    return NextResponse.json({ plans, outcomes });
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
  // Nor versions made for a test (lib/planVersions.ts keepVersions), added on the server by "Add to the plan".
  const stored = ((cur.data as Deliverable | null)?.weeklyPlan ?? []) as Deliverable["weeklyPlan"];
  // A Member does the making (footage, filmed and edited marks); the plan itself is the owner's and Admins'. Their save is
  // merged onto the stored plan, so their footage is always kept and any other change is refused (lib/planEditRole.ts).
  const member = can(ctx, "edit_plan") ? null : memberMerge(body.weeklyPlan, stored);
  const incoming = member ? member.weeklyPlan : body.weeklyPlan;
  // Footage a post points at (Guided Creation) is kept only where this owner and workspace hold it.
  const weeklyPlan = await ownedFootage(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, keepAutopilotDraft(keepFrames(keepVersions(withItemIds(sanitizePlanItems(incoming)), stored), stored), stored));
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
  // Refused on purpose: the plan as saved comes back, so the screen puts the refused change back (and keeps the footage).
  // `kept`: the footage this save carried was all kept, so a shot upload counts as saved even though the rest was refused.
  if (member?.refused) return NextResponse.json({ error: member.refused, refusedPlan: true, kept: member.kept, plan: rows[0] }, { status: 403 });
  return NextResponse.json({ plan: rows[0] });
}
