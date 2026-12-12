// What Autopilot's work really costs, from the cost ledger every paid call already writes to (lib/costLedger): each
// discovery pass and each video build runs under a cost context naming it (`ref`), so the ledger rows of one build can
// be added up by provider. Nothing here prices anything or changes a credit amount: it measures, so the 3-credit
// video price (lib/credits/config.ts video_builds) can be checked against real numbers. Also the background limit on
// discovery passes per brand per day. Pure apart from the loader.
import type { SupabaseClient } from "@supabase/supabase-js";
import { countedMicros, type CostStatus } from "@/lib/costLedger/core";
import { CREDIT_USD, creditsForUsd } from "@/lib/credits/config";
import type { BrandMemory } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** The cost ledger's reference for one build attempt: the same id as its credit spend (creditRefId). */
export const buildCostRef = (creditRef: string) => ({ kind: "autopilot_build", id: creditRef.slice(0, 120) });
/** The cost ledger's reference for one discovery pass of a brand. */
export const discoverCostRef = (ownerId: string, brand: string, at: Date) => ({ kind: "autopilot_discover", id: `${ownerId}:${brand}:${at.getTime()}`.slice(0, 120) });

export type CostRow = { provider: string; status: CostStatus; reserved_micro_usd: number | string; micro_usd: number | string | null; cost_unknown?: boolean | null };

export type MeasuredCost = {
  /** What the calls cost (settled), or were held at (reserved or uncertain), in millionths of a dollar. */
  micros: number;
  byProvider: { provider: string; micros: number; calls: number }[];
  /** Calls not settled yet: the figure is an upper estimate until they are. */
  pending: number;
  calls: number;
};

const num = (v: number | string | null | undefined): number => (typeof v === "number" ? v : Number(v ?? 0)) || 0;

/** The rows of one reference added up by provider. Pure. */
export function sumCost(rows: CostRow[]): MeasuredCost {
  const by = new Map<string, { micros: number; calls: number }>();
  let micros = 0, pending = 0;
  for (const r of rows) {
    const m = countedMicros({ status: r.status, reserved_micro_usd: num(r.reserved_micro_usd), micro_usd: r.micro_usd == null ? null : num(r.micro_usd), cost_unknown: Boolean(r.cost_unknown) });
    if (r.status === "reserved" || r.status === "uncertain" || r.cost_unknown) pending++;
    micros += m;
    const e = by.get(r.provider) ?? { micros: 0, calls: 0 };
    e.micros += m; e.calls++;
    by.set(r.provider, e);
  }
  return { micros, pending, calls: rows.length, byProvider: Array.from(by, ([provider, v]) => ({ provider, ...v })).sort((a, b) => b.micros - a.micros) };
}

/** The ledger rows of one reference. Null when the ledger can't be read (never a cost of 0). */
export async function costOf(svc: Supa, ref: { kind: string; id: string }): Promise<MeasuredCost | null> {
  const { data, error } = await svc.from("cost_ledger").select("provider, status, reserved_micro_usd, micro_usd, cost_unknown").eq("ref_kind", ref.kind).eq("ref_id", ref.id).limit(500);
  if (error) return null;
  return sumCost((data ?? []) as CostRow[]);
}

/**
 * How a measured build compares with what it is charged. `breakEvenCredits` is what the existing pricing rule
 * (creditsForUsd: cost times the margin, in credits) would give for this cost. A comparison for Noah, never applied.
 */
export function compareWithPrice(c: MeasuredCost, chargedCredits: number): { usd: number; chargedUsd: number; ruleCredits: number; covered: boolean } {
  const usd = c.micros / 1_000_000;
  return { usd, chargedUsd: chargedCredits * CREDIT_USD, ruleCredits: creditsForUsd(usd), covered: creditsForUsd(usd) <= chargedCredits };
}

/** The most discovery passes one brand runs in a UTC day, whatever the footage does (a background limit). */
export const MAX_PASSES_PER_DAY = 8;

/** Whether another discovery pass may run today, and the counter to save when it does. Pure. */
export function passAllowed(m: Pick<BrandMemory, "passes">, now = new Date()): { ok: boolean; next: { day: string; n: number } } {
  const day = now.toISOString().slice(0, 10);
  const n = m.passes?.day === day ? m.passes.n : 0;
  return { ok: n < MAX_PASSES_PER_DAY, next: { day, n: n + 1 } };
}

/**
 * Whether a measured build can be judged: the ledger must hold a row for every AI request the run sent, all
 * settled. The ledger tags a call with its reference only through a guard reservation (lib/costLedger/guard.ts), so
 * with the guard off, the ledger functions missing or a slow reservation a call is missing; then there is no figure
 * and no verdict, never a $0 "covered". Pure.
 */
export function measureVerdict(c: MeasuredCost, sentCalls: number, chargedCredits: number): { complete: true; cmp: ReturnType<typeof compareWithPrice> } | { complete: false; why: string } {
  if (c.calls < sentCalls) return { complete: false, why: `the cost ledger holds ${c.calls} of the ${sentCalls} AI requests this run sent` };
  if (c.pending) return { complete: false, why: `${c.pending} of the ledger rows haven't settled yet` };
  if (!sentCalls) return { complete: false, why: "no AI request was sent" };
  return { complete: true, cmp: compareWithPrice(c, chargedCredits) };
}
