// Credits on the server: balance, the monthly grant, spend, refund and
// top-up, each one call to a locking function in supabase/ai-studio.sql.
// Service role only; every caller has already checked who is asking.
import { createServiceClient } from "@/lib/supabase/service";
import { monthKey } from "@/lib/aiSpend";
import { planCredits } from "./config";
import { bonusCredits } from "@/lib/referrals/core";
import { trialCredits, trialStart } from "@/lib/trial";
import type { PlanId } from "@/lib/plans";

/** What a spend paid for: a Clipper or AI Studio job, or one AI action (an Ask SOCIA answer, a rating...). */
export type CreditRef = { kind: "clip_job" | "generation_job" | "action" | "autopilot"; id: string };

export class CreditsError extends Error {
  constructor(public code: "insufficient_credits" | "unavailable", message: string, public balance: number | null = null) {
    super(message);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

const svcOrThrow = (): Svc => {
  const svc = createServiceClient();
  if (!svc) throw new CreditsError("unavailable", "Credits are unavailable right now (server key missing).");
  return svc;
};

const isMissing = (e: { message?: string; code?: string } | null | undefined) =>
  Boolean(e && (e.code === "42P01" || e.code === "PGRST202" || /does not exist|Could not find/i.test(e.message ?? "")));

/** Who the credits are for: a plan, or an account's entitlements (its plan, invitations, the price it pays and whether it is in a trial). */
export type CreditPlan = PlanId | { plan: PlanId; invites?: number; priceCents?: number | null; trial?: boolean; oldTrial?: boolean; trialEnd?: string | null };

/**
 * This month's credits: the plan's for the price paid (lib/credits/config.ts), plus what counting invitations
 * add (lib/referrals/core.ts). A free trial gets its own credits until its first payment (lib/trial.ts); the
 * grant then tops the month up to the plan's, since a bigger allowance adds the difference.
 */
export function monthlyCredits(who: CreditPlan, invites = 0): number {
  const w = typeof who === "string" ? { plan: who, invites, priceCents: null, trial: false, oldTrial: false } : who;
  const plan = planCredits(w.plan, w.priceCents);
  return (w.trial ? Math.min(trialCredits(w.oldTrial), plan) : plan) + bonusCredits(w.invites ?? invites);
}

/**
 * This month's credits used before a trial on today's terms started, which the grant puts back: the trial
 * promises TRIAL_CREDITS to try it, and the month's grant only fills up to an amount. Never more than the month
 * had granted by then (top-ups aren't the plan's). They count in the month's total, so the first payment's
 * top-up is that much smaller. Free's month is 300 credits, and 75 for each of up to five invitations, so this is
 * at most 675 credits ($4.50 of AI) for a trial that is never paid; work spent before the start and refunded after
 * it comes on top, since that refund goes back to the balance as well. 0 for everyone else. Throws when it can't be read.
 */
async function usedBeforeTrial(svc: Svc, ownerId: string, who: CreditPlan, now: Date): Promise<number> {
  const start = typeof who === "string" ? null : trialStart(who);
  const month = `${monthKey(now)}T00:00:00.000Z`;
  if (!start || start.toISOString() <= month) return 0;
  const { data, error } = await svc.from("credit_ledger").select("kind, amount").eq("user_id", ownerId)
    .in("kind", ["grant", "spend", "refund"]).gte("created_at", month).lt("created_at", start.toISOString()).limit(1000);
  if (error) throw new Error(error.message);
  const sum = (kinds: string[]) => ((data ?? []) as { kind: string; amount: number }[]).reduce((n, r) => (kinds.includes(r.kind) ? n + r.amount : n), 0);
  return Math.max(0, Math.min(sum(["grant"]), -sum(["spend", "refund"])));
}

/**
 * The owner's balance after this month's credits have been granted (the
 * grant is idempotent, so reading the balance is also what fills it on the
 * first of the month; with supabase/credits-monthly.sql it also expires last
 * month's unused credits and tops the month up after an upgrade). null when
 * the credit tables are not installed.
 */
export async function creditBalance(ownerId: string, who: CreditPlan, now = new Date(), invites = 0): Promise<number | null> {
  const svc = svcOrThrow();
  // Unreadable: the smaller allowance now, the rest with a later call (the grant never takes credits away).
  const before = await usedBeforeTrial(svc, ownerId, who, now).catch((e) => { console.error("[credits] what came before the trial couldn't be read:", (e as Error)?.message ?? e); return 0; });
  const allowance = monthlyCredits(who, invites) + before;
  const { data, error } = await svc.rpc("socia_credit_grant", { p_user: ownerId, p_amount: allowance, p_month: monthKey(now) });
  if (error) {
    if (isMissing(error)) return null;
    throw new CreditsError("unavailable", `Credits could not be read: ${error.message}`);
  }
  return typeof data === "number" ? data : Number(data ?? 0);
}

/** Take credits for a job. Throws CreditsError("insufficient_credits") with the balance when short. */
export async function spendCredits(ownerId: string, amount: number, ref: CreditRef, note?: string): Promise<number> {
  const svc = svcOrThrow();
  const { data, error } = await svc.rpc("socia_credit_spend", { p_user: ownerId, p_amount: amount, p_ref_kind: ref.kind, p_ref_id: ref.id, p_note: note ?? null });
  if (error) {
    if (/insufficient_credits/.test(error.message ?? "")) {
      const bal = Number(/balance (\d+)/.exec(error.details ?? error.message ?? "")?.[1] ?? NaN);
      throw new CreditsError("insufficient_credits", "Not enough credits for this.", Number.isFinite(bal) ? bal : null);
    }
    throw new CreditsError("unavailable", `Credits could not be spent: ${error.message}`);
  }
  return Number(data ?? 0);
}

/** Give a failed job's credits back. Idempotent; never throws (the job's failure is already recorded). */
export async function refundCredits(ownerId: string, ref: CreditRef, note?: string): Promise<number | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  const { data, error } = await svc.rpc("socia_credit_refund", { p_user: ownerId, p_ref_kind: ref.kind, p_ref_id: ref.id, p_note: note ?? null });
  if (error) {
    console.error("[credits] refund failed:", error.message);
    return null;
  }
  return Number(data ?? 0);
}

/** A paid top-up, keyed by the Stripe payment so a retried webhook adds it once. */
export async function topupCredits(ownerId: string, amount: number, paymentId: string, note?: string): Promise<number> {
  const svc = svcOrThrow();
  const { data, error } = await svc.rpc("socia_credit_topup", { p_user: ownerId, p_amount: amount, p_payment_id: paymentId, p_note: note ?? null });
  if (error) throw new CreditsError("unavailable", `Top-up could not be recorded: ${error.message}`);
  return Number(data ?? 0);
}

export type LedgerEntry = { id: number; kind: string; amount: number; balance_after: number; ref_kind: string | null; ref_id: string | null; note: string | null; created_at: string };

/** The owner's last movements, newest first. */
export async function recentLedger(client: Svc, ownerId: string, limit = 20): Promise<LedgerEntry[]> {
  const { data, error } = await client
    .from("credit_ledger")
    .select("id, kind, amount, balance_after, ref_kind, ref_id, note, created_at")
    .eq("user_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []) as LedgerEntry[];
}
