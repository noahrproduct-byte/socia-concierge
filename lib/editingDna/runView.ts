// What a person is shown of their brand's run (brief section 4): the steps in
// order, each with what it has really done, and how the run ended. Pure. It
// is the stored progress put into words; it adds no number and no state of its
// own, and it leaves out what is SOCIA's own business (what the run cost).

import { ANALYSIS_STEPS, ANALYSIS_STEP_LABEL, readyForReview, type AnalysisStep, type DnaProfile, type ProfileStatus, type StepState } from "./types";

export type RunView = {
  /** none: this brand's videos have never been studied. */
  status: ProfileStatus | "none";
  /** Still going: waiting to be picked up, or being worked on. */
  underWay: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  /** Why it stopped or failed, in words; null when it did neither. */
  problem: string | null;
  steps: { step: AnalysisStep; label: string; state: StepState; done: number | null; total: number | null; note: string | null }[];
  /** How many videos were looked at and how many were chosen to study; null before a sample was made. */
  sample: { considered: number; chosen: number } | null;
  /** "Ready for your review" is true: every step is done or skipped and the last one is done. */
  ready: boolean;
};

export function runView(profile: DnaProfile | null): RunView {
  if (!profile || (profile.analysisStatus === "idle" && !profile.progress)) {
    return { status: "none", underWay: false, startedAt: null, finishedAt: null, problem: null, steps: [], sample: null, ready: false };
  }
  const p = profile.progress;
  return {
    status: profile.analysisStatus,
    underWay: profile.analysisStatus === "queued" || profile.analysisStatus === "running",
    startedAt: profile.analysisStartedAt,
    finishedAt: profile.analysisFinishedAt,
    problem: profile.analysisError,
    steps: p ? ANALYSIS_STEPS.map((step) => {
      const s = p.steps[step];
      return { step, label: ANALYSIS_STEP_LABEL[step], state: s.state, done: s.done ?? null, total: s.total ?? null, note: s.note ?? null };
    }) : [],
    sample: profile.sampling.considered != null && profile.sampling.chosenTotal != null ? { considered: profile.sampling.considered, chosen: profile.sampling.chosenTotal } : null,
    ready: readyForReview(p),
  };
}
