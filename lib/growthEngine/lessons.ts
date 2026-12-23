// Growth engine stage 6 (docs/plans/growth-engine-2026-12-18.md, section 7d): what a finished experiment taught,
// kept after the strategy has moved on. The verdict is the one lib/experiments.ts / lib/experimentVersions.ts gave
// and lib/growthEngine/store.ts kept in growth_experiments.result: nothing here judges a test again. Pure and
// client-safe; the reader is loadLessons in lib/growthEngine/store.ts.
import { confidenceFor, type InsightDraft } from "../intel/insight";
import { VERDICT_LABEL, type Verdict } from "../experiments";
import { CONFIRM_PER_VERSION } from "../experimentVersions";
import type { ExperimentVersion, VersionKey } from "../strategy";

/** A lesson older than this may no longer hold (audiences and trends move): it is offered for testing again. */
export const RECHECK_AFTER_DAYS = 90;
/** At most this many lessons go to a writer, newest first; the finding store keeps every one the record holds. */
export const LESSONS_KEPT = 8;
export const LESSONS_PRODUCER = "experiment_lessons";
const DAY = 86_400_000;

/** growth_experiments as stored: `result` is resultOf in lib/growthEngine/store.ts. */
export type LessonRow = {
  id: string; experiment_id: string; hypothesis: string; status: string; versions: ExperimentVersion[] | null;
  result: { verdict: Verdict; measured: number; ahead: VersionKey | null; posts: Partial<Record<VersionKey, number>> | null } | null;
  closed_at: string | null; updated_at: string | null;
};

export type Lesson = { id: string; hypothesis: string; verdict: Verdict; measured: number; line: string; at: string; recheck: boolean };

const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const n = (x: number, w: string) => `${x} ${w}${x === 1 ? "" : "s"}`;
const clean = (s: string) => s.trim().replace(/\.$/, "");

/** What the result says, in one sentence, from the stored verdict only. */
function said(r: LessonRow): string | null {
  const res = r.result!, q = clean(r.hypothesis);
  const versions = (r.versions ?? []).filter((v) => v?.key && v.label);
  const each = res.posts ? Math.min(...versions.map((v) => res.posts?.[v.key] ?? 0)) : 0;
  switch (res.verdict) {
    case "supported": return `Supported by ${n(res.measured, "test post")}${res.measured < CONFIRM_PER_VERSION ? ", a small sample" : ""}: ${q}. Other things changed in the same weeks, so it's a lead, not proof.`;
    case "not_supported": return `Not supported by ${n(res.measured, "test post")}: ${q}.`;
    case "mixed": return `Mixed after ${n(res.measured, "test post")}: ${q}.`;
    case "faded": return `Worked before, not in the latest test posts: ${q}.`;
    case "ahead": {
      const top = versions.find((v) => v.key === res.ahead), rest = versions.filter((v) => v.key !== res.ahead);
      if (!top || !rest.length) return null;
      return `"${top.label}" was ahead of ${and(rest.map((v) => `"${v.label}"`))} (${n(each, "post")} of each), a hint, not proof. The question: ${q}.`;
    }
    case "level": return versions.length > 1 ? `No clear difference between ${and(versions.map((v) => `"${v.label}"`))} (${n(each, "post")} of each). The question: ${q}.` : null;
    default: return null;
  }
}

/**
 * Lessons from experiments that ended with a verdict: ones the strategy dropped, and ones it still lists as done or
 * stopped (`liveIds` are the running ones, read live by lib/experimentsLoad.ts). Newest first. A lesson older than RECHECK_AFTER_DAYS says so and is offered for testing again.
 */
export function lessonsFrom(rows: LessonRow[], liveIds: ReadonlySet<string>, now: Date, keep = LESSONS_KEPT): Lesson[] {
  const out: Lesson[] = [];
  for (const r of rows) {
    if (liveIds.has(r.experiment_id) || !r.result || r.result.verdict === "too_early" || r.status === "running") continue;
    const line = said(r);
    const at = r.closed_at ?? r.updated_at;
    if (!line || !at || Number.isNaN(Date.parse(at))) continue;
    const recheck = now.getTime() - Date.parse(at) > RECHECK_AFTER_DAYS * DAY || r.result.verdict === "faded";
    out.push({ id: r.experiment_id, hypothesis: clean(r.hypothesis), verdict: r.result.verdict, measured: r.result.measured, line, at, recheck });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, keep);
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const why = (l: Lesson) => (l.verdict === "faded" ? "it stopped holding" : `it ended over ${RECHECK_AFTER_DAYS} days ago and audiences change`);

/**
 * What to do with a lesson, by its verdict. Only a new experiment in the strategy is measured, so a lesson worth
 * testing again points there, never at test posts in a plan (nothing would read them).
 */
export function lessonAction(l: Pick<Lesson, "verdict" | "recheck">): string {
  if (l.recheck) return l.verdict === "faded" ? "Leave it out of the next plan, then start it again as a new experiment in your strategy, with one thing changed." : "Start it again as a new experiment in your strategy before relying on it.";
  switch (l.verdict) {
    case "supported": return "Use it in some of your regular posts, and watch whether it keeps working.";
    case "ahead": return "Use the version that was ahead in some of your regular posts.";
    case "not_supported": return "Leave it out of your plans, or start it again as a new experiment in your strategy with one thing changed.";
    case "mixed": return "Start it again as a new experiment in your strategy, with one thing changed, before relying on it.";
    case "level": return "Use whichever version is easier to make.";
    default: return "Keep it in mind.";
  }
}

/** The newest lessons as evidence lines for the plan writer, the idea writer and Ask SOCIA. */
export function lessonsEvidence(lessons: Lesson[], keep = LESSONS_KEPT): string {
  return lessons.slice(0, keep).map((l) => `- [${l.id}, ended ${day(l.at)}] ${l.line}${l.recheck ? ` Worth testing again: ${why(l)}. Don't rely on it until a new experiment checks it.` : ""} Next: ${lessonAction(l)}`).join("\n");
}

/** How many lessons Autopilot's discovery reads: its prompt is about the footage, so only the newest few. */
export const AUTOPILOT_LESSONS = 4;

/** The newest lessons as one line for Autopilot's discovery (lib/autopilot/discover.ts `learned`), or null when there are none. */
export function lessonsForAutopilot(lessons: Lesson[] | null): string | null {
  if (!lessons?.length) return null;
  const lines = lessons.slice(0, AUTOPILOT_LESSONS).map((l) => `${l.line}${l.recheck ? ` (may no longer hold: ${why(l)})` : ""} Next: ${lessonAction(l)}`);
  return `Finished experiments on this account (leads from small tests, not proof; never propose a video as a test of one): ${lines.join(" ")}`;
}

/** One finding per lesson, kept while the record lasts. The verdict and the recheck mark are in the fingerprint. */
export function lessonInsights(lessons: Lesson[], now: Date): InsightDraft[] {
  return lessons.map((l) => ({
    fingerprint: `lesson:${l.id}:${l.verdict}${l.recheck ? ":recheck" : ""}`,
    producer: LESSONS_PRODUCER,
    category: "performance" as const,
    platform: null,
    title: `${l.recheck ? "Worth testing again" : "Learned from a test"}: ${l.hypothesis}`,
    observation: l.line,
    metrics: [{ label: "Test posts measured", value: l.measured, unit: "count" as const, basis: `${VERDICT_LABEL[l.verdict]}, ended ${day(l.at)}` }],
    posts: [],
    periodStart: null,
    periodEnd: l.at,
    explanations: [
      { type: "interpretation" as const, text: l.recheck ? `This may no longer hold: ${why(l)}.` : "Kept from an experiment that has ended, so it stays after the strategy moves on." },
      { type: "hypothesis" as const, text: "Other things changed in the same weeks, so the test posts can't prove the cause on their own." },
    ],
    confidence: Math.min(70, confidenceFor(l.measured, { stale: l.recheck })),
    limitations: [`${n(l.measured, "test post")} are a small sample.`, ...(l.recheck ? ["It may no longer hold."] : [])],
    recommendation: { action: lessonAction(l), why: l.line, learning: "Whether it still holds.", href: "/plan/strategy" },
    source: { rule: `growth_experiments.result kept when the experiment ended; recheck after ${RECHECK_AFTER_DAYS} days or when it faded`, data: ["growth_experiments"], retrievedAt: now.toISOString() },
  }));
}
