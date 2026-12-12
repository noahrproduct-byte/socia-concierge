// The hard ceiling for measuring one real Autopilot build (scripts/autopilot/measure-build.ts). Every request the
// process makes goes through capFetch: an Anthropic request is priced before it is sent at its most (the cost
// ledger's own estimate: the whole prompt plus max_tokens of output, lib/costLedger/claude.ts claudeEstimate) and
// refused once the sum would pass the ceiling; a request to any other paid provider is refused outright, and only the
// hosts named (the database) are let through. Retries are new requests and counted again. Nothing is sent after a
// refusal. Pure apart from the fetch it wraps.
import { claudeEstimate } from "@/lib/costLedger/claude";

/** The most one measurement may be allowed to cost, whatever --max-usd says. */
export const MEASURE_CEILING_USD = 5;

export class CapRefused extends Error {
  constructor(public reason: "ceiling" | "host", detail: string) { super(`Measurement stopped before sending: ${detail}`); }
}

/** `maxMicros`: the ceiling, read at each request, so the cap can go in (at 0) before the budget is known. */
export type CapState = { spentMicros: number; calls: number; refused: string | null; maxMicros?: number };

/** Fetch for the measuring process: Anthropic within `maxMicros` at worst, the allowed hosts, nothing else. */
export function capFetch(inner: typeof fetch, maxMicros: number, allowHosts: string[], state: CapState, onReserve?: (s: CapState) => void): typeof fetch {
  const allowed = new Set(allowHosts.map((h) => h.toLowerCase()));
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url);
    const host = url.hostname.toLowerCase();
    if (host === "api.anthropic.com") {
      let body: Record<string, unknown> | null = null;
      try { body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null; } catch { body = null; }
      // A request whose size can't be read can't be priced: refused, never guessed.
      if (!body) { state.refused = "unpriced request"; throw new CapRefused("ceiling", "an AI request that couldn't be priced"); }
      const est = claudeEstimate(body as never, { allowRetry: false }).micros;
      const ceiling = Math.min(maxMicros, state.maxMicros ?? maxMicros);
      if (state.spentMicros + est > ceiling) {
        state.refused = "ceiling";
        throw new CapRefused("ceiling", `the next AI request could cost up to $${(est / 1e6).toFixed(4)}, which would pass the $${(ceiling / 1e6).toFixed(2)} ceiling`);
      }
      state.spentMicros += est;
      state.calls++;
      // Recorded (the shared spend ledger) before the request leaves, so a run that dies mid-call still counts it.
      onReserve?.(state);
      return inner(input, init);
    }
    if (allowed.has(host) || host === "localhost" || host === "127.0.0.1") return inner(input, init);
    state.refused = `host ${host}`;
    throw new CapRefused("host", `a request to ${host}, which this measurement doesn't allow`);
  }) as typeof fetch;
}

/** --max-usd as a ceiling in millionths of a dollar, or why it can't be one. Pure. */
export function ceilingMicros(raw: string | null): { micros: number } | { error: string } {
  const n = Number(raw);
  if (raw == null || !Number.isFinite(n) || n <= 0) return { error: "A measurement needs --max-usd <dollars above 0>, the hard ceiling. Nothing was run." };
  if (n > MEASURE_CEILING_USD) return { error: `--max-usd can be at most ${MEASURE_CEILING_USD} for one build. Nothing was run.` };
  return { micros: Math.round(n * 1_000_000) };
}

/**
 * The shared spend ledger every paid run uses (~/.socia/eval-spend-ledger.jsonl, lib/ai/evals/run.ts SHARED_LEDGER):
 * --max-usd is one ceiling over every run, evaluations and measurements together. Spent so far is every call id at
 * its latest line. A run may spend only what is left, and never more than MEASURE_CEILING_USD. Pure.
 */
export function sharedBudget(ledger: { callId: string; usd: number | string }[], maxMicros: number): { spentUsd: number; leftMicros: number; error: string | null } {
  const latest = new Map<string, number>();
  for (const e of ledger) latest.set(e.callId, Number(e.usd) || 0);
  const spentUsd = [...latest.values()].reduce((a, b) => a + b, 0);
  const leftMicros = Math.min(maxMicros, MEASURE_CEILING_USD * 1_000_000) - Math.ceil(spentUsd * 1_000_000);
  return leftMicros > 0
    ? { spentUsd, leftMicros, error: null }
    : { spentUsd, leftMicros: 0, error: `The shared spend ledger already records $${spentUsd.toFixed(4)} of paid runs, which uses up --max-usd $${(maxMicros / 1e6).toFixed(2)}. It is one budget for every run; raising it takes a higher --max-usd from Noah. Nothing was run.` };
}

/** The ledger line for this run: one call id per measurement, its latest line its cost (worst case until measured). */
export function measureLine(runId: string, usd: number, basis: "reserved worst case (no answer recorded yet)" | "usage", calls: number) {
  return { callId: `autopilot-measure:${runId}`, runner: "autopilot-measure", key: runId, at: new Date().toISOString(), model: "several", usage: null, usd, status: basis === "usage" ? "answered" : "sending", basis, calls };
}
