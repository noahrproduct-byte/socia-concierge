// The cost ledger's writes (supabase/cost-ledger.sql), through the service
// role. Every function here is best effort: it never throws into the request
// or job it describes, and before cost-ledger.sql has run it does nothing and
// lets the caller go ahead (logged once per process, like lib/aiSpend.ts).
//
// Reservations (reserveCost, settleCost, releaseCost, markUncertain) are the
// primitives a later slice will put in front of expensive jobs; nothing calls
// them in front of a customer action yet. A reservation that can't be written
// (no table, no service key, a database error) comes back allowed with no row,
// so the caller decides whether that is acceptable. Server only.

import { createServiceClient } from "@/lib/supabase/service";
import { costRow, type CostCeilings, type CostEntry, type CostStatus, type CostUnits, cleanUnits } from "./core";

type Err = { message?: string; code?: string } | null | undefined;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

let warned = false;
/** The table or a function isn't there yet (cost-ledger.sql not run). */
export const ledgerMissing = (e: Err) => Boolean(e && (e.code === "42P01" || e.code === "42883" || e.code === "PGRST205" || e.code === "PGRST202" || /cost_ledger|socia_cost_|does not exist|Could not find/i.test(e.message ?? "")));

function note(e: Err | unknown): void {
  if (warned) return;
  warned = true;
  const err = e as Err;
  if (ledgerMissing(err)) console.error("[cost-ledger] not recorded until supabase/cost-ledger.sql has run");
  else console.error("[cost-ledger] not recorded:", err?.message ?? e);
}

/** For tests: forget that the missing table was already reported. */
export const resetLedgerWarning = () => { warned = false; };

/** The first row of a set-returning function's answer, however the client shapes it. */
const first = <T>(data: unknown): T | null => (Array.isArray(data) ? (data[0] as T) ?? null : ((data as T) ?? null));

async function call<T>(fn: string, args: Record<string, unknown>, svc: Svc | null): Promise<T | null> {
  const client = svc ?? createServiceClient();
  if (!client) return null;
  try {
    const { data, error } = await client.rpc(fn, args);
    if (error) { note(error); return null; }
    return first<T>(data);
  } catch (e) {
    note(e);
    return null;
  }
}

export type Recorded = { id: string; created: boolean } | null;

/** Record a finished provider call (settled). A repeat with the same key adds nothing. Null when it couldn't be recorded. */
export async function recordCost(e: CostEntry, svc: Svc | null = null): Promise<Recorded> {
  try {
    const { micros, ...row } = costRow(e);
    const r = await call<{ entry_id: string; created: boolean }>("socia_cost_record", { ...row, p_micros: micros }, svc);
    return r?.entry_id ? { id: r.entry_id, created: Boolean(r.created) } : null;
  } catch (err) {
    note(err);
    return null;
  }
}

export type Reservation =
  | { allowed: true; id: string; created: boolean }
  /** Not written (before cost-ledger.sql, no service key, a database error): nothing was checked. */
  | { allowed: true; id: null; created: false; unrecorded: true }
  | { allowed: false; refused: "account_ceiling" | "system_ceiling"; periodMicros: number };

/**
 * Set `e.micros` aside before a provider call, unless it would take the
 * owner's (or everyone's) settled plus pending cost for the period past a
 * ceiling. A repeat with the same key returns the first reservation.
 */
export async function reserveCost(e: CostEntry, ceilings: CostCeilings = {}, svc: Svc | null = null): Promise<Reservation> {
  const unrecorded = { allowed: true, id: null, created: false, unrecorded: true } as const;
  try {
    const { micros, ...row } = costRow(e);
    const cap = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
    const r = await call<{ entry_id: string | null; created: boolean; refused: string | null; period_micros: number | string | null }>("socia_cost_reserve", {
      ...row, p_reserve_micros: micros,
      p_account_ceiling: cap(ceilings.accountMicros), p_system_ceiling: cap(ceilings.systemMicros), p_period: ceilings.period ?? "month",
    }, svc);
    if (!r) return unrecorded;
    if (r.refused === "account_ceiling" || r.refused === "system_ceiling") return { allowed: false, refused: r.refused, periodMicros: Number(r.period_micros ?? 0) };
    return r.entry_id ? { allowed: true, id: r.entry_id, created: Boolean(r.created) } : unrecorded;
  } catch (err) {
    note(err);
    return unrecorded;
  }
}

export type Moved = { id: string; status: CostStatus; changed: boolean } | null;

async function moveTo(fn: string, id: string | null | undefined, args: Record<string, unknown>, svc: Svc | null): Promise<Moved> {
  if (!id) return null;
  try {
    const r = await call<{ entry_id: string; entry_status: CostStatus; changed: boolean }>(fn, { p_id: id, ...args }, svc);
    return r?.entry_id ? { id: r.entry_id, status: r.entry_status, changed: Boolean(r.changed) } : null;
  } catch (err) {
    note(err);
    return null;
  }
}

/** A reservation's actual cost. Settling twice changes nothing; a released one stays released. */
export const settleCost = (id: string | null | undefined, micros: number, units?: CostUnits, credits?: number | null, svc: Svc | null = null): Promise<Moved> =>
  moveTo("socia_cost_settle", id, { p_micros: Math.max(0, Math.round(Number.isFinite(micros) ? micros : 0)), p_units: units ? cleanUnits(units) : null, p_credits: credits ?? null }, svc);

/** The call never reached the provider: nothing was paid. */
export const releaseCost = (id: string | null | undefined, units?: CostUnits, svc: Svc | null = null): Promise<Moved> =>
  moveTo("socia_cost_release", id, { p_units: units ? cleanUnits(units) : null }, svc);

/** The outcome is unknown (a timeout after sending): the reservation keeps counting until someone settles or releases it. */
export const markUncertain = (id: string | null | undefined, units?: CostUnits, svc: Svc | null = null): Promise<Moved> =>
  moveTo("socia_cost_mark_uncertain", id, { p_units: units ? cleanUnits(units) : null }, svc);

export type PendingRow = {
  id: string; created_at: string; user_id: string | null; provider: string; feature: string; status: "reserved" | "uncertain";
  reserved_micro_usd: number; ref_kind: string | null; ref_id: string | null; idempotency_key: string | null;
};

/** Reservations still open (reserved or uncertain), oldest first, optionally older than `olderThan`. Empty when unreadable. */
export async function pendingReservations(opts: { olderThan?: Date; limit?: number } = {}, svc: Svc | null = null): Promise<PendingRow[]> {
  const client = svc ?? createServiceClient();
  if (!client) return [];
  try {
    let q = client.from("cost_ledger")
      .select("id, created_at, user_id, provider, feature, status, reserved_micro_usd, ref_kind, ref_id, idempotency_key")
      .in("status", ["reserved", "uncertain"]);
    if (opts.olderThan) q = q.lt("created_at", opts.olderThan.toISOString());
    const { data, error } = await q.order("created_at", { ascending: true }).limit(Math.min(500, Math.max(1, opts.limit ?? 100)));
    if (error) { note(error); return []; }
    return ((data ?? []) as PendingRow[]).map((r) => ({ ...r, reserved_micro_usd: Number(r.reserved_micro_usd) }));
  } catch (e) {
    note(e);
    return [];
  }
}
