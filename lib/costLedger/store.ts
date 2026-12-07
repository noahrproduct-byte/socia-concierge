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
import { cleanUnits, costRow, type CostEntry, type CostStatus, type CostUnits } from "./core";

type Err = { message?: string; code?: string } | null | undefined;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

/** How long to skip the database after finding the ledger not installed. */
export const MISSING_RETRY_MS = 10 * 60_000;

/** How often the same kind of failure may be logged again. */
export const LOG_EVERY_MS = 10 * 60_000;

/**
 * What this process learned is missing, per function AND per set of argument names (a signature), never for
 * the whole ledger: an older cost-ledger.sql (the one on main) has socia_cost_record without p_reservation_key
 * and no socia_cost_guard_reserve, and neither absence may stop the plain record from writing.
 */
const missingUntil = new Map<string, number>();
const lastLogged = new Map<string, number>();
const signature = (fn: string, args: Record<string, unknown>) => `${fn}(${Object.keys(args).sort().join(",")})`;

/** Postgres and PostgREST codes for a missing table or function: cost-ledger.sql hasn't run. Codes only, never message text. */
const MISSING_CODES = new Set(["42P01", "42883", "PGRST202", "PGRST205"]);
export const ledgerMissing = (e: Err) => Boolean(e?.code && MISSING_CODES.has(e.code));
/** Postgres's deadlock code: the call was rolled back and is tried once more. */
const DEADLOCK = "40P01";
/** A foreign-key violation: the only foreign key is user_id, so the owner no longer exists. */
const OWNER_GONE = "23503";
/** Rows that belong to a job: their cost is recorded once, when the job finishes, so a late one is not written again. */
const JOB_REFS = new Set(["generation_job"]);

/** For tests: forget what this process learned about the ledger. */
export const resetLedgerState = () => { missingUntil.clear(); lastLogged.clear(); coolUntil = 0; };

type Failure = "not_installed" | "no_service" | "error";

function log(kind: string, now: number, ...args: unknown[]): void {
  const last = lastLogged.get(kind);
  if (last !== undefined && now - last < LOG_EVERY_MS) return;
  lastLogged.set(kind, now);
  console.error(...args);
}

function failed(e: Err | unknown, now: number, quiet = false, sig = "cost_ledger"): Failure {
  const err = e as Err;
  if (ledgerMissing(err)) {
    missingUntil.set(sig, now + MISSING_RETRY_MS);
    log(`not_installed:${sig}`, now, `[cost-ledger] ${sig} is not installed (supabase/cost-ledger.sql); skipped for 10 minutes`);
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
/** The longest a guard reservation waits for the database before it is treated as a failure ("error"). */
export const RESERVE_TIMEOUT_MS = 2000;
/** How long reservations are skipped after one timed out (per process). */
export const COOL_DOWN_MS = 30_000;
let coolUntil = 0;
/** Whether reservations are being skipped right now (the cool-down after a timeout). */
export const reserveCooling = (): boolean => Date.now() < coolUntil;
/**
 * The longest any other ledger write waits (records, settles, releases): none of them is awaited by a caller,
 * but none may queue forever behind a lock either (cost-ledger.sql's totals rebuild, a stuck connection).
 */
export const WRITE_TIMEOUT_MS = 10_000;

/** Whether `fn` with these argument names is known to be missing right now. */
export const knownMissing = (fn: string, args: Record<string, unknown>, now = Date.now()): boolean => (missingUntil.get(signature(fn, args)) ?? 0) > now;

async function call<T>(fn: string, args: Record<string, unknown>, svc: Svc | null, quietCode?: string, timeoutMs = WRITE_TIMEOUT_MS): Promise<Called<T>> {
  const now = Date.now();
  const sig = signature(fn, args);
  if ((missingUntil.get(sig) ?? 0) > now) return { failure: "not_installed" };
  const client = svc ?? createServiceClient();
  if (!client) return { failure: "no_service" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const once = (ms: number) => {
      const sent = client.rpc(fn, args) as Promise<{ data: unknown; error: Err }>;
      return Promise.race([sent, new Promise<never>((_, no) => { timer = setTimeout(() => no(Object.assign(new Error(`${fn} took longer than ${ms} ms`), { code: "timeout" })), ms); })]);
    };
    let { data, error } = await once(timeoutMs);
    // A deadlock (40P01): Postgres rolled this call back whole, so it is tried once more, in what time is left.
    if (error?.code === DEADLOCK && Date.now() - now < timeoutMs) {
      if (timer) clearTimeout(timer);
      ({ data, error } = await once(Math.max(1, timeoutMs - (Date.now() - now))));
    }
    if (error) return { failure: failed(error, now, Boolean(quietCode) && error.code === quietCode, sig), code: error.code };
    missingUntil.delete(sig);
    return { row: first<T>(data) };
  } catch (e) {
    return { failure: failed(e, now, false, sig), code: (e as Err)?.code };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type Recorded = { id: string; created: boolean } | null;

/** Record a finished provider call (settled). A repeat with the same key adds nothing. Null when it couldn't be recorded. */
export async function recordCost(e: CostEntry, svc: Svc | null = null, opts: { reservationKey?: string | null } = {}): Promise<Recorded> {
  try {
    const { micros, ...row } = costRow(e);
    type Out = { entry_id: string | null; created: boolean; refused: string | null };
    // The guard's reservation for this same call (lib/costLedger/guard.ts): settled instead of a second row.
    const settles = opts.reservationKey ? { p_reservation_key: opts.reservationKey } : {};
    let r = await call<Out>("socia_cost_record", { ...row, ...settles, p_micros: micros }, svc, row.p_user ? OWNER_GONE : undefined);
    // An older cost-ledger.sql (main's) has no p_reservation_key: the same record without it, exactly as main writes it.
    if (!("row" in r) && r.failure === "not_installed" && opts.reservationKey) {
      r = await call<Out>("socia_cost_record", { ...row, p_micros: micros }, svc, row.p_user ? OWNER_GONE : undefined);
    }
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
export function recordCostLater(e: CostEntry, svc: Svc | null = null, opts: { reservationKey?: string | null } = {}): void {
  try {
    after(() => recordCost(e, svc, opts));
  } catch {
    void recordCost(e, svc, opts);
  }
}

export type Moved = { id: string; status: CostStatus; changed: boolean } | null;

async function moveTo(fn: string, id: string | null | undefined, args: Record<string, unknown>, svc: Svc | null, timeoutMs?: number): Promise<Moved> {
  if (!id) return null;
  try {
    const r = await call<{ entry_id: string; entry_status: CostStatus; changed: boolean }>(fn, { p_id: id, ...args }, svc, undefined, timeoutMs ?? WRITE_TIMEOUT_MS);
    if (!("row" in r) || !r.row?.entry_id) return null;
    return { id: r.row.entry_id, status: r.row.entry_status, changed: Boolean(r.row.changed) };
  } catch (err) {
    failed(err, Date.now());
    return null;
  }
}

/** A reservation's cost; null = unknown (stored as cost_unknown, never 0). Settling twice changes nothing; a released one stays released. */
export const settleCost = (id: string | null | undefined, micros: number | null, units?: CostUnits, credits?: number | null, svc: Svc | null = null, timeoutMs?: number): Promise<Moved> =>
  moveTo("socia_cost_settle", id, { p_micros: micros == null || !Number.isFinite(micros) ? null : Math.max(0, Math.round(micros)), p_units: units ? cleanUnits(units) : null, p_credits: credits ?? null }, svc, timeoutMs);

/** The call never reached the provider: nothing was paid. */
export const releaseCost = (id: string | null | undefined, units?: CostUnits, svc: Svc | null = null, timeoutMs?: number): Promise<Moved> =>
  moveTo("socia_cost_release", id, { p_units: units ? cleanUnits(units) : null }, svc, timeoutMs);

/**
 * Release a PLACEHOLDER reservation by its key (the Clipper's create route reserves before it knows the job, under
 * 'reserve:vizard:placeholder:<uuid>', and may never learn the row's id because its reservation call timed out).
 * Only a placeholder: any other key, or a row that isn't one, is refused by the database and nothing changes
 * (null here). A key with no row is a no-op.
 */
export const releaseByKey = async (key: string | null | undefined, units?: CostUnits, svc: Svc | null = null): Promise<Moved> => {
  if (!key || !key.startsWith("reserve:vizard:placeholder:")) return null;
  try {
    const r = await call<{ entry_id: string | null; entry_status: CostStatus; changed: boolean; refused?: string | null }>("socia_cost_release_key", { p_key: key, p_units: units ? cleanUnits(units) : null }, svc);
    if (!("row" in r) || !r.row?.entry_id || r.row.refused) return null;
    return { id: r.row.entry_id, status: r.row.entry_status, changed: Boolean(r.row.changed) };
  } catch (err) {
    failed(err, Date.now());
    return null;
  }
};

/** The outcome is unknown (a timeout after sending): the reservation keeps counting until someone settles or releases it. */
export const markUncertain = (id: string | null | undefined, units?: CostUnits, svc: Svc | null = null): Promise<Moved> =>
  moveTo("socia_cost_mark_uncertain", id, { p_units: units ? cleanUnits(units) : null }, svc);

export type PendingRow = {
  id: string; created_at: string; user_id: string | null; provider: string; feature: string; status: "reserved" | "uncertain";
  reserved_micro_usd: number; ref_kind: string | null; ref_id: string | null; idempotency_key: string | null; guard_note?: string | null;
};

/** Reservations still open (reserved or uncertain), oldest first, optionally older than `olderThan`. Empty when unreadable. */
export async function pendingReservations(opts: { olderThan?: Date; limit?: number; providers?: string[] } = {}, svc: Svc | null = null): Promise<PendingRow[]> {
  const now = Date.now();
  if ((missingUntil.get("cost_ledger") ?? 0) > now) return [];
  const client = svc ?? createServiceClient();
  if (!client) return [];
  try {
    let q = client.from("cost_ledger")
      .select("id, created_at, user_id, provider, feature, status, reserved_micro_usd, ref_kind, ref_id, idempotency_key, guard_note")
      .in("status", ["reserved", "uncertain"]);
    if (opts.olderThan) q = q.lt("created_at", opts.olderThan.toISOString());
    if (opts.providers?.length) q = q.in("provider", opts.providers);
    const { data, error } = await q.order("created_at", { ascending: true }).limit(Math.min(500, Math.max(1, opts.limit ?? 100)));
    if (error) { failed(error, now); return []; }
    return ((data ?? []) as PendingRow[]).map((r) => ({ ...r, reserved_micro_usd: Number(r.reserved_micro_usd) }));
  } catch (e) {
    failed(e, now);
    return [];
  }
}

// ---- The guard's reservations (lib/costLedger/guard.ts) -------------------------------------------

/** One ceiling a guard reservation is checked against (supabase/cost-ledger.sql socia_cost_guard_reserve). */
export type CostLimit = { scope: "account" | "account_source" | "system" | "system_source"; period: "month" | "day"; micros: number; soft?: boolean };

export type GuardReserved =
  /** Written (created) or found by its key (created = false: a repeat; status is that row's, maybe settled or released). */
  | { ok: true; id: string; created: boolean; status: CostStatus; wouldRefuse: string | null; periodMicros: number | null; ceilingMicros: number | null }
  /** Enforce refused: nothing written. */
  | { ok: false; refused: string; periodMicros: number | null; ceilingMicros: number | null }
  /** Not written, nothing checked: the ledger isn't installed, there is no service key, or the call failed. */
  | { ok: null; failure: Failure };

/**
 * Reserve through socia_cost_guard_reserve. `e.key` must already be in the reservations' key space
 * ('reserve:...'). Waits at most RESERVE_TIMEOUT_MS. Never throws.
 */
export async function guardReserve(
  e: CostEntry,
  o: { limits: CostLimit[]; mode: "enforce" | "shadow"; ttlSeconds: number; flag?: string | null; reservationKey?: string | null; timeoutMs?: number; attempts?: number | null; note?: string | null },
  svc: Svc | null = null,
): Promise<GuardReserved> {
  // After a reservation timed out, the database is slow: for COOL_DOWN_MS no reservation is tried (this process),
  // so a slow database costs one wait, not one per call. The calls are recorded as before meanwhile.
  if (Date.now() < coolUntil) return { ok: null, failure: "error" };
  try {
    const { micros, ...row } = costRow(e);
    const limits = o.limits
      .filter((l) => Number.isFinite(l.micros) && l.micros >= 0)
      .map((l) => ({ scope: l.scope, period: l.period, micros: Math.round(l.micros), ...(l.soft ? { soft: true } : {}) }));
    type Out = { entry_id: string | null; entry_status: CostStatus | null; created: boolean; refused: string | null; would_refuse: string | null; period_micros: number | string | null; ceiling_micros: number | string | null };
    const r = await call<Out>("socia_cost_guard_reserve", {
      ...row, p_reserve_micros: micros ?? 0, p_limits: limits, p_mode: o.mode,
      p_ttl_seconds: Math.max(1, Math.round(o.ttlSeconds)), p_flag: o.flag ?? null, p_reservation_key: o.reservationKey ?? null,
      ...(o.attempts ? { p_attempts: Math.max(1, Math.round(o.attempts)) } : {}),
      ...(o.note ? { p_note: o.note } : {}),
    }, svc, undefined, Math.max(1, Math.min(RESERVE_TIMEOUT_MS, o.timeoutMs ?? RESERVE_TIMEOUT_MS)));
    if (!("row" in r)) {
      if (r.code === "timeout") coolUntil = Date.now() + COOL_DOWN_MS;
      return { ok: null, failure: r.failure };
    }
    const x = r.row;
    if (!x) return { ok: null, failure: "error" };
    const num = (v: number | string | null) => (v == null ? null : Number(v));
    if (x.refused) return { ok: false, refused: x.refused, periodMicros: num(x.period_micros), ceilingMicros: num(x.ceiling_micros) };
    if (!x.entry_id || !x.entry_status) return { ok: null, failure: "error" };
    return { ok: true, id: x.entry_id, created: Boolean(x.created), status: x.entry_status, wouldRefuse: x.would_refuse ?? null, periodMicros: num(x.period_micros), ceilingMicros: num(x.ceiling_micros) };
  } catch (err) {
    failed(err, Date.now());
    return { ok: null, failure: "error" };
  }
}

/**
 * Name the owner and feature of a reservation made before they were known (a Claude call reserved by the
 * shared client). True when the row changed. Never throws; an owner deleted meanwhile is skipped quietly.
 */
export async function attributeCost(
  id: string | null | undefined, ownerId: string | null | undefined, feature: string | null, units?: CostUnits,
  workspaceId: string | null = null, svc: Svc | null = null, micros: number | null = null,
): Promise<boolean> {
  if (!id) return false;
  try {
    const { p_user, p_workspace, p_feature } = costRow({ ownerId, workspaceId, provider: "other", feature: feature ?? "", source: "user", micros: 0 });
    if (ownerId && !p_user) return false; // an owner that is not an account id names nothing; no owner (system work) names only the feature
    const m = micros != null && Number.isFinite(micros) ? Math.max(0, Math.round(micros)) : null;
    const r = await call<{ entry_id: string; changed: boolean; needs_adjust?: boolean }>("socia_cost_attribute", {
      p_id: id, p_user, p_workspace, p_feature: feature ? p_feature : null, p_units: units ? cleanUnits(units) : null,
      ...(m != null ? { p_micros: m } : {}),
    }, svc, OWNER_GONE);
    if (!("row" in r) || !r.row) return false;
    // Already settled at another figure: corrected by its own call (one totals-changing statement per call).
    if (r.row.needs_adjust && m != null) await adjustCost(id, m, `adjust:attr:${id}`, { price_basis: "list_price" }, svc);
    return Boolean(r.row.changed);
  } catch (err) {
    failed(err, Date.now());
    return false;
  }
}

export type Adjusted = { id: string | null; created: boolean; deltaMicros: number | null; refused: string | null } | null;

/** Correct a settled row with a new row holding the difference (never an edit). `key` starts with 'adjust:'. Null when it couldn't be written. */
export async function adjustCost(id: string, actualMicros: number, key: string, units?: CostUnits, svc: Svc | null = null, timeoutMs = WRITE_TIMEOUT_MS): Promise<Adjusted> {
  if (!id || !key.startsWith("adjust:") || !Number.isFinite(actualMicros) || actualMicros < 0) return null;
  try {
    const r = await call<{ entry_id: string | null; created: boolean; delta_micros: number | string | null; refused: string | null }>("socia_cost_adjust", {
      p_id: id, p_actual_micros: Math.round(actualMicros), p_units: units ? cleanUnits(units) : null, p_key: key.slice(0, 200),
    }, svc, undefined, Math.max(1, timeoutMs));
    if (!("row" in r) || !r.row) return null;
    return { id: r.row.entry_id, created: Boolean(r.row.created), deltaMicros: r.row.delta_micros == null ? null : Number(r.row.delta_micros), refused: r.row.refused };
  } catch (err) {
    failed(err, Date.now());
    return null;
  }
}

/** Placeholders still open after 30 minutes released (socia_cost_sweep_placeholders). Null when it couldn't run. */
export async function sweepPlaceholders(opts: { limit?: number; timeoutMs?: number } = {}, svc: Svc | null = null): Promise<number | null> {
  try {
    const r = await call<number>("socia_cost_sweep_placeholders", { p_limit: Math.min(5000, Math.max(1, opts.limit ?? 500)) }, svc, undefined, Math.max(1, opts.timeoutMs ?? WRITE_TIMEOUT_MS));
    if (!("row" in r)) return null;
    return Number(r.row ?? 0);
  } catch (err) {
    failed(err, Date.now());
    return null;
  }
}

/** Overdue reservations to uncertain, old unreadable uncertain rows settled as unknown (socia_cost_sweep). Null when it couldn't run. */
export async function sweepLedger(opts: { limit?: number; unknownAfterSeconds?: number; timeoutMs?: number } = {}, svc: Svc | null = null): Promise<{ toUncertain: number; settledUnknown: number } | null> {
  try {
    const r = await call<{ to_uncertain: number; settled_unknown: number }>("socia_cost_sweep", {
      p_limit: Math.min(5000, Math.max(1, opts.limit ?? 500)), p_unknown_after_seconds: Math.max(60, opts.unknownAfterSeconds ?? 172_800),
    }, svc, undefined, Math.max(1, opts.timeoutMs ?? WRITE_TIMEOUT_MS));
    if (!("row" in r) || !r.row) return null;
    return { toUncertain: Number(r.row.to_uncertain ?? 0), settledUnknown: Number(r.row.settled_unknown ?? 0) };
  } catch (err) {
    failed(err, Date.now());
    return null;
  }
}
