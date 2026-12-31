// Which terms a running trial started under (lib/trial.ts). The profile holds a trial's
// end but not its start; the start is when the webhook recorded the subscription's
// creation (billing_events, supabase/billing.sql). Asked only for an account in a trial.
// Once every trial started before the three-day terms went live has ended (a week after
// the release), this file and OLD_TRIAL can go. Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isOldTrial } from "./trial";

/** Whether this account's trial keeps the seven-day terms. When the start can't be read, the time left decides. Never throws. */
export async function onOldTrial(svc: SupabaseClient | null, userId: string, trialEnd: string | null | undefined, now: number = Date.now()): Promise<boolean> {
  if (!trialEnd) return false;
  if (isOldTrial(trialEnd, null, now)) return true;
  if (!svc) return false;
  try {
    const { data, error } = await svc.from("billing_events").select("received_at").eq("user_id", userId).eq("type", "customer.subscription.created").order("received_at", { ascending: false }).limit(1);
    if (error) throw new Error(error.message);
    return isOldTrial(trialEnd, (data?.[0] as { received_at?: string } | undefined)?.received_at ?? null, now);
  } catch (e) {
    console.error("[trial] the trial's start couldn't be read:", (e as Error)?.message ?? e);
    return false;
  }
}
