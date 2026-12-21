// The admin users page (app/(app)/admin/users): every SOCIA account, newest
// first, with its plan and whether a paid subscription is live. Pure: the
// reads are in lib/adminUsersLoad.ts (server only, service role).
import { PLANS, isPlanId, type PlanId } from "./plans";

/** Stripe statuses that count as a paid subscription still running (the same set as lib/spendLoad.ts). */
export const LIVE_SUBSCRIPTION = ["active", "trialing", "past_due"] as const;

export type AuthUserFact = { id: string; email: string | null; createdAt: string; lastSignInAt: string | null };
export type ProfileFact = { userId: string; plan: string | null; subscriptionStatus: string | null };

export type UserRow = {
  id: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  /** null when the account has no profile row yet (it never finished signing in). */
  plan: PlanId | null;
  planName: string | null;
  subscriptionStatus: string | null;
  paidLive: boolean;
};

export type UsersSummary = { rows: UserRow[]; total: number; last7: number; last30: number; paidLive: number };

const DAY = 24 * 60 * 60 * 1000;

export function isLiveSubscription(status: string | null | undefined): boolean {
  return (LIVE_SUBSCRIPTION as readonly string[]).includes(status ?? "");
}

/** Joins auth users to their profiles, newest sign-up first, and counts the last 7 and 30 days. */
export function summarizeUsers(users: AuthUserFact[], profiles: ProfileFact[] | null, now: Date): UsersSummary {
  const byUser = new Map((profiles ?? []).map((p) => [p.userId, p]));
  const t = now.getTime();
  let last7 = 0;
  let last30 = 0;
  let paidLive = 0;
  const rows = users.map((u): UserRow => {
    const p = byUser.get(u.id);
    // Trimmed and lowercased, as the app's own plan read does (normalizePlan in lib/entitlements.ts).
    const stored = typeof p?.plan === "string" ? p.plan.trim().toLowerCase() : null;
    const plan = p && isPlanId(stored) ? stored : p ? "free" : null;
    const live = Boolean(p && plan && plan !== "free" && isLiveSubscription(p.subscriptionStatus));
    const age = t - Date.parse(u.createdAt);
    if (Number.isFinite(age) && age >= 0 && age < 7 * DAY) last7 += 1;
    if (Number.isFinite(age) && age >= 0 && age < 30 * DAY) last30 += 1;
    if (live) paidLive += 1;
    return {
      id: u.id,
      email: u.email,
      createdAt: u.createdAt,
      lastSignInAt: u.lastSignInAt,
      plan,
      planName: plan ? PLANS[plan].name : null,
      subscriptionStatus: p?.subscriptionStatus ?? null,
      paidLive: live,
    };
  });
  rows.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  return { rows, total: rows.length, last7, last30, paidLive };
}

export type PageResult<T> = { items: T[]; /** The server's count of all items, when it gives one. */ total?: number | null };

/**
 * Reads every page of a paged list. `page` gets a 1-based page number and
 * returns that page's items, or null when the read failed. The list ends at an
 * empty page, or once the server's total is reached, never at a merely short
 * page (a server row cap below the page size would end it early). Any failed
 * page, fewer items than the server's total, or more than `maxPages` pages
 * makes the whole read null, so a partial list is never shown as complete.
 * Items are kept once each by `key` (a sign-up mid-read can shift a row onto
 * the next page).
 */
export async function readAllPages<T>(page: (n: number) => Promise<PageResult<T> | null>, key: (item: T) => string, maxPages = 200): Promise<T[] | null> {
  const seen = new Map<string, T>();
  let total: number | null = null;
  for (let n = 1; n <= maxPages; n++) {
    const r = await page(n);
    if (r == null) return null;
    if (typeof r.total === "number" && Number.isFinite(r.total)) total = r.total;
    for (const item of r.items) if (!seen.has(key(item))) seen.set(key(item), item);
    if (r.items.length === 0 || (total != null && seen.size >= total)) {
      return total != null && seen.size < total ? null : [...seen.values()];
    }
  }
  return null;
}
