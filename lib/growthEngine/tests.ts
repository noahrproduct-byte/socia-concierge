// Growth engine: the strategy's experiments as the customer reads them (docs/plans/growth-engine-2026-12-18.md). The
// verdict is lib/experiments.ts's; this says where each one stands in plain words, keeps a two-post lead apart from one
// that held up, notices when something that worked stops working, and picks the next thing worth testing. Pure.
import { CONFIRM_PER_VERSION, MIN_PER_VERSION } from "../experimentVersions";
import { MIN_TESTS, UNREAD_NEXT, type ExperimentResult, type ExperimentRow, type ExperimentTest } from "../experiments";
import { GOAL_PLATFORM_NAME } from "../growth";
import type { Opportunity } from "../intel/opportunities";
import { fmtMultiplier } from "../multiplier";
import { DIMENSION_LABEL, type StrategyExperiment } from "../strategy";
import { RECHECK_AFTER_DAYS, endedOn, lessonAction, lessonReading, sinceLine, type Lesson } from "./lessons";

/** Settled test posts before a supported result is called confirmed rather than promising. */
export const CONFIRM_TESTS = 6;
const DAY = 86_400_000;

export type Standing = "collecting" | "behind" | "promising" | "confirmed" | "fading" | "inconclusive" | "unsuccessful" | "unfinished" | "recheck";
export const STANDING_LABEL: Record<Standing, string> = {
  collecting: "Collecting results", behind: "Below your usual so far", promising: "Promising, still early", confirmed: "Confirmed so far",
  fading: "Worked before, not lately", inconclusive: "No clear answer", unsuccessful: "Didn't work", unfinished: "Ended early", recheck: "Worth testing again",
};

const ageDays = (t: ExperimentTest, now: Date) => (t.publishedAt ? (now.getTime() - Date.parse(t.publishedAt)) / DAY : 0);
/** The verdict is lib/experiments.ts's alone, so every page agrees; this splits it by how much is behind it and whether it ended. */
export function standingOf(r: ExperimentRow["result"], status = "running"): Standing {
  switch (r.verdict) {
    case "too_early": return status !== "running" ? "unfinished" : !r.versions && r.measured >= MIN_TESTS ? "behind" : "collecting";
    case "supported": return r.measured >= CONFIRM_TESTS ? "confirmed" : "promising";
    case "faded": return "fading";
    case "mixed": return "inconclusive";
    case "not_supported": return "unsuccessful";
    case "ahead": return Math.min(...(r.versions?.results ?? []).map((v) => v.measured)) >= CONFIRM_PER_VERSION ? "confirmed" : "promising";
    case "level": return "inconclusive";
  }
}

export type TestPost = { title: string; day: string; state: "posted" | "waiting"; multiplier: number | null; early: boolean; /** Why there is no number, when one isn't on its way. */ note: string | null; url: string | null; /** With versions: which one it is, and its number a week after posting ("412 interactions"). */ version?: string; number?: string };
export type TestView = {
  id: string; title: string; about: string | null; how: string; measure: string; standing: Standing;
  planned: number; posted: number; measured: number; needed: number;
  /** What the posts show, and what to do about it. */
  reading: string; /** "" when SOCIA can't say. */ next: string; posts: TestPost[];
  /** The day a finished test ended, "Dec 21, 2026", once SOCIA keeps what it taught. */ ended?: string;
  /** The versions side by side, where it has them. */
  versions?: { label: string; does: string; measured: number; typical: string | null; ahead: boolean }[]; same?: string;
};
export type NextTest = { title: string; seen: string; you: string; how: string };
export type TestsView = { active: TestView[]; results: TestView[]; next: NextTest | null; /** What finished tests taught couldn't be read, so some may be missing. */ unread?: boolean };

const posts = (n: number) => `${n} test ${n === 1 ? "post" : "posts"}`;

/** Where the results come from and what they count, which is not always what the experiment meant to measure. */
function countedOn(r: ExperimentRow["result"]): { on: string; what: string } {
  const p = r.tests.find((t) => t.multiplier != null)?.platform;
  return { on: p ? ` on ${GOAL_PLATFORM_NAME[p]}` : "", what: p === "youtube" || p === "tiktok" ? "views" : "interactions" };
}

/** Posts already out whose number is still moving, and posts out that will have nothing to compare. */
function waitingFor(r: ExperimentRow["result"], now: Date): { settling: number; unmeasured: number; unread: number } {
  const out = r.tests.filter((t) => t.state === "published" && (t.early || t.multiplier == null)), open = out.filter((t) => !t.unread);
  // Three days to settle, and up to two more for the platform to report it.
  const settling = open.filter((t) => !t.uncounted && (t.early || (t.publishedAt != null && ageDays(t, now) < 5))).length;
  return { settling, unmeasured: open.length - settling, unread: out.length - open.length };
}

/** What the posts show, without more certainty than their number allows. */
function readingOf(r: ExperimentRow["result"], standing: Standing, now: Date): string {
  const { on, what } = countedOn(r), { unmeasured, unread } = waitingFor(r, now);
  const missed = (unread ? ` SOCIA couldn't read the numbers for ${posts(unread)} just now.` : "") + (unmeasured ? ` ${posts(unmeasured)} ${unmeasured === 1 ? "isn't" : "aren't"} counted: there's nothing to compare${on}.` : "");
  if (standing === "fading") return `The earlier test posts beat your usual ${what}${on}. The typical one of the last ${MIN_TESTS} fell below it.`;
  if (!r.measured) return `${r.planned ? "No test post has a settled result yet." : "No post has tested it yet."}${missed}`;
  const did = `${fmtMultiplier(r.medianMultiplier ?? 0)} your usual ${what}`;
  const so = r.measured === 1 ? `1 test post measured${on}: ${did}.` : `${posts(r.measured)} measured${on}. The typical one got ${did}, and ${r.beat} of ${r.measured} beat it.`;
  const short = r.measured < MIN_TESTS ? ` SOCIA needs ${MIN_TESTS} results before it reads anything into them.` : "";
  return `${so}${short}${missed}`;
}

function nextOf(r: ExperimentRow["result"], standing: Standing, running: boolean, now: Date): string {
  if (r.measured < MIN_TESTS && waitingFor(r, now).unread) return UNREAD_NEXT;
  switch (standing) {
    case "collecting": {
      const waiting = r.planned - r.published, need = MIN_TESTS - r.measured, { settling } = waitingFor(r, now);
      if (settling >= need) return `Wait for ${settling === 1 ? "the one" : `the ${settling}`} already out to settle. That takes three days.`;
      const more = Math.max(0, need - settling - waiting), plan = more ? `${more} more` : "";
      if (waiting) return `Post the ${waiting} still waiting${plan ? `, then plan ${plan}` : ""}.`;
      return `Plan ${plan}. Your next weekly plan includes ${more === 1 ? "it" : "them"}.`;
    }
    case "behind": return "Too soon to drop it. Newer posts have had less time to collect numbers than the older ones they're compared with.";
    case "promising": return `Keep using it. ${CONFIRM_TESTS - r.measured} more ${CONFIRM_TESTS - r.measured === 1 ? "post" : "posts"} will show whether it holds.`;
    case "confirmed": return "Make it a regular part of your plan, and keep an eye on it.";
    case "fading": return "Leave it out of the next plan, then try it once more with one thing changed.";
    case "inconclusive": return running ? "Post two more before deciding." : "It ended without an answer. If you run it again, change one thing.";
    case "unsuccessful": return running ? "Stop this test, or change one thing about it and run it again." : "Leave it out, unless you change one thing about it.";
    case "unfinished": return r.measured < MIN_TESTS ? "It ended before there were enough results to say." : "It ended below your usual, before the posts had two weeks to collect numbers.";
    // Only a kept lesson stands here, and lessonView gives its next step.
    case "recheck": return "";
  }
}

/** An experiment with versions: its words are lib/experimentVersions.ts's, so every page says the same. */
function versionsView(v: NonNullable<ExperimentResult["versions"]>, r: ExperimentResult, e: StrategyExperiment | undefined): Partial<TestView> & Pick<TestView, "reading" | "next" | "posts"> {
  const count = (x: number) => `${Math.round(x).toLocaleString("en-US")} ${Math.round(x) === 1 ? v.number.slice(0, -1) : v.number}`;
  return {
    needed: MIN_PER_VERSION * v.results.length, reading: r.interpretation, next: r.nextAction, same: e?.same,
    versions: v.results.map((x) => ({ label: x.label, does: x.does, measured: x.measured, typical: x.typical == null ? null : count(x.typical), ahead: v.ahead === x.key })),
    posts: r.tests.map((t) => ({
      title: t.title, day: t.day, state: t.state === "published" ? "posted" : "waiting", multiplier: null, early: t.early, url: t.permalink,
      version: v.results.find((x) => x.key === t.version)?.label, ...(t.week != null ? { number: count(t.week) } : {}),
      note: t.week != null ? null : t.early ? "a week isn't up yet" : t.uncounted ? (t.version ? "not compared" : "no version") : null,
    })),
  };
}

function viewOf(row: ExperimentRow, e: StrategyExperiment | undefined, now: Date): TestView {
  const r = row.result, running = row.status === "running", standing = standingOf(r, row.status);
  return {
    id: row.id, title: row.hypothesis, about: e?.dimension ? DIMENSION_LABEL[e.dimension] : null, how: e?.test ?? "", measure: e?.measure ?? "", standing,
    planned: r.planned, posted: r.published, measured: r.measured, needed: MIN_TESTS,
    reading: readingOf(r, standing, now), next: nextOf(r, standing, running, now),
    posts: r.tests.map((t) => ({ title: t.title, day: t.day, state: t.state === "published" ? "posted" : "waiting", multiplier: t.multiplier, early: t.early, note: t.unread ? "couldn't be read" : t.uncounted ? "not compared" : null, url: t.permalink })),
    ...(r.versions ? versionsView(r.versions, r, e) : {}),
  };
}

/** Where a finished test stands by what SOCIA kept of it (lib/growthEngine/lessons.ts), its regular posts since included. */
function lessonStanding(l: Lesson): Standing {
  if (l.recheck) return l.recheck === "faded" ? "fading" : "recheck";
  switch (l.verdict) {
    case "supported": return l.measured >= CONFIRM_TESTS ? "confirmed" : "promising";
    case "ahead": return (l.each ?? 0) >= CONFIRM_PER_VERSION ? "confirmed" : "promising";
    case "not_supported": return "unsuccessful";
    default: return "inconclusive";
  }
}

/**
 * A finished test, by its lesson, so this page never advises what the regular posts since have answered. Its test posts
 * and numbers stay while the plans they came from can still be read (`row`); after that only what was kept is left.
 */
function lessonView(l: Lesson, live?: { view: TestView; row: ExperimentRow }): TestView {
  const whole = live && live.row.result.verdict === l.verdict && (l.verdict !== "ahead" || live.row.result.versions?.ahead === l.ahead) && live.view.measured >= l.measured ? live.view : null;
  const old = l.recheck === "old" ? ` It ended over ${RECHECK_AFTER_DAYS} days ago, and audiences change.` : "";
  const base: TestView = whole ?? { id: l.id, title: live?.view.title ?? l.hypothesis, about: live?.view.about ?? null, how: live?.view.how ?? "", measure: live?.view.measure ?? "", standing: "inconclusive", planned: 0, posted: 0, measured: l.measured, needed: MIN_TESTS, reading: "", next: "", posts: [] };
  return {
    ...base, ended: endedOn(l.at), next: lessonAction(l),
    standing: whole && !l.recheck ? whole.standing : lessonStanding(l),
    reading: (whole ? whole.reading + (l.since ? sinceLine(l.since) : "") : lessonReading(l)) + old,
  };
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 3 && !["hook", "cover", "more", "post"].includes(w)));
/** Whether an experiment, running or finished, already asks this question. */
export function alreadyTested(o: Pick<Opportunity, "title">, tested: string[]): boolean {
  const want = words(o.title);
  return want.size > 0 && tested.some((t) => { const have = words(t); return [...want].every((w) => have.has(w)); });
}

export function testsView(rows: ExperimentRow[], experiments: StrategyExperiment[], opportunities: Opportunity[], now: Date, /** Questions tested before that the strategy no longer holds. */ past: string[] = [], /** Every lesson kept, newest first, or null when they couldn't be read. */ lessons: Lesson[] | null = []): TestsView {
  const views = rows.map((row) => {
    const view = viewOf(row, experiments.find((e) => e.id === row.id), now), l = lessons?.find((x) => x.id === row.id);
    if (l) return lessonView(l, { view, row });
    // A finished test may have stopped holding since: with the lessons unread, SOCIA gives no advice on it.
    return !lessons && row.status !== "running" ? { ...view, next: "" } : view;
  });
  const kept = (lessons ?? []).filter((l) => !rows.some((r) => r.id === l.id)).map((l) => lessonView(l));
  const order = (v: TestView) => (lessons ?? []).findIndex((l) => l.id === v.id);
  const open = (v: TestView) => v.standing === "collecting" || v.standing === "behind";
  const tested = [...experiments.flatMap((e) => [e.hypothesis, e.test, ...(e.versions ?? []).map((v) => `${v.label} ${v.does}`)]), ...past];
  // Posting more often is a plan, not something one post can test against another.
  const o = [...opportunities].filter((x) => x.kind !== "cadence").sort((a, b) => b.strength - a.strength).find((x) => !alreadyTested(x, tested));
  return {
    active: views.filter(open),
    // A test that ended without a single post has nothing to tell.
    // What is still being tested first, then the finished ones, newest first.
    results: [...views.filter((v) => !open(v) && !(v.standing === "unfinished" && !v.planned)), ...kept].sort((a, b) => order(a) - order(b)),
    ...(lessons ? {} : { unread: true }),
    // With the lessons unread, a question a finished test answered could be suggested again.
    next: o && lessons ? { title: o.title, seen: o.observed, you: o.you, how: o.how } : null,
  };
}
