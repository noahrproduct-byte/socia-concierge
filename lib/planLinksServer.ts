// The link records of a brand's recent planned videos (lib/planCalendar.ts planLinks), read from what is stored:
// the plans and their Calendar entries. For the learning and analytics code; no network, no AI. Server only.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Deliverable } from "./schema";
import type { ScheduledPost } from "./scheduling";
import { planLinks, type PlanLink } from "./planCalendar";
import { loadDestinationsLite } from "./planOutcomesLoad";

export async function loadPlanLinks(supabase: SupabaseClient, ownerId: string, workspaceId: string | null, limit = 12): Promise<PlanLink[]> {
  let q = supabase.from("plans").select("id, data").eq("user_id", ownerId);
  if (workspaceId) q = q.eq("workspace_id", workspaceId);
  const { data: plans } = await q.order("created_at", { ascending: false }).limit(limit);
  const list = (plans ?? []) as { id: string; data: Deliverable | null }[];
  if (!list.length) return [];
  let r = supabase.from("scheduled_posts").select("*").eq("user_id", ownerId).in("plan_id", list.map((p) => p.id));
  if (workspaceId) r = r.eq("workspace_id", workspaceId);
  const { data: rows } = await r;
  const posts = (rows ?? []) as ScheduledPost[];
  // Each platform's publication (the row itself only records Instagram's).
  const dests = await loadDestinationsLite(supabase, posts.map((p) => p.id));
  return planLinks(list, posts, dests);
}
