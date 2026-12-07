// The one place that asks a model how a video is told, from its transcript
// (./tell.ts). Server only. It has never been run: it is reached only from
// lib/editingDna/listenAgain.ts, inside the editing DNA job, with
// EDITING_DNA_STORY=1 on the server, which no server has.
//
// What it does not do, on purpose (as ./askModel.ts for a look):
//   - it does not count the call against the customer's monthly AI allowance
//     or credits; what it cost is handed back, written on the row and added to
//     the day's total for automatic jobs by the caller;
//   - it does not decide whether to ask: the caller has checked the setting,
//     the estimate and the time, and claimed the video;
//   - it does not interpret the answer: ./story.ts decides what is kept.

import { RESERVE_BUDGET_MS } from "@/lib/costLedger/guard";
import { FAST_MODEL, createOnce, effortFor } from "@/lib/anthropic";
// Read only when an answer comes back, never while this module loads (a test of the look may stand in for that module).
import * as lookCall from "./askModel";
import { STORY, STORY_INSTRUCTIONS, type StoryAsk, type TellDeps } from "./tell";

/**
 * The model a reading is asked of, and priced at when its cost is estimated: ANTHROPIC_MODEL_DNA_STORY, else the
 * look's model (./askModel.ts LOOK_MODEL, worked out the same way here; a test holds the two together).
 */
export const STORY_MODEL = process.env.ANTHROPIC_MODEL_DNA_STORY || process.env.ANTHROPIC_MODEL_DNA_LOOK || FAST_MODEL;

/**
 * The call, sent exactly once whatever comes back (no SDK retries, and createOnce: no second, larger call when an
 * answer stops at its limit), and stopped after `timeoutMs`, headers and body both. A call that is stopped throws,
 * which ./tell.ts writes as a failed try. The fixed instructions go first, as the system prompt; the transcript's
 * segments last, as the one message.
 */
export const askStoryWithin = (timeoutMs: number): StoryAsk => async (prompt, opts) => {
  const ms = Math.max(1_000, Math.round(timeoutMs));
  const effort = effortFor(STORY_MODEL, "low");
  const body = {
    model: STORY_MODEL,
    max_tokens: Math.min(STORY.maxOutputTokens, Math.max(1, Math.floor(opts.maxOutputTokens))),
    system: STORY_INSTRUCTIONS,
    ...(Object.keys(effort).length ? { output_config: effort } : {}),
    messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
  };
  // `timeout` starts when the request is sent; the signal starts now, before the cost guard's reservation
  // (lib/costLedger/guard.ts RESERVE_BUDGET_MS), so it is given that wait on top.
  const res = await createOnce(body, { timeout: ms, maxRetries: 0, signal: AbortSignal.timeout(ms + RESERVE_BUDGET_MS) });
  const m = res as { model?: string; usage?: { input_tokens?: number; output_tokens?: number } | null; stop_reason?: string; content?: { type: string; text?: string }[] };
  return { answer: lookCall.answerFrom(m.stop_reason, m.content?.find((b) => b.type === "text")?.text), model: m.model ?? STORY_MODEL, usage: m.usage ?? null };
};

/** The call and the model it asks, together, so the estimate and the call cannot be about two different models. */
export const JOB_STORY: Pick<TellDeps, "askWithin" | "model"> = { askWithin: askStoryWithin, model: STORY_MODEL };
