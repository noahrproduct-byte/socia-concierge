// Which models are OpenAI's, and the Claude model that stands in for each when OpenAI can't answer
// (lib/ai/openaiBridge.ts). Noah, 2026-12-21: after the blind comparison of two founder ads he chose the hybrid
// (docs/editor/openai-stage2-2026-12-21.md) for the video editor. A task is moved to an OpenAI model with
// SOCIA_MODEL_OVERRIDES (lib/ai/tasks.ts); nothing here turns one on. No SDK import: the cost guard reads this too.
import { fastModel, mainModel } from "./tasks";

/** Whether `model` is one of OpenAI's (gpt-6.2-sol, gpt-6.1-terra). Pure. */
export const isOpenAiModel = (model: string | null | undefined): boolean => /^gpt-/i.test(model ?? "");

/**
 * The Claude model of the same tier: Terra's steps are the ones that ran on the fast model, Luna's the small one,
 * and Sol's and Astra's the main model. The same step is sent there when OpenAI has no key, can't take the request
 * or fails, so a video is still made.
 */
export function claudeFallback(model: string): string {
  if (/-terra\b/i.test(model)) return fastModel();
  if (/-luna\b/i.test(model)) return "claude-haiku-5-5";
  return mainModel();
}
