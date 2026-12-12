// What the admin spend page can show about the cost guard (lib/costLedger/guard.ts): the mode it runs in,
// reservations still open or uncertain, what shadow mode would have refused this month (by reason), and this
// month's spend by source (user, background, free) from the running totals. The facts come from
// loadGuardFacts; summarizeGuard is pure. Anything that can't be read is null, never 0. Server only (the loader).

import { guardMode, type GuardMode } from "./guard";
import { periodStart } from "./core";

export type GuardRows = {
  pending: { status: string; reserved_micro_usd: number | string; provider: string }[];
  wouldRefuse: { would_refuse: string; reserved_micro_usd: number | string; source: string }[];
  totals: { scope: string; bucket: string; micros: number | string }[];
};

export type GuardSummary = {
  mode: GuardMode;
  reserved: { count: number; micros: number };
  uncertain: { count: number; micros: number; byProvider: { provider: string; count: number; micros: number }[] };
  /** Shadow mode's would-be refusals this month, by reason; what enforce would have stopped. */
  wouldRefuse: { reason: string; count: number; micros: number; bySource: Record<string, number> }[];
  /** This month's spend by source: settled this month, and still pending (reserved or uncertain). */
  bySource: { source: "user" | "background" | "free"; settledMicros: number; pendingMicros: number }[];
};

const num = (v: number | string | null | undefined) => (typeof v === "number" ? v : Number(v ?? 0)) || 0;

/** The page's numbers from the rows. Pure. */
export function summarizeGuard(r: GuardRows, now: Date, mode: GuardMode = guardMode()): GuardSummary {
  const reserved = r.pending.filter((p) => p.status === "reserved");
  const uncertain = r.pending.filter((p) => p.status === "uncertain");
  const byProvider = new Map<string, { count: number; micros: number }>();
  for (const u of uncertain) {
    const x = byProvider.get(u.provider) ?? { count: 0, micros: 0 };
    x.count++; x.micros += num(u.reserved_micro_usd);
    byProvider.set(u.provider, x);
  }
  const reasons = new Map<string, { count: number; micros: number; bySource: Record<string, number> }>();
  for (const w of r.wouldRefuse) {
    const x = reasons.get(w.would_refuse) ?? { count: 0, micros: 0, bySource: {} };
    x.count++; x.micros += num(w.reserved_micro_usd);
    x.bySource[w.source] = (x.bySource[w.source] ?? 0) + 1;
    reasons.set(w.would_refuse, x);
  }
  const month = `month:${periodStart("month", now).slice(0, 7)}`;
  const sum = (scope: string, bucket: string) => r.totals.filter((t) => t.scope === scope && t.bucket === bucket).reduce((s, t) => s + num(t.micros), 0);
  return {
    mode,
    reserved: { count: reserved.length, micros: reserved.reduce((s, p) => s + num(p.reserved_micro_usd), 0) },
    uncertain: {
      count: uncertain.length, micros: uncertain.reduce((s, p) => s + num(p.reserved_micro_usd), 0),
      byProvider: [...byProvider].map(([provider, v]) => ({ provider, ...v })).sort((a, b) => b.micros - a.micros),
    },
    wouldRefuse: [...reasons].map(([reason, v]) => ({ reason, ...v })).sort((a, b) => b.count - a.count),
    bySource: (["user", "background", "free"] as const).map((source) => ({ source, settledMicros: sum(`system:${source}`, month), pendingMicros: sum(`system:${source}`, "pending") })),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

/** Read the guard's facts; null when the ledger isn't there or can't be read. */
export async function loadGuardFacts(svc: Svc | null, now = new Date()): Promise<GuardSummary | null> {
  if (!svc) return null;
  try {
    const month = `month:${periodStart("month", now).slice(0, 7)}`;
    const [pending, refused, totals] = await Promise.all([
      svc.from("cost_ledger").select("status, reserved_micro_usd, provider").in("status", ["reserved", "uncertain"]).limit(5000),
      svc.from("cost_ledger").select("would_refuse, reserved_micro_usd, source").not("would_refuse", "is", null).gte("created_at", periodStart("month", now)).limit(5000),
      svc.from("cost_ledger_totals").select("scope, bucket, micros").in("scope", ["system:user", "system:background", "system:free"]).in("bucket", ["pending", month]),
    ]);
    if (pending.error || refused.error || totals.error) return null;
    return summarizeGuard({ pending: pending.data ?? [], wouldRefuse: refused.data ?? [], totals: totals.data ?? [] }, now);
  } catch {
    return null;
  }
}
