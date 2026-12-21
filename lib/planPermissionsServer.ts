// The server side of who may start and change a weekly plan (lib/planPermissions.ts). Every route that creates or
// replaces a plan asks here; nothing in the browser decides it. Server only.

import type { SupabaseClient } from "@supabase/supabase-js";
import { can, type Ctx } from "./context";
import { scopeToWorkspace, isMissingColumnError } from "./workspaces";
import { safeZone } from "./postingStreak";
import { createServiceClient } from "./supabase/service";
import { PLAN_COPY, mayChangePlan, planForWeek, targetWeek, weekLabel, type Assignment } from "./planPermissions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export type PlanRefusal = { status: 403; error: string; code: "plan_protected" | "week_taken" | "not_assigned" };

const DAY = 86_400_000;

/** The owner's time zone, as their browser last reported it (components/TimezoneSync.tsx), or UTC. */
async function ownerZone(ctx: Ctx): Promise<string> {
  try {
    const { data } = await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
    return safeZone((data as { brand_detail?: { timezone?: string } } | null)?.brand_detail?.timezone);
  } catch {
    return "UTC";
  }
}

/**
 * Who made a plan. null when it was made before plans had a maker (supabase/team-assignments.sql not run, or an older
 * plan), which counts as the owner's; undefined when the plan isn't in this workspace.
 */
export async function planMaker(ctx: Ctx, planId: string): Promise<string | null | undefined> {
  const q = (cols: string) => scopeToWorkspace(ctx.client.from("plans").select(cols).eq("id", planId).eq("user_id", ctx.ownerId), ctx.workspace?.id ?? null).maybeSingle();
  const { data, error } = await q("id, created_by");
  if (!error) return data ? ((data as unknown as { created_by: string | null }).created_by ?? null) : undefined;
  if (!isMissingColumnError(error)) return undefined;
  const plain = await q("id");
  return plain.data ? null : undefined;
}

/** Record who made a new plan. Best effort: before the migration the column is missing and the plan counts as the owner's. */
export async function stampPlanMaker(client: Supa, ownerId: string, planId: string, makerId: string): Promise<void> {
  try {
    await client.from("plans").update({ created_by: makerId }).eq("id", planId).eq("user_id", ownerId).is("created_by", null);
  } catch {
    // the plan is saved either way
  }
}

/**
 * Refuses a member starting a plan for a week the workspace already has one for. The week is the one asked for
 * (`weekOf`, a Monday) or the Planner's rule from now, in the owner's own time zone, never one the browser sends.
 */
export async function refuseStart(ctx: Ctx, weekOf: string | null | undefined, now = new Date()): Promise<PlanRefusal | null> {
  if (can(ctx, "manage_plans")) return null;
  const tz = await ownerZone(ctx);
  const week = targetWeek(now, weekOf, tz);
  const { data, error } = await scopeToWorkspace(
    ctx.client.from("plans").select("id, created_at, data").eq("user_id", ctx.ownerId).gte("created_at", new Date(now.getTime() - 60 * DAY).toISOString()),
    ctx.workspace?.id ?? null,
  ).order("created_at", { ascending: false }).limit(40);
  // When the plans can't be read the member is refused: an owner's plan must never be hidden by a new one.
  if (error) return { status: 403, error: PLAN_COPY.weekTaken(weekLabel(week)), code: "week_taken" };
  const there = planForWeek((data ?? []) as { created_at: string; data: { weekOf?: unknown } | null }[], week, tz);
  return there ? { status: 403, error: PLAN_COPY.weekTaken(weekLabel(week)), code: "week_taken" } : null;
}

/** Refuses a member changing a plan someone else made. */
export async function refuseChange(ctx: Ctx, planId: string): Promise<PlanRefusal | null> {
  if (can(ctx, "manage_plans")) return null;
  const maker = await planMaker(ctx, planId).catch(() => undefined);
  return mayChangePlan(ctx.role, ctx.viewerId, maker) ? null : { status: 403, error: PLAN_COPY.change, code: "plan_protected" };
}

/** The plan posts and shots of one plan handed to the viewer (supabase/team-work.sql, team-assignments.sql). */
export async function myAssignments(ctx: Ctx, planId: string): Promise<Assignment[]> {
  const svc = createServiceClient() as Supa | null;
  if (!svc || !ctx.workspace) return [];
  const q = (cols: string) => svc.from("plan_tasks").select(cols).eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace!.id).eq("plan_id", planId).eq("assignee_id", ctx.viewerId);
  const { data, error } = await q("plan_item_id, shot");
  if (!error) return ((data ?? []) as unknown as { plan_item_id: string; shot: number | null }[]).map((r) => ({ itemId: r.plan_item_id, shot: typeof r.shot === "number" ? r.shot : -1 }));
  if (!isMissingColumnError(error)) return [];
  const plain = await q("plan_item_id");
  return ((plain.data ?? []) as unknown as { plan_item_id: string }[]).map((r) => ({ itemId: r.plan_item_id, shot: -1 }));
}

/**
 * Whether the viewer may write onto one post of a plan (a Studio guide, storyboard drawings): the owner and admins,
 * the plan's maker, or the person the post (or one of its shots) was handed to.
 */
export async function refuseItem(ctx: Ctx, planId: string, itemId: string | null | undefined): Promise<PlanRefusal | null> {
  if (!(await refuseChange(ctx, planId))) return null;
  if (itemId && (await myAssignments(ctx, planId)).some((a) => a.itemId === itemId)) return null;
  return { status: 403, error: PLAN_COPY.notYours, code: "not_assigned" };
}
