// The cost ledger's writes (supabase/cost-ledger.sql), through the service
// role. Every function here is best effort: it never throws into the request
// or job it describes.
//
// Before cost-ledger.sql has run: a call that finds the table or a function
// missing (decided by the error CODE only: 42P01, 42883, PGRST202, PGRST205)
// makes every call for the next 10 minutes skip the database entirely (no
// round trip). After that one call checks again, so the ledger starts working
// within 10 minutes of the SQL being run, with no redeploy. Any other error
// (a constraint, a lost connection) is not cached: the next call tries again.
//
// Failures are logged at most once every 10 minutes per error code, so a
// lasting problem keeps showing up in the logs without flooding them.
//
// After an account is deleted its rows stay as anonymous cost records: the
// foreign key sets user_id to null and a trigger in cost-ledger.sql clears
// workspace_id, ref_id and idempotency_key and sets owner_deleted. What is
// kept is provider, feature, model, source, job name, status, amounts, units
// and timestamps; no id of the account, its brands or its jobs.
//
// A write that arrives for an owner who no longer exists (a 23503 on user_id):
//   - a Higgsfield job's row (ref kind generation_job) is skipped quietly. It
//     is written when the job finishes, by the webhook and the poller both, so
//     a late one here is most often a second record of a row already made
//     anonymous with the account, and its key can no longer catch that. The
//     rare first-and-only finish in that instant loses one job's quote.
//   - any other row (a Vizard project, recorded once when Vizard accepts it,
//     so never a duplicate; an in-flight Claude, transcription, music, voice
//     or page call) is written once more as an anonymous row with owner_deleted set,
//     and no owner, workspace, ref id or key.
//
// Reservations (reserveCost, settleCost, releaseCost, markUncertain) are the
// primitives a later slice will put in front of expensive jobs; nothing calls
// them in front of a customer action yet. reserveCost never refuses for its
// own failures, but says which failure it was, so that slice can choose:
//   unrecorded: "not_installed"  cost-ledger.sql hasn't run (allowed: the
//                                ledger was never in force)
//   unrecorded: "no_service"     no service-role key in this environment
//   unrecorded: "error"          the ledger is installed but the call failed
//                                (database or network); a caller that must
//                                not overspend should refuse on this one
// Server only.

import { after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cleanUnits, costRow, type CostCeilings, type CostEntry, type CostStatus, type CostUnits } from "./core";

type Err = { message?: string; code?: string } | null | undefined;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

/** How long to skip the database after finding the ledger not installed. */
export const MISSING_RETRY_MS = 10 * 60_000;

/** How often the same kind of failure may be logged again. */
export const LOG_EVERY_MS = 10 * 60_000;

let missingUntil = 0;
const lastLogged = new Map<string, number>();

/** Postgres and PostgREST codes for a missing table or function: cost-ledger.sql hasn't run. Codes only, never message text. */
const MISSING_CODES = new Set(["42P01", "42883", "PGRST202", "PGRST205"]);
export const ledgerMissing = (e: Err) => Boolean(e?.code && MISSING_CODES.has(e.code));
/** A foreign-key violation: the only foreign key is user_id, so the owner no longer exists. */
const OWNER_GONE = "23503";
/** Rows that belong to a job: their cost is recorded once, when the job finishes, so a late one is not written again. */
const JOB_REFS = new Set(["generation_job"]);

/** For tests: forget what this process learned about the ledger. */
export const resetLedgerState = () => { missingUntil = 0; lastLogged.clear(); };

type Failure = "not_installed" | "no_service" | "error";

function log(kind: string, now: number, ...args: unknown[]): void {
  const last = lastLogged.get(kind);
  if (last !== undefined && now - last < LOG_EVERY_MS) return;
  lastLogged.set(kind, now);
  console.error(...args);
}

function failed(e: Err | unknown, now: number, quiet = false): Failure {
  const err = e as Err;
  if (ledgerMissing(err)) {
    missingUntil = now + MISSING_RETRY_MS;
    log("not_installed", now, "[cost-ledger] not recorded until supabase/cost-ledger.sql has run");
    return "not_installed";
  }
  const code = err?.code ?? "unknown";
  if (!quiet) log(code, now, `[cost-ledger] not recorded (${code}):`, err?.message ?? e);
  return "error";
}

/** The first row of a set-returning function's answer, however the client shapes it. */
const first = <T>(data: unknown): T | null => (Array.isArray(data) ? ((data[0] as T) ?? null) : ((data as T) ?? null));

type Called<T> = { row: T | null } | { failure: Failure; code?: string };

/** One rpc. `quietCode`: an error code the caller handles itself, so it isn't logged here. */
async function call<T>(fn: string, args: Record<string, unknown>, svc: Svc | null, quietCode?: string): Promise<Called<T>> {
  const now = Date.now();
  if (now < missingUntil) return { failure: "not_installed" };
  const client = svc ?? createServiceClient();
  if (!client) return { failure: "no_service" };
  try {
    const { data, error } = await client.rpc(fn, args);
    if (error) return { failure: failed(error, now, Boolean(quietCode) && error.code === quietCode), code: error.code };
    if (missingUntil) missingUntil = 0;
    return { row: first<T>(data) };
  } catch (e) {
    return { failure: failed(e, now) };
  }
}

export type Recorded = { id: string; created: boolean } | null;

/** Record a finished provider call (settled). A repeat with the same key adds nothing. Null when it couldn't be recorded. */
export async function recordCost(e: CostEntry, svc: Svc | null = null): Promise<Recorded> {
  try {
    const { micros, ...row } = costRow(e);
    type Out = { entry_id: string | null; created: boolean; refused: string | null };
    let r = await call<Out>("socia_cost_record", { ...row, p_micros: micros }, svc, row.p_user ? OWNER_GONE : undefined);
    // The owner was deleted meanwhile: keep the cost, with nothing that points at the deleted account.
    if (!("row" in r) && r.code === OWNER_GONE && row.p_user) {
      if (row.p_ref_kind && JOB_REFS.has(row.p_ref_kind)) return null;
      r = await call<Out>("socia_cost_record", { ...row, p_user: null, p_workspace: null, p_ref_id: null, p_key: null, p_owner_deleted: true, p_micros: micros }, svc);
    }
    if (!("row" in r) || !r.row) return null;
    if (r.row.refused) {
      log("key_conflict", Date.now(), "[cost-ledger] key already used by another owner:", row.p_key);
      return null;
    }
    return r.row.entry_id ? { id: r.row.entry_id, created: Boolean(r.row.created) } : null;
  } catch (err) {
    failed(err, Date.now());
    return null;
  }
}

/**
 * Record without making anyone wait: after the response inside a request
 * (next/server after), fire and forget outside one (jobs, tests). The same
 * pattern lib/aiUsage.ts uses. Never throws.
 */
export function recordCostLater(e: CostEntry, svc: Svc | null = null): void {
  try {
    after(() => recordCost(e, svc));
  } catch {
    void recordCost(e, svc);
  }
}

export type Reservation =
  /** created = false: the key already had a row, and status is that row's (it may be settled or released, not live). */
  | { allowed: true; id: string; created: boolean; status: CostStatus }
  /** Not written, nothing was checked (see the reasons at the top of this file). */
  | { allowed: true; id: null; created: false; unrecorded: Failure }
  | { allowed: false; refused: "account_ceiling" | "system_ceiling"; periodMicros: number }
  /** The key already belongs to another owner's row. */
  | { allowed: false; refused: "key_conflict"; periodMicros: null };

/**
 * Set `e.micros` aside before a provider call, unless it would take the
 * owner's (or everyone's) pending plus settled cost for the period past a
 * ceiling. A repeat with the same key returns the first reservation.
 */
export async function reserveCost(e: CostEntry, ceilings: CostCeilings = {}, svc: Svc | null = null): Promise<Reservation> {
  const unrecorded = (why: Failure) => ({ allowed: true, id: null, created: false, unrecorded: why }) as const;
  try {
    const { micros, ...row } = costRow(e);
    const cap = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
    const r = await call<{ entry_id: string | null; entry_status: CostStatus | null; created: boolean; refused: string | null; period_micros: number | string | null }>("socia_cost_reserve", {
      ...row, p_reserve_micros: micros ?? 0,
      p_account_ceiling: cap(ceilings.accountMicros), p_system_ceiling: cap(ceilings.systemMicros), p_period: ceilings.period ?? "month",
    }, svc);
    if (!("row" in r)) return unrecorded(r.failure);
    const x = r.row;
    if (!x) return unrecorded("error");
    if (x.refused === "account_ceiling" || x.refused === "system_ceiling") return { allowed: false, refused: x.refused, periodMicros: Number(x.period_micros ?? 0) };
    if (x.refused === "key_conflict") return { allowed: false, refused: "key_conflict", periodMicros: null };
    return x.entry_id && x.entry_status ? { allowed: true, id: x.entry_id, created: Boolean(x.created), status: x.entry_status } : unrecorded("error");
  } catch (err) {
    failed(err, Date.now());
    return unrecorded("error");
  }
}

export type Moved = { id: string; status: CostStatus; changed: boolean } | null;

async function moveTo(fn: string, id: string | null | undefined, args: Record<string, unknown>, svc: Svc | null): Promise<Moved> {
  if (!id) return null;
  try {
    const r = await call<{ entry_id: string; entry_status: CostStatus; changed: boolean }>(fn, { p_id: id, ...args }, svc);
    if (!("row" in r) || !r.row?.entry_id) return null;
    return { id: r.row.entry_id, status: r.row.entry_status, changed: Boolean(r.row.changed) };
  } catch (err) {
    failed(err, Date.now());
    return null;
  }
}

/** A reservation's cost; null = unknown (stored as cost_unknown, never 0). Settling twice changes nothing; a released one stays released. */
export const settleCost = (id: string | null | undefined, micros: number | null, units?: CostUnits, credits?: number | null, svc: Svc | null = null): Promise<Moved> =>
  moveTo("socia_cost_settle", id, { p_micros: micros == null || !Number.isFinite(micros) ? null : Math.max(0, Math.round(micros)), p_units: units ? cleanUnits(units) : null, p_credits: credits ?? null }, svc);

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
  const now = Date.now();
  if (now < missingUntil) return [];
  const client = svc ?? createServiceClient();
  if (!client) return [];
  try {
    let q = client.from("cost_ledger")
      .select("id, created_at, user_id, provider, feature, status, reserved_micro_usd, ref_kind, ref_id, idempotency_key")
      .in("status", ["reserved", "uncertain"]);
    if (opts.olderThan) q = q.lt("created_at", opts.olderThan.toISOString());
    const { data, error } = await q.order("created_at", { ascending: true }).limit(Math.min(500, Math.max(1, opts.limit ?? 100)));
    if (error) { failed(error, now); return []; }
    return ((data ?? []) as PendingRow[]).map((r) => ({ ...r, reserved_micro_usd: Number(r.reserved_micro_usd) }));
  } catch (e) {
    failed(e, now);
    return [];
  }
}
