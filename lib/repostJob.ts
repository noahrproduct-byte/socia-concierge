// The weekly "Suggest only" repost job (app/api/jobs/repost-suggestions, supabase/repost-suggestions-cron.sql).
// For each brand that turned on both Suggest posts to share again AND Suggest to Calendar, it makes at most ONE repost
// DRAFT per run, through the same copy as the Reuse video button (lib/repurposeDraft.ts: no model, original caption).
// It never schedules, never publishes and never picks a post the guards in lib/smartRepost.ts leave out. A brand that
// already has an unapproved repost draft from the last 8 days gets no second one. Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getEntitlements, canUseFeature } from "./entitlements";
import { getIgSnapshot } from "./instagramSync";
import { getFbSnapshot } from "./facebookSync";
import { scopeToWorkspace } from "./workspaces";
import { loadRepurposeAndReposts } from "./repurposeLoad";
import { createRepurposeDraft } from "./repurposeDraft";
import { normalizeRepostSettings } from "./smartRepost";
import type { TtVideo } from "./tiktokAuth";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

const DAY = 86_400_000;
export const SUGGESTION_GAP_DAYS = 8;

export type RepostJobResult = { brands: number; drafts: number; skipped: Record<string, number> };

/** A brand gets a new suggestion only when none is still waiting. Pure, so the rule is tested. */
export function suggestionDue(waitingDrafts: { created_at: string }[], now: number): boolean {
  return !waitingDrafts.some((d) => now - new Date(d.created_at).getTime() < SUGGESTION_GAP_DAYS * DAY);
}

export async function runRepostSuggestions(svc: Supa, now: Date, budgetMs: number): Promise<RepostJobResult> {
  const out: RepostJobResult = { brands: 0, drafts: 0, skipped: {} };
  const skip = (why: string) => { out.skipped[why] = (out.skipped[why] ?? 0) + 1; };
  const started = Date.now();
  const { data: rows, error } = await svc.from("repost_settings").select("user_id, workspace_id, enabled, min_age_days, gap_days, platforms, calendar_drafts").eq("enabled", true).eq("calendar_drafts", true).limit(200);
  if (error) { skip("settings_unreadable"); return out; }
  for (const r of (rows ?? []) as { user_id: string; workspace_id: string | null }[]) {
    if (Date.now() - started > budgetMs) { skip("time_budget"); break; }
    out.brands++;
    const settings = normalizeRepostSettings(r);
    const ownerId = r.user_id, wsId = r.workspace_id;
    try {
      if (!canUseFeature(await getEntitlements(svc, ownerId), "repurposing")) { skip("plan"); continue; }
      const { data: waiting } = await scopeToWorkspace(
        svc.from("scheduled_posts").select("created_at").eq("user_id", ownerId).eq("source", "repurpose").eq("status", "draft")
          .gte("created_at", new Date(now.getTime() - SUGGESTION_GAP_DAYS * DAY).toISOString()),
        wsId,
      );
      if (!suggestionDue((waiting ?? []) as { created_at: string }[], now.getTime())) { skip("draft_waiting"); continue; }
      const [snap, fb, tt] = await Promise.all([
        getIgSnapshot(svc, ownerId, wsId).catch(() => null),
        getFbSnapshot(svc, ownerId, wsId ?? undefined).catch(() => null),
        scopeToWorkspace(svc.from("tiktok_connections").select("videos").eq("user_id", ownerId), wsId).limit(1).then((x) => (x.data ?? [])[0] ?? null, () => null),
      ]);
      const live = Boolean(snap && snap.followers_count != null);
      const { reposts } = await loadRepurposeAndReposts(svc, ownerId, wsId, {
        igMedia: live ? snap!.media ?? [] : null, fbPosts: fb?.status === "connected" ? fb.posts : null,
        ttVideos: tt && Array.isArray(tt.videos) ? (tt.videos as TtVideo[]) : null, now: now.getTime(), repost: settings, repurpose: false,
      });
      const pick = reposts[0];
      if (!pick) { skip("nothing_eligible"); continue; }
      // A draft only: createRepurposeDraft saves status "draft" with no time and nothing is sent to a platform.
      const made = await createRepurposeDraft({ client: svc, storage: svc, ownerId, viewerId: ownerId, wsId, source: pick.ref, platforms: pick.targets });
      if ("error" in made) { skip("draft_failed"); continue; }
      out.drafts++;
    } catch (e) {
      console.error("[repost-suggestions] brand skipped:", e instanceof Error ? e.message : e);
      skip("error");
    }
  }
  return out;
}
