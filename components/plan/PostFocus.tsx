"use client";

// A planned post's progress track and helpers for its card (the week itself is components/plan/WeekList.tsx since
// the Planner redesign, docs/plans/planner-redesign.md). Pure presentation; the Content Plan report
// (components/ContentPlanClient.tsx) owns the data and the actions.
import { Check } from "lucide-react";
import type { PlanBeat } from "@/lib/schema";
import type { ReelRef } from "@/lib/trendSignals";
import { PLAN_STEPS, type PlanStage, type PlanStatus } from "@/lib/planStage";
import "./plan-flow.css";

/** A shot's picture when "Draw the storyboard" has run (components/plan/DrawStoryboard.tsx): a link to the drawing, or still drawing. */
export type ShotFrame = { url: string | null; drawing: boolean };

/** Plan, film, edit, post as one track: the steps done, the one in hand, the ones to come. */
export function PlanTrack({ stage, status }: { stage: PlanStage; status?: PlanStatus }) {
  return (
    <ol className="pl-track" aria-label={status ? `${status}, step ${Math.min(4, stage + 1)} of 4` : `Step ${Math.min(4, stage + 1)} of 4`}>
      {PLAN_STEPS.map((name, k) => {
        const state = k < stage ? "done" : k === stage ? "now" : "todo";
        return (
          <li key={name} className={`is-${state}`} aria-current={state === "now" ? "step" : undefined}>
            <i aria-hidden>{state === "done" ? <Check size={14} /> : k + 1}</i>
            <span>{name}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The length the beats add up to, for the format chip ("about 25 seconds"). */
export const beatsLength = (beats?: PlanBeat[]): string | null => {
  const end = beats?.length ? beats[beats.length - 1].to : null;
  return end ? `${end} seconds` : null;
};

/** What a post is built on, said with the numbers SOCIA read, never a score of its own. */
export function builtOn(ref?: ReelRef | null): string | null {
  if (!ref) return null;
  const who = ref.account?.trim() || "another account";
  return `Built on ${who}'s Reel${ref.track ? `, track record ${ref.track.score}/100` : ""}`;
}
