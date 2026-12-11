import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { SIGNUPS_OPEN, madeAfterClose } from "@/lib/signups";

// The server half of closed sign-ups (lib/signups.ts holds the switch and the
// rules the browser may read).

const LIVE_SUBSCRIPTION = ["active", "trialing", "past_due"];

/**
 * Whether this signed-in account must be turned away: sign-ups are closed,
 * it was created after the close, and it belongs to no team workspace. A
 * failed membership read counts as no membership (only post-close accounts
 * ever reach that read, so no existing customer can be locked out by it).
 */
export async function closedOut(user: Pick<User, "id" | "created_at">, client?: SupabaseClient | null, open: boolean = SIGNUPS_OPEN): Promise<boolean> {
  if (open || !madeAfterClose(user.created_at)) return false;
  const db = client ?? createServiceClient();
  if (!db) return true;
  const [members, profile] = await Promise.all([
    db.from("workspace_members").select("workspace_id").eq("user_id", user.id).limit(1),
    db.from("profiles").select("subscription_status").eq("user_id", user.id).maybeSingle(),
  ]);
  if (!members.error && (members.data ?? []).length > 0) return false;
  // Only Stripe can set subscription_status (socia_protect_plan_columns), so
  // a paying account is let in. Nothing the account can write itself counts.
  const p = profile.error ? null : (profile.data as { subscription_status?: string | null } | null);
  if (LIVE_SUBSCRIPTION.includes(p?.subscription_status ?? "")) return false;
  return true;
}
