// Prompt caching (cost efficiency slice B1). A cache breakpoint marks the end of a prefix the API may keep for
// five minutes: tools, then system, then messages, up to and including the marked block. A later request that
// starts with the same bytes reads that prefix at a fraction of the input price (0.05x on Opus 5.5 and Sonnet 5.5,
// 0.1x on other models); writing it costs 1.25x (the 5-minute lifetime; the 1-hour one costs 2x). Both are priced
// in lib/aiSpend.ts. A prefix shorter than the model's minimum (512 tokens on Opus 5.5, Sonnet 5.5 and Haiku 5.5)
// is silently not cached and costs nothing extra. Only stable text goes before a breakpoint; anything that changes
// per request (the question, dates, brand facts) goes after it. Up to 4 breakpoints per request.
// Marking never rewords or reorders what the model is told. Pure.

export const EPHEMERAL = { type: "ephemeral" } as const;

export type CachedText = { type: "text"; text: string; cache_control: typeof EPHEMERAL };

/** A system prompt as one text block with a 5-minute cache breakpoint at its end: the same text the model reads as a plain string. */
export const cachedSystem = (text: string): CachedText[] => [{ type: "text", text, cache_control: EPHEMERAL }];

/** The same request with its system prompt cached (cachedSystem); everything else, messages included, untouched. */
export function withCachedSystem<P extends { system: string }>(params: P): Omit<P, "system"> & { system: CachedText[] } {
  return { ...params, system: cachedSystem(params.system) };
}

/**
 * The same request with its system prompt cut in two, in its own order, with a breakpoint on each part: `stable`
 * (the start of the system prompt that stays the same across a session's turns) and the rest. A turn whose rest
 * differs (another mode's rules) still reads the stable part. The two texts joined are exactly the old string.
 * When the system prompt doesn't start with `stable`, the whole prompt is one cached block (withCachedSystem).
 */
export function withCachedSystemSplit<P extends { system: string }>(params: P, stable: string): Omit<P, "system"> & { system: CachedText[] } {
  const s = params.system;
  if (!stable || !s.startsWith(stable) || s.length === stable.length) return withCachedSystem(params);
  return { ...params, system: [...cachedSystem(stable), ...cachedSystem(s.slice(stable.length))] };
}
