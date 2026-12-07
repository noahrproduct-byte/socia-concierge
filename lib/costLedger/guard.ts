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
// Allowances (all tracked in the one ledger, all enforced inside the SQL reservation):
//   user work        the account's month, at the plan's AI ceiling (lib/aiSpend.ts capUsdFor), except when
//                    the customer paid credits for the action: credits are then the customer-facing limit
//                    and only the system ceilings apply (Noah, 2026-12-06).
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
//                          work is refused; user work goes ahead with an admin alarm. A person is waiting, the
//                          older checks (aiBudgetDenied, credits, rate limits) still stand in front of their
//                          work, and refusing would turn a database hiccup into an outage of every feature.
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
import { capUsdFor } from "@/lib/aiSpend";
import { sourceFor, type CostProvider, type CostSource, type CostUnits } from "./core";
import { attemptKey } from "./retries";
import { guardReserve, markUncertain, recordCost, releaseCost, settleCost, type CostLimit, type GuardReserved, type Moved } from "./store";

export type GuardMode = "off" | "shadow" | "enforce";

/** The mode from COST_GUARD_MODE: "off" and "enforce" when set exactly so, "shadow" otherwise. Pure. */
export function guardMode(raw: string | undefined = process.env.COST_GUARD_MODE): GuardMode {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "off" || v === "enforce" ? v : "shadow";
}

// ---- Who a call is for, when the code making it doesn't say ------------------------------------

/** What the code around a call knows about it: the owner who pays, the feature, and how it is paid. */
export type CostContext = {
  ownerId?: string | null; workspaceId?: string | null; feature?: string | null; source?: CostSource;
  /** The customer paid credits for this action: credits are the limit, not the account's AI ceiling. */
  creditsPaid?: boolean;
  /** An automation the customer turned on (automatic comment replies): never stopped by its account room. */
  automation?: boolean;
  /** The length of the media a call inside will be billed by, when known (a transcription's audio). */
  mediaSeconds?: number | null;
};
const contexts = new AsyncLocalStorage<CostContext>();

/** Run `fn` with `c` known to every paid call inside it (merged over an outer context). */
export function withCostContext<T>(c: CostContext, fn: () => Promise<T>): Promise<T> {
  return contexts.run({ ...(contexts.getStore() ?? {}), ...c }, fn);
}
export const costContext = (): CostContext | null => contexts.getStore() ?? null;

// ---- Allowances ----------------------------------------------------------------------------------

const USD = 1_000_000;
const usdEnv = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/**
 * The ceilings in millionths of a dollar. Every default is a placeholder for Noah to set (the report lists
 * them): system $250 a day and $4,000 a month; free work $25 a day across SOCIA and $2 per account a month;
 * background per account half the plan's ceiling, at least $2; background across SOCIA the job ceiling.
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
    backgroundSystemDayMicros: Math.round(jobCapUsd(env.JOB_AI_DAILY_CAP_USD) * USD),
    freeSystemDayMicros: Math.round(usdEnv(env.COST_FREE_SYSTEM_DAY_USD, 25) * USD),
    freeAccountMonthMicros: Math.round(usdEnv(env.COST_FREE_ACCOUNT_MONTH_USD, 2) * USD),
    backgroundAccountShare: Number.isFinite(share) && share > 0 && share <= 1 ? share : 0.5,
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
  /** "<kind>:<id>", stored as "reserve:<kind>:<id>": the same key twice is the same operation. */
  key?: string | null;
  creditsPaid?: boolean; automation?: boolean; credits?: number | null;
  ttlSeconds?: number; units?: CostUnits; ref?: { kind: string; id: string } | null;
  /** Numbered attempts allowed for this key (lib/costLedger/retries.ts RETRY_POLICY); unset = one, unnumbered. */
  attempts?: number;
};

/** A reservation the call runs under. id null: nothing was reserved (off, not installed, or unreadable). */
export type Ticket = { id: string | null; key: string | null; mode: GuardMode; wouldRefuse: string | null; provider: CostProvider };

type Deps = {
  reserve: typeof guardReserve;
  settle: (id: string, micros: number | null, units?: CostUnits) => Promise<Moved>;
  release: (id: string, units?: CostUnits) => Promise<Moved>;
  uncertain: (id: string, units?: CostUnits) => Promise<Moved>;
  accountCapMicros: (ownerId: string) => Promise<number | null>;
  alarm: typeof raiseAdminAlarm;
  mode: () => GuardMode;
  budgets: () => Budgets;
  sleep: (ms: number) => Promise<void>;
};

const capCache = new Map<string, { at: number; micros: number | null }>();
const CAP_TTL_MS = 60_000;

/** The account's monthly AI ceiling in micros (lib/aiSpend.ts capUsdFor), cached a minute; null when unreadable. */
async function defaultAccountCap(ownerId: string): Promise<number | null> {
  const hit = capCache.get(ownerId);
  if (hit && Date.now() - hit.at < CAP_TTL_MS) return hit.micros;
  let micros: number | null = null;
  try {
    const svc = createServiceClient();
    if (svc) {
      const { getEntitlements } = await import("@/lib/entitlements");
      const ent = await getEntitlements(svc, ownerId);
      micros = Math.round(capUsdFor(ent) * USD);
    }
  } catch {
    micros = null;
  }
  if (capCache.size > 5000) capCache.clear();
  capCache.set(ownerId, { at: Date.now(), micros });
  return micros;
}

export const defaultDeps: Deps = {
  reserve: (e, o) => guardReserve(e, o),
  settle: (id, micros, units) => settleCost(id, micros, units),
  release: (id, units) => releaseCost(id, units),
  uncertain: (id, units) => markUncertain(id, units),
  accountCapMicros: defaultAccountCap,
  alarm: (a) => raiseAdminAlarm(a),
  mode: () => guardMode(),
  budgets: () => budgets(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** The stored reservation key for a spec's natural key. Pure. */
export const reserveKey = (key: string | null | undefined): string | null => {
  const k = typeof key === "string" ? key.trim() : "";
  if (!k) return null;
  return (k.startsWith("reserve:") ? k : `reserve:${k}`).slice(0, 200);
};

function hourKey(now = new Date()): string {
  return now.toISOString().slice(0, 13);
}

/**
 * Reserve for one operation. Returns the ticket the call runs under; throws CostRefused only in enforce mode.
 */
export async function reserveFor(spec: GuardSpec, deps: Deps = defaultDeps): Promise<Ticket> {
  const mode = deps.mode();
  const none = (wouldRefuse: string | null = null): Ticket => ({ id: null, key: null, mode, wouldRefuse, provider: spec.provider });
  if (mode === "off") return none();
  const ctx = costContext();
  const ownerId = spec.ownerId ?? ctx?.ownerId ?? null;
  const job = spec.job ?? currentJob();
  const source: CostSource = spec.source ?? ctx?.source ?? (job ? "background" : "user");
  const creditsPaid = spec.creditsPaid ?? ctx?.creditsPaid ?? false;
  const automation = spec.automation ?? ctx?.automation ?? false;
  const enforce = mode === "enforce";

  let flag: string | null = null;
  let micros = spec.estimateMicros;
  if (micros == null || !Number.isFinite(micros) || micros <= 0) {
    if (micros === 0) {
      // A call that is free by its plan (Microlink's free tier): nothing to set aside, but it is still recorded.
    } else {
      if (enforce) throw new CostRefused("no_estimate");
      micros = FALLBACK_ESTIMATE_MICROS[spec.provider];
      flag = "no_estimate";
    }
  }

  const cap = ownerId ? await deps.accountCapMicros(ownerId).catch(() => null) : null;
  const limits = limitsFor({ source, ownerId, creditsPaid, automation }, cap, deps.budgets());
  const key = reserveKey(spec.key);
  const entry = {
    ownerId, workspaceId: spec.workspaceId ?? ctx?.workspaceId ?? null,
    provider: spec.provider, feature: spec.feature || ctx?.feature || "unknown", model: spec.model ?? null,
    source, job, micros: micros ?? 0,
    units: { ...(spec.units ?? {}), ...(spec.estimateBasis ? { estimate_basis: spec.estimateBasis } : {}) },
    ref: spec.ref ?? null, key, credits: spec.credits ?? null,
  };
  const opts = { limits, mode: enforce ? ("enforce" as const) : ("shadow" as const), ttlSeconds: spec.ttlSeconds ?? TTL_SECONDS[spec.provider], flag };
  let r: GuardReserved;
  const attempts = key && spec.attempts && spec.attempts > 0 ? Math.min(10, Math.floor(spec.attempts)) : 0;
  if (attempts) {
    // Numbered attempts (lib/costLedger/retries.ts): the next one only after the last was released.
    r = { ok: null, failure: "error" };
    let n = 1;
    for (; n <= attempts; n++) {
      r = await safeReserve(deps, { ...entry, key: attemptKey(key!, n) }, opts);
      if (!(r.ok === true && !r.created && r.status === "released")) break;
    }
    if (n > attempts) {
      if (enforce) throw new CostRefused("retries_exhausted");
      r = await safeReserve(deps, { ...entry, key: `${key}#over:${randomUUID()}`.slice(0, 200) }, { ...opts, flag: "retries_exhausted" });
    }
  } else {
    r = await safeReserve(deps, entry, opts);
  }

  if (r.ok === null) {
    if (r.failure === "not_installed") return none();
    if (!enforce) return none();
    if (source !== "user") throw new CostRefused("ledger_unavailable");
    void deps.alarm({
      fingerprint: `cost-guard:ledger:${hourKey()}`, platform: "spend",
      title: "Spending guard couldn't reach the cost ledger",
      body: "The cost ledger didn't answer, so SOCIA let a customer's action through without a reservation. Automatic jobs and free features are paused until it answers again. Check the database and the spend page.",
      detail: `${spec.provider} ${entry.feature}: ${r.failure}`,
    });
    return none("ledger_unavailable");
  }

  const repeat = r.ok === true && !r.created;
  const conflict = r.ok === false && r.refused === "key_conflict";
  if (repeat || conflict) {
    if (enforce) throw new CostRefused(conflict ? "key_conflict" : "duplicate", { status: r.ok === true ? r.status : undefined });
    // Shadow: the call goes ahead, under its own row that says it was a repeat.
    r = await safeReserve(deps, { ...entry, key: key ? `${key}#dup:${randomUUID()}`.slice(0, 200) : null }, { ...opts, flag: conflict ? "key_conflict" : "duplicate" });
    if (r.ok !== true) return none(conflict ? "key_conflict" : "duplicate");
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
  return { id: r.id, key, mode, wouldRefuse: r.wouldRefuse, provider: spec.provider };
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

/** The real cost of a ticket's call; null micros = unknown (stored as unknown, counting what was reserved). */
export function settleTicket(t: Ticket | null, micros: number | null, units?: CostUnits, deps: Deps = defaultDeps): Promise<Moved> {
  const id = t?.id;
  return id ? moveWithRetry(() => deps.settle(id, micros, units), deps) : Promise.resolve(null);
}
/** The provider can't have billed: nothing was paid. */
export function releaseTicket(t: Ticket | null, units?: CostUnits, deps: Deps = defaultDeps): Promise<Moved> {
  const id = t?.id;
  return id ? moveWithRetry(() => deps.release(id, units), deps) : Promise.resolve(null);
}
/** Nobody knows whether the provider billed: the reservation keeps counting until reconciled. */
export function uncertainTicket(t: Ticket | null, units?: CostUnits, deps: Deps = defaultDeps): Promise<Moved> {
  const id = t?.id;
  return id ? moveWithRetry(() => deps.uncertain(id, units), deps) : Promise.resolve(null);
}

/** Run a ledger move after the response when inside a request, at once otherwise. Never throws. */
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
 * refused reservation throws CostRefused and the provider is never called. The settle is awaited (and retried);
 * a settle that fails for good leaves the reservation for the sweep.
 */
export async function withCost<T>(
  spec: GuardSpec,
  run: (t: Ticket) => Promise<T>,
  settle: (value: T) => { micros: number | null; units?: CostUnits } | null,
  opts: { onError?: (e: unknown) => FailureRule; deps?: Deps } = {},
): Promise<T> {
  const deps = opts.deps ?? defaultDeps;
  const t = await reserveFor(spec, deps);
  let value: T;
  try {
    value = await run(t);
  } catch (e) {
    const rule = (opts.onError ?? classifyFailure)(e);
    if (rule === "release") await releaseTicket(t, undefined, deps);
    else await uncertainTicket(t, undefined, deps);
    throw e;
  }
  let s: { micros: number | null; units?: CostUnits } | null = null;
  try { s = settle(value); } catch { s = { micros: null }; }
  // A result that says nothing was done (null) releases; otherwise its cost is settled.
  if (s == null) await releaseTicket(t, undefined, deps);
  else if (t.id) await settleTicket(t, s.micros, s.units, deps);
  else if (t.mode !== "off") {
    // Nothing was reserved (the ledger unreadable or not installed): the cost is still recorded, as the
    // recorders did before the guard (a no-op when the ledger isn't installed).
    const ctx = costContext();
    later(() => recordCost({
      ownerId: spec.ownerId ?? ctx?.ownerId ?? null, workspaceId: spec.workspaceId ?? ctx?.workspaceId ?? null,
      provider: spec.provider, feature: spec.feature || ctx?.feature || "unknown", model: spec.model ?? null,
      source: spec.source ?? ctx?.source ?? sourceFor(spec.job ?? currentJob()), job: spec.job ?? currentJob(),
      micros: s.micros, units: { ...(spec.units ?? {}), ...(s.units ?? {}) }, ref: spec.ref ?? null, credits: spec.credits ?? null,
    }));
  }
  return value;
}
