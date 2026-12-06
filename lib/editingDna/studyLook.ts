// The look a study takes at the text on screen in each video it reads
// (Phase 3, part 14): the piece that joins the study's slice (./run.ts
// RunDeps.look) to one look at one video (lib/videoObservations/look.ts).
// Server only. Everything that touches the outside world is handed in, so
// every path is tested with made-up stills and made-up answers.
//
// OFF unless a server setting turns it on (EDITING_DNA_LOOK=1), and then only
// inside a study, which itself runs only for an account on the editing
// knowledge list. No setting on any server turns it on today, and no look has
// been run for real (Noah, 2026-12-05: "Do not ... run paid live evaluations
// ... without approval"; "Keep Personal Editing DNA disabled for customers").
//
// What a look in a study is held to, in the order it is checked:
//   1. the setting, asked again for every video;
//   2. the video has a key (the customer and the file's fingerprint: a file in
//      a customer's profile is that customer's, lib/videoObservations/keys.ts);
//   3. the video has not been looked at already, is not being looked at, and
//      is not waiting out a failed try: then no still is even taken;
//   4. today's ceiling on what automatic jobs may spend on AI has not been
//      reached (lib/jobBudget.ts). A total that cannot be read counts as
//      reached: a job that cannot see its spending does not spend;
//   5. there is time left in this call of the job for a look;
//   6. the look's own estimate is under the most one video may cost (10 cents, or less where the server's
//      EDITING_DNA_LOOK_MAX_USD says less; the setting cannot raise it).
// What a look really cost is added to today's job total and handed back to
// the slice, which writes it on the run as money spent on vision. Nothing is
// counted against the customer's monthly allowance or credits ("Do not
// introduce new customer credit charges").
//
// One cost is not known: a call that was begun and came back with no answer
// (stopped at its time limit, failed on the way, or failed before it left)
// may still be billed, and nothing says what for. For such a call the look's own ESTIMATE is added to
// the day's total, so the ceiling errs on the side of stopping early; nothing
// is written on the run or on the video's row for it, because those hold only
// what was measured.

import type { createServiceClient } from "@/lib/supabase/service";
import { estimateLook } from "@/lib/videoObservations/cost";
import { OBSERVATION_KINDS, fileKey, notNow, type ObservationKind } from "@/lib/videoObservations/keys";
import { LOOK_VERSION, lookAtVideo, lookBudget, type LookDeps, type TakenFrame } from "@/lib/videoObservations/look";
import { readObservation } from "@/lib/videoObservations/store";
import { planFrames } from "./framePlan";
import type { LookOutcome, RunDeps } from "./run";
import type { DnaVideo, Measurements } from "./types";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

export const STUDY_LOOK = {
  /** The most one look may cost by its estimate; a look that would cost more is not started. */
  maxUsdPerVideo: 0.1,
  /** A look is not begun with less than this left of the job's call. */
  minMs: 25_000,
  /** The longest the model is waited for. */
  askMs: 60_000,
  /** Kept back from what is left for the writes after the model has answered. */
  afterMs: 5_000,
  /** The model is not asked at all with less than this to wait for it. */
  minAskMs: 10_000,
} as const;
export const STUDY_LOOK_NOTES = {
  noTimeToAsk: "Too little of the job's call was left to ask the model.",
} as const;

/**
 * The most one look may cost by its estimate, in dollars, as this server has it set (EDITING_DNA_LOOK_MAX_USD). The
 * setting can only LOWER the ceiling: a number above 0 and below the built-in ceiling is used; anything else (not
 * set, not a number, 0 or less, or more than the built-in ceiling) leaves the built-in ceiling, which is the most
 * Noah approved for one video (2026-12-05: "maximum approved budget of $0.10"). Pure.
 */
export function lookMaxUsd(raw: string | undefined = process.env.EDITING_DNA_LOOK_MAX_USD): number {
  const n = raw?.trim() ? Number(raw) : Number.NaN;
  return Number.isFinite(n) && n > 0 && n < STUDY_LOOK.maxUsdPerVideo ? n : STUDY_LOOK.maxUsdPerVideo;
}

/** The server's setting, read at the moment of use. On only when it is exactly 1. */
export function studyLookOn(raw: string | undefined = process.env.EDITING_DNA_LOOK): boolean {
  return raw?.trim() === "1";
}

export type StudyLookDeps = {
  svc: Svc;
  /** The setting (studyLookOn). Asked for every video, so turning it off stops the next look. */
  on: () => boolean;
  /** The model call held to a time limit (lib/videoObservations/askModel.ts askAboutStillsWithin), and the model it asks. */
  askWithin: (timeoutMs: number) => LookDeps["ask"];
  model: string;
  /** Whether today's ceiling on automatic jobs' AI spending is reached, or cannot be read (lib/jobBudget.ts jobBudgetSpent). */
  spent: () => Promise<boolean>;
  /** Adds what a look really cost to today's job total (lib/jobBudget.ts addJobSpend), in millionths of a dollar. */
  addSpend: (micros: number) => Promise<void>;
  /** What is left of this call of the job, in ms. */
  leftMs: () => number;
  now: () => Date;
  /** The most one look may cost by its estimate (lookMaxUsd); the built-in ceiling when not given, and never more than it. */
  maxUsd?: () => number;
};

/** The ceiling for one look: the caller's where it is lower than the built-in one, the built-in one otherwise. */
const ceiling = (deps: Pick<StudyLookDeps, "maxUsd">): number => {
  const n = deps.maxUsd?.();
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n < STUDY_LOOK.maxUsdPerVideo ? n : STUDY_LOOK.maxUsdPerVideo;
};

/** The video's key in the store of what was seen: the customer and the file. Null when either is missing. */
export const studyKey = (video: Pick<DnaVideo, "userId">, fingerprint: string | null | undefined): string | null => fileKey(video.userId, fingerprint);

/** Why no look is begun now, or null. The checks that cost nothing come first. */
async function held(deps: StudyLookDeps): Promise<"off" | "no_time" | "job_budget" | null> {
  if (!deps.on()) return "off";
  if (deps.leftMs() < STUDY_LOOK.minMs) return "no_time";
  if (await deps.spent().catch(() => true)) return "job_budget";
  return null;
}

/**
 * The kinds of a video that a look may ask about now: those not on record, not being looked at and not waiting out
 * a failed try, taken in the kinds' own order for as long as asking about them together stays under the most one
 * video may cost (the first kind that would take the look over it, and those after it, are left for another time). None when the store cannot
 * be read: a row that cannot be read is not taken for "never seen".
 */
export async function openKinds(deps: Pick<StudyLookDeps, "svc" | "model" | "now" | "maxUsd">, key: string, frames: number): Promise<ObservationKind[]> {
  const open: ObservationKind[] = [];
  for (const k of OBSERVATION_KINDS) {
    const row = await readObservation(deps.svc, key, k, LOOK_VERSION[k]);
    if (!row.ok) return [];
    if (!notNow(row.data, deps.now())) open.push(k);
  }
  const fit: ObservationKind[] = [];
  for (const k of open) {
    // In the kinds' own order, the text on screen first: when the next one does not fit, the look stops there, so a
    // dearer model is never paid for the frames only to be asked about the least of what they show.
    if (!(estimateLook({ frames, model: deps.model, ...lookBudget([...fit, k]) }).usd <= ceiling(deps))) break;
    fit.push(k);
  }
  return fit;
}

/**
 * The moments to take stills at for a video that was just measured, or none: the setting is off, the video has no
 * key or no frame to look at, nothing about it is still to be looked at, or a look is held back. Never throws.
 */
export async function stillsToTake(deps: StudyLookDeps, key: string | null, measurements: Pick<Measurements, "durationSec" | "cutTimes" | "cutScanSec">): Promise<number[]> {
  try {
    if (!deps.on() || !key) return [];
    const plan = planFrames(measurements);
    if (!plan.frames.length) return [];
    if (!(await openKinds(deps, key, plan.frames.length)).length) return [];
    if (await held(deps)) return [];
    return plan.frames.map((f) => f.atSec);
  } catch {
    return [];
  }
}

/**
 * One look at one video with stills already in hand, for every kind still to be looked at, under every guard:
 * the setting, the time left, the day's ceiling, the most one video may cost. What it really cost is added to the
 * day's total; a call sent and not answered has its estimate added instead (see the header).
 */
export async function lookWithStills(deps: StudyLookDeps, a: { key: string | null; measurements: Pick<Measurements, "durationSec" | "cutTimes" | "cutScanSec">; taken: TakenFrame[] }): Promise<LookOutcome> {
  const stop = await held(deps);
  if (stop) return { status: stop };
  if (!a.key) return { status: "no_key" };
  if (!a.taken.length) return { status: "no_stills" };
  const kinds = await openKinds(deps, a.key, planFrames(a.measurements).frames.length);
  if (!kinds.length) return { status: "nothing_open" };
  // How long the model is waited for is worked out at the moment it is asked, after the look has claimed the
  // video, from what is then left of the call.
  let sent = 0;
  let answered = false;
  let asked: ObservationKind[] = kinds;
  const ask: LookDeps["ask"] = async (prompt, frames, opts) => {
    const ms = Math.min(STUDY_LOOK.askMs, deps.leftMs() - STUDY_LOOK.afterMs);
    if (ms < STUDY_LOOK.minAskMs) throw new Error(STUDY_LOOK_NOTES.noTimeToAsk);
    sent = frames.length;
    const said = await deps.askWithin(ms)(prompt, frames, opts);
    answered = true;
    return said;
  };
  const r = await lookAtVideo(
    // The stills were taken while the file was held: a look is handed those. (It uses only the ones taken at the
    // moments it asks for: lib/videoObservations/look.ts.) The look checks its own estimate against the same
    // ceiling again, from the measurements it is given.
    { svc: deps.svc, frames: async () => a.taken, ask, model: deps.model, now: deps.now },
    { key: a.key, measurements: a.measurements, maxUsd: ceiling(deps), kinds },
  );
  if (r.status !== "looked") return { status: r.status };
  if (r.asked.length) asked = r.asked;
  // Sent and not answered: what it cost is not known, and it may be billed. The day's total takes the estimate.
  const unknown = sent > 0 && !answered;
  const counted = unknown ? Math.round(estimateLook({ frames: sent, model: deps.model, ...lookBudget(asked) }).usd * 1_000_000) : r.costMicros;
  if (counted > 0) await deps.addSpend(counted).catch(() => undefined);
  const of = (status: string) => (Object.keys(r.kinds) as ObservationKind[]).filter((k) => r.kinds[k]!.status === status);
  const failed = of("failed");
  const errors = Array.from(new Set(failed.map((k) => (r.kinds[k] as { error: string }).error)));
  const why = of("not_now").map((k) => (r.kinds[k] as { why: string }).why);
  return {
    status: failed.length ? "failed" : of("seen").length ? "seen" : of("already").length === Object.keys(r.kinds).length ? "already" : `not_now:${why[0] ?? "taken"}`,
    ...(r.costMicros > 0 ? { costUsd: r.costMicros / 1_000_000 } : {}),
    ...(failed.length ? { note: `${failed.join(", ")}: ${errors.join(" ")}${unknown ? " (what the call cost is not known; the estimate was counted toward the day's total)" : ""}` } : {}),
  };
}

/** The look as a study's slice takes it. Never throws from `choose`; `see` gives back what happened. */
export function studyLook(deps: StudyLookDeps): NonNullable<RunDeps["look"]> {
  return {
    choose: (video, a) => stillsToTake(deps, studyKey(video, a.fingerprint), a.measurements),
    see: (video, reading) => lookWithStills(deps, { key: studyKey(video, reading.fingerprint), measurements: reading.measurements, taken: reading.stills?.taken ?? [] }),
  };
}
