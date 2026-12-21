// Which models are OpenAI's, and the Claude model that stands in for each when OpenAI can't answer
// (lib/ai/openaiBridge.ts). Noah, 2026-12-21: after the blind comparison of two founder ads he chose the hybrid
// (docs/editor/openai-stage2-2026-12-21.md) for the video editor. A task is moved to an OpenAI model with
// SOCIA_MODEL_OVERRIDES (lib/ai/tasks.ts); nothing here turns one on. No SDK import: the cost guard reads this too.
import { DEFAULT_FAST_MODEL, DEFAULT_MAIN_MODEL, fastModel, mainModel } from "./tasks";

/** Whether `model` is one of OpenAI's (gpt-6.2-sol, gpt-6.1-terra). Pure. */
export const isOpenAiModel = (model: string | null | undefined): boolean => /^gpt-/i.test(model ?? "");

/**
 * The Claude model of the same tier: Terra's steps are the ones that ran on the fast model, Luna's the small one,
 * and Sol's and Astra's the main model. The same step is sent there when OpenAI has no key, can't take the request
 * or fails, so a video is still made.
 */
export function claudeFallback(model: string): string {
  // Never one of OpenAI's, whatever ANTHROPIC_MODEL or ANTHROPIC_MODEL_FAST were set to.
  const claude = (m: string, d: string) => (isOpenAiModel(m) ? d : m);
  if (/-terra\b/i.test(model)) return claude(fastModel(), DEFAULT_FAST_MODEL);
  if (/-luna\b/i.test(model)) return "claude-haiku-5-5";
  return claude(mainModel(), DEFAULT_MAIN_MODEL);
}

/** How long OpenAI gets before the step is sent to Claude instead. The editor's quick steps (Terra) sit in routes
 *  that end after 120 s and took 28 s at most in the benchmark; the cut and the designs (Sol) took 87 s at most. */
export const openAiTimeoutMs = (model: string): number => (/-(terra|luna)\b/i.test(model) ? 45_000 : 110_000);
