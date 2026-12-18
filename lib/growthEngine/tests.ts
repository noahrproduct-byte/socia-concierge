// Growth engine: the strategy's experiments as the customer reads them (docs/plans/growth-engine-2026-12-18.md). The
// verdict is lib/experiments.ts's; this says where each one stands in plain words, keeps a two-post lead apart from one
// that held up, notices when something that worked stops working, and picks the next thing worth testing. Pure.
import { FAILS_BELOW, MIN_TESTS, type ExperimentRow, type ExperimentTest } from "../experiments";
import type { Opportunity } from "../intel/opportunities";
import { median } from "../metrics";
import { fmtMultiplier } from "../multiplier";
import { DIMENSION_LABEL, type StrategyExperiment } from "../strategy";

/** Settled test posts before a supported result is called confirmed rather than promising. */
export const CONFIRM_TESTS = 6;

export type Standing = "collecting" | "promising" | "confirmed" | "fading" | "inconclusive" | "unsuccessful";
export const STANDING_LABEL: Record<Standing, string> = {
  collecting: "Collecting results", promising: "Promising, still early", confirmed: "Confirmed so far", fading: "Worked before, not lately", inconclusive: "No clear answer", unsuccessful: "Didn't work",
};

const settled = (ts: ExperimentTest[]) => ts.filter((t) => t.state === "published" && t.multiplier != null && !t.early);

export function standingOf(r: ExperimentRow["result"]): Standing {
  if (r.verdict === "too_early") return "collecting";
  const done = settled(r.tests).sort((a, b) => a.planCreatedAt.localeCompare(b.planCreatedAt)).map((t) => t.multiplier!);
  // Enough posts to split: the earlier ones beat the usual and the last three fell below it.
  if (done.length >= MIN_TESTS * 2) {
    const last = median(done.slice(-MIN_TESTS))!, first = median(done.slice(0, -MIN_TESTS))!;
    if (first >= 1.2 && last < FAILS_BELOW) return "fading";
  }
  if (r.verdict === "supported") return r.measured >= CONFIRM_TESTS ? "confirmed" : "promising";
  return r.verdict === "mixed" ? "inconclusive" : "unsuccessful";
}

export type TestPost = { title: string; day: string; state: "posted" | "waiting"; multiplier: number | null; early: boolean; url: string | null };
export type TestView = {
  id: string; title: string; about: string | null; how: string; standing: Standing;
  planned: number; posted: number; measured: number; needed: number;
  /** What the posts show, and what to do about it. */
  reading: string; next: string; posts: TestPost[];
};
export type NextTest = { title: string; seen: string; you: string; how: string };
export type TestsView = { active: TestView[]; results: TestView[]; next: NextTest | null };

const posts = (n: number) => `${n} test ${n === 1 ? "post" : "posts"}`;

/** What the posts show, without more certainty than their number allows. */
function readingOf(r: ExperimentRow["result"], standing: Standing): string {
  if (standing === "fading") return `The first posts beat your usual. The last ${MIN_TESTS} fell below it.`;
  if (!r.measured) return r.planned ? "No test post has a settled result yet." : "No post has tested it yet.";
  const did = `${fmtMultiplier(r.medianMultiplier ?? 0)} your usual`;
  const so = r.measured === 1 ? `1 test post measured: ${did}.` : `${posts(r.measured)} measured. The typical one did ${did}, and ${r.beat} of ${r.measured} beat it.`;
  return standing === "collecting" ? `${so} SOCIA needs ${MIN_TESTS} results before it reads anything into them.` : so;
}

function nextOf(r: ExperimentRow["result"], standing: Standing): string {
  switch (standing) {
    case "collecting": {
      const waiting = r.planned - r.published, short = Math.max(0, MIN_TESTS - r.measured - waiting);
      const more = short ? `plan ${short} more` : "";
      // Posts already out can still be waiting for their number to settle.
      if (waiting) return `Post the ${waiting} still waiting${more ? `, then ${more}` : ""}.`;
      return r.published - r.measured >= MIN_TESTS - r.measured ? "Wait for the posted ones to settle. That takes three days." : `Plan ${short} more. Your next weekly plan includes them.`;
    }
    case "promising": return `Keep using it. ${CONFIRM_TESTS - r.measured} more ${CONFIRM_TESTS - r.measured === 1 ? "post" : "posts"} will show whether it holds.`;
    case "confirmed": return "Make it a regular part of your plan, and keep an eye on it.";
    case "fading": return "Leave it out of the next plan, then try it once more with one thing changed.";
    case "inconclusive": return "Post two more before deciding.";
    case "unsuccessful": return "Stop this test, or change one thing about it and run it again.";
  }
}

function viewOf(row: ExperimentRow, e: StrategyExperiment | undefined): TestView {
  const r = row.result, standing = standingOf(r);
  return {
    id: row.id, title: row.hypothesis, about: e?.dimension ? DIMENSION_LABEL[e.dimension] : null, how: e?.test ?? "", standing,
    planned: r.planned, posted: r.published, measured: r.measured, needed: MIN_TESTS,
    reading: readingOf(r, standing), next: nextOf(r, standing),
    posts: r.tests.map((t) => ({ title: t.title, day: t.day, state: t.state === "published" ? "posted" : "waiting", multiplier: t.multiplier, early: t.early, url: t.permalink })),
  };
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 3 && !["hook", "cover", "more", "post"].includes(w)));
/** Whether an experiment, running or finished, already asks this question. */
export function alreadyTested(o: Pick<Opportunity, "title">, tested: string[]): boolean {
  const want = words(o.title);
  return want.size > 0 && tested.some((t) => { const have = words(t); return [...want].every((w) => have.has(w)); });
}

export function testsView(rows: ExperimentRow[], experiments: StrategyExperiment[], opportunities: Opportunity[]): TestsView {
  const views = rows.map((r) => ({ v: viewOf(r, experiments.find((e) => e.id === r.id)), status: r.status }));
  const tested = experiments.flatMap((e) => [e.hypothesis, e.test]);
  const o = [...opportunities].sort((a, b) => b.strength - a.strength).find((x) => !alreadyTested(x, tested));
  return {
    active: views.filter((x) => x.status === "running" && x.v.standing === "collecting").map((x) => x.v),
    results: views.filter((x) => x.v.standing !== "collecting").map((x) => x.v),
    next: o ? { title: o.title, seen: o.observed, you: o.you, how: o.how } : null,
  };
}
