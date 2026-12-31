// Reads what each account has done for the admin sign-ups page
// (lib/signupSteps.ts). Service role. Server only: never import this from a
// client component. No tokens are read, only who has a row.
import { createServiceClient } from "./supabase/service";
import { loadUsersFacts } from "./adminUsersLoad";
import { readAllPages } from "./adminUsers";
import type { SetupFact, SignupFacts } from "./signupSteps";

const PER_PAGE = 1000;
type Svc = NonNullable<ReturnType<typeof createServiceClient>>;
type Row = Record<string, string | null>;

/** Every row of a table, or null when any page of it couldn't be read. */
async function rows(svc: Svc, table: string, cols: string, event?: { name: string; has?: string }): Promise<Row[] | null> {
  const all = await readAllPages<{ key: string; row: Row }>(async (page) => {
    const from = (page - 1) * PER_PAGE;
    let q = svc.from(table).select(cols, { count: "exact" });
    if (event) q = q.eq("name", event.name);
    if (event?.has) q = q.not(event.has, "is", null);
    const { data, error, count } = await q.order("user_id").range(from, from + PER_PAGE - 1);
    if (error) return null;
    return { items: ((data ?? []) as unknown as Row[]).map((row, i) => ({ key: String(from + i), row })), total: count ?? null };
  }, (r) => r.key);
  return all && all.map((r) => r.row);
}

const ids = (list: Row[] | null) => list && new Set(list.map((r) => r.user_id).filter((v): v is string => Boolean(v)));
const union = (sets: (Set<string> | null)[]) => (sets.some((s) => s == null) ? null : new Set(sets.flatMap((s) => [...s!])));

export async function loadSignupFacts(): Promise<SignupFacts & { configured: boolean }> {
  const svc = createServiceClient();
  if (!svc) return { configured: false, users: null, profiles: null, connected: null, setup: null, planned: null, checkout: null, members: null };

  const [base, niches, ig, fb, yt, tt, setup, plans, firstPlans, checkout, members] = await Promise.all([
    loadUsersFacts(),
    rows(svc, "profiles", "user_id, niche"),
    rows(svc, "instagram_connections", "user_id"),
    rows(svc, "facebook_connections", "user_id, connection_status"),
    rows(svc, "youtube_connections", "user_id"),
    rows(svc, "tiktok_connections", "user_id"),
    rows(svc, "onboarding_state", "user_id, step, completed_at, updated_at"),
    rows(svc, "plans", "user_id"),
    rows(svc, "product_events", "user_id", { name: "initial_plan" }),
    rows(svc, "product_events", "user_id", { name: "checkout_started", has: "props->>plan" }),
    rows(svc, "workspace_members", "user_id"),
  ]);

  const nicheBy = new Map((niches ?? []).map((n) => [n.user_id, n.niche]));
  return {
    configured: true,
    users: base.users,
    profiles: base.profiles && niches && base.profiles.map((p) => ({ ...p, niche: nicheBy.get(p.userId) ?? null })),
    // A Facebook row can exist while the person is still choosing a Page.
    connected: union([ids(ig), ids(fb && fb.filter((r) => r.connection_status === "connected")), ids(yt), ids(tt)]),
    setup: setup && setup.map((r): SetupFact => ({ userId: r.user_id ?? "", step: r.step ?? "", completedAt: r.completed_at, updatedAt: r.updated_at ?? "" })),
    planned: union([ids(plans), ids(firstPlans)]),
    checkout: ids(checkout),
    members: ids(members),
  };
}
