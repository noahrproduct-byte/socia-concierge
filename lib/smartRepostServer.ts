// Storage for the smart reposting setting (supabase/repost-settings.sql).
// Read with the person's own client (owner-select policy); written only by
// SOCIA's server with the service role. A missing table reads as "off".
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeRepostSettings, REPOST_DEFAULTS, type RepostSettings } from "./smartRepost";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const scoped = (q: any, ownerId: string, workspaceId: string | null) => {
  const base = q.eq("user_id", ownerId);
  return workspaceId ? base.eq("workspace_id", workspaceId) : base.is("workspace_id", null);
};

/** The brand's setting; `stored: false` when the table isn't there yet (the setting can't be turned on). */
export async function readRepostSettings(client: Supa, ownerId: string, workspaceId: string | null): Promise<{ settings: RepostSettings; stored: boolean }> {
  const { data, error } = await scoped(client.from("repost_settings").select("enabled, min_age_days, gap_days, platforms"), ownerId, workspaceId).maybeSingle();
  if (error) return { settings: REPOST_DEFAULTS, stored: false };
  return { settings: data ? normalizeRepostSettings(data) : REPOST_DEFAULTS, stored: true };
}

export async function writeRepostSettings(svc: Supa, ownerId: string, workspaceId: string | null, viewerId: string, next: RepostSettings, now = new Date()): Promise<RepostSettings | null> {
  const s = normalizeRepostSettings(next);
  const row = { user_id: ownerId, workspace_id: workspaceId, enabled: s.enabled, min_age_days: s.minAgeDays, gap_days: s.gapDays, platforms: s.platforms, updated_by: viewerId, updated_at: now.toISOString() };
  const { data: existing, error: readErr } = await scoped(svc.from("repost_settings").select("id"), ownerId, workspaceId).maybeSingle();
  if (readErr) return null;
  const { error } = existing
    ? await svc.from("repost_settings").update(row).eq("id", (existing as { id: string }).id)
    : await svc.from("repost_settings").insert(row);
  return error ? null : s;
}
