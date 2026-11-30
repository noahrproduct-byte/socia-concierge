// How a reference video performed, read four ways and never collapsed into one
// "viral" label (brief section 10). Pure.
//
//   absolute    the numbers the platform reported, only those it reported
//   relative    against the account's own usual: the lib/postResults.ts rule,
//               the median of the account's own posts, at least MIN_SAMPLE of
//               them; without that baseline the class is "unknown" and the
//               limitation says why
//   engagement  the engagement rate, when the platform gave one or the
//               interactions and views to work it out
//   recency     how old the video and its numbers are
//
// 20,000 views on an account that usually gets 500 is an outperformer;
// 100,000 views on an account that usually gets 500,000 is not.
//
// The class thresholds are the ones SOCIA's post cards already use
// (lib/postVerdicts.ts toneOf: 1.3 times the usual or more is above it,
// under 0.7 is below it). A performance reading says how a video did. It never
// says that any editing choice in it caused that.

import { MIN_SAMPLE } from "@/lib/postResults";
import { median } from "@/lib/metrics";
import type { PerformanceClass, ReferenceVideo } from "./types";

/** Above the account's usual from this multiple (lib/postVerdicts.ts toneOf). */
export const ABOVE_USUAL = 1.3;
/** Below the account's usual under this multiple (lib/postVerdicts.ts toneOf). */
export const BELOW_USUAL = 0.7;
/** Numbers older than this are flagged as possibly out of date. */
export const STALE_METRICS_DAYS = 30;

export const NO_CAUSATION = "How a video performed does not show that any editing choice in it caused the result.";

export type Baseline = { medianViews: number; sample: number; basis: string };

/**
 * The account's usual views by the lib/postResults.ts rule: the median of its
 * own posts, and only with at least MIN_SAMPLE of them. Null below that, or
 * when the median is zero.
 */
export function baselineFrom(views: readonly (number | null | undefined)[], basis: string): Baseline | null {
  const xs = views.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0);
  if (xs.length < MIN_SAMPLE) return null;
  const m = median(xs);
  return m != null && m > 0 ? { medianViews: m, sample: xs.length, basis } : null;
}

export type PerformanceRead = {
  absolute: { views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; at: string | null };
  relative: { class: PerformanceClass; multiplier: number | null; baseline: Baseline | null; limitation: string | null };
  engagement: { rate: number | null; basis: string | null; limitation: string | null };
  recency: { publishedAt: string | null; ageDays: number | null; metricsAgeDays: number | null; limitation: string | null };
  /** Always NO_CAUSATION: the reading is about the result, not its cause. */
  causation: string;
};

const days = (from: string | null, now: Date): number | null => {
  if (!from) return null;
  const t = Date.parse(from);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
};

/** The relative class from views and a baseline; "unknown" without either. */
export function relativeClass(views: number | null | undefined, baseline: Baseline | null): { class: PerformanceClass; multiplier: number | null } {
  if (views == null || !baseline || baseline.sample < MIN_SAMPLE || baseline.medianViews <= 0) return { class: "unknown", multiplier: null };
  const multiplier = views / baseline.medianViews;
  return { class: multiplier >= ABOVE_USUAL ? "outperformer" : multiplier < BELOW_USUAL ? "underperformer" : "typical", multiplier };
}

/** The four readings of one reference video. */
export function readPerformance(
  r: Pick<ReferenceVideo, "metrics" | "metricsAt" | "baseline" | "publishedAt">,
  now: Date = new Date(),
): PerformanceRead {
  const m = r.metrics ?? {};
  const views = m.views ?? null;
  const absolute = { views, likes: m.likes ?? null, comments: m.comments ?? null, shares: m.shares ?? null, saves: m.saves ?? null, at: r.metricsAt ?? null };

  const baseline = r.baseline && r.baseline.sample >= MIN_SAMPLE && r.baseline.medianViews > 0 ? r.baseline : null;
  const rel = relativeClass(views, baseline);
  const relLimitation = views == null
    ? "The platform did not report views, so this video cannot be compared with the account's usual."
    : !baseline
      ? `No baseline: SOCIA needs at least ${MIN_SAMPLE} of the account's own posts to know its usual, so the relative performance is unknown.`
      : null;

  let rate: number | null = m.engagementRate ?? null;
  let basis: string | null = rate != null ? "engagement rate as the platform reported it" : null;
  if (rate == null && views != null && views > 0 && (m.likes != null || m.comments != null)) {
    // Only the interactions the platform reported are added, and the basis names only those: one not reported is unknown, not zero.
    const reported = (["likes", "comments", "shares", "saves"] as const).filter((k) => typeof m[k] === "number");
    rate = reported.reduce((n, k) => n + (m[k] as number), 0) / views;
    const names = reported.length === 1 ? reported[0] : `${reported.slice(0, -1).join(", ")} and ${reported[reported.length - 1]}`;
    const notReported = (["shares", "saves"] as const).filter((k) => !reported.includes(k));
    basis = `the reported ${names} divided by views${notReported.length ? ` (${notReported.join(" and ")} not reported, so not counted)` : ""}`;
  }
  const engagement = { rate, basis, limitation: rate == null ? "No engagement rate: the platform did not report one, nor the interactions and views to work it out." : null };

  const ageDays = days(r.publishedAt ?? null, now);
  const metricsAgeDays = days(r.metricsAt ?? null, now);
  const recency = {
    publishedAt: r.publishedAt ?? null, ageDays, metricsAgeDays,
    limitation: metricsAgeDays == null
      ? (views != null ? "The date of these numbers is not known." : null)
      : metricsAgeDays > STALE_METRICS_DAYS ? `These numbers are ${metricsAgeDays} days old and may have changed.` : null,
  };

  return { absolute, relative: { ...rel, baseline, limitation: relLimitation }, engagement, recency, causation: NO_CAUSATION };
}

const fmt = (n: number) => (n >= 10 ? Math.round(n).toLocaleString("en-US") : n.toFixed(1));

/** One line for the context package. Says what is known, what is not, and never claims a cause. */
export function performanceLine(p: PerformanceRead): string {
  const parts: string[] = [];
  if (p.absolute.views != null) parts.push(`${p.absolute.views.toLocaleString("en-US")} views`);
  if (p.relative.multiplier != null && p.relative.baseline) {
    parts.push(`${fmt(p.relative.multiplier)} times the account's median of ${Math.round(p.relative.baseline.medianViews).toLocaleString("en-US")} over ${p.relative.baseline.sample} posts (${p.relative.class})`);
  } else if (p.relative.limitation) parts.push(p.relative.limitation);
  if (p.engagement.rate != null) parts.push(`engagement ${(p.engagement.rate * 100).toFixed(1)}%`);
  if (p.recency.limitation) parts.push(p.recency.limitation);
  if (!parts.length) return "No performance numbers are available.";
  return `${parts.join("; ").replace(/\.$/, "")}. ${NO_CAUSATION}`;
}
