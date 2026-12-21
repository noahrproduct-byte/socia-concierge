import { redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { scopeToWorkspace } from "@/lib/workspaces";
import { postFromParam } from "@/lib/todayView";
import { footageAccessFor } from "@/lib/planPermissionsServer";
import type { FootageAccess } from "@/lib/planPermissions";
import type { Deliverable } from "@/lib/schema";
import FilmPage from "@/components/dashboard/FilmPage";

export const metadata = { title: "Film your video | SOCIA" };

// The filming page (Home redesign, Noah 2026-12-21): one planned video's shots, one at a time, opened from Home's
// "Start filming". The plan is read for the brand in context only; the footage is saved the way the Planner saves it.
export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string; post?: string }> }) {
  const { supabase, user } = await getViewer();
  if (!user) redirect("/login");
  const ctx = await resolveContext(supabase, user.id);
  const { plan: planId, post } = await searchParams;
  const ref = postFromParam(post);
  let found: { planId: string; weeklyPlan: Deliverable["weeklyPlan"]; index: number; access: FootageAccess | null } | null = null;
  if (planId && ref && /^[0-9a-f-]{36}$/i.test(planId)) {
    const { data } = await scopeToWorkspace(ctx.client.from("plans").select("id, data").eq("user_id", ctx.ownerId).eq("id", planId), ctx.workspace?.id).limit(1);
    const row = (data ?? [])[0] as { id: string; data: Deliverable | null } | undefined;
    const weeklyPlan = Array.isArray(row?.data?.weeklyPlan) ? row!.data!.weeklyPlan : [];
    const index = ref.id ? weeklyPlan.findIndex((d) => d.id === ref.id) : ref.index;
    if (row && index >= 0 && index < weeklyPlan.length) {
      // What a Member may film on this plan (lib/planPermissions.ts); null for the owner and admins. A read that fails
      // offers nothing, the same as the Planner, so a save is never refused after an upload.
      const access = await footageAccessFor(ctx, [row.id]).then((a) => (a ? a[row.id] ?? { open: false as const, mine: [], others: [] } : null)).catch(() => ({ open: false as const, mine: [], others: [] }));
      found = { planId: row.id, weeklyPlan, index, access };
    }
  }
  return <FilmPage found={found} />;
}
