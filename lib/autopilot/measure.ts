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

export type CapState = { spentMicros: number; calls: number; refused: string | null };

/** Fetch for the measuring process: Anthropic within `maxMicros` at worst, the allowed hosts, nothing else. */
export function capFetch(inner: typeof fetch, maxMicros: number, allowHosts: string[], state: CapState): typeof fetch {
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
      if (state.spentMicros + est > maxMicros) {
        state.refused = "ceiling";
        throw new CapRefused("ceiling", `the next AI request could cost up to $${(est / 1e6).toFixed(4)}, which would pass the $${(maxMicros / 1e6).toFixed(2)} ceiling`);
      }
      state.spentMicros += est;
      state.calls++;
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
