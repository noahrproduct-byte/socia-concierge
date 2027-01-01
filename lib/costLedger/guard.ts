// Reserve and settle in front of every paid provider call (cost-efficiency slice A2). One entry point,
// withCost(spec, run, settle): estimate the most the call can cost, reserve it in the cost ledger under the
// ceilings that apply, run the call, then settle the real cost, release the reservation when the provider
// can't have billed, or mark it uncertain when nobody can know (a timeout, an abort, a 5xx after sending).
//
// COST_GUARD_MODE decides what a reservation may do:
//   off       nothing is reserved; the call runs as before (the recorders still record).
//   shadow    the default. Reservations and settlements are real, and a reservation that enforce mode would
//             have refused is written anyway with would_refuse and the numbers (the ledger's guard column).
//             Nothing is ever refused, no response changes, and the existing checks (lib/aiSpend.ts
//             aiBudgetDenied, credits, lib/jobBudget.ts) keep deciding exactly as before.
//   enforce   a reservation past a ceiling is refused: the call is not made and CostRefused is thrown.
//             Turning this on is Noah's decision.
//
// What a guarded call waits for (shadow and enforce alike):
//   before the provider call   at most RESERVE_BUDGET_MS (2 s) in all: the plan lookup and the reservation
//                              share that one budget. In shadow the plan is never looked up in the caller's
//                              path: a cached figure is used, or the account ceiling is skipped for that
//                              reservation while the figure is fetched in the background. A call can also ask
//                              not to wait at all (noWait, shadow only): the reservation then runs alongside.
//   after the provider call    nothing. Settle, release, uncertain and attribute run after the response
//                              (next/server after) or fire and forget, each with its own time limit, and the
//                              sweep (lib/costLedger/sweep.ts) is the backstop for any that fail.
//
// Recording stays as it was. Every recorder (lib/aiUsage.ts, the Higgsfield and Vizard recorders, Microlink)
// still writes its row when there is no reservation for its call (the guard off, the ledger's new functions
// not installed, the reservation failed): exactly the row main writes. When there is one, the recorder names
// it instead (attribute, or settle by its key), so one call is one row. A reservation that timed out in the
// caller but committed later is found by its key and adds nothing (supabase/cost-ledger.sql socia_cost_record).
//
// Allowances (all tracked in the one ledger, all enforced inside the SQL reservation):
//   user work        the account's month, at the plan's AI ceiling (lib/aiSpend.ts capUsdFor), except when
//                    the customer paid credits for the action: credits are then the customer-facing limit
//                    and only the system ceilings apply (Noah, 2026-12-06). A plan that can't be read never
//                    counts as Free: the account ceiling is skipped for that reservation (enforce alarms).
//   background work  its own room per account per month (a share of the plan's ceiling, with a floor), so a
//                    job can't eat a customer's room; and the background source system-wide per day (the job
//                    ceiling, JOB_AI_DAILY_CAP_USD). An automation the customer turned on (automatic comment
//                    replies) is only noted past its account room (soft), never stopped by it; only the
//                    system-wide ceilings stop it, with an admin alarm.
//   free work        its own small room per account per month, and the free source system-wide per day.
//   everything       system-wide per day and per month: the abnormal-spend ceilings.
//
// Fail closed (enforce only):
//   ledger not installed   a no-op in every mode (the ledger was never in force).
//   ledger erroring        (installed but the call failed, timed out, or no service key) background and free
//                          work is refused; user work, an automation the customer turned on and work marked
//                          essential (the comment inbox sync) go ahead with an admin alarm.
//   no estimate            refused in enforce; in shadow a provider-wide upper bound is reserved and the row
//                          says no_estimate. A reservation of 0 is never made for an unknown cost.
//   a repeated key         the earlier outcome, never a fresh permission: refused in enforce ('duplicate');
//                          in shadow the call goes ahead under a separate row flagged duplicate.
// Server only.

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { currentJob, jobCapUsd } from "@/lib/jobBudget";
import { raiseAdminAlarm } from "@/lib/providerAlarm";
import { createServiceClient } from "@/lib/supabase/service";
import { capUsdFor, spentBeforeTrial } from "@/lib/aiSpend";
import type { CostProvider, CostSource, CostUnits } from "./core";
import { attemptKey } from "./retries";
import { guardReserve, markUncertain, releaseCost, settleCost, type CostLimit, type GuardReserved, type Moved } from "./store";

export type GuardMode = "off" | "shadow" | "enforce";

/** The mode from COST_GUARD_MODE: "off" and "enforce" when set exactly so, "shadow" otherwise. Pure. */
export function guardMode(raw: string | undefined = process.env.COST_GUARD_MODE): GuardMode {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "off" || v === "enforce" ? v : "shadow";
}

/** The most a guarded call waits before its provider call: the plan lookup and the reservation together. */
export const RESERVE_BUDGET_MS = 2000;

// ---- Who a call is for, when the code making it doesn't say ------------------------------------

/** What the code around a call knows about it: the owner who pays, the feature, and how it is paid. */
export type CostContext = {
  ownerId?: string | null; workspaceId?: string | null; feature?: string | null; source?: CostSource;
  /** The customer paid credits for this action: credits are the limit, not the account's AI ceiling. */
  creditsPaid?: boolean;
  /** An automation the customer turned on (automatic comment replies): never stopped by its account room or a ledger outage. */
  automation?: boolean;
  /** Work that must not stop for a ledger outage (the comment inbox sync); still held to its allowances. */
  essential?: boolean;
  /** The length of the media a call inside will be billed by, when known (a transcription's audio). */
  mediaSeconds?: number | null;
  /** What the calls inside are about (a clip job), so the sweep can correct an estimate from it. */
  ref?: { kind: string; id: string } | null;
};
const contexts = new AsyncLocalStorage<CostContext>();

/** Run `fn` with `c` known to every paid call inside it (merged over an outer context). */
export function withCostContext<T>(c: CostContext, fn: () => Promise<T>): Promise<T> {
  return contexts.run({ ...(contexts.getStore() ?? {}), ...c }, fn);
}
export const costContext = (): CostContext | null => contexts.getStore() ?? null;

// ---- Allowances ----------------------------------------------------------------------------------

const USD = 1_000_000;
/** A dollar figure from the environment: any number from 0 up ("0" is a ceiling of nothing, not the default). */
const usdEnv = (raw: string | undefined, fallback: number) => {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

/**
 * The ceilings in millionths of a dollar. Every default is a placeholder for Noah to set (the report lists
 * them): system $250 a day and $4,000 a month; free work $25 a day across SOCIA and $2 per account a month;
 * background per account half the plan's ceiling, at least $2; background across SOCIA the job ceiling
 * (COST_BACKGROUND_SYSTEM_DAY_USD overrides it, 0 included).
 */
export type Budgets = {
  systemDayMicros: number; systemMonthMicros: number;
  backgroundSystemDayMicros: number; freeSystemDayMicros: number;
  freeAccountMonthMicros: number; backgroundAccountShare: number; backgroundAccountFloorMicros: number;
};
export function budgets(env: Record<string, string | undefined> = process.env): Budgets {
  const share = Number(env.COST_BACKGROUND_ACCOUNT_SHARE);
  return {
    systemDayMicros: Math.round(usdEnv(env.COST_SYSTEM_DAY_USD, 250) * USD),
    systemMonthMicros: Math.round(usdEnv(env.COST_SYSTEM_MONTH_USD, 4000) * USD),
    backgroundSystemDayMicros: Math.round(usdEnv(env.COST_BACKGROUND_SYSTEM_DAY_USD, jobCapUsd(env.JOB_AI_DAILY_CAP_USD)) * USD),
    freeSystemDayMicros: Math.round(usdEnv(env.COST_FREE_SYSTEM_DAY_USD, 25) * USD),
    freeAccountMonthMicros: Math.round(usdEnv(env.COST_FREE_ACCOUNT_MONTH_USD, 2) * USD),
    backgroundAccountShare: env.COST_BACKGROUND_ACCOUNT_SHARE != null && env.COST_BACKGROUND_ACCOUNT_SHARE.trim() !== "" && Number.isFinite(share) && share >= 0 && share <= 1 ? share : 0.5,
    backgroundAccountFloorMicros: Math.round(usdEnv(env.COST_BACKGROUND_ACCOUNT_FLOOR_USD, 2) * USD),
  };
}

/** The ceilings one reservation is checked against (see the top of this file). Pure. */
export function limitsFor(
  w: { source: CostSource; ownerId?: string | null; creditsPaid?: boolean; automation?: boolean },
  accountCapMicros: number | null, b: Budgets,
): CostLimit[] {
  const out: CostLimit[] = [];
  const owned = Boolean(w.ownerId);
  if (w.source === "user") {
    if (owned && accountCapMicros != null && !w.creditsPaid) out.push({ scope: "account_source", period: "month", micros: accountCapMicros });
  } else if (w.source === "background") {
    if (owned && accountCapMicros != null) {
      const room = Math.max(b.backgroundAccountFloorMicros, Math.round(accountCapMicros * b.backgroundAccountShare));
      out.push({ scope: "account_source", period: "month", micros: room, ...(w.automation ? { soft: true } : {}) });
    }
    out.push({ scope: "system_source", period: "day", micros: b.backgroundSystemDayMicros });
  } else {
    if (owned) out.push({ scope: "account_source", period: "month", micros: b.freeAccountMonthMicros });
    out.push({ scope: "system_source", period: "day", micros: b.freeSystemDayMicros });
  }
  out.push({ scope: "system", period: "day", micros: b.systemDayMicros }, { scope: "system", period: "month", micros: b.systemMonthMicros });
  return out;
}

const SYSTEM_REFUSALS = new Set(["system_ceiling", "system_source_ceiling"]);

/**
 * The most one operation of a provider can cost when nothing better is known (shadow only: enforce refuses an
 * operation with no estimate). Each is above the dearest single operation SOCIA makes of that provider today.
 */
export const FALLBACK_ESTIMATE_MICROS: Record<CostProvider, number> = {
  anthropic: 3 * USD, assemblyai: 1 * USD, elevenlabs: 2 * USD, higgsfield: 10 * USD, vizard: 10 * USD, microlink: 10_000, other: 5 * USD,
};

/** How long a reservation may stay open before the sweep calls it uncertain, by provider (seconds). */
export const TTL_SECONDS: Record<CostProvider, number> = {
  anthropic: 30 * 60, assemblyai: 3 * 3600, elevenlabs: 30 * 60, higgsfield: 6 * 3600, vizard: 6 * 3600, microlink: 5 * 60, other: 3600,
};

// ---- Reserving -----------------------------------------------------------------------------------

/** Enforce mode refused the operation; nothing was sent to the provider. */
export class CostRefused extends Error {
  readonly code = "cost_refused";
  constructor(readonly reason: string, readonly detail: { periodMicros?: number | null; ceilingMicros?: number | null; status?: string } = {}) {
    super(`SOCIA's spending guard refused this operation (${reason}).`);
    this.name = "CostRefused";
  }
}
export const isCostRefused = (e: unknown): e is CostRefused => e instanceof CostRefused || (e as { code?: unknown } | null)?.code === "cost_refused";

export type GuardSpec = {
  provider: CostProvider; feature: string; model?: string | null;
  /** Defaults: the context's source, else background inside an automatic job, else user. */
  source?: CostSource; job?: string | null;
  ownerId?: string | null; workspaceId?: string | null;
  /** The most this can cost, in millionths of a dollar; null = no estimate (see the top of this file). */
  estimateMicros: number | null; estimateBasis?: string;
  /** "<kind>:<id>", stored as "reserve:<kind>:<id>": the same key twice is the same operation. Unset: one of its own. */
  key?: string | null;
  creditsPaid?: boolean; automation?: boolean; essential?: boolean; credits?: number | null;
  ttlSeconds?: number; units?: CostUnits; ref?: { kind: string; id: string } | null;
  /** Numbered attempts allowed for this key (lib/costLedger/retries.ts RETRY_POLICY); unset = one, unnumbered. */
  attempts?: number;
  /** Shadow only: don't wait for the reservation at all; it is made alongside the provider call. */
  noWait?: boolean;
  /** What is left of RESERVE_BUDGET_MS when the caller already waited for something of its own first. */
  budgetMs?: number;
  /** A note stored with the reservation (guard_note): 'placeholder' for one made before its job was known. */
  note?: string | null;
};

/**
 * A reservation the call runs under. `key` is the operation's key (always set when the guard is on), so a
 * recorder can settle the reservation, or write under that key when the reservation didn't happen. `id` is the
 * row when it is known now; `ready` resolves to it (or null when nothing was reserved) in every case.
 */
export type Ticket = { id: string | null; key: string | null; mode: GuardMode; wouldRefuse: string | null; provider: CostProvider; ready: Promise<string | null> };

type Deps = {
  reserve: typeof guardReserve;
  settle: (id: string, micros: number | null, units?: CostUnits) => Promise<Moved>;
  release: (id: string, units?: CostUnits) => Promise<Moved>;
  uncertain: (id: string, units?: CostUnits) => Promise<Moved>;
  /** The account's monthly ceiling: cached (synchronous, undefined when not cached) and fetched. */
  cachedCap: (ownerId: string) => number | null | undefined;
  fetchCap: (ownerId: string) => Promise<number | null>;
  alarm: typeof raiseAdminAlarm;
  mode: () => GuardMode;
  budgets: () => Budgets;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

const capCache = new Map<string, { at: number; micros: number | null }>();
const capLoading = new Map<string, Promise<number | null>>();
const CAP_TTL_MS = 60_000;

function cachedCap(ownerId: string): number | null | undefined {
  const hit = capCache.get(ownerId);
  return hit && Date.now() - hit.at < CAP_TTL_MS ? hit.micros : undefined;
}

/** The account's monthly AI ceiling in micros (lib/aiSpend.ts capUsdFor), cached a minute; null when unreadable. */
function fetchCap(ownerId: string): Promise<number | null> {
  const loading = capLoading.get(ownerId);
  if (loading) return loading;
  const p = (async () => {
    let micros: number | null = null;
    try {
      const svc = createServiceClient();
      if (svc) {
        const { getEntitlements } = await import("@/lib/entitlements");
        const ent = await getEntitlements(svc, ownerId);
        // The ledger counts the whole month: what came before a trial is room on top of the trial's ceiling.
        micros = Math.round(capUsdFor(ent) * USD) + (await spentBeforeTrial(svc, ownerId, ent));
      }
    } catch {
      micros = null;
    }
    if (capCache.size > 5000) capCache.clear();
    capCache.set(ownerId, { at: Date.now(), micros });
    return micros;
  })().finally(() => capLoading.delete(ownerId));
  capLoading.set(ownerId, p);
  return p;
}

/** For tests: forget the cached plans. */
export const resetGuardState = () => { capCache.clear(); capLoading.clear(); claims.clear(); };

export const defaultDeps: Deps = {
  reserve: (e, o) => guardReserve(e, o),
  settle: (id, micros, units) => settleCost(id, micros, units),
  release: (id, units) => releaseCost(id, units),
  uncertain: (id, units) => markUncertain(id, units),
  cachedCap,
  fetchCap,
  alarm: (a) => raiseAdminAlarm(a),
  mode: () => guardMode(),
  budgets: () => budgets(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
};

/** The stored reservation key for a spec's natural key. Pure. */
export const reserveKey = (key: string | null | undefined): string | null => {
  const k = typeof key === "string" ? key.trim() : "";
  if (!k) return null;
  return (k.startsWith("reserve:") ? k : `reserve:${k}`).slice(0, 190);
};

function hourKey(now = new Date()): string {
  return now.toISOString().slice(0, 13);
}

/** `p`, or `fallback` once `ms` have passed. Never rejects. */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.catch(() => fallback),
    new Promise<T>((r) => { timer = setTimeout(() => r(fallback), Math.max(0, ms)); }),
  ]).finally(() => { if (timer) clearTimeout(timer); });
}

/**
 * Reserve for one operation. Returns the ticket the call runs under; throws CostRefused only in enforce mode.
 * Waits at most RESERVE_BUDGET_MS, and not at all with noWait in shadow.
 */
export async function reserveFor(spec: GuardSpec, deps: Deps = defaultDeps): Promise<Ticket> {
  const mode = deps.mode();
  if (mode === "off") return { id: null, key: null, mode, wouldRefuse: null, provider: spec.provider, ready: Promise.resolve(null) };
  const key = reserveKey(spec.key) ?? `reserve:op:${randomUUID()}`;
  if (spec.noWait && mode === "shadow") {
    const inner = reserveInner(spec, key, mode, deps);
    return { id: null, key, mode, wouldRefuse: null, provider: spec.provider, ready: inner.then((t) => t.id, () => null) };
  }
  return reserveInner(spec, key, mode, deps);
}

async function reserveInner(spec: GuardSpec, key: string, mode: GuardMode, deps: Deps): Promise<Ticket> {
  // One strict budget for everything awaited before the provider call; a caller that already spent some of it
  // (a lookup of its own) says how much is left.
  const started = deps.now();
  const budget = Math.max(0, Math.min(RESERVE_BUDGET_MS, spec.budgetMs ?? RESERVE_BUDGET_MS));
  const left = () => budget - (deps.now() - started);
  const none = (wouldRefuse: string | null = null): Ticket => ({ id: null, key, mode, wouldRefuse, provider: spec.provider, ready: Promise.resolve(null) });
  const ctx = costContext();
  const ownerId = spec.ownerId ?? ctx?.ownerId ?? null;
  const job = spec.job ?? currentJob();
  const source: CostSource = spec.source ?? ctx?.source ?? (job ? "background" : "user");
  const creditsPaid = spec.creditsPaid ?? ctx?.creditsPaid ?? false;
  const automation = spec.automation ?? ctx?.automation ?? false;
  const failOpen = source === "user" || automation || (spec.essential ?? ctx?.essential ?? false);
  const enforce = mode === "enforce";

  let flag: string | null = null;
  let micros = spec.estimateMicros;
  if (micros == null || !Number.isFinite(micros) || micros < 0) {
    if (enforce) throw new CostRefused("no_estimate");
    micros = FALLBACK_ESTIMATE_MICROS[spec.provider];
    flag = "no_estimate";
  }

  // The account's ceiling: the cached figure, never a lookup in shadow (it is fetched for next time); in enforce
  // a lookup within the budget. Unreadable: the account ceiling is skipped, never taken as Free's.
  let cap: number | null = null;
  const needsCap = Boolean(ownerId) && !(source === "user" && creditsPaid) && source !== "free";
  if (ownerId && needsCap) {
    const c = deps.cachedCap(ownerId);
    if (c !== undefined) cap = c;
    else if (enforce) cap = await within(deps.fetchCap(ownerId), Math.floor(left() / 2), null);
    else void deps.fetchCap(ownerId).catch(() => null);
    if (enforce && cap == null) {
      void deps.alarm({
        fingerprint: `cost-guard:plan:${hourKey()}`, platform: "spend",
        title: "Spending guard couldn't read an account's plan",
        body: "The guard couldn't read an account's plan in time, so that reservation was checked against the system ceilings only. Check the database if this repeats.",
        detail: `${spec.provider} ${spec.feature}`,
      });
    }
  }
  const limits = limitsFor({ source, ownerId, creditsPaid, automation }, cap, deps.budgets());
  const entry = {
    ownerId, workspaceId: spec.workspaceId ?? ctx?.workspaceId ?? null,
    provider: spec.provider, feature: spec.feature || ctx?.feature || "unknown", model: spec.model ?? null,
    source, job, micros,
    units: { ...(spec.units ?? {}), ...(spec.estimateBasis ? { estimate_basis: spec.estimateBasis } : {}) },
    ref: spec.ref ?? ctx?.ref ?? null, key, credits: spec.credits ?? null,
  };
  const opts = () => ({ limits, mode: enforce ? ("enforce" as const) : ("shadow" as const), ttlSeconds: spec.ttlSeconds ?? TTL_SECONDS[spec.provider], flag, reservationKey: key, timeoutMs: left(), note: spec.note ?? null });
  // Numbered attempts (lib/costLedger/retries.ts): the SQL finds the operation's latest attempt in one read and
  // takes the next number only after the last was released.
  const attempts = spec.attempts && spec.attempts > 0 ? Math.floor(spec.attempts) : 0;
  const r: GuardReserved = left() <= 0
    ? { ok: null, failure: "error" }
    : await safeReserve(deps, attempts ? { ...entry, key: attemptKey(key, 0) } : entry, { ...opts(), ...(attempts ? { attempts } : {}) });

  if (r.ok === false && r.refused === "owner_gone") return none();
  if (r.ok === false && r.refused === "retries_exhausted" && enforce) throw new CostRefused("retries_exhausted");

  if (r.ok === null) {
    if (r.failure === "not_installed") return none();
    if (!enforce) return none();
    // Enforce: the admins hear at once (once an hour), whether this call goes on or not, since background and
    // free work is refused until the ledger answers (and for the cool-down after a timeout).
    void deps.alarm({
      fingerprint: `cost-guard:ledger-down:${hourKey()}`, platform: "spend",
      title: "Spending guard can't reach the cost ledger",
      body: "The cost ledger didn't answer in time. Until it does (and for 30 seconds after a timeout), automatic jobs and free features are refused, and customers' actions go ahead without a reservation. Check the database.",
      detail: `${spec.provider} ${entry.feature}: ${r.failure}`,
    });
    if (!failOpen) throw new CostRefused("ledger_unavailable");
    void deps.alarm({
      fingerprint: `cost-guard:ledger:${hourKey()}`, platform: "spend",
      title: "Spending guard couldn't reach the cost ledger",
      body: "The cost ledger didn't answer, so SOCIA let a customer's action (or an automation they turned on) through without a reservation. Other automatic jobs and free features are paused until it answers again. Check the database and the spend page.",
      detail: `${spec.provider} ${entry.feature}: ${r.failure}`,
    });
    return none("ledger_unavailable");
  }

  const repeat = r.ok === true && !r.created;
  const conflict = r.ok === false && r.refused === "key_conflict";
  if (repeat || conflict) {
    if (enforce) throw new CostRefused(conflict ? "key_conflict" : "duplicate", { status: r.ok === true ? r.status : undefined });
    // Shadow: the call goes ahead, under its own row that says it was a repeat.
    const dup = `${key}#dup:${randomUUID()}`.slice(0, 200);
    const d = left() <= 0 ? null : await safeReserve(deps, { ...entry, key: dup }, { ...opts(), flag: conflict ? "key_conflict" : "duplicate", reservationKey: dup });
    if (d?.ok !== true) return none(conflict ? "key_conflict" : "duplicate");
    return { id: d.id, key: dup, mode, wouldRefuse: d.wouldRefuse, provider: spec.provider, ready: Promise.resolve(d.id) };
  }

  if (r.ok === false) {
    if (SYSTEM_REFUSALS.has(r.refused)) {
      void deps.alarm({
        fingerprint: `cost-guard:${r.refused}:${source}:${hourKey()}`, platform: "spend",
        title: automation ? "An automation the customer turned on was stopped by a system spending ceiling" : "System spending ceiling reached",
        body: `SOCIA's ${source} spending reached a system-wide ceiling, so new ${source} operations are refused until the period ends. If this spending is expected, raise the ceiling; if not, check the spend page.`,
        detail: `${spec.provider} ${entry.feature}: ${r.refused} at ${r.periodMicros ?? "?"} of ${r.ceilingMicros ?? "?"} micro-dollars`,
      });
    }
    throw new CostRefused(r.refused, { periodMicros: r.periodMicros, ceilingMicros: r.ceilingMicros });
  }
  return { id: r.id, key, mode, wouldRefuse: r.wouldRefuse, provider: spec.provider, ready: Promise.resolve(r.id) };
}

/** deps.reserve, never throwing: a failure of its own is an unreadable ledger. */
async function safeReserve(deps: Deps, ...args: Parameters<Deps["reserve"]>): Promise<GuardReserved> {
  try {
    return await deps.reserve(...args);
  } catch {
    return { ok: null, failure: "error" };
  }
}

/** Try a ledger move up to three times; a reservation left open is caught by the sweep (lib/costLedger/sweep.ts). */
async function moveWithRetry(fn: () => Promise<Moved>, deps: Deps): Promise<Moved> {
  for (const wait of [0, 250, 1000]) {
    if (wait) await deps.sleep(wait);
    const m = await fn().catch(() => null);
    if (m) return m;
  }
  console.error("[cost-guard] a reservation couldn't be closed; the sweep will mark it uncertain");
  return null;
}

/** Run `fn` after the response inside a request, at once (unawaited) otherwise. Never throws, never makes the caller wait. */
export function later(fn: () => Promise<unknown>): void {
  const run = (): Promise<unknown> => {
    try { return fn().catch(() => undefined); } catch { return Promise.resolve(); }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

const move = (t: Ticket | null, deps: Deps, fn: (id: string) => Promise<Moved>): Promise<Moved> =>
  !t || t.mode === "off" ? Promise.resolve(null) : t.ready.then((id) => (id ? moveWithRetry(() => fn(id), deps) : null), () => null);

/** The real cost of a ticket's call; null micros = unknown. Scheduled with later() by callers; returns when done (tests). */
export const settleTicket = (t: Ticket | null, micros: number | null, units?: CostUnits, deps: Deps = defaultDeps): Promise<Moved> =>
  move(t, deps, (id) => deps.settle(id, micros, units));
/** The provider can't have billed: nothing was paid. */
export const releaseTicket = (t: Ticket | null, units?: CostUnits, deps: Deps = defaultDeps): Promise<Moved> =>
  move(t, deps, (id) => deps.release(id, units));
/** Nobody knows whether the provider billed: the reservation keeps counting until reconciled. */
export const uncertainTicket = (t: Ticket | null, units?: CostUnits, deps: Deps = defaultDeps): Promise<Moved> =>
  move(t, deps, (id) => deps.uncertain(id, units));

// ---- Recorders and reservations ------------------------------------------------------------------
// A guarded call's ticket is offered here for the recorder that runs after it in the same process (lib/aiUsage.ts
// recordMusic, recordVoice, recordTranscription), matched by kind, owner and amount. A recorder that finds one
// names that reservation instead of writing a second row; one that finds none writes its row as before, and
// leaves a note so a reservation offered just after it (a recorder that runs before its call) releases itself.

type Offer = { key: string | null; ready: Promise<string | null>; at: number };
const claims = new Map<string, Offer[]>();
const recorded = new Map<string, number[]>();
const CLAIM_MS = 120_000;
const claimKey = (kind: string, ownerId: string | null | undefined, amount: number) => `${kind}:${ownerId ?? "-"}:${Math.round(amount)}`;

function prune(now: number): void {
  if (claims.size + recorded.size < 2000) return;
  for (const [k, v] of claims) { const keep = v.filter((o) => now - o.at < CLAIM_MS); if (keep.length) claims.set(k, keep); else claims.delete(k); }
  for (const [k, v] of recorded) { const keep = v.filter((at) => now - at < CLAIM_MS); if (keep.length) recorded.set(k, keep); else recorded.delete(k); }
}

/**
 * After a guarded call: hand its ticket to the recorder that runs next. True when the recorder already ran and
 * wrote the row (it runs before its call in a few places): the caller then releases its reservation instead.
 */
export function offerClaim(kind: string, ownerId: string | null | undefined, amount: number, t: Ticket): boolean {
  if (t.mode === "off") return false;
  const now = Date.now();
  prune(now);
  const k = claimKey(kind, ownerId, amount);
  const notes = (recorded.get(k) ?? []).filter((at) => now - at < CLAIM_MS);
  if (notes.length) {
    notes.shift();
    if (notes.length) recorded.set(k, notes); else recorded.delete(k);
    return true;
  }
  claims.set(k, [...(claims.get(k) ?? []), { key: t.key, ready: t.ready, at: now }]);
  return false;
}

/** For a recorder: the guarded call's reservation, if one was offered; otherwise null (and a note is left). */
export function takeClaim(kind: string, ownerId: string | null | undefined, amount: number): Offer | null {
  const now = Date.now();
  const k = claimKey(kind, ownerId, amount);
  const list = (claims.get(k) ?? []).filter((o) => now - o.at < CLAIM_MS);
  const o = list.shift() ?? null;
  if (list.length) claims.set(k, list); else claims.delete(k);
  if (!o && guardMode() !== "off") recorded.set(k, [...(recorded.get(k) ?? []), now]);
  return o;
}

export type FailureRule = "release" | "uncertain";

/**
 * Whether a failed provider call can have been billed, by the error alone: an HTTP 4xx answer (except 408) or
 * a 529 "overloaded" was refused before any work, so it is released; a network failure, a timeout, an abort or
 * any other 5xx came after sending, so it is uncertain. Anything else is uncertain. Pure.
 */
export function classifyFailure(e: unknown): FailureRule {
  if (isCostRefused(e)) return "release";
  const x = e as { status?: unknown; statusCode?: unknown; notSent?: unknown } | null;
  if (x?.notSent === true) return "release";
  const status = typeof x?.status === "number" ? x.status : typeof x?.statusCode === "number" ? x.statusCode : null;
  if (status == null) return "uncertain";
  if (status === 529) return "release";
  if (status >= 400 && status < 500 && status !== 408) return "release";
  return "uncertain";
}

/**
 * An ElevenLabs error (lib/music/elevenMusic.ts MusicError, lib/voiceover/elevenlabs.ts VoiceError): refused
 * before any work (not configured, rejected, busy: 401 to 429) is released; "failed" (a timeout, a 5xx, an empty
 * file after a 200) is uncertain. Pure.
 */
export function elevenLabsFailure(e: unknown): FailureRule {
  const kind = (e as { kind?: unknown } | null)?.kind;
  if (kind === "not_configured" || kind === "rejected" || kind === "busy") return "release";
  return classifyFailure(e);
}

/**
 * Reserve, run, then settle with what `settle` makes of the result, or release / mark uncertain on a failure
 * (by `onError`, default classifyFailure). The provider is called only after the reservation; in enforce mode a
 * refused reservation throws CostRefused and the provider is never called. Nothing after the provider call is
 * awaited: the settle runs later (lib/costLedger/guard.ts later). `claim`: the recorder that runs after this call
 * (kind and amount as the recorder sees them), so the call is one ledger row.
 */
export async function withCost<T>(
  spec: GuardSpec,
  run: (t: Ticket) => Promise<T>,
  settle: (value: T) => { micros: number | null; units?: CostUnits } | null,
  opts: { onError?: (e: unknown) => FailureRule; deps?: Deps; claim?: { kind: string; amount: number } } = {},
): Promise<T> {
  const deps = opts.deps ?? defaultDeps;
  const t = await reserveFor(spec, deps);
  let value: T;
  try {
    value = await run(t);
  } catch (e) {
    const rule = (opts.onError ?? classifyFailure)(e);
    later(() => (rule === "release" ? releaseTicket(t, undefined, deps) : uncertainTicket(t, undefined, deps)));
    throw e;
  }
  let s: { micros: number | null; units?: CostUnits } | null = null;
  try { s = settle(value); } catch { s = { micros: null }; }
  const done = s;
  // The recorder already wrote this call's row: the reservation steps aside.
  const recordedFirst = Boolean(opts.claim && done != null && offerClaim(opts.claim.kind, spec.ownerId ?? costContext()?.ownerId ?? null, opts.claim.amount, t));
  // A result that says nothing was done (null) releases; otherwise its cost is settled.
  if (done == null) later(() => releaseTicket(t, undefined, deps));
  else if (recordedFirst) later(() => releaseTicket(t, { price_basis: "recorded_separately" }, deps));
  else later(() => settleTicket(t, done.micros, done.units, deps));
  return value;
}
