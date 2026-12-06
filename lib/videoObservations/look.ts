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
import { notNow, type NotNow, type ObservationKind } from "./keys";
import { claimObservation, failObservation, finishObservation, readObservation } from "./store";
import { TYPOGRAPHY_ASK, TYPOGRAPHY_NOTES, TYPOGRAPHY_VERSION, framesLine, typographyFrom, typographyPrompt, type Typography } from "./typography";
import { COLOR_VERSION, COMPOSITION_VERSION, TECHNIQUES_VERSION, VISUAL_ASK, nothingKept, colorFrom, compositionFrom, techniquesFrom } from "./visual";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;
export type TakenFrame = { atSec: number; media_type: "image/jpeg" | "image/png" | "image/webp"; data: string };
type Usage = { input_tokens?: number | null; output_tokens?: number | null };

export type LookDeps = {
  svc: Svc;
  /** Takes a still at each time asked for. A time no still could be taken at is left out; the rest come back in order. */
  frames: (times: number[]) => Promise<TakenFrame[]>;
  /**
   * Asks the model. Its answer is whatever it said, parsed as JSON where it could be. `opts.maxOutputTokens`: the
   * most the answer may run to for what is asked this time (more is asked when more kinds are looked at together).
   */
  ask: (prompt: string, frames: TakenFrame[], opts?: { maxOutputTokens?: number }) => Promise<{ answer: unknown; model: string; usage: Usage | null }>;
  /**
   * The model `ask` will ask. The estimate that is checked against the caller's limit is priced at this, so the
   * check and the call cannot be about two different models. (./askModel.ts exports the two together.)
   */
  model: string;
  now: () => Date;
};

export const LOOK = {
  /** The words sent with the frames for the text on screen alone, counted generously for the estimate (the prompt is about 700 tokens). */
  promptTokens: 1200,
  /** The most the answer about the text on screen alone may run to; the estimate counts all of it. */
  maxOutputTokens: 3000,
} as const;
export const LOOK_NOTES = {
  noFrames: "No frame could be taken from this video, so nothing was looked at.",
  tooFew: (taken: number, asked: number) => `${taken} of the ${asked} frames chosen could be taken; what was seen rests on those.`,
  takenOver: "Another request took this video over while it was being looked at; what this one saw was not kept.",
  notWritten: "(This failed try could not be written on the video's row, so its cost is not on the row either.)",
} as const;

/**
 * Each kind of thing a look can see: the version of its shape, what of an answer is kept, whether that was an
 * answer that could not be read, and what it adds to the estimate (the words asked, and the most its part of the
 * answer may run to). The text on screen carries the words every look sends (the frames and the general rules).
 */
/** `failed`: why what was kept of an answer is a failed try (nothing could be read, or nothing sent was described), or null. */
const KINDS: Record<ObservationKind, { version: number; from: (answer: unknown, frames: { atSec: number }[]) => { notes: string[] }; failed: (kept: { notes: string[] }) => string | null; promptTokens: number; outputTokens: number }> = {
  typography: { version: TYPOGRAPHY_VERSION, from: typographyFrom, failed: (k) => (k.notes.includes(TYPOGRAPHY_NOTES.unreadable) ? TYPOGRAPHY_NOTES.unreadable : null), promptTokens: 800, outputTokens: LOOK.maxOutputTokens },
  composition: { version: COMPOSITION_VERSION, from: compositionFrom, failed: nothingKept, promptTokens: 350, outputTokens: 1100 },
  techniques: { version: TECHNIQUES_VERSION, from: techniquesFrom, failed: nothingKept, promptTokens: 350, outputTokens: 900 },
  color: { version: COLOR_VERSION, from: colorFrom, failed: nothingKept, promptTokens: 200, outputTokens: 400 },
};
/** The version of each kind's shape that a look writes today. A row at another version is another row. */
export const LOOK_VERSION: Record<ObservationKind, number> = { typography: KINDS.typography.version, composition: KINDS.composition.version, techniques: KINDS.techniques.version, color: KINDS.color.version };
/** The words every look sends whatever it asks about: the frames, and the rules that hold for every kind. */
const BASE_PROMPT_TOKENS = 400;

/** What a look at these kinds together is counted as before it is made: the words sent and the most the answer may run to. */
export function lookBudget(kinds: readonly ObservationKind[]): { promptTokens: number; outputTokens: number } {
  const each = Array.from(new Set(kinds));
  return { promptTokens: BASE_PROMPT_TOKENS + each.reduce((n, k) => n + KINDS[k].promptTokens, 0), outputTokens: each.reduce((n, k) => n + KINDS[k].outputTokens, 0) };
}

/** The words sent with the frames for several kinds at once: one JSON object with one key for each kind asked for. */
export function lookPrompt(frames: { atSec: number }[], kinds: readonly ObservationKind[]): string {
  const each = (Object.keys(KINDS) as ObservationKind[]).filter((k) => kinds.includes(k));
  const shape = (k: ObservationKind) => (k === "typography" ? `"typography": ${TYPOGRAPHY_ASK.shape}` : VISUAL_ASK[k].shape);
  const rules = (k: ObservationKind) => (k === "typography" ? `For "typography": ${TYPOGRAPHY_ASK.what} ${TYPOGRAPHY_ASK.rules}` : VISUAL_ASK[k].rules);
  return [
    framesLine(frames),
    `Answer with one JSON object and nothing else, with exactly ${each.length === 1 ? "this key" : "these keys"}: ${each.map((k) => `"${k}"`).join(", ")}. In exactly this shape:`,
    `{${each.map(shape).join(", ")}}`,
    ...each.map(rules),
    'For ANY property you cannot tell from these frames, answer "cannot_tell" instead of guessing; that is a good answer. Describe only what the frames show. Do not describe the video, the people or the brand in words, and do not say whether anything is good.',
  ].join("\n");
}

/** What came of one kind in a look. */
export type KindLook =
  /** Looked at now, and paid for: what was seen, and this kind's share of what the call really cost. */
  | { status: "seen"; observation: unknown; costMicros: number }
  /** Already on record: nobody paid again. */
  | { status: "already"; observation: unknown }
  /** Not started: being looked at, failed a while ago, out of tries, or taken by another request just now. */
  | { status: "not_now"; why: NotNow | "taken" }
  /** Started and failed, or could not be started; `costMicros` is this kind's share of what a failed call cost all the same. */
  | { status: "failed"; error: string; costMicros: number };

export type VideoLook =
  /** Not started: the plan holds no frame (the notes say why). */
  | { status: "nothing_to_look_at"; notes: string[] }
  /** Not started: what is still to be looked at would cost more than the caller allows. */
  | { status: "over_budget"; estimate: CostEstimate; maxUsd: number }
  /**
   * Each kind asked for has an outcome. `asked`: the kinds the model was really asked about (none when everything
   * was already on record or could not be started). `costMicros`: what the one call really cost, all kinds together.
   */
  | { status: "looked"; kinds: Partial<Record<ObservationKind, KindLook>>; asked: ObservationKind[]; frames: PlannedFrame[]; costMicros: number; estimate: CostEstimate | null };

type LookInput = { key: string; measurements: Pick<Measurements, "durationSec" | "cutTimes" | "cutScanSec">; textChanges?: number[] | null; limits?: Partial<FrameLimits>; maxUsd: number };

/**
 * Looks at one video's frames for the kinds asked for, with ONE call of the model for every kind that still needs
 * looking at. `key`: the video's key, built by the caller from a video the brand already holds (./keys.ts), never
 * taken from a request. The order, and why:
 *   1. the frames are chosen from the video's own measurements;
 *   2. each kind's row is read: one already on record is given back and not paid for again; one that is being
 *      looked at, failed a short while ago or is out of tries is left;
 *   3. the cost of asking about the kinds that are left is estimated, priced at the model that will be asked, and a
 *      look that would cost more than the caller allows is not started;
 *   4. each of those kinds is claimed (of two requests only one gets a claim);
 *   5. only then are frames taken and the model asked, once;
 *   6. what was seen of each kind is written on its own claimed try with its share of what the call really cost. A
 *      kind whose part of the answer cannot be read is a failed try (paid for all the same) and can be tried again;
 *      the others are kept.
 * `alone`: ask about the text on screen by itself in its own words (the answer is that object, not an object with
 * a key for it). Only for the one kind.
 */
export async function lookAtVideo(deps: LookDeps, a: LookInput & { kinds: readonly ObservationKind[]; alone?: boolean }): Promise<VideoLook> {
  const plan = planFrames(a.measurements, { limits: a.limits, textChanges: a.textChanges });
  if (!plan.frames.length) return { status: "nothing_to_look_at", notes: plan.notes };
  const wanted = (Object.keys(KINDS) as ObservationKind[]).filter((k) => a.kinds.includes(k));
  const alone = Boolean(a.alone) && wanted.length === 1 && wanted[0] === "typography";
  const kinds: Partial<Record<ObservationKind, KindLook>> = {};
  const none = (): VideoLook => ({ status: "looked", kinds, asked: [], frames: [], costMicros: 0, estimate: null });

  // What is already on record, and what may not be tried now.
  const open: ObservationKind[] = [];
  for (const k of wanted) {
    const row = await readObservation(deps.svc, a.key, k, KINDS[k].version);
    if (!row.ok) { kinds[k] = { status: "failed", error: row.error, costMicros: 0 }; continue; }
    const why = notNow(row.data, deps.now());
    if (why === "done" && row.data?.observations) kinds[k] = { status: "already", observation: row.data.observations };
    else if (why) kinds[k] = { status: "not_now", why };
    else open.push(k);
  }
  if (!open.length) return none();

  const budget = alone ? { promptTokens: LOOK.promptTokens, outputTokens: LOOK.maxOutputTokens } : lookBudget(open);
  const estimate = estimateLook({ frames: plan.frames.length, model: deps.model, ...budget });
  if (!(estimate.usd <= a.maxUsd)) return { status: "over_budget", estimate, maxUsd: a.maxUsd };

  const claimed: { kind: ObservationKind; claim: { attempt: number } }[] = [];
  for (const k of open) {
    const claim = await claimObservation(deps.svc, a.key, k, KINDS[k].version, deps.now());
    if (claim.claimed) { claimed.push({ kind: k, claim }); continue; }
    if (claim.why === "done" && claim.row?.observations) kinds[k] = { status: "already", observation: claim.row.observations };
    else if (claim.why === "error") kinds[k] = { status: "failed", error: claim.error ?? "The observation could not be claimed.", costMicros: 0 };
    else kinds[k] = { status: "not_now", why: claim.why };
  }
  if (!claimed.length) return none();
  const asked = claimed.map((c) => c.kind);
  /** Every claimed kind fails the same way, at the same share of the cost. */
  const failAll = async (error: string, costMicros: number, frames: PlannedFrame[] = []): Promise<VideoLook> => {
    const share = shares(costMicros, claimed.length);
    for (const [i, c] of claimed.entries()) {
      const wrote = await written(failObservation(deps.svc, a.key, c.kind, KINDS[c.kind].version, c.claim, { error, costMicros: share[i] }));
      kinds[c.kind] = { status: "failed", error: wrote ? error : `${error} ${LOOK_NOTES.notWritten}`, costMicros: share[i] };
    }
    return { status: "looked", kinds, asked, frames, costMicros, estimate };
  };

  let taken: TakenFrame[];
  try { taken = await deps.frames(plan.frames.map((f) => f.atSec)); } catch (e) { return failAll(`The frames could not be taken: ${e instanceof Error ? e.message : "unknown error"}`, 0); }
  // A still is evidence only for the moment it was asked for.
  const planned = new Map(plan.frames.map((f) => [f.atSec, f]));
  // Each planned moment once, whatever was handed back: the estimate counted one frame a moment, so no more is sent.
  const sent = new Set<number>();
  const used = taken.filter((t) => planned.has(t.atSec) && !sent.has(t.atSec) && Boolean(sent.add(t.atSec)));
  if (!used.length) return failAll(LOOK_NOTES.noFrames, 0);
  const frames = used.map((t) => planned.get(t.atSec)!);

  const maxOutputTokens = alone ? LOOK.maxOutputTokens : lookBudget(asked).outputTokens;
  let said: Awaited<ReturnType<LookDeps["ask"]>>;
  try { said = await deps.ask(alone ? typographyPrompt(used) : lookPrompt(used, asked), used, { maxOutputTokens }); } catch (e) { return failAll(`The model could not be asked: ${e instanceof Error ? e.message : "unknown error"}`, 0, frames); }
  const costMicros = claudeMicros(said.model, said.usage);
  const share = shares(costMicros, claimed.length);
  const parts = said.answer !== null && typeof said.answer === "object" && !Array.isArray(said.answer) ? (said.answer as Record<string, unknown>) : null;

  for (const [i, c] of claimed.entries()) {
    const kind = KINDS[c.kind];
    // The kind's own part of the answer; an answer with no such part keeps nothing for it.
    const kept = kind.from(alone ? said.answer : parts ? parts[c.kind] : null, used);
    // An answer that was not in the shape asked for is a failed try (paid for all the same), so it can be tried again.
    const why = kind.failed(kept);
    if (why) {
      const wrote = await written(failObservation(deps.svc, a.key, c.kind, kind.version, c.claim, { error: why, costMicros: share[i], model: said.model }));
      kinds[c.kind] = { status: "failed", error: wrote ? why : `${why} ${LOOK_NOTES.notWritten}`, costMicros: share[i] };
      continue;
    }
    if (used.length < plan.frames.length) kept.notes.push(LOOK_NOTES.tooFew(used.length, plan.frames.length));
    const done = await finishObservation(deps.svc, a.key, c.kind, kind.version, c.claim, { observations: kept, frames, model: said.model, costMicros: share[i] }, deps.now());
    if (!done.ok) kinds[c.kind] = { status: "failed", error: done.error, costMicros: share[i] };
    // The try was taken over while this one was looking: what it saw is not written (its cost is counted all the same), and it says so.
    // (A row that is gone altogether is the store's error above, in its own words: nothing was taken over.)
    else if (!done.data) kinds[c.kind] = { status: "failed", error: LOOK_NOTES.takenOver, costMicros: share[i] };
    else kinds[c.kind] = { status: "seen", observation: kept, costMicros: share[i] };
  }
  return { status: "looked", kinds, asked, frames, costMicros, estimate };
}

/** Whether a failed try was written on the video's row. The store answers with a result and does not throw; either way of failing is "not written". */
async function written(write: Promise<{ ok: boolean; data?: unknown }>): Promise<boolean> {
  try { const r = await write; return r.ok && r.data !== false; } catch { return false; }
}

/** A cost in whole millionths split among `n`, so the parts add up to it exactly: the first takes what is left over. */
function shares(micros: number, n: number): number[] {
  const whole = Math.max(0, Math.round(micros));
  const each = Math.floor(whole / n);
  return Array.from({ length: n }, (_, i) => (i === 0 ? whole - each * (n - 1) : each));
}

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
 * Looks at one video's on-screen text by itself, once (lookAtVideo for the one kind, asked in its own words). The
 * estimate is priced at the model the look will ask (deps.model); the cost written is priced at the model that
 * actually answered.
 */
export async function lookAtTypography(deps: LookDeps, a: LookInput): Promise<LookResult> {
  const r = await lookAtVideo(deps, { ...a, kinds: ["typography"], alone: true });
  if (r.status !== "looked") return r;
  const k = r.kinds.typography!;
  if (k.status === "seen") return { status: "seen", typography: k.observation as Typography, frames: r.frames, costMicros: k.costMicros, estimate: r.estimate! };
  if (k.status === "already") return { status: "already", typography: k.observation as Typography };
  return k;
}
