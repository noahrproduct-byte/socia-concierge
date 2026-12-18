// What a Meta deauthorize / data deletion request actually removes.
//
// Meta identifies the person only by the id its own app knows: the
// Instagram-scoped user id for the Instagram app, or the app-scoped Facebook
// user id for Facebook Login. SOCIA stores the former on every Instagram
// connection (ig_user_id) and the latter on the Facebook connection
// (fb_user_id, captured at connect time). Everything keyed to those ids is
// deleted: tokens, the synced snapshot, daily account history and, for
// Facebook, the Page connection and its daily history. Nothing is estimated
// or kept "just in case".
//
// Runs with the service role because the request carries no user session.

import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { isMissing } from "./autopilot/server";
import { dropCommenters } from "./contacts/server";
import { dropExperimentPosts } from "./growthEngine/store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export type DeletionResult = { removed: Record<string, number>; confirmationCode: string };

export async function deleteMetaUserData(supabase: Supa, platformUserId: string, source: "instagram" | "facebook" | "unknown"): Promise<DeletionResult> {
  const removed: Record<string, number> = {};
  /** False when any step failed: the request is then recorded as incomplete, never as done. A table or column an older database doesn't have is nothing to remove. */
  let complete = true;
  const step = async (name: string, run: () => PromiseLike<number>): Promise<boolean> => {
    try {
      removed[name] = (removed[name] ?? 0) + (await run());
      return true;
    } catch (e) {
      removed[name] ??= 0;
      return isMissing(e) || (complete = false);
    }
  };
  /** Rows deleted from a table where a column is one of these values. */
  const drop = (table: string, column: string, values: string[], platform?: string) => step(table, async () => {
    if (!values.length) return 0;
    let q = supabase.from(table).delete({ count: "exact" }).in(column, values);
    if (platform) q = q.eq("platform", platform);
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  });
  const id = platformUserId.trim();
  if (!id) return { removed, confirmationCode: newCode() };

  // Instagram-scoped id: connections and the snapshots derived from them.
  await drop("instagram_connections", "ig_user_id", [id]);
  await drop("account_snapshots", "ig_user_id", [id]);
  await drop("reel_history", "ig_user_id", [id]);
  await drop("platform_snapshots", "account_id", [id], "instagram");
  // Experiment test posts' numbers (lib/growthEngine/store.ts).
  await step("growth_experiment_posts", () => dropExperimentPosts(null, "instagram", [id], supabase));
  // People who commented on that account's posts, as SOCIA recorded them (lib/contacts).
  await step("contacts", () => dropCommenters(supabase, id, null));

  // Facebook-scoped id: the Page connection captured with that user id.
  // The column may not exist on older schemas; there is then nothing to find.
  if (source !== "instagram") {
    let pageIds: string[] = [];
    const found = await step("facebook_connections", async () => {
      const { data, error } = await supabase.from("facebook_connections").select("page_id").eq("fb_user_id", id);
      if (error) throw error;
      pageIds = ((data ?? []) as { page_id?: string | null }[]).flatMap((p) => (p.page_id ? [p.page_id] : []));
      return 0;
    });
    const history = await drop("platform_snapshots", "account_id", pageIds, "facebook");
    const tests = await step("growth_experiment_posts", () => dropExperimentPosts(null, "facebook", pageIds, supabase));
    if (found && history && tests) await drop("facebook_connections", "fb_user_id", [id]);
    // The Page's id is what finds the rest, so its row stays until that is gone, without the tokens or anything synced.
    else await supabase.from("facebook_connections").update({ access_token: null, pending_pages: null, profile: null, media: null, connection_status: "expired" }).eq("fb_user_id", id).then(() => null, () => null);
  }

  const confirmationCode = newCode();
  if (!complete) console.error("Meta data deletion incomplete: some records could not be removed", { code: confirmationCode, source });
  try {
    await supabase.from("meta_deletion_requests").insert({
      code: confirmationCode, platform: source, platform_user_id: id, removed, status: complete ? "completed" : "incomplete",
      requested_at: new Date().toISOString(), completed_at: complete ? new Date().toISOString() : null,
    });
  } catch {
    /* the status table is optional; the deletion itself already happened */
  }
  return { removed, confirmationCode };
}

/** A 20-hex-character code Meta and the user can quote back. */
export function newCode(): string {
  return randomBytes(10).toString("hex");
}

export async function readDeletionStatus(supabase: Supa, code: string): Promise<{ status: string; requestedAt: string | null; completedAt: string | null; removed: Record<string, number> } | null> {
  try {
    const { data, error } = await supabase.from("meta_deletion_requests").select("status, requested_at, completed_at, removed").eq("code", code).maybeSingle();
    if (error || !data) return null;
    return { status: data.status ?? "completed", requestedAt: data.requested_at ?? null, completedAt: data.completed_at ?? null, removed: (data.removed as Record<string, number>) ?? {} };
  } catch {
    return null;
  }
}
