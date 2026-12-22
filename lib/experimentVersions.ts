// An experiment's versions against each other (docs/plans/growth-engine-2026-12-18.md, stage 2). Every test post knows
// which version it is; each is read by one number, a week after it went out, on one platform, and Trial Reels only
// beside other Trial Reels. The verdict is arithmetic with stated thresholds, returned as the same ExperimentResult
// every page already reads (lib/experiments.ts), so no page has a second opinion. Pure and client-safe.
import type { ExperimentResult, ExperimentTest } from "./experiments";
import { clearlyHigher } from "./growthEngine/state";
import { median } from "./metrics";
import { PLATFORM_LABEL, type Platform } from "./publishing/types";
import type { ExperimentVersion, VersionKey } from "./strategy";

/**
 * Posts of each version before SOCIA compares them. With three each, two identical versions look like a winner in
 * about one test in five by the time eight are out; with four and the stricter rank test, in under one in ten.
 */
export const MIN_PER_VERSION = 4;
/** Posts of each before a lead is called confirmed, and before "no difference" is an answer. */
export const CONFIRM_PER_VERSION = 6;
export const LEVEL_PER_VERSION = 8;
/** How far ahead the typical post must be, and the rank test's bar (one in twenty, either version may lead). */
const LEAD_AT = 1.2, LEAD_Z = 1.96;
/** Typical numbers under this are too small to compare. */
const MIN_TYPICAL = 5;

/** One test post on one platform it went out on. */
export type WeekNumber = {
  platform: Platform; trial: boolean;
  /** The platform's number about a week after posting; null when there's no reading. */
  value: number | null;
  /** The week isn't up yet. */
  waiting: boolean;
  /** Another account's post: never compared. */
  collab?: true;
  /** Instagram Reels, from the same reading as `value`: average watch time (ms) and 3-second skip rate (%). */
  watchMs?: number | null; skipRate?: number | null;
};
/**
 * `watchMs`/`skipRate`: the typical of each, only when every counted post of the version has it. Shown beside the
 * main number, never part of the call: a verdict on them would need its own thresholds, tested as MIN_PER_VERSION was.
 */
export type VersionResult = { key: VersionKey; label: string; does: string; planned: number; published: number; measured: number; typical: number | null; watchMs: number | null; skipRate: number | null };
export type VersionsRead = { platform: Platform | null; trial: boolean; number: "interactions" | "views"; results: VersionResult[]; ahead: VersionKey | null };

export const numberOn = (p: Platform | null): "interactions" | "views" => (p === "youtube" || p === "tiktok" ? "views" : "interactions");

const ORDER: Platform[] = ["instagram", "youtube", "tiktok", "facebook"];
const n = (x: number, w: string) => `${x} ${w}${x === 1 ? "" : "s"}`;
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const f = (x: number) => Math.round(x).toLocaleString("en-US");

type Row = { test: ExperimentTest; weeks: WeekNumber[] };
type Pool = { platform: Platform; trial: boolean };

/** The one platform and kind of post the versions are read on: where every version has the most numbers, then where most posts went. */
function poolOf(rows: Row[], keys: VersionKey[]): Pool | null {
  const pools = ORDER.flatMap((platform) => [false, true].map((trial) => ({ platform, trial })));
  const score = (p: Pool) => {
    const of = (w: WeekNumber) => w.platform === p.platform && w.trial === p.trial && !w.collab;
    const tagged = rows.filter((r) => keys.includes(r.test.version as VersionKey));
    const counts = keys.map((k) => tagged.filter((r) => r.test.version === k && r.weeks.some((w) => of(w) && w.value != null)).length);
    return Math.min(...counts) * 1_000_000 + counts.reduce((a, b) => a + b, 0) * 1_000 + tagged.filter((r) => r.weeks.some(of)).length;
  };
  return pools.map((p) => ({ p, s: score(p) })).sort((a, b) => b.s - a.s).find((x) => x.s > 0)?.p ?? null;
}

/** `ended`: the customer stopped it or marked it done, so nothing more will be planned for it. */
export function evaluateVersions(rows: Row[], versions: ExperimentVersion[], ended = false): ExperimentResult {
  const keys = versions.map((v) => v.key), pool = poolOf(rows, keys), number = numberOn(pool?.platform ?? null);
  const counted: { key: VersionKey; w: WeekNumber }[] = [];
  const tests: ExperimentTest[] = rows.map(({ test, weeks }) => {
    const base = { ...test, multiplier: null, early: false };
    if (test.state !== "published") return base;
    const w = weeks.find((x) => !x.collab && x.platform === pool?.platform && x.trial === pool?.trial);
    if (!w || !keys.includes(test.version as VersionKey)) return { ...base, uncounted: true as const };
    if (w.value != null) { counted.push({ key: test.version as VersionKey, w }); return { ...base, platform: w.platform, week: w.value }; }
    return w.waiting ? { ...base, platform: w.platform, early: true } : { ...base, platform: w.platform, uncounted: true as const };
  });
  const of = (k: VersionKey) => tests.filter((t) => t.version === k);
  const besides = (k: VersionKey, f: "watchMs" | "skipRate"): number | null => {
    const xs = counted.filter((c) => c.key === k).map((c) => c.w[f]);
    return xs.length && xs.every((x): x is number => typeof x === "number") ? median(xs as number[]) : null;
  };
  const numbers = (k: VersionKey) => of(k).flatMap((t) => (t.week != null ? [t.week] : []));
  const results: VersionResult[] = versions.map((v) => ({
    ...v, planned: of(v.key).length, published: of(v.key).filter((t) => t.state === "published").length, measured: numbers(v.key).length, typical: median(numbers(v.key)),
    watchMs: besides(v.key, "watchMs"), skipRate: besides(v.key, "skipRate"),
  }));
  const leads = (a: VersionResult, b: VersionResult) => a.typical! >= MIN_TYPICAL && a.typical! >= LEAD_AT * b.typical! && clearlyHigher(numbers(a.key), numbers(b.key), LEAD_Z);
  const least = Math.min(...results.map((r) => r.measured)), measured = results.reduce((s, r) => s + r.measured, 0);
  const enough = least >= MIN_PER_VERSION;
  const ahead = enough ? results.find((a) => results.every((b) => b === a || leads(a, b))) ?? null : null;
  const read: VersionsRead = { platform: pool?.platform ?? null, trial: pool?.trial ?? false, number, results, ahead: ahead?.key ?? null };
  const base = { planned: tests.length, published: tests.filter((t) => t.state === "published").length, measured, medianMultiplier: null, beat: 0, tests, versions: read };

  const on = pool ? ` on ${PLATFORM_LABEL[pool.platform]}${pool.trial ? " as Trial Reels" : ""}` : "";
  const left = tests.filter((t) => t.uncounted).length;
  const missed = left ? ` ${n(left, "test post")} ${left === 1 ? "isn't" : "aren't"} counted: no number from a week after posting${on}, or no version.` : "";
  if (!enough) {
    const counts = and(results.map((r) => `${r.measured} of "${r.label}"`));
    return { ...base, verdict: "too_early", interpretation: `${measured ? `A week after posting${on}, SOCIA has numbers for ${counts}. It needs ${MIN_PER_VERSION} of each.` : tests.length ? "No test post has a number from a week after posting yet." : "No post has tested it yet."}${missed}`, nextAction: nextPosts(results, tests, ended) };
  }
  const typical = and(results.map((r) => `${f(r.typical!)} for "${r.label}" (${n(r.measured, "post")})`));
  const also = alsoRead(results, number);
  const head = `Typical ${number} a week after posting${on}: ${typical}.`;
  if (ahead) {
    const sure = least >= CONFIRM_PER_VERSION;
    return { ...base, verdict: "ahead", interpretation: `${head} "${ahead.label}" is ahead by more than these posts vary. Other things changed too, so it's a hint, not proof.${also}${missed}`, nextAction: sure ? `Use "${ahead.label}" in your regular posts.` : ended ? `Lean towards "${ahead.label}". It ended before SOCIA could see whether it holds.` : `Lean towards "${ahead.label}", and post ${CONFIRM_PER_VERSION - least} more of each to see whether it holds.` };
  }
  const small = Math.max(...results.map((r) => r.typical!)) < MIN_TYPICAL;
  const [top, next] = results.map((r) => r.typical!).sort((a, b) => b - a);
  const why = small ? "The numbers are too small to compare." : top < LEAD_AT * next ? "There's little between them." : "The posts vary too much to call one better.";
  return { ...base, verdict: "level", interpretation: `${head} ${why}${also}${missed}`, nextAction: least < LEVEL_PER_VERSION && !ended ? "Post two more of each before deciding." : "Use whichever is easier to make, and test something else next." };
}

/** Watch time and skip rate beside the main number, only when every version has them; never part of the call. */
export function alsoRead(results: VersionResult[], number: string): string {
  const all = (f: "watchMs" | "skipRate") => results.length > 1 && results.every((r) => r[f] != null);
  const sec = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1)} seconds`, pct = (p: number) => `${Math.round(p)}%`;
  const parts = [
    all("watchMs") ? `a typical view lasted ${and(results.map((r) => `${sec(r.watchMs!)} on "${r.label}"`))}` : null,
    all("skipRate") ? `typically ${and(results.map((r) => `${pct(r.skipRate!)} of viewers of "${r.label}"`))} scrolled away within 3 seconds` : null,
  ].filter(Boolean);
  return parts.length ? ` Also, ${parts.join("; ")}. The call is on ${number} only.` : "";
}

/** What each version still needs: the week to pass, the posts waiting to go out, then new ones. */
function nextPosts(results: VersionResult[], tests: ExperimentTest[], ended: boolean): string {
  const need = results.map((r) => {
    const mine = tests.filter((t) => t.version === r.key);
    const settling = mine.filter((t) => t.state === "published" && t.early).length, waiting = mine.filter((t) => t.state !== "published").length;
    const short = Math.max(0, MIN_PER_VERSION - r.measured - settling);
    return { label: r.label, post: Math.min(waiting, short), plan: Math.max(0, short - waiting) };
  });
  const list = (k: "post" | "plan") => need.filter((x) => x[k]).map((x) => `${x[k]} "${x.label}"`);
  const post = list("post"), plan = list("plan");
  if (!post.length && !plan.length) return "Wait for the posts already out. SOCIA reads each one a week after it was posted.";
  if (ended) return "It ended before each version had enough posts to say.";
  if (!post.length) return `Plan ${and(plan)}. Your next weekly plans include them.`;
  return `Post the ones waiting: ${and(post)}.${plan.length ? ` Then plan ${and(plan)}.` : ""}`;
}
