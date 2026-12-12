// Reads and writes a studio project's creative plan (lib/studioClips/creativePlan.ts), owner and workspace scoped.
// Before supabase/creative-plan.sql has run the column is missing: reads give null and writes say so, nothing breaks.
import type { SupabaseClient } from "@supabase/supabase-js";
import { scopeToWorkspace, isMissingColumnError } from "@/lib/workspaces";
import { sanitizeCreativePlan, type CreativePlan } from "./creativePlan";

/** The project's plan; null when it has none or the column isn't there yet; "missing" when the project isn't the caller's. Other errors throw. */
export async function readCreativePlan(client: SupabaseClient, ownerId: string, wsId: string | null, projectId: string): Promise<CreativePlan | null | "missing"> {
  const { data, error } = await scopeToWorkspace(client.from("studio_projects").select("creative_plan").eq("user_id", ownerId).eq("id", projectId), wsId).maybeSingle();
  if (error) { if (isMissingColumnError(error)) return null; throw error; }
  if (!data) return "missing";
  return sanitizeCreativePlan((data as { creative_plan?: unknown }).creative_plan);
}

export type WriteResult = { ok: true; plan: CreativePlan } | { ok: false; reason: "invalid" | "missing" | "not_set_up" | "failed" };

export async function writeCreativePlan(client: SupabaseClient, ownerId: string, wsId: string | null, projectId: string, raw: unknown): Promise<WriteResult> {
  const plan = sanitizeCreativePlan({ ...(raw as object), updatedAt: new Date().toISOString() });
  if (!plan) return { ok: false, reason: "invalid" };
  const { data, error } = await scopeToWorkspace(client.from("studio_projects").update({ creative_plan: plan }).eq("user_id", ownerId).eq("id", projectId), wsId).select("id");
  if (error) return { ok: false, reason: isMissingColumnError(error) ? "not_set_up" : "failed" };
  if (!data?.length) return { ok: false, reason: "missing" };
  return { ok: true, plan };
}
