// Where one planned video has got to on its way out: planned, filmed, edited,
// posted. "Filmed" and "edited" are the person's own word (the plan item's
// `made` mark); "posted" is read from the Calendar (scheduled or published), or the
// person's own "Already posted" mark (`posted`, lib/planPosted.ts).
import type { PlanMade } from "./schema";
import { canBuild, type ShotTakes } from "./guidedCreation";

export const PLAN_STEPS = ["Plan", "Film", "Edit", "Post"] as const;
/** How many of the four steps are done: 1 planned, 2 filmed, 3 edited, 4 scheduled or posted. */
export type PlanStage = 1 | 2 | 3 | 4;

const POSTED = new Set(["scheduled", "publishing", "published"]);

export function planStage(item: { made?: PlanMade | null; posted?: unknown; beats?: { takes?: ShotTakes | null }[] | null }, calendarState?: string | null): PlanStage {
  // Posted outside SOCIA (lib/planPosted.ts) counts as posted, whatever stages were done here.
  if (item.posted) return 4;
  if (calendarState && POSTED.has(calendarState)) return 4;
  if (item.made?.step === "edited") return 3;
  // Filmed: the person says so, or Guided Creation has footage (or a skip) for every shot.
  if (item.made?.step === "filmed" || (item.beats && canBuild(item.beats))) return 2;
  return 1;
}

/** One word for the stage, for its chip. */
export const stageWord = (stage: PlanStage, calendarState?: string | null): string =>
  stage === 4 ? (calendarState === "published" ? "Posted" : "Scheduled") : stage === 3 ? "Edited" : stage === 2 ? "Filmed" : "Planned";

/** Where a planned video is, in one word, the same on the Planner, the Calendar chip and the Dashboard (Noah, 2026-12-12). */
export type PlanStatus = "Planned" | "Filming" | "Filmed" | "Editing" | "Ready to post" | "Scheduled" | "Posted" | "Skipped";

/**
 * The status, read from what is stored and never guessed: the person's marks (made, posted, decision), the shots'
 * footage (Guided Creation takes), the video project (footage, or Autopilot's draft) and the Calendar's state. A mark the person made
 * outweighs a footage count, so "Filmed" never sits beside "0 of 4 shots ready". Pure.
 */
export function planStatus(
  item: { made?: PlanMade | null; posted?: unknown; decision?: { status?: string } | null; footage?: string | null; autopilot?: { project: string } | null; built?: { project: string } | null; versionOf?: string; beats?: { takes?: { clips?: string[]; chosen?: string | null; skipped?: boolean } }[] },
  calendarState?: string | null,
): PlanStatus {
  if (item.decision?.status === "rejected") return "Skipped";
  if (item.posted || calendarState === "published") return "Posted";
  if (calendarState === "scheduled" || calendarState === "publishing") return "Scheduled";
  // Ready to post means the video is made. Approving an idea (a Calendar draft) says nothing about the filming.
  if (item.made?.step === "edited") return "Ready to post";
  // A version of another post (lib/planVersions.ts) starts with that post's project and footage: its own shots may still need filming.
  if (item.versionOf && !item.built?.project && !item.autopilot?.project && !item.made && (item.beats ?? []).some((b) => !b.takes?.chosen && !b.takes?.skipped)) return (item.beats ?? []).some((b) => b.takes?.clips?.length) ? "Filming" : "Planned";
  // A video project exists: the person's footage, the cut Build My Video made, or Autopilot's draft. It reads Ready to
  // post only once the person marks it made: a built cut is a first version, not their finished video.
  if (item.footage || item.built?.project || item.autopilot?.project) return "Editing";
  if (item.made?.step === "filmed") return "Filmed";
  const shots = item.beats ?? [];
  const ready = shots.filter((b) => b.takes?.chosen || b.takes?.skipped).length;
  if (shots.length && ready === shots.length) return "Filmed";
  if (shots.some((b) => b.takes?.clips?.length)) return "Filming";
  return "Planned";
}

/** What the Dashboard says next to a video, from its status: the same words as the Planner. */
export const statusAsk = (status: PlanStatus, day: string): string =>
  status === "Planned" ? `Planned for ${day}. Did you film it?`
  : status === "Filming" ? `Filming for ${day}. Some shots still need footage.`
  : status === "Filmed" ? "Filmed. Edit it next."
  : status === "Editing" ? "Editing. Finish the video next."
  : status === "Ready to post" ? "Ready to post. Build the post and pick a day."
  : status === "Scheduled" ? "Scheduled on your Calendar."
  : status === "Posted" ? "Posted."
  : "Skipped.";

/** The question the Dashboard asks about a video at this stage. */
export const stageAsk = (stage: PlanStage, day: string): string =>
  stage === 1 ? `Planned for ${day}. Did you film it?` : stage === 2 ? "Filmed. Edit it next." : stage === 3 ? "Edited. Build the post and pick a day." : "On your Calendar.";

/** The post builder opened with a plan item's hook and concept, tied back to its plan day. */
export function postBuilderHref(planId: string | null, post: { day: string; concept: string; hook: string }): string {
  const q = new URLSearchParams();
  q.set("caption", `${post.hook.trim()}\n\n${post.concept.trim()}`);
  if (planId) q.set("planId", planId);
  q.set("planDay", post.day);
  q.set("from", "plan");
  return `/create?${q.toString()}`;
}

/** One planned video on the Dashboard: where it is and what comes next. */
export type PlanRow = { index: number; title: string; day: string; stage: PlanStage; animated: boolean; status?: PlanStatus };
