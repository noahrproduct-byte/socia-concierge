// The server side of who may start and change a weekly plan (lib/planPermissions.ts). Every route that creates or
// replaces a plan asks here; nothing in the browser decides it. Server only.

import type { SupabaseClient } from "@supabase/supabase-js";
import { can, type Ctx } from "./context";
import { scopeToWorkspace, isMissingColumnError } from "./workspaces";
import { safeZone } from "./postingStreak";
import { askedWeek } from "./planWeek";
import { sameShot } from "./teamWork";
import { teamWorkFor } from "./teamWorkServer";
import { PLAN_COPY, mayChangePlan, planForWeek, targetWeek, weekLabel, type Assignment, type FootageAccess } from "./planPermissions";
import { createServiceClient } from "./supabase/service";
import { getEntitlements, canUseFeature } from "./entitlements";
import { isMissingTable } from "./aiStudio/auth";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export type PlanRefusal = { status: 403; error: string; code: "plan_protected" | "week_taken" | "start_later" | "not_assigned" };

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

/** Whether plans record their maker yet (supabase/team-assignments.sql). */
async function makerColumnThere(ctx: Ctx): Promise<boolean> {
  const { error } = await ctx.client.from("plans").select("created_by").eq("user_id", ctx.ownerId).limit(1);
  return !error || !isMissingColumnError(error);
}

/**
 * Refuses a member starting a plan for a week the workspace already has one for. The week is the one the plan will
 * really be saved for: the week asked for (`weekOf`, a Monday) only when the save keeps it (lib/planWeek.ts askedWeek),
 * else the Planner's rule from now, in the owner's own time zone, never one the browser sends. Called again right
 * before a plan is saved, so a plan built while another was saved for the same week is refused too.
 */
export async function refuseStart(ctx: Ctx, weekOf: string | null | undefined, now = new Date()): Promise<PlanRefusal | null> {
  if (can(ctx, "edit_plan")) return null;
  // Before plans record their maker a member's plan would count as the owner's, and they couldn't finish it: until
  // supabase/team-assignments.sql has run only the owner and admins start plans.
  if (!(await makerColumnThere(ctx))) return { status: 403, error: PLAN_COPY.startLater, code: "start_later" };
  const tz = await ownerZone(ctx);
  const week = targetWeek(now, askedWeek(weekOf, now), tz);
  const { data, error } = await scopeToWorkspace(
    ctx.client.from("plans").select("id, created_at, data").eq("user_id", ctx.ownerId).gte("created_at", new Date(now.getTime() - 60 * DAY).toISOString()),
    ctx.workspace?.id ?? null,
  ).order("created_at", { ascending: false }).limit(300);
  // When the plans can't be read the member is refused: an owner's plan must never be hidden by a new one.
  if (error) return { status: 403, error: PLAN_COPY.weekTaken(weekLabel(week)), code: "week_taken" };
  const there = planForWeek((data ?? []) as { created_at: string; data: { weekOf?: unknown } | null }[], week, tz);
  return there ? { status: 403, error: PLAN_COPY.weekTaken(weekLabel(week)), code: "week_taken" } : null;
}

/** Refuses a member changing a plan someone else made. */
export async function refuseChange(ctx: Ctx, planId: string): Promise<PlanRefusal | null> {
  if (can(ctx, "edit_plan")) return null;
  const maker = await planMaker(ctx, planId).catch(() => undefined);
  return mayChangePlan(ctx.role, ctx.viewerId, maker) ? null : { status: 403, error: PLAN_COPY.change, code: "plan_protected" };
}

type Beats = { id?: string; beats?: { label?: unknown; show?: unknown }[] }[];

/**
 * The plan posts and shots of one plan handed to the viewer (supabase/team-work.sql, team-assignments.sql). None when
 * team work is off for this workspace (lib/teamWorkServer.ts teamWorkFor), and none for a shot the owner has since
 * rewritten or moved (lib/teamWork.ts sameShot). `items` is the plan as stored, when the caller has already read it.
 */
export async function myAssignments(ctx: Ctx, planId: string, items?: Beats): Promise<Assignment[]> {
  const svc = await teamWorkFor(ctx).catch(() => null);
  if (!svc || !ctx.workspace) return [];
  const q = (cols: string) => svc.from("plan_tasks").select(cols).eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace!.id).eq("plan_id", planId).eq("assignee_id", ctx.viewerId);
  const { data, error } = await q("plan_item_id, shot, shot_label");
  if (error) {
    if (!isMissingColumnError(error)) return [];
    const plain = await q("plan_item_id");
    return ((plain.data ?? []) as unknown as { plan_item_id: string }[]).map((r) => ({ itemId: r.plan_item_id, shot: -1 }));
  }
  const rows = (data ?? []) as unknown as { plan_item_id: string; shot: number | null; shot_label: string | null }[];
  if (!rows.some((r) => typeof r.shot === "number" && r.shot >= 0)) return rows.map((r) => ({ itemId: r.plan_item_id, shot: -1 }));
  let plan = items;
  if (!plan) {
    const read = await svc.from("plans").select("data").eq("user_id", ctx.ownerId).eq("id", planId).maybeSingle();
    plan = ((read.data as { data?: { weeklyPlan?: Beats } } | null)?.data?.weeklyPlan ?? []) as Beats;
  }
  const byId = new Map(plan.filter((p) => p.id).map((p) => [p.id!, p]));
  return rows
    .map((r) => ({ itemId: r.plan_item_id, shot: typeof r.shot === "number" ? r.shot : -1, label: r.shot_label }))
    .filter((a) => sameShot(byId.get(a.itemId)?.beats, a.shot, a.label))
    .map(({ itemId, shot }) => ({ itemId, shot }));
}

/**
 * The shots of one plan handed to someone other than the viewer: a whole-video task never writes over them. Kept even
 * when the shot has changed since, so nobody's footage is overwritten by mistake. None before shots exist
 * (team-assignments.sql not run); null when the tasks can't be read.
 */
export async function othersShots(ctx: Ctx, planId: string): Promise<Assignment[] | null> {
  const svc = await teamWorkFor(ctx).catch(() => null);
  if (!svc || !ctx.workspace) return [];
  const { data, error } = await svc.from("plan_tasks").select("plan_item_id, shot, assignee_id").eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace.id).eq("plan_id", planId);
  // Unreadable: null, and the caller saves nothing (never a whole-video save over shots it couldn't see).
  if (error) return isMissingColumnError(error) ? [] : null;
  return ((data ?? []) as unknown as { plan_item_id: string; shot: number | null; assignee_id: string }[])
    .filter((r) => r.assignee_id !== ctx.viewerId && typeof r.shot === "number" && r.shot >= 0)
    .map((r) => ({ itemId: r.plan_item_id, shot: r.shot as number }));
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

/**
 * The plans, of these, that have anything handed to someone (Noah, 2026-12-21: "Combine both"). Nothing handed out: a
 * Member does the making on every post (lib/planEditRole.ts, D5). Something handed out: on the owner's or an admin's
 * plan a Member does it only on what was handed to them (mergeMemberFootage). Read from the task rows themselves, not
 * through teamWorkFor, so a failed plan or entitlement read never reads as "nothing handed out". No plan_tasks table
 * yet: none. null when the rows can't be read, and the caller saves nothing.
 */
export async function plansHandedOut(ctx: Ctx, planIds: string[]): Promise<Set<string> | null> {
  if (!ctx.workspace || !planIds.length) return new Set();
  const svc = createServiceClient() as Supa | null;
  if (!svc) return null;
  const { data, error } = await svc.from("plan_tasks").select("plan_id").eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace.id).in("plan_id", planIds);
  if (error) return isMissingTable(error) ? new Set() : null;
  const rows = (data ?? []) as { plan_id: string }[];
  if (!rows.length) return new Set();
  // Old hand-outs on a plan without the team feature (the owner moved to a plan without it) count as none, as the
  // rest of team work does (lib/teamWorkServer.ts teamWorkFor). An entitlement read that fails is not "off": null.
  const ent = await getEntitlements(svc, ctx.ownerId).catch(() => null);
  if (!ent) return null;
  if (!canUseFeature(ent, "team")) return new Set();
  return new Set(rows.map((r) => r.plan_id));
}
/** One plan: whether anything on it is handed out; null when that can't be read. */
export async function planHandedOut(ctx: Ctx, planId: string): Promise<boolean | null> {
  const set = await plansHandedOut(ctx, [planId]);
  return set ? set.has(planId) : null;
}
/** What the viewer may film on each plan (lib/planPermissions.ts FootageAccess); null for the owner and admins. */
export async function footageAccessFor(ctx: Ctx, planIds: string[]): Promise<Record<string, FootageAccess> | null> {
  if (can(ctx, "edit_plan")) return null;
  const ids = [...new Set(planIds)];
  const handed = await plansHandedOut(ctx, ids).catch(() => null);
  const out: Record<string, FootageAccess> = {};
  for (const id of ids) {
    if (!(await refuseChange(ctx, id))) { out[id] = { open: true }; continue; }
    // Unreadable: nothing offered (the save would be refused too).
    if (!handed) { out[id] = { open: false, mine: [], others: [] }; continue; }
    if (!handed.has(id)) { out[id] = { open: true }; continue; }
    const others = await othersShots(ctx, id);
    out[id] = { open: false, mine: others ? await myAssignments(ctx, id) : [], others: others ?? [] };
  }
  return out;
}
