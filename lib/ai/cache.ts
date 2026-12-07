// Prompt caching (cost efficiency slice B1). A cache breakpoint marks the end of a prefix the API may keep for
// five minutes: tools, then system, then messages, up to and including the marked block. A later request that
// starts with the same bytes reads that prefix at a tenth of the input price; writing it costs 1.25x (the 5-minute
// TTL; the 1-hour TTL costs 2x, priced in lib/aiSpend.ts). A prefix shorter than the model's minimum (512 tokens
// on Opus 5.5 and Sonnet 5.5) is silently not cached and costs nothing extra. Only stable text goes before a
// breakpoint; anything that changes per request (the question, dates, brand facts) goes after it.
// Marking never changes what the model is told: the same text, in the same order. Pure.

export const EPHEMERAL = { type: "ephemeral" } as const;

export type CachedText = { type: "text"; text: string; cache_control: typeof EPHEMERAL };

/** A system prompt as one text block with a 5-minute cache breakpoint at its end: the same text the model reads as a plain string. */
export const cachedSystem = (text: string): CachedText[] => [{ type: "text", text, cache_control: EPHEMERAL }];

/** The same request with its system prompt cached (cachedSystem); everything else, messages included, untouched. */
export function withCachedSystem<P extends { system: string }>(params: P): Omit<P, "system"> & { system: CachedText[] } {
  return { ...params, system: cachedSystem(params.system) };
}
