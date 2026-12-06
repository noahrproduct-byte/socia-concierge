import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";

// Whether new people can create a SOCIA account. Closed on 2026-12-06 (Noah):
// every "Get started" button leads to the waitlist, /signup sends people
// there, and the log-in page's magic link no longer offers to create accounts.
// Supabase can still create an auth user (a first Google sign-in, or its
// public sign-up API), so the server is what enforces it: an account created
// after SIGNUPS_CLOSED_AT that isn't a member of a team workspace is signed
// out at /auth/callback and before the app or onboarding (closedOut). Accounts
// from before the close log in as always, and a real team invite still lets a
// new person in (accepting it makes them a member).
// To reopen sign-ups, set SIGNUPS_OPEN to true.
export const SIGNUPS_OPEN = false;
export const SIGNUPS_CLOSED_AT = "2026-12-06T03:20:00Z";

/** Where a signed-out "start" button goes, and what it says. */
export const START_HREF = SIGNUPS_OPEN ? "/signup" : "/waitlist";
export const START_LABEL = SIGNUPS_OPEN ? "Get started free" : "Join the waitlist";

/** Where a closed-out account is sent: a route that signs it out, then the waitlist. */
export const CLOSED_OUT_PATH = "/auth/closed";

/** A ?next= path that comes from a team invite link. Only the shape: the invite page checks the token. */
export function isInvitePath(next: string | null | undefined): boolean {
  return typeof next === "string" && /^\/invite\/[^/?#]+$/.test(next);
}

/** An account created once sign-ups had closed. */
export function madeAfterClose(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && t >= Date.parse(SIGNUPS_CLOSED_AT);
}

/**
 * Whether this signed-in account must be turned away: sign-ups are closed,
 * it was created after the close, and it belongs to no team workspace. A
 * failed membership read counts as no membership (only post-close accounts
 * ever reach that read, so no existing customer can be locked out by it).
 */
export async function closedOut(user: Pick<User, "id" | "created_at">, client?: SupabaseClient | null): Promise<boolean> {
  if (SIGNUPS_OPEN || !madeAfterClose(user.created_at)) return false;
  const db = client ?? createServiceClient();
  if (!db) return true;
  const { data, error } = await db.from("workspace_members").select("workspace_id").eq("user_id", user.id).limit(1);
  if (error) return true;
  return (data ?? []).length === 0;
}
