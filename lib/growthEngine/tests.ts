// Growth engine: the strategy's experiments as the customer reads them (docs/plans/growth-engine-2026-12-18.md). The
// verdict is lib/experiments.ts's; this says where each one stands in plain words, keeps a two-post lead apart from one
// that held up, notices when something that worked stops working, and picks the next thing worth testing. Pure.
import { FAILS_BELOW, MIN_TESTS, SUPPORTS_AT, type ExperimentRow, type ExperimentTest } from "../experiments";
import { GOAL_PLATFORM_NAME } from "../growth";
import type { Opportunity } from "../intel/opportunities";
import { median } from "../metrics";
import { fmtMultiplier } from "../multiplier";
import { DIMENSION_LABEL, type StrategyExperiment } from "../strategy";

/** Settled test posts before a supported result is called confirmed rather than promising. */
export const CONFIRM_TESTS = 6;
/** Days a post needs before a low number counts against it: the older posts it is compared with had longer to collect theirs. */
export const LOW_AFTER_DAYS = 14;
const DAY = 86_400_000;

export type Standing = "collecting" | "behind" | "promising" | "confirmed" | "fading" | "inconclusive" | "unsuccessful" | "unfinished";
export const STANDING_LABEL: Record<Standing, string> = {
  collecting: "Collecting results", behind: "Below your usual so far", promising: "Promising, still early", confirmed: "Confirmed so far",
  fading: "Worked before, not lately", inconclusive: "No clear answer", unsuccessful: "Didn't work", unfinished: "Ended early",
};

const ageDays = (t: ExperimentTest, now: Date) => (t.publishedAt ? (now.getTime() - Date.parse(t.publishedAt)) / DAY : 0);
const settled = (ts: ExperimentTest[]) => ts.filter((t) => t.state === "published" && t.multiplier != null && !t.early);

export function standingOf(r: ExperimentRow["result"], now: Date, status = "running"): Standing {
  if (r.verdict === "too_early") return status === "running" ? "collecting" : "unfinished";
  const done = settled(r.tests).sort((a, b) => (a.publishedAt ?? a.planCreatedAt).localeCompare(b.publishedAt ?? b.planCreatedAt));
  const typical = (ts: ExperimentTest[]) => median(ts.map((t) => t.multiplier!)) ?? 0;
  const old = (ts: ExperimentTest[]) => ts.filter((t) => ageDays(t, now) >= LOW_AFTER_DAYS);
  // Enough posts to split: the earlier ones beat the usual, and the last three, with time behind them, fell below it.
  const last = done.slice(-MIN_TESTS);
  if (done.length >= MIN_TESTS * 2 && old(last).length === last.length && typical(done.slice(0, -MIN_TESTS)) >= SUPPORTS_AT && typical(last) < FAILS_BELOW) return "fading";
  if (r.verdict === "supported") return r.measured >= CONFIRM_TESTS ? "confirmed" : "promising";
  if (r.verdict === "mixed") return "inconclusive";
  const fair = old(done);
  return fair.length >= MIN_TESTS && typical(fair) < FAILS_BELOW ? "unsuccessful" : "behind";
}

export type TestPost = { title: string; day: string; state: "posted" | "waiting"; multiplier: number | null; early: boolean; url: string | null };
export type TestView = {
  id: string; title: string; about: string | null; how: string; measure: string; standing: Standing;
  planned: number; posted: number; measured: number; needed: number;
  /** What the posts show, and what to do about it. */
  reading: string; next: string; posts: TestPost[];
};
export type NextTest = { title: string; seen: string; you: string; how: string };
export type TestsView = { active: TestView[]; results: TestView[]; next: NextTest | null };

const posts = (n: number) => `${n} test ${n === 1 ? "post" : "posts"}`;

/** Where the results come from and what they count, which is not always what the experiment meant to measure. */
function countedOn(r: ExperimentRow["result"]): { on: string; what: string } {
  const p = r.tests.find((t) => t.multiplier != null)?.platform;
  return { on: p ? ` on ${GOAL_PLATFORM_NAME[p]}` : "", what: p === "youtube" || p === "tiktok" ? "views" : "interactions" };
}

/** Posts already out whose number is still moving, and posts out long enough that no number is coming. */
function waitingFor(r: ExperimentRow["result"], now: Date): { settling: number; unmeasured: number } {
  const open = r.tests.filter((t) => t.state === "published" && (t.early || t.multiplier == null));
  // Three days to settle, and up to two more for the platform to report it.
  const settling = open.filter((t) => t.early || (t.publishedAt != null && ageDays(t, now) < 5)).length;
  return { settling, unmeasured: open.length - settling };
}

/** What the posts show, without more certainty than their number allows. */
function readingOf(r: ExperimentRow["result"], standing: Standing, now: Date): string {
  const { on, what } = countedOn(r), { unmeasured } = waitingFor(r, now);
  const missed = unmeasured ? ` ${posts(unmeasured)} couldn't be measured.` : "";
  if (standing === "fading") return `The earlier test posts beat your usual ${what}${on}. The typical one of the last ${MIN_TESTS} fell below it.`;
  if (!r.measured) return `${r.planned ? "No test post has a settled result yet." : "No post has tested it yet."}${missed}`;
  const did = `${fmtMultiplier(r.medianMultiplier ?? 0)} your usual ${what}`;
  const so = r.measured === 1 ? `1 test post measured${on}: ${did}.` : `${posts(r.measured)} measured${on}. The typical one got ${did}, and ${r.beat} of ${r.measured} beat it.`;
  const short = standing === "collecting" || standing === "unfinished" ? ` SOCIA needs ${MIN_TESTS} results before it reads anything into them.` : "";
  return `${so}${short}${missed}`;
}

function nextOf(r: ExperimentRow["result"], standing: Standing, running: boolean, now: Date): string {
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
    case "unfinished": return "It ended before there were enough results to say.";
  }
}

function viewOf(row: ExperimentRow, e: StrategyExperiment | undefined, now: Date): TestView {
  const r = row.result, running = row.status === "running", standing = standingOf(r, now, row.status);
  return {
    id: row.id, title: row.hypothesis, about: e?.dimension ? DIMENSION_LABEL[e.dimension] : null, how: e?.test ?? "", measure: e?.measure ?? "", standing,
    planned: r.planned, posted: r.published, measured: r.measured, needed: MIN_TESTS,
    reading: readingOf(r, standing, now), next: nextOf(r, standing, running, now),
    posts: r.tests.map((t) => ({ title: t.title, day: t.day, state: t.state === "published" ? "posted" : "waiting", multiplier: t.multiplier, early: t.early, url: t.permalink })),
  };
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 3 && !["hook", "cover", "more", "post"].includes(w)));
/** Whether an experiment, running or finished, already asks this question. */
export function alreadyTested(o: Pick<Opportunity, "title">, tested: string[]): boolean {
  const want = words(o.title);
  return want.size > 0 && tested.some((t) => { const have = words(t); return [...want].every((w) => have.has(w)); });
}

export function testsView(rows: ExperimentRow[], experiments: StrategyExperiment[], opportunities: Opportunity[], now: Date): TestsView {
  const views = rows.map((r) => viewOf(r, experiments.find((e) => e.id === r.id), now));
  const open = (v: TestView) => v.standing === "collecting" || v.standing === "behind";
  const tested = experiments.flatMap((e) => [e.hypothesis, e.test]);
  // Posting more often is a plan, not something one post can test against another.
  const o = [...opportunities].filter((x) => x.kind !== "cadence").sort((a, b) => b.strength - a.strength).find((x) => !alreadyTested(x, tested));
  return {
    active: views.filter(open),
    // A test that ended without a single post has nothing to tell.
    results: views.filter((v) => !open(v) && !(v.standing === "unfinished" && !v.planned)),
    next: o ? { title: o.title, seen: o.observed, you: o.you, how: o.how } : null,
  };
}
