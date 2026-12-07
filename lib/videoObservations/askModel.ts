// The one place that asks a model about a video's stills (Phase 3, part 14d).
// Server only. It has never been run. It is handed to lookAtTypography as its
// `ask` when a look is run for real, and no look is run for real without
// Noah's word (his decision 8 of 2026-12-05: "Do not ... run paid live
// evaluations ... without approval"). The one caller is the study's look
// (lib/editingDna/studyLook.ts), which is off unless a server setting turns
// it on.
//
// What it does not do, on purpose:
//   - it does not count the call against the customer's monthly AI allowance
//     or their credits (lib/aiUsage.ts recordAiUsage, lib/aiSpend.ts addSpend):
//     "Do not introduce new customer credit charges." What the call cost is
//     returned to the caller, which writes it on the observation's row
//     (./store.ts). Whoever wires a look into a job must put it under that
//     job's own spending guard (lib/jobBudget.ts) before it runs for anyone;
//   - it does not decide whether to ask: the caller has already chosen the
//     stills, checked the estimate against its limit and claimed the video
//     (./look.ts);
//   - it does not interpret the answer: it hands back what the model said,
//     parsed as JSON where it could be, and ./typography.ts decides what is
//     kept. An answer that was cut off is handed back as no answer.

import { createOnce, FAST_MODEL, effortFor } from "@/lib/anthropic";
import { LOOK, type LookDeps } from "./look";
import { RESERVE_BUDGET_MS } from "@/lib/costLedger/guard";

/** The model a look is asked of, and priced at when its cost is estimated. Override with ANTHROPIC_MODEL_DNA_LOOK. */
export const LOOK_MODEL = process.env.ANTHROPIC_MODEL_DNA_LOOK || FAST_MODEL;

const SYSTEM = "You describe what still frames of a short video show: the text added in the edit and, when asked, how the frames are composed, what was laid over the picture, and its colours. You answer with one JSON object and nothing else. You never guess: where the frames do not show something, you say you cannot tell.";

/** The call and the model it asks, together, as a look takes them: `lookAtTypography({ ...deps, ...REAL_LOOK }, ...)`. */
export const REAL_LOOK: Pick<LookDeps, "ask" | "model"> = { ask: (prompt, frames, opts) => askAboutStills(prompt, frames, opts), model: LOOK_MODEL };
/** The most any one answer may run to, whatever a caller asks for: every kind a look knows, together, is under it. */
export const MAX_ANSWER_TOKENS = 6000;
/**
 * The same pair for a job: the call held to a time limit, and the model it asks. Handed over together
 * (lib/editingDna/runDeps.ts spreads this into a study's look), so the model an estimate is priced at and the
 * model that is asked cannot be two different ones.
 */
export const JOB_LOOK: { askWithin: (timeoutMs: number) => LookDeps["ask"]; model: string } = { askWithin: (timeoutMs) => askAboutStillsWithin(timeoutMs), model: LOOK_MODEL };

/**
 * Sent exactly once, whatever comes back. Two things would otherwise send it again: the SDK's own retries (turned
 * off here), and the shared client's second, larger, streamed call when an answer stops at max_tokens
 * (lib/anthropic.ts retryOnMaxTokens; not used here: createOnce). The estimate a look is checked against counts
 * one call with an answer of at most LOOK.maxOutputTokens, so one call is all that may be made. An answer that is
 * cut off is handed back as no answer (answerFrom), and the try is a failed one, paid for.
 */
export const askAboutStills: LookDeps["ask"] = (prompt, frames, opts) => askOnce(prompt, frames, { maxRetries: 0 }, opts);

/**
 * The same call for a job that has only so long: stopped after `timeoutMs`, headers and body both (the SDK's own
 * timer stops at the response's headers, so the call is also given a signal that ends it). A call that is stopped
 * throws, which a look writes as a failed try. What such a call cost is not known: it may still be billed.
 */
export const askAboutStillsWithin = (timeoutMs: number): LookDeps["ask"] => (prompt, frames, opts) => {
  const ms = Math.max(1_000, Math.round(timeoutMs));
  // `timeout` starts when the request is sent; the signal starts now, before the cost guard's reservation
  // (lib/costLedger/guard.ts RESERVE_BUDGET_MS), so it is given that wait on top.
  return askOnce(prompt, frames, { timeout: ms, maxRetries: 0, signal: AbortSignal.timeout(ms + RESERVE_BUDGET_MS) }, opts);
};

/** The most this answer may run to: what the look counted for what it asks (./look.ts lookBudget), never over the ceiling here. */
const answerTokens = (asked: number | undefined): number => (typeof asked === "number" && Number.isFinite(asked) && asked >= 1 ? Math.min(MAX_ANSWER_TOKENS, Math.floor(asked)) : LOOK.maxOutputTokens);

async function askOnce(prompt: string, frames: Parameters<LookDeps["ask"]>[1], options: { timeout?: number; maxRetries: 0; signal?: AbortSignal }, opts?: { maxOutputTokens?: number }): ReturnType<LookDeps["ask"]> {
  const images = frames.map((f) => ({ type: "image", source: { type: "base64", media_type: f.media_type, data: f.data } }));
  const body = {
    model: LOOK_MODEL, max_tokens: answerTokens(opts?.maxOutputTokens), system: SYSTEM,
    ...(Object.keys(effortFor(LOOK_MODEL, "low")).length ? { output_config: effortFor(LOOK_MODEL, "low") } : {}),
    messages: [{ role: "user", content: [...images, { type: "text", text: prompt }] }],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  const res = await createOnce(body, options);
  const m = res as { model?: string; usage?: { input_tokens?: number; output_tokens?: number } | null; stop_reason?: string; content: { type: string; text?: string }[] };
  return { answer: answerFrom(m.stop_reason, m.content.find((b) => b.type === "text")?.text), model: m.model ?? LOOK_MODEL, usage: m.usage ?? null };
}

/**
 * What the model said, as JSON, or null: an answer that was cut off, or that is not one JSON object, is no answer
 * (./typography.ts then keeps nothing and says so, and the try is written as failed, paid for all the same).
 * A fence around the object is taken off; nothing else is repaired. Pure.
 */
export function answerFrom(stopReason: string | null | undefined, text: string | null | undefined): unknown {
  if (stopReason === "max_tokens" || !text) return null;
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (!t.startsWith("{") || !t.endsWith("}")) return null;
  try { return JSON.parse(t) as unknown; } catch { return null; }
}
