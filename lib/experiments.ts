// Experiments: how SOCIA learns which recommendations actually help. Each
// one is a hypothesis from the Growth Strategy (lib/strategy.ts) with an id;
// the weekly plan tags the posts that test it (weeklyPlan[].experiment), and
// SOCIA measures those posts once published, each against the account's own
// median on its platform (lib/postResults.ts). The verdict is arithmetic over
// settled results with stated thresholds; too few posts is "too early",
// never a guess. Pure.

import type { ItemOutcome } from "./planOutcomes";
import type { Platform } from "./publishing/types";
import { confidenceFor, type InsightDraft } from "./intel/insight";
import type { VersionsRead } from "./experimentVersions";
import type { VersionKey } from "./strategy";

/** Settled, measured test posts needed before a verdict. */
export const MIN_TESTS = 3;
/** Median result (against the account's own median) that supports a hypothesis, or fails to. */
export const SUPPORTS_AT = 1.2;
export const FAILS_BELOW = 0.9;
/** Days a post needs before a low number counts against it: the older posts it is compared with had longer to collect theirs. */
export const LOW_AFTER_DAYS = 14;

/** "ahead" and "level" are for experiments with versions, read against each other (lib/experimentVersions.ts). */
export type Verdict = "too_early" | "supported" | "not_supported" | "mixed" | "faded" | "ahead" | "level";

export type ExperimentTest = {
  planId: string;
  planCreatedAt: string;
  day: string;
  title: string;
  state: ItemOutcome["state"];
  /** The platform its headline result came from, once published. */
  platform: Platform | null;
  permalink: string | null;
  /** Settled result against the account's own median; null until measured and settled. */
  multiplier: number | null;
  early: boolean;
  publishedAt?: string | null;
  /** Out, but never going to have a result here: it went out on another platform only, or is a Trial Reel or collab post. */
  uncounted?: true;
  /** Out, but its platform's numbers couldn't be read just now, so it may well have a result. */
  unread?: true;
  /** The version of the experiment this post is, when it has versions. */
  version?: VersionKey;
  /** With versions: the post's number a week after it went out. */
  week?: number;
};

/** One test post's result on each platform it went out on. */
export type PlatformResult = { platform: Platform; multiplier: number | null; early: boolean; measured: boolean; apart?: "trial" | "collab"; unread?: true };

/**
 * The platform an experiment is read on: the one most of its test posts have a settled result on. Results are never
 * mixed across platforms, and a post that went out on several isn't judged by whichever did best.
 */
export function experimentPlatform(results: PlatformResult[][]): Platform | null {
  const order: Platform[] = ["instagram", "youtube", "tiktok", "facebook"];
  const score = (p: Platform) => results.flat().filter((r) => r.platform === p && !r.apart).reduce((n, r) => n + (r.measured && r.multiplier != null ? (r.early ? 10 : 1_000) : 1), 0);
  return [...order].sort((a, b) => score(b) - score(a)).find((p) => score(p) > 0) ?? null;
}

export type ExperimentResult = {
  planned: number;
  published: number;
  /** Settled measurements behind the verdict. */
  measured: number;
  medianMultiplier: number | null;
  beat: number;
  verdict: Verdict;
  interpretation: string;
  nextAction: string;
  tests: ExperimentTest[];
  /** Set when the experiment has versions: each one's posts and typical number, and which is ahead. */
  versions?: VersionsRead;
};

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Every test post with its result on the experiment's one platform. Until a result settles there is no such platform, and each post keeps its own. */
export function onOnePlatform(rows: { test: ExperimentTest; results: PlatformResult[] }[]): ExperimentTest[] {
  const settled = rows.some((x) => x.results.some((r) => r.measured && r.multiplier != null && !r.early));
  const on = settled ? experimentPlatform(rows.map((r) => r.results)) : null;
  return rows.map(({ test, results }) => {
    const r = results.find((x) => !x.apart && (on == null || x.platform === on));
    if (results.some((x) => x.unread) && r?.multiplier == null) return { ...test, unread: true as const };
    if (!r) return results.length ? { ...test, uncounted: true as const } : test;
    return { ...test, platform: r.platform, multiplier: r.measured ? r.multiplier : null, early: r.early };
  });
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const UNREAD_NEXT = "Check that the account is still connected, then look again later.";

/** The verdict and its plain reading, from the test posts' settled results. */
export function evaluateExperiment(tests: ExperimentTest[], now: Date = new Date()): ExperimentResult {
  const published = tests.filter((t) => t.state === "published");
  const done = published.filter((t) => t.multiplier != null && !t.early);
  const settled = done.map((t) => t.multiplier!);
  const med = median(settled);
  const beat = settled.filter((m) => m > 1).length;
  const base = { planned: tests.length, published: published.length, measured: settled.length, medianMultiplier: med != null ? r1(med) : null, beat, tests };

  const unread = published.filter((t) => t.unread).length;
  if (settled.length < MIN_TESTS && unread) {
    return { ...base, verdict: "too_early", interpretation: `SOCIA couldn't read the numbers for ${plural(unread, "test post")} just now.`, nextAction: UNREAD_NEXT };
  }
  if (settled.length < MIN_TESTS) {
    const need = MIN_TESTS - settled.length;
    return {
      ...base,
      verdict: "too_early",
      interpretation: settled.length
        ? `${plural(settled.length, "test post")} measured so far (median ${r1(med!)}x your median). ${MIN_TESTS} are needed before SOCIA reads a result.`
        : tests.length ? "No test post has a settled result yet." : "No post has tested it yet.",
      nextAction: tests.length - published.length > 0
        ? `Publish the ${plural(tests.length - published.length, "planned test post")} still waiting${need > tests.length - published.length ? `, then ${plural(need - (tests.length - published.length), "more")}` : ""}.`
        : `Plan ${plural(need, "more test post")}; the next weekly plan includes them.`,
    };
  }
  const old = (t: ExperimentTest) => Boolean(t.publishedAt) && now.getTime() - Date.parse(t.publishedAt!) >= LOW_AFTER_DAYS * 86_400_000;
  const head = `${plural(settled.length, "test post")} measured: median ${r1(med!)}x your median, ${beat} of ${settled.length} above it.`;
  // Enough posts to split: the earlier ones beat the usual, and the last three, with time behind them, fell below it.
  const inOrder = [...done].sort((a, b) => (a.publishedAt ?? a.planCreatedAt).localeCompare(b.publishedAt ?? b.planCreatedAt));
  const last = inOrder.slice(-MIN_TESTS), typical = (ts: ExperimentTest[]) => median(ts.map((t) => t.multiplier!))!;
  if (done.length >= MIN_TESTS * 2 && last.every(old) && typical(inOrder.slice(0, -MIN_TESTS)) >= SUPPORTS_AT && typical(last) < FAILS_BELOW) {
    return { ...base, verdict: "faded", interpretation: `${head} The earlier ones beat the usual, but the typical one of the last ${MIN_TESTS} fell below it.`, nextAction: "Leave it out of the next plan, then try it once more with one thing changed." };
  }
  if (med! >= SUPPORTS_AT && beat * 3 >= settled.length * 2) {
    return { ...base, verdict: "supported", interpretation: `${head} That supports the hypothesis for your account, though ${settled.length} posts are a small sample and other things changed too.`, nextAction: "Make it a regular part of your plan, and keep measuring it against your median." };
  }
  if (med! < FAILS_BELOW) {
    const fair = done.filter(old).map((t) => t.multiplier!);
    if (fair.length < MIN_TESTS || median(fair)! >= FAILS_BELOW) {
      return { ...base, verdict: "too_early", interpretation: `${head} Below the usual so far, but newer posts have had less time to collect numbers than the older ones they are compared with.`, nextAction: "Give the test posts two weeks before deciding." };
    }
    return { ...base, verdict: "not_supported", interpretation: `${head} That doesn't support the hypothesis for your account so far.`, nextAction: "Stop this test, or change one thing about it and run it again." };
  }
  return { ...base, verdict: "mixed", interpretation: `${head} Mixed: not a clear lead or a clear miss.`, nextAction: "Run two more test posts before deciding." };
}

/** One strategy experiment with its result (built by lib/experimentsLoad.ts). */
export type ExperimentRow = { id: string; hypothesis: string; status: string; result: ExperimentResult };

export const VERDICT_LABEL: Record<Verdict, string> = { too_early: "Too early", supported: "Supported", not_supported: "Not supported", mixed: "Mixed", faded: "Worked before, not lately", ahead: "One version ahead", level: "Too close to call" };

/** Results as evidence lines for the plan writer and Ask SOCIA. */
export function experimentsEvidence(rows: { id: string; hypothesis: string; status: string; result: ExperimentResult }[]): string {
  if (!rows.length) return "";
  return rows.map((r) => `- [${r.id}] ${r.hypothesis} (${r.status}). ${VERDICT_LABEL[r.result.verdict]}: ${r.result.interpretation} Next: ${r.result.nextAction}`).join("\n");
}

// ---------------------------------------------------------------------------
// Into the shared intelligence store, so Overview's Recent learning,
// Diagnostics, Reports and Ask SOCIA see what the experiments showed
// ---------------------------------------------------------------------------

export const EXPERIMENTS_PRODUCER = "experiments";

/**
 * One finding per experiment with a verdict. The verdict is in the
 * fingerprint, so a change (mixed, then supported) reads as a new finding and
 * the old one as no longer showing. Too-early experiments make none.
 */
export function experimentInsights(rows: ExperimentRow[], now: Date): InsightDraft[] {
  return rows.filter((r) => r.result.verdict !== "too_early").map((r) => {
    const res = r.result;
    const label = res.verdict === "supported" ? "supported" : res.verdict === "not_supported" ? "not supported" : res.verdict === "faded" ? "worked before, not lately" : res.verdict === "ahead" ? "has a version ahead" : res.verdict === "level" ? "too close to call" : "mixed so far";
    const v = res.versions;
    return {
      fingerprint: `experiment:${r.id}:${res.verdict}${v?.ahead ? `:${v.ahead}` : ""}`,
      producer: EXPERIMENTS_PRODUCER,
      category: "performance" as const,
      platform: null,
      title: `Experiment ${label}: ${r.hypothesis.replace(/\.$/, "")}`,
      observation: res.interpretation.split(". ")[0] + ".",
      metrics: v ? v.results.map((x) => ({ label: `Typical ${v.number}, ${x.label}`, value: x.typical, unit: "count" as const, basis: `${x.measured} posts, a week after posting` })) : [
        { label: "Median result", value: res.medianMultiplier, unit: "multiple" as const, basis: "test posts against your own median" },
        { label: "Test posts measured", value: res.measured, unit: "count" as const, basis: `${res.beat} above your median` },
      ],
      posts: res.tests.filter((t) => t.platform && t.permalink && t.state === "published").slice(0, 4).map((t) => ({ platform: t.platform!, id: t.permalink!, title: t.title, permalink: t.permalink })),
      periodStart: res.tests.map((t) => t.planCreatedAt).sort()[0] ?? null,
      periodEnd: now.toISOString(),
      explanations: [
        { type: "interpretation" as const, text: res.interpretation },
        { type: "hypothesis" as const, text: "Other things changed in the same weeks (topics, timing, the audience), so the test posts can't prove the cause on their own." },
      ],
      confidence: Math.min(70, confidenceFor(res.measured)),
      limitations: [
        v ? `Measured by ${v.number} a week after posting, which may differ from the experiment's own measure.` : "Measured by the number SOCIA can read on each platform (interactions on Instagram and Facebook, views on YouTube), which may differ from the experiment's own measure.",
        `${res.measured} posts are a small sample.`,
      ],
      recommendation: { action: res.nextAction, why: res.interpretation.split(". ")[0] + ".", learning: "Whether the result holds as more posts test it.", href: "/plan/strategy" },
      source: { rule: v ? "experiment.versions: >=4 posts of each a week after posting, ahead >=1.2x the others' typical and clearly higher by rank test" : `experiment.verdict: >=${MIN_TESTS} settled tests, supported >=${SUPPORTS_AT}x median with 2/3 above, not supported <${FAILS_BELOW}x, faded when the last ${MIN_TESTS} fell below it`, data: [`${res.planned} planned, ${res.published} published, ${res.measured} measured`], retrievedAt: now.toISOString() },
    };
  });
}
