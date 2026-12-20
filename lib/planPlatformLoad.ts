// Which platform a plan SOCIA starts by itself is for: the brand's biggest connected audience, from the counts
// Analytics and the Manager's briefing show (the same 30-day read, so it is usually cached). Null when they can't be
// read; the plan then keeps the platform chosen for the account (lib/planPlatform.ts). Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Workspace } from "./workspaces";
import type { Ctx } from "./context";
import { getEntitlements } from "./entitlements";
import { loadSources } from "./api/sources";
import { platformSummaries } from "./api/read";
import { biggestPlatform, type PlanPlatform } from "./planPlatform";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function biggestConnected(client: SupabaseClient<any, any, any>, ownerId: string, workspace: Workspace | null): Promise<PlanPlatform | null> {
  try {
    const ctx: Ctx = { viewerId: ownerId, ownerId, workspace, role: "owner", client, isOwner: true };
    const src = await loadSources(ctx, await getEntitlements(client, ownerId), { days: 30 });
    return biggestPlatform(await platformSummaries(ctx, src));
  } catch (e) {
    console.warn("[plan] platform counts", ownerId, (e as Error)?.message ?? e);
    return null;
  }
}
