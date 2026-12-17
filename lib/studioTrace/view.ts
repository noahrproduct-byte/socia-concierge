// The admins' page of how a video was made (app/(app)/admin/videos), worked out from the step record: the steps in
// the order they ran, what each one changed, what it cost. Pure.
import { cutChanges, type CutSummary } from "./cut";
import type { Stage, StepKind } from "./record";

/** A step as the page reads it: the long texts (input, output, instructions) are loaded for one opened step only. */
export type StepLine = {
  id: number; run_id: string; stage: Stage; seq: number; kind: StepKind; name: string; model: string | null; reasoning: string | null;
  cut: CutSummary | null; input_tokens: number | null; output_tokens: number | null; thinking_tokens: number | null;
  cost_micros: number | null; ms: number | null; error: string | null; created_at: string;
};
export type StepTexts = { id: number; instructions: string | null; input: string | null; output: string | null; detail: unknown };

export const STAGE_NAME: Record<Stage, string> = {
  watch: "Watched the clips", prompt: "Improved the prompt", cut: "Planned and cut the video", visuals: "Chose pictures and effects", instruct: "Did what the prompt asked for",
  check: "Checked the cut against the request", save: "Saved the video", voiceover: "Made the voiceover", auto_check: "Looked at the finished video and fixed it",
  motion_design: "Designed the animated moments", motion_review: "Reviewed the animated moments", remake: "Made the cut again",
};
export const KIND_NAME: Record<StepKind, string> = { ai: "AI", code: "Code", browser: "Browser" };
/** Claude calls by task (lib/ai/tasks.ts), in plain words. */
const CALL_NAME: Record<string, string> = {
  studio_clip: "Watched a clip", studio_batch: "Planned posts from the clips", brief_enhance: "Rewrote the prompt", reference_breakdown: "Broke down the reference video",
  studio_edl: "Planned the cut", studio_review: "Checked its own cut", studio_visuals: "Picked pictures and effects", studio_instruct: "Checked or changed the cut as asked",
  voiceover_script: "Wrote the voiceover", studio_rendered_review: "Looked at frames of the video", studio_make_review: "Watched the whole video", motion_explore: "Thought of animated moments", motion_pick: "Picked the best ideas",
  motion_execute: "Designed one moment", motion_review: "Reviewed the moments in frames",
};
export const stepName = (s: Pick<StepLine, "kind" | "name">): string => (s.kind === "ai" ? CALL_NAME[s.name] ?? s.name : s.name);

/** What some AI calls cost: the calls whose cost is known added up, and how many gave none (a failed call, no usage numbers). */
export type Cost = { micros: number; calls: number; unknown: number };
export const costOf = (steps: { kind: string; cost_micros: number | null }[]): Cost => {
  const ai = steps.filter((s) => s.kind === "ai");
  return { calls: ai.length, unknown: ai.filter((s) => s.cost_micros == null).length, micros: ai.reduce((n, s) => n + Number(s.cost_micros ?? 0), 0) };
};
/** In words, or null when no call gave its cost: never $0 for a cost nobody knows. */
export const costWords = (c: Cost): string | null => (!c.unknown ? dollars(c.micros) : c.unknown === c.calls ? null : `At least ${dollars(c.micros)}`);
export const UNKNOWN_COST = "No AI call gave its cost.";

export type ShownStep = StepLine & { changes: string[] | null; start: boolean };
export type ShownRun = { runId: string; stage: Stage; at: string; cost: Cost; calls: number; steps: ShownStep[] };

/**
 * The runs in order, each step with what it changed against the cut before it, across runs: so what the browser did
 * between two requests shows as the next request's first step. `changes` is null for a step with no cut; `start` marks
 * the first cut there is, which has nothing to compare with.
 */
export function shownRuns(rows: StepLine[], clipName?: (id: string) => string): ShownRun[] {
  const runs = new Map<string, StepLine[]>();
  for (const r of rows) runs.set(r.run_id, [...(runs.get(r.run_id) ?? []), r]);
  const began = (l: StepLine[]) => l.reduce((a, s) => (s.created_at < a ? s.created_at : a), l[0].created_at);
  let last: CutSummary | null = null;
  return [...runs.values()].sort((a, b) => (began(a) < began(b) ? -1 : 1)).map((list) => ({
    runId: list[0].run_id, stage: list[0].stage, at: began(list),
    cost: costOf(list), calls: list.filter((s) => s.kind === "ai").length,
    steps: [...list].sort((a, b) => a.seq - b.seq).map((s) => {
      const changes: string[] | null = s.cut && last ? cutChanges(last, s.cut, clipName) : null;
      const start = Boolean(s.cut && !last);
      if (s.cut) last = s.cut;
      return { ...s, changes, start };
    }),
  }));
}

/** What became of a video: made, stopped with a reason, still being made, or cut off with no answer. */
export type Outcome = "made" | "stopped" | "running" | "cut_off";
/** The cut route runs for at most 300 s; past this, one with no end was cut off. */
const RUNNING_MS = 6 * 60_000;
export function outcomeOf(v: { buildId: string | null; startedAt: string; stopped: boolean }, now: Date): Outcome {
  if (v.buildId) return "made";
  if (v.stopped) return "stopped";
  return now.getTime() - new Date(v.startedAt).getTime() < RUNNING_MS ? "running" : "cut_off";
}
export const OUTCOME_NAME: Record<Outcome, string> = { made: "Made", stopped: "Not made", running: "Being made", cut_off: "Ended with no answer" };

/** Dollars with enough digits that a small cost never reads as nothing. */
export const dollars = (micros: number): string => (micros === 0 ? "$0" : micros < 10_000 ? `$${(micros / 1e6).toFixed(4)}` : `$${(micros / 1e6).toFixed(2)}`);
export const seconds = (ms: number): string => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
