// What the shared client knows about a call that the response itself doesn't carry: whether the max_tokens
// retry fired (lib/anthropic.ts retryOnMaxTokens) and how long the call took. Kept on the returned message as a
// non-enumerable property, so it is never serialised, compared or sent anywhere; lib/aiUsage.ts reads it into
// the stored usage row. Pure.

export type CallMeta = { retried?: boolean; ms?: number };

const KEY = "__socia_call";

/** Attach `meta` to a response object (no-op for anything that isn't an object). Returns the response. */
export function markCall<T>(res: T, meta: CallMeta): T {
  if (res && typeof res === "object") {
    try { Object.defineProperty(res, KEY, { value: { ...callMeta(res), ...meta }, enumerable: false, configurable: true, writable: true }); } catch { /* frozen: no meta */ }
  }
  return res;
}

/** The meta attached by markCall, or null. */
export function callMeta(res: unknown): CallMeta | null {
  if (!res || typeof res !== "object") return null;
  const m = (res as Record<string, unknown>)[KEY];
  return m && typeof m === "object" ? (m as CallMeta) : null;
}
