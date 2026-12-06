// One look at one video's on-screen text, from choosing its frames to keeping
// what was seen (Phase 3, parts 14b to 14d put together). Server only. The two
// things that touch the outside world are handed in: `frames` (takes stills
// from the file) and `ask` (the model). So every path here is tested with
// made-up frames and made-up answers, and nothing in this file can spend money
// by itself.
//
// The order, and why:
//   1. the frames are chosen from the video's own measurements (framePlan.ts);
//   2. the cost is estimated from that plan, and a look that would cost more
//      than the caller allows is not started (cost.ts; Noah: "Estimate the
//      cost of model-based analysis before paid execution");
//   3. the video is claimed (store.ts): if it was already looked at, what was
//      seen is returned and nobody pays; if another request has it, this one
//      stops;
//   4. only then are frames taken and the model asked;
//   5. what was seen, the frames it rests on, the model and what the call
//      really cost are written on the claimed try. A try that fails is written
//      as failed, with what it cost.

import type { createServiceClient } from "@/lib/supabase/service";
import { claudeMicros } from "@/lib/aiSpend";
import { planFrames, type FrameLimits, type PlannedFrame } from "@/lib/editingDna/framePlan";
import type { Measurements } from "@/lib/editingDna/types";
import { estimateLook, type CostEstimate } from "./cost";
import type { NotNow } from "./keys";
import { claimObservation, failObservation, finishObservation } from "./store";
import { TYPOGRAPHY_NOTES, TYPOGRAPHY_VERSION, typographyFrom, typographyPrompt, type Typography } from "./typography";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;
export type TakenFrame = { atSec: number; media_type: "image/jpeg" | "image/png" | "image/webp"; data: string };
type Usage = { input_tokens?: number | null; output_tokens?: number | null };

export type LookDeps = {
  svc: Svc;
  /** Takes a still at each time asked for. A time no still could be taken at is left out; the rest come back in order. */
  frames: (times: number[]) => Promise<TakenFrame[]>;
  /** Asks the model. Its answer is whatever it said, parsed as JSON where it could be. */
  ask: (prompt: string, frames: TakenFrame[]) => Promise<{ answer: unknown; model: string; usage: Usage | null }>;
  /**
   * The model `ask` will ask. The estimate that is checked against the caller's limit is priced at this, so the
   * check and the call cannot be about two different models. (./askModel.ts exports the two together.)
   */
  model: string;
  now: () => Date;
};

export const LOOK = {
  /** The words sent with the frames, counted generously for the estimate (the prompt is about 700 tokens). */
  promptTokens: 1200,
  /** The most the answer may run to; the estimate counts all of it. */
  maxOutputTokens: 3000,
} as const;
export const LOOK_NOTES = {
  noFrames: "No frame could be taken from this video, so nothing was looked at.",
  tooFew: (taken: number, asked: number) => `${taken} of the ${asked} frames chosen could be taken; what was seen rests on those.`,
} as const;

export type LookResult =
  /** Looked at now, and paid for: what was seen, and what this look really cost (the row holds every try's cost together). */
  | { status: "seen"; typography: Typography; frames: PlannedFrame[]; costMicros: number; estimate: CostEstimate }
  /** Already on record: nobody paid again. */
  | { status: "already"; typography: Typography }
  /** Not started: the plan holds no frame (the notes say why). */
  | { status: "nothing_to_look_at"; notes: string[] }
  /** Not started: it would cost more than the caller allows. */
  | { status: "over_budget"; estimate: CostEstimate; maxUsd: number }
  /** Not started: done by someone else just now, being looked at, failed a while ago, or out of tries. */
  | { status: "not_now"; why: NotNow | "taken" }
  /** Started and failed; `costMicros` is what the failed try cost all the same. */
  | { status: "failed"; error: string; costMicros: number };

/**
 * Looks at one video's on-screen text, once. `key`: the video's key, built by the caller from a video the brand
 * already holds (./keys.ts), never taken from a request. The estimate is priced at the model the look will ask
 * (deps.model); the cost written is priced at the model that actually answered.
 */
export async function lookAtTypography(
  deps: LookDeps,
  a: { key: string; measurements: Pick<Measurements, "durationSec" | "cutTimes" | "cutScanSec">; textChanges?: number[] | null; limits?: Partial<FrameLimits>; maxUsd: number },
): Promise<LookResult> {
  const plan = planFrames(a.measurements, { limits: a.limits, textChanges: a.textChanges });
  if (!plan.frames.length) return { status: "nothing_to_look_at", notes: plan.notes };
  const estimate = estimateLook({ frames: plan.frames.length, model: deps.model, promptTokens: LOOK.promptTokens, outputTokens: LOOK.maxOutputTokens });
  if (!(estimate.usd <= a.maxUsd)) return { status: "over_budget", estimate, maxUsd: a.maxUsd };

  const claim = await claimObservation(deps.svc, a.key, "typography", TYPOGRAPHY_VERSION, deps.now());
  if (!claim.claimed) {
    if (claim.why === "done" && claim.row?.observations) return { status: "already", typography: claim.row.observations as Typography };
    if (claim.why === "error") return { status: "failed", error: claim.error ?? "The observation could not be claimed.", costMicros: 0 };
    return { status: "not_now", why: claim.why };
  }
  const fail = async (error: string, costMicros: number): Promise<LookResult> => {
    await failObservation(deps.svc, a.key, "typography", TYPOGRAPHY_VERSION, claim, { error, costMicros }).catch(() => undefined);
    return { status: "failed", error, costMicros };
  };

  let taken: TakenFrame[];
  try { taken = await deps.frames(plan.frames.map((f) => f.atSec)); } catch (e) { return fail(`The frames could not be taken: ${e instanceof Error ? e.message : "unknown error"}`, 0); }
  // A still is evidence only for the moment it was asked for.
  const asked = new Map(plan.frames.map((f) => [f.atSec, f]));
  const used = taken.filter((t) => asked.has(t.atSec));
  if (!used.length) return fail(LOOK_NOTES.noFrames, 0);

  let said: Awaited<ReturnType<LookDeps["ask"]>>;
  try { said = await deps.ask(typographyPrompt(used), used); } catch (e) { return fail(`The model could not be asked: ${e instanceof Error ? e.message : "unknown error"}`, 0); }
  const costMicros = claudeMicros(said.model, said.usage);
  const typography = typographyFrom(said.answer, used);
  // An answer that was not in the shape asked for is a failed try (paid for all the same), so it can be tried again.
  if (typography.notes.includes(TYPOGRAPHY_NOTES.unreadable)) return fail(TYPOGRAPHY_NOTES.unreadable, costMicros);
  if (used.length < plan.frames.length) typography.notes.push(LOOK_NOTES.tooFew(used.length, plan.frames.length));
  const frames = used.map((t) => asked.get(t.atSec)!);
  const done = await finishObservation(deps.svc, a.key, "typography", TYPOGRAPHY_VERSION, claim, { observations: typography, frames, model: said.model, costMicros }, deps.now());
  if (!done.ok) return { status: "failed", error: done.error, costMicros };
  // The try was taken over while this one was looking: what it saw is not written (its cost is counted all the same), and it says so.
  // (A row that is gone altogether is the store's error above, in its own words: nothing was taken over.)
  if (!done.data) return { status: "failed", error: "Another request took this video over while it was being looked at; what this one saw was not kept.", costMicros };
  return { status: "seen", typography, frames, costMicros, estimate };
}
