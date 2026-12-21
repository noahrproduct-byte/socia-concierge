// Reads every auth user and their profile's plan for the admin users page
// (lib/adminUsers.ts). Service role. Server only: never import this from a
// client component. Each read that fails comes back null, so the page says
// so instead of showing a wrong count.
import { createServiceClient } from "./supabase/service";
import { readAllPages, type AuthUserFact, type ProfileFact } from "./adminUsers";

const PER_PAGE = 1000;

export type UsersFacts = { users: AuthUserFact[] | null; profiles: ProfileFact[] | null; configured: boolean };

export async function loadUsersFacts(): Promise<UsersFacts> {
  const svc = createServiceClient();
  if (!svc) return { users: null, profiles: null, configured: false };

  const [users, profiles] = await Promise.all([
    readAllPages<AuthUserFact>(async (page) => {
      const { data, error } = await svc.auth.admin.listUsers({ page, perPage: PER_PAGE });
      if (error || !data) return null;
      const total = (data as { total?: number }).total;
      return { items: data.users.map((u) => ({ id: u.id, email: u.email ?? null, createdAt: u.created_at, lastSignInAt: u.last_sign_in_at ?? null })), total: typeof total === "number" && total > 0 ? total : null };
    }, (u) => u.id),
    readAllPages<ProfileFact>(async (page) => {
      const from = (page - 1) * PER_PAGE;
      const { data, error, count } = await svc.from("profiles").select("user_id, plan, subscription_status", { count: "exact" }).order("user_id").range(from, from + PER_PAGE - 1);
      if (error) return null;
      const items = ((data ?? []) as { user_id: string; plan: string | null; subscription_status: string | null }[]).map((p) => ({ userId: p.user_id, plan: p.plan, subscriptionStatus: p.subscription_status }));
      return { items, total: count ?? null };
    }, (p) => p.userId),
  ]);

  return { users, profiles, configured: true };
}
