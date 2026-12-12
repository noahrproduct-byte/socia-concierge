// A time limit for one call of the shared Claude client that the cost guard's wait never shortens. Pure: no SDK
// import, so the code that makes calls can use it while tests stand in for lib/anthropic.ts.

const TIMER = Symbol("socia.callTimeout");
export type CallTimer = { pause: () => void; resume: () => void };

/** The pause and resume of a callTimeout signal, or null for any other signal. */
export const timerOf = (s: unknown): CallTimer | null => ((s as Record<symbol, CallTimer> | null | undefined)?.[TIMER] ?? null);

/**
 * A signal that aborts `ms` after it is made, like AbortSignal.timeout, except that lib/anthropic.ts createOnce
 * pauses it while the cost guard reserves (lib/costLedger/guard.ts, at most RESERVE_BUDGET_MS) and restarts it,
 * whole, when the request is sent: the wait for the ledger never shortens a call's own time limit.
 */
export function callTimeout(ms: number): AbortSignal {
  const ctl = new AbortController();
  let t: ReturnType<typeof setTimeout> | null = null;
  const arm = () => { t = setTimeout(() => ctl.abort(new DOMException("The operation timed out.", "TimeoutError")), ms); };
  arm();
  Object.defineProperty(ctl.signal, TIMER, {
    value: { pause: () => { if (t) clearTimeout(t); t = null; }, resume: () => { if (!t && !ctl.signal.aborted) arm(); } } satisfies CallTimer,
  });
  return ctl.signal;
}
