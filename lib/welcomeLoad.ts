// Reads for the welcome (rules: lib/welcome.ts). Read only: nothing here
// writes to a profile, to Stripe or to the billing tables. Any failure means
// "not now", so the app opens as usual and the next full load asks again.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readBillingInfo } from "@/lib/billing";
import { getStripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { confirmedAs, firstSubscriptionIsNew, welcomeSeen } from "@/lib/welcome";

/** Longest the page waits for Stripe, in the one case it is asked. */
const STRIPE_WAIT_MS = 2500;

/** People this server has already found to be earlier subscribers, so Stripe isn't asked about them on every load. */
const earlier = new Set<string>();

type Viewer = { id: string; user_metadata?: Record<string, unknown> | null };

/**
 * When this person first subscribed, ISO. The webhook's own log answers it.
 * Right after a payment the person can be back before that event is logged;
 * then Stripe is asked for the customer's subscriptions.
 */
async function firstSubscribedAt(userId: string): Promise<string | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  const { data, error } = await svc
    .from("billing_events")
    .select("received_at")
    .eq("user_id", userId)
    // any of them: a subscription older than the log still shows up in its renewals
    .like("type", "customer.subscription.%")
    .order("received_at", { ascending: true })
    .limit(1);
  const logged = ((data as { received_at?: string }[] | null) ?? [])[0]?.received_at;
  if (!error && logged) return logged;

  const stripe = getStripe();
  if (!stripe) return null;
  const { data: row } = await svc.from("profiles").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  const customer = (row as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
  if (!customer) return null;
  const subs = await stripe.subscriptions.list({ customer, status: "all", limit: 100 }, { timeout: STRIPE_WAIT_MS, maxNetworkRetries: 0 });
  const first = Math.min(...subs.data.map((s) => s.created));
  return Number.isFinite(first) ? new Date(first * 1000).toISOString() : null;
}

/** True when the welcome should play for this person now: first subscription paid or its trial started. Never throws. */
export async function welcomeDue(supabase: SupabaseClient, user: Viewer | null | undefined): Promise<boolean> {
  if (!user || welcomeSeen(user) || earlier.has(user.id)) return false;
  try {
    const as = confirmedAs(await readBillingInfo(supabase, user.id));
    if (!as) return false;
    const first = await firstSubscribedAt(user.id);
    const due = firstSubscriptionIsNew(first, as);
    // Only a payment settles it for good: a trial from before the trial date still gets the welcome when it is paid.
    if (first && !due && as === "paid") earlier.add(user.id);
    return due;
  } catch (e) {
    console.error("[welcome] could not check:", e instanceof Error ? e.message : e);
    return false;
  }
}
