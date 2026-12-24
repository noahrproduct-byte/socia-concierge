// Growth engine stage 6 (docs/plans/growth-engine-2026-12-18.md, section 7d): what a finished experiment taught,
// kept after the strategy has moved on. The verdict is the one lib/experiments.ts / lib/experimentVersions.ts gave
// and lib/growthEngine/store.ts kept in growth_experiments.result: nothing here judges a test again. Pure and
// client-safe; the reader is loadLessons in lib/growthEngine/store.ts.
import { confidenceFor, type InsightDraft } from "../intel/insight";
import { VERDICT_LABEL, experimentsEvidence, type ExperimentRow, type Verdict } from "../experiments";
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
  result: { verdict: Verdict; measured: number; ahead: VersionKey | null; posts: Partial<Record<VersionKey, number>> | null; since?: Since | null } | null;
  closed_at: string | null; updated_at: string | null;
};

/**
 * How the regular posts built on a lesson have done since it ended, read by the same rule as any experiment
 * (evaluateExperiment), against the account's own median. Like the result itself it keeps the verdict and how many
 * posts are behind it, no platform numbers: it outlives a disconnected account. `endedAt` is the end it counts from,
 * `lastAt` the newest of the posts, `at` when SOCIA read them.
 */
export type Since = { verdict: Verdict; measured: number; endedAt: string; lastAt: string; at: string };

/** `recheck` is why it may no longer hold, or false. */
export type Lesson = { id: string; hypothesis: string; verdict: Verdict; measured: number; line: string; at: string; recheck: false | "faded" | "stopped" | "old"; since: Since | null; /** With versions: the one ahead, and the fewest posts any version has. */ ahead?: VersionKey; each?: number };

/** A verdict a regular post can build on. */
export const isLead = (v: Verdict): boolean => v === "supported" || v === "ahead";
/** The regular posts built on it have fallen below the account's usual. */
const stopped = (s: Since | null | undefined): boolean => s?.verdict === "not_supported" || s?.verdict === "faded";

const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const n = (x: number, w: string) => `${x} ${w}${x === 1 ? "" : "s"}`;
const clean = (s: string) => s.trim().replace(/\.$/, "");

const SINCE: Partial<Record<Verdict, string>> = {
  supported: "typically beat your usual", not_supported: "typically fell below your usual",
  faded: "beat your usual at first, then fell below it", mixed: "showed no clear lead or miss against your usual",
};
export const sinceLine = (s: Since): string => (SINCE[s.verdict] ? ` Since then, ${n(s.measured, "regular post")} built on it ${SINCE[s.verdict]}.` : "");

/** The fewest posts behind any one version. */
const fewest = (r: LessonRow): number => { const vs = (r.versions ?? []).filter((v) => v?.key && v.label); return r.result?.posts && vs.length ? Math.min(...vs.map((v) => r.result!.posts?.[v.key] ?? 0)) : 0; };

/** What the result says, in one sentence, from the stored verdict only. */
function said(r: LessonRow): string | null {
  const res = r.result!, q = clean(r.hypothesis);
  const versions = (r.versions ?? []).filter((v) => v?.key && v.label);
  const each = fewest(r);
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
    // Counted from another end, before the experiment was run again: it says nothing about this result.
    const kept = r.result.since, since = isLead(r.result.verdict) && kept && r.closed_at && Date.parse(kept.endedAt) === Date.parse(r.closed_at) ? kept : null;
    const past = (iso: string) => now.getTime() - Date.parse(iso) > RECHECK_AFTER_DAYS * DAY;
    // Regular posts that still beat the usual, and recently, are a newer answer than the experiment's age.
    const holding = since?.verdict === "supported" && !past(since.lastAt);
    const recheck = r.result.verdict === "faded" ? "faded" as const : stopped(since) ? "stopped" as const : past(at) && !holding ? "old" as const : false;
    out.push({ id: r.experiment_id, hypothesis: clean(r.hypothesis), verdict: r.result.verdict, measured: r.result.measured, line: since ? line + sinceLine(since) : line, at, recheck, since, ...(r.result.verdict === "ahead" && r.result.ahead ? { ahead: r.result.ahead, each: fewest(r) } : {}) });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, keep);
}

export const endedOn = (iso: string): string => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const why = (l: Lesson) => (l.recheck === "faded" ? "it stopped holding" : l.recheck === "stopped" ? (l.since?.verdict === "faded" ? "the latest regular posts built on it fell below your usual" : "the regular posts built on it since are below your usual") : `it ended over ${RECHECK_AFTER_DAYS} days ago and audiences change`);

/**
 * What to do with a lesson, by its verdict. Only a new experiment in the strategy is measured, so a lesson worth
 * testing again points there, never at test posts in a plan (nothing would read them).
 */
export function lessonAction(l: Pick<Lesson, "verdict" | "recheck">): string {
  if (l.recheck) return l.recheck === "faded" || l.recheck === "stopped" ? "Leave it out of the next plan, then start it again as a new experiment in your strategy, with one thing changed." : "Start it again as a new experiment in your strategy before relying on it.";
  switch (l.verdict) {
    case "supported": return "Use it in some of your regular posts, and watch whether it keeps working.";
    case "ahead": return "Use the version that was ahead in some of your regular posts.";
    case "not_supported": return "Leave it out of your plans, or start it again as a new experiment in your strategy with one thing changed.";
    case "mixed": return "Start it again as a new experiment in your strategy, with one thing changed, before relying on it.";
    case "level": return "Use whichever version is easier to make.";
    default: return "Keep it in mind.";
  }
}

/** What a lesson says where its question is already the title above it. */
export const lessonReading = (l: Pick<Lesson, "line" | "hypothesis">): string => l.line.replace(` The question: ${l.hypothesis}.`, "").replace(`: ${l.hypothesis}.`, ".");

/** The newest lessons as evidence lines for the plan writer, the idea writer and Ask SOCIA. */
export function lessonsEvidence(lessons: Lesson[], keep = LESSONS_KEPT): string {
  return lessons.slice(0, keep).map((l) => `- [${l.id}, ended ${endedOn(l.at)}] ${l.line}${l.recheck ? ` Worth testing again: ${why(l)}. Don't rely on it until a new experiment checks it.` : ""} Next: ${lessonAction(l)}`).join("\n");
}

/**
 * An experiment the strategy still lists as done is a lesson too. It is said once, as the lesson: the live reading would
 * go on advising what the regular posts since have answered. A running one is never a lesson. With the lessons unread
 * (null) only the running ones are left: a finished one may have stopped holding.
 */
export function withoutLessons<T extends { id: string; status?: string }>(experiments: T[], lessons: Pick<Lesson, "id">[] | null): T[] {
  if (!lessons) return experiments.filter((e) => (e.status ?? "running") === "running");
  const ids = new Set(lessons.map((l) => l.id));
  return experiments.filter((e) => !ids.has(e.id));
}

/** What a plan writer is told of experiments, and which of them a post may cite. `lessons` is every one, not only the newest, or null when they couldn't be read. */
export function experimentsForPlan(all: ExperimentRow[], lessons: Lesson[] | null): { experimentsBlock: string; lessonsBlock: string; experimentResults: { id: string; ended: boolean; lead: boolean }[] } {
  const experiments = withoutLessons(all, lessons);
  return { experimentsBlock: experimentsEvidence(experiments), lessonsBlock: lessonsEvidence(lessons ?? []), experimentResults: citableResults(experiments, lessons ?? []) };
}

/** The experiments a plan post may cite as evidence: every one with a result in the prompt, and whether a post can build on it. */
export function citableResults(experiments: { id: string; result: { verdict: Verdict } }[], lessons: Lesson[], keep = LESSONS_KEPT): { id: string; ended: boolean; lead: boolean }[] {
  const ended = lessons.slice(0, keep).map((l) => ({ id: l.id, ended: true, lead: isLead(l.verdict) && !l.recheck }));
  return [...ended, ...withoutLessons(experiments, lessons).filter((e) => e.result.verdict !== "too_early").map((e) => ({ id: e.id, ended: false, lead: isLead(e.result.verdict) }))];
}

/** How many lessons Autopilot's discovery reads: its prompt is about the footage, so only the newest few. */
export const AUTOPILOT_LESSONS = 4;

/** What each verdict means for choosing videos from footage: lessonAction speaks to the customer about their plan and strategy, which discovery doesn't write. */
const FOR_DISCOVERY: Partial<Record<Verdict, string>> = {
  supported: "Lean towards it where the footage suits it.",
  ahead: "Lean towards the version that was ahead where the footage suits it.",
  not_supported: "Don't choose a video because of it.",
  mixed: "It favours nothing either way.",
  level: "It favours neither version.",
};

/** The newest lessons as one line for Autopilot's discovery (lib/autopilot/discover.ts `learned`), or null when there are none. */
export function lessonsForAutopilot(lessons: Lesson[] | null): string | null {
  if (!lessons?.length) return null;
  const lines = lessons.slice(0, AUTOPILOT_LESSONS).map((l) => `${l.line} ${l.recheck ? `It may no longer hold: ${why(l)}. Don't lean on it.` : FOR_DISCOVERY[l.verdict] ?? ""}`.trim());
  return `Finished experiments on this account (leads from small tests, not proof; they say nothing about what is in the clips, so take no name, place or fact from them; never propose a video in order to test one of them): ${lines.join(" ")}`;
}

/** One finding per lesson, kept while the record lasts. The verdict and the recheck mark are in the fingerprint. */
export function lessonInsights(lessons: Lesson[], now: Date): InsightDraft[] {
  return lessons.map((l) => ({
    fingerprint: `lesson:${l.id}:${l.verdict}${l.recheck === "stopped" ? ":stopped" : l.recheck ? ":recheck" : ""}`,
    producer: LESSONS_PRODUCER,
    category: "performance" as const,
    platform: null,
    title: `${l.recheck ? "Worth testing again" : "Learned from a test"}: ${l.hypothesis}`,
    observation: l.line,
    metrics: [{ label: "Test posts measured", value: l.measured, unit: "count" as const, basis: `${VERDICT_LABEL[l.verdict]}, ended ${endedOn(l.at)}` }],
    posts: [],
    periodStart: null,
    periodEnd: l.at,
    explanations: [
      { type: "interpretation" as const, text: l.recheck ? `This may no longer hold: ${why(l)}.` : "Kept from an experiment that has ended, so it stays after the strategy moves on." },
      { type: "hypothesis" as const, text: "Other things changed in the same weeks, so the test posts can't prove the cause on their own." },
    ],
    confidence: Math.min(70, confidenceFor(l.measured, { stale: Boolean(l.recheck) })),
    limitations: [`${n(l.measured, "test post")} are a small sample.`, ...(l.recheck ? ["It may no longer hold."] : [])],
    recommendation: { action: lessonAction(l), why: l.line, learning: "Whether it still holds.", href: "/plan/strategy" },
    source: { rule: `growth_experiments.result kept when the experiment ended; recheck after ${RECHECK_AFTER_DAYS} days, when it faded, or when the regular posts built on it since fell below the account's median (experiment.verdict)`, data: ["growth_experiments", ...(l.since ? [`${l.since.measured} regular posts since`] : [])], retrievedAt: now.toISOString() },
  }));
}
