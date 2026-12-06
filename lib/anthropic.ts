import Anthropic from "@anthropic-ai/sdk";
import { watchedAnthropicFetch } from "./providerAlarm";

// Reads ANTHROPIC_API_KEY from the environment. Every answer passes through a
// watcher that tells the admins when SOCIA's credit balance runs out (lib/providerAlarm.ts).
export const anthropic = new Anthropic({ fetch: watchedAnthropicFetch() });

/** The most output a retried call may ask for. */
export const RETRY_MAX_TOKENS = 32_000;

/**
 * Thinking can't be turned off on the 5 family and it shares max_tokens with
 * the answer, so a call with a tight budget can stop mid-answer (stop_reason
 * "max_tokens"): unreadable JSON, half a caption. Every non-streaming call
 * through this client is therefore asked once more with 2.5x the room when
 * that happens. The returned usage adds both calls, so cost records stay true.
 */
/**
 * Text with no half emoji left in it. Text cut with .slice() can end on half of a character pair (an emoji
 * in a caption), and the API then rejects the whole request as invalid JSON ("unexpected end of hex
 * escape", a Monday plan, 2026-11-23). Every string sent is made whole here. Pure.
 */
export function wellFormed<T>(v: T): T {
  if (typeof v === "string") {
    const s = v as string & { toWellFormed?: () => string };
    return (typeof s.toWellFormed === "function" ? s.toWellFormed() : s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd")) as T;
  }
  if (Array.isArray(v)) return v.map(wellFormed) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, wellFormed(x)])) as T;
  return v;
}

export function retryOnMaxTokens(client: Anthropic): void {
  const messages = client.messages;
  const raw = messages.create.bind(messages);
  // Not an async function: a streaming call must get the SDK's own reply
  // object back untouched, because messages.stream() calls .withResponse() on
  // it (an async wrapper turned it into a plain Promise and broke Ask SOCIA).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (messages as any).create = (params: any, options?: any) => {
    const clean = params ? { ...params, system: wellFormed(params.system), messages: wellFormed(params.messages) } : params;
    if (clean?.stream) return raw(clean, options);
    return retried(clean, options);
  };
  // The same call with no second try, for a caller that has a hard time limit and a cost ceiling and would rather
  // have a cut-off answer than a second, larger, streamed call (createOnce, below).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (messages as any).createOnce = (params: any, options?: any) =>
    raw(params ? { ...params, system: wellFormed(params.system), messages: wellFormed(params.messages) } : params, options);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const retried = async (params: any, options?: any) => {
    const first = await raw(params, options);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = first as any;
    const budget = Number(params?.max_tokens) || 0;
    if (res?.stop_reason !== "max_tokens" || !budget || budget >= RETRY_MAX_TOKENS) return first;
    const more = Math.min(RETRY_MAX_TOKENS, Math.round(budget * 2.5));
    console.warn(`[anthropic] answer cut off at ${budget} tokens (${params.model}); asking again with ${more}`);
    // Streamed: the SDK refuses a non-streamed call this large ("Streaming is required for operations that
    // may take longer than 10 minutes"), which is how every retried Monday plan failed.
    const again = { ...params, max_tokens: more };
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const second = (typeof messages.stream === "function"
      ? await messages.stream(again as any, options).finalMessage()
      : await raw(again, options)) as any;
    /* eslint-enable @typescript-eslint/no-explicit-any */
    const sum = (k: string) => (Number(res.usage?.[k]) || 0) + (Number(second.usage?.[k]) || 0);
    if (second?.usage) second.usage = { ...second.usage, input_tokens: sum("input_tokens"), output_tokens: sum("output_tokens") };
    return second;
  };
}
retryOnMaxTokens(anthropic);

/**
 * One non-streaming call through the shared client that is sent exactly once: an answer that stops at max_tokens
 * comes back as it is and is NOT asked again with more room. The only caller is the look at a video's frames
 * (lib/videoObservations/askModel.ts), whose cost is estimated and limited before it is made.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createOnce = (params: any, options?: any): Promise<unknown> => (anthropic.messages as any).createOnce(params, options);

// Opus 5.5 is the default: it succeeds Opus 5 at a lower price. The
// deliverable quality is the whole product, so we don't downgrade for cost
// here. Override with ANTHROPIC_MODEL if needed.
export const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
/**
 * `output_config.effort` for a call on `model`, to spread into output_config.
 * Opus 5.5 defaults to "medium" where Opus 5 ran at "high"; SOCIA keeps "high"
 * unless a call asks for less. Effort is how much the model thinks (thinking
 * can't be turned off on Opus 5.5). Models before the 5 family may not take
 * effort, so an override to one of them gets nothing.
 */
export function effortFor(model: string, effort: Effort = "high"): { effort?: Effort } {
  return /^claude-(opus|sonnet|haiku|fable)-5/.test(model) ? { effort } : {};
}

// A cheaper, faster model for high-volume, well-bounded work (per-clip
// summaries in Build from Clips). Override with ANTHROPIC_MODEL_FAST.
export const FAST_MODEL = process.env.ANTHROPIC_MODEL_FAST || "claude-sonnet-5-5";

/**
 * Which model a task runs on. Each Build-from-Clips pass has its own
 * environment override so quality vs cost can be tested per pass without a
 * deploy of new code:
 *   studio_clip   per-clip card (pass 1)      ANTHROPIC_MODEL_STUDIO_CLIP   default: fast
 *   studio_batch  batch reasoning (pass 2)    ANTHROPIC_MODEL_STUDIO_BATCH  default: MODEL
 *   studio_edl    EDL + edit guide (pass 3)   ANTHROPIC_MODEL_STUDIO_EDL    default: fast
 *   ask           Ask SOCIA answers           ANTHROPIC_MODEL_ASK           default: fast (Noah, 2026-11-02: speed first)
 * The easier, well-bounded writing and sorting tasks run on the fast model,
 * which costs half as much (Noah, 2026-11-15: "use cheaper AI only for easier
 * tasks, for example caption generation"). Each keeps an override so one can
 * be moved back without a deploy of new code:
 *   caption        Generate Caption (composer)        ANTHROPIC_MODEL_CAPTION
 *   improve        hook, caption and CTA options      ANTHROPIC_MODEL_IMPROVE
 *   comment_reply  a short reply to one comment       ANTHROPIC_MODEL_COMMENT_REPLY
 *   animated_pick  which plan days suit animation     ANTHROPIC_MODEL_ANIMATED_PICK
 *   animated_fit   whether animation suits an account ANTHROPIC_MODEL_ANIMATED_FIT
 * Plans, audits, ratings, ideas and the videos themselves stay on MODEL.
 * The EDL pass defaults to the fast model because its output is validated and
 * snapped deterministically afterwards (lib/studioClips/edl.ts).
 */
export type ModelTask = "default" | "fast" | "studio_clip" | "studio_batch" | "studio_edl" | "caption" | "improve" | "comment_reply" | "animated_pick" | "animated_fit" | "ask" | "clipper_pick" | "clipper_frame";
/** The easier tasks that run on the fast model by default. */
export const EASY_TASKS = ["caption", "improve", "comment_reply", "animated_pick", "animated_fit"] as const satisfies readonly ModelTask[];
export function modelFor(task: ModelTask): string {
  switch (task) {
    case "fast": return FAST_MODEL;
    case "studio_clip": return process.env.ANTHROPIC_MODEL_STUDIO_CLIP || FAST_MODEL;
    case "studio_batch": return process.env.ANTHROPIC_MODEL_STUDIO_BATCH || MODEL;
    case "studio_edl": return process.env.ANTHROPIC_MODEL_STUDIO_EDL || FAST_MODEL;
    case "caption": return process.env.ANTHROPIC_MODEL_CAPTION || FAST_MODEL;
    case "improve": return process.env.ANTHROPIC_MODEL_IMPROVE || FAST_MODEL;
    case "comment_reply": return process.env.ANTHROPIC_MODEL_COMMENT_REPLY || FAST_MODEL;
    case "animated_pick": return process.env.ANTHROPIC_MODEL_ANIMATED_PICK || FAST_MODEL;
    case "animated_fit": return process.env.ANTHROPIC_MODEL_ANIMATED_FIT || FAST_MODEL;
    case "ask": return process.env.ANTHROPIC_MODEL_ASK || FAST_MODEL;
    // Picking the moments of a long video is the judgement the clipper is sold on.
    case "clipper_pick": return process.env.ANTHROPIC_MODEL_CLIPPER_PICK || MODEL;
    // Run once per clip made, on up to 30 frames.
    case "clipper_frame": return process.env.ANTHROPIC_MODEL_CLIPPER_FRAME || FAST_MODEL;
    default: return MODEL;
  }
}

// Availability helpers live in lib/aiStatus.ts — free of this SDK import, so
// client components can render an AI state without bundling the SDK (its
// constructor throws in a browser).
import { aiFailureKind, type AiUnavailable } from "./aiStatus";
export { aiFailureKind, AI_UNAVAILABLE_COPY, type AiUnavailable } from "./aiStatus";

/**
 * Classify a failed AI call AND log why, for routes that answer with the
 * AI_UNAVAILABLE_COPY sentence. The sentence alone ("aren't configured",
 * "couldn't be reached") hides the real cause; this line in the function logs
 * says it (401 invalid key, 400 credit, 429, 529 overloaded). The provider's
 * message never contains the key.
 */
export function aiFailure(route: string, err: unknown): AiUnavailable {
  const kind = aiFailureKind(err);
  const status = (err as { status?: unknown })?.status;
  const message = (err instanceof Error ? err.message : String(err ?? "")).replace(/\s+/g, " ").slice(0, 300);
  console.error(`[ai] ${route} ${kind}${typeof status === "number" ? ` status=${status}` : ""}: ${message}`);
  return kind;
}
