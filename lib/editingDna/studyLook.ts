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
//   6. the look's own estimate is under the most one video may cost.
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
import { fileKey, notNow } from "@/lib/videoObservations/keys";
import { LOOK, lookAtTypography, type LookDeps } from "@/lib/videoObservations/look";
import { readObservation } from "@/lib/videoObservations/store";
import { TYPOGRAPHY_VERSION } from "@/lib/videoObservations/typography";
import { planFrames } from "./framePlan";
import type { LookOutcome, RunDeps } from "./run";
import type { DnaVideo } from "./types";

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
};

/** The video's key in the store of what was seen: the customer and the file. Null when either is missing. */
export const studyKey = (video: Pick<DnaVideo, "userId">, fingerprint: string | null | undefined): string | null => fileKey(video.userId, fingerprint);

/** The look as a study's slice takes it. Never throws from `choose`; `see` gives back what happened. */
export function studyLook(deps: StudyLookDeps): NonNullable<RunDeps["look"]> {
  /** Why no look is begun now, or null. The checks that cost nothing come first. */
  const held = async (): Promise<string | null> => {
    if (!deps.on()) return "off";
    if (deps.leftMs() < STUDY_LOOK.minMs) return "no_time";
    if (await deps.spent().catch(() => true)) return "job_budget";
    return null;
  };
  return {
    choose: async (video, a) => {
      try {
        if (!deps.on()) return [];
        const key = studyKey(video, a.fingerprint);
        if (!key) return [];
        const plan = planFrames(a.measurements);
        if (!plan.frames.length) return [];
        if (!(estimateLook({ frames: plan.frames.length, model: deps.model, promptTokens: LOOK.promptTokens, outputTokens: LOOK.maxOutputTokens }).usd <= STUDY_LOOK.maxUsdPerVideo)) return [];
        // Already seen, being looked at, or waiting out a failed try: no still is taken. A row that cannot be read
        // is not taken for "never seen".
        const row = await readObservation(deps.svc, key, "typography", TYPOGRAPHY_VERSION);
        if (!row.ok || notNow(row.data, deps.now())) return [];
        if (await held()) return [];
        return plan.frames.map((f) => f.atSec);
      } catch {
        return [];
      }
    },
    see: async (video, reading): Promise<LookOutcome> => {
      const stop = await held();
      if (stop) return { status: stop };
      const key = studyKey(video, reading.fingerprint);
      if (!key) return { status: "no_key" };
      const taken = reading.stills?.taken ?? [];
      if (!taken.length) return { status: "no_stills" };
      // How long the model is waited for is worked out at the moment it is asked, after the look has claimed the
      // video, from what is then left of the call.
      let sent = 0;
      let answered = false;
      const ask: LookDeps["ask"] = async (prompt, frames) => {
        const ms = Math.min(STUDY_LOOK.askMs, deps.leftMs() - STUDY_LOOK.afterMs);
        if (ms < STUDY_LOOK.minAskMs) throw new Error(STUDY_LOOK_NOTES.noTimeToAsk);
        sent = frames.length;
        const said = await deps.askWithin(ms)(prompt, frames);
        answered = true;
        return said;
      };
      const r = await lookAtTypography(
        // The stills were taken while the reader held the file: a look is handed those. (It uses only the ones
        // taken at the moments it asks for: lib/videoObservations/look.ts.) The look checks its own estimate
        // against the same ceiling again, from the reading it is given.
        { svc: deps.svc, frames: async () => taken, ask, model: deps.model, now: deps.now },
        { key, measurements: reading.measurements, maxUsd: STUDY_LOOK.maxUsdPerVideo },
      );
      const micros = r.status === "seen" || r.status === "failed" ? r.costMicros : 0;
      // Sent and not answered: what it cost is not known, and it may be billed. The day's total takes the estimate.
      const unknown = sent > 0 && !answered;
      const counted = unknown ? Math.round(estimateLook({ frames: sent, model: deps.model, promptTokens: LOOK.promptTokens, outputTokens: LOOK.maxOutputTokens }).usd * 1_000_000) : micros;
      if (counted > 0) await deps.addSpend(counted).catch(() => undefined);
      return {
        status: r.status === "not_now" ? `not_now:${r.why}` : r.status,
        ...(micros > 0 ? { costUsd: micros / 1_000_000 } : {}),
        ...(r.status === "failed" ? { note: unknown ? `${r.error} (what the call cost is not known; the estimate was counted toward the day's total)` : r.error } : {}),
      };
    },
  };
}
