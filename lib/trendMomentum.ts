// Discover's Trending (P28, Noah 2026-12-02): is a Reel in this niche starting to take off, and where is it in its
// life? Worked out only from numbers Instagram published and SOCIA kept:
//   - its age, and its views per day of age;
//   - how it did against its creator's usual (the multiplier lib/trendSignals.ts computes);
//   - growth measured between two of SOCIA's readings of the same Reel (lib/reelObservations.ts), and whether
//     the latest stretch was faster or slower than the one before (needs three readings);
//   - how many accounts in the niche used the same hook or topic in the last seven days against the seven before.
// A Reel gets a lifecycle status only when one of these supports it, with the lines it rests on. No status, no
// place in Trending. Nothing here is a forecast. Pure and browser-safe.

import { BREAKOUT_MIN_VIEWS } from "./trendSignals";

export type Observation = { at: string; views: number | null; likes: number | null; comments: number | null };
export type TrendStatus = "emerging" | "rising" | "trending" | "saturated" | "declining";

export const STATUS_LABEL: Record<TrendStatus, string> = { emerging: "Emerging", rising: "Rising", trending: "Trending", saturated: "Saturated", declining: "Declining" };
/** What each status means, for the chip's title. */
export const STATUS_MEANS: Record<TrendStatus, string> = {
  emerging: "Posted in the last 3 days and already ahead of its creator's usual, gaining faster, or using a hook or topic only just appearing in your niche.",
  rising: "Gaining views faster than before, or a hook or topic more of the niche accounts SOCIA reads for you used this week than last.",
  trending: "Well past its creator's usual this week.",
  saturated: "Many of the niche accounts SOCIA reads for you used this hook or topic this week and most did no better than usual.",
  declining: "Still gaining views, but more slowly than before.",
};
/** Order in Trending: early first. */
export const STATUS_ORDER: Record<TrendStatus, number> = { emerging: 0, rising: 1, trending: 2, saturated: 3, declining: 4 };

/** Trending shows Reels posted in the last week; older ones only with measured growth speeding up. */
export const WINDOW_DAYS = 7;
/** "Emerging" is for Reels this young. */
export const EARLY_DAYS = 3;
/** Growth counts as recent evidence when the latest reading is this fresh. */
export const RECENT_HOURS = 72;
/** Two readings closer than this don't measure growth. */
export const MIN_GAP_HOURS = 6;
/** The fewest views a Reel needs for any status (the creator breakout floor, lib/trendSignals.ts). */
export const MIN_VIEWS = BREAKOUT_MIN_VIEWS;
/** Ahead of the creator's usual by this much counts as an early sign. */
export const EARLY_AT = 1.5;
/** Ahead by this much this week is "Trending". */
export const TRENDING_AT = 3;
/** Speeding up counts only at this many views a day or more: smaller gains are noise, not a trend. */
export const PACE_MIN_PER_DAY = 2_000;
/** The latest stretch against the one before: this much faster or slower is a change of pace. */
export const FASTER = 1.25;
export const SLOWER = 0.6;
/** A hook used by this many accounts this week... */
export const RISING_CREATORS = 3;
export const SATURATED_CREATORS = 5;
/** ...is saturated when the median of their Reels did no better than this against their usual. */
export const SATURATED_MULT = 1.2;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Growth = {
  /** Views gained per day over the latest stretch between two readings. */
  perDay: number;
  /** That stretch, in hours, and when it ended. */
  hours: number;
  until: string;
  /** Views gained over it. */
  gained: number;
  /** The stretch before, when there was a third reading. */
  previousPerDay: number | null;
  pace: "faster" | "steady" | "slower" | null;
};

/** Growth from SOCIA's readings of one Reel; null with fewer than two readings far enough apart. Pure. */
export function growthOf(obs: Observation[], now: Date): Growth | null {
  const pts = obs
    .filter((o) => o.views != null && Number.isFinite(Date.parse(o.at)) && Date.parse(o.at) <= now.getTime())
    .map((o) => ({ t: Date.parse(o.at), v: o.views as number, at: o.at }))
    .sort((a, b) => a.t - b.t);
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const startIdx = lastBefore(pts, last.t - MIN_GAP_HOURS * HOUR);
  if (startIdx < 0) return null;
  const start = pts[startIdx];
  const hours = (last.t - start.t) / HOUR;
  const gained = Math.max(0, last.v - start.v);
  const perDay = (gained / hours) * 24;
  const prevIdx = lastBefore(pts.slice(0, startIdx + 1), start.t - MIN_GAP_HOURS * HOUR);
  let previousPerDay: number | null = null;
  if (prevIdx >= 0) {
    const p = pts[prevIdx];
    previousPerDay = (Math.max(0, start.v - p.v) / ((start.t - p.t) / HOUR)) * 24;
  }
  const pace = previousPerDay == null ? null
    : previousPerDay <= 0 ? (perDay > 0 ? "faster" : "steady")
    : perDay >= previousPerDay * FASTER ? "faster" : perDay <= previousPerDay * SLOWER ? "slower" : "steady";
  return { perDay, hours, until: last.at, gained, previousPerDay, pace };
}

function lastBefore(pts: { t: number }[], t: number): number {
  for (let i = pts.length - 1; i >= 0; i--) if (pts[i].t <= t) return i;
  return -1;
}

/** What a Reel needs here: the fields Trending's pool carries. */
export type MomentumReel = {
  url: string; accountHandle: string | null; accountName: string; publishedAt: string | null;
  views: number | null; multiplier: number | null; basis: "views" | "likes and comments";
  structures: string[]; topics: string[];
};

/** `creatorsBefore` is null when SOCIA hasn't checked all of last week's Reels in the niche, so it can't compare. */
export type Pattern = { key: string; kind: "hook" | "topic"; label: string; creatorsNow: number; creatorsBefore: number | null; medianMult: number | null };

const who = (r: Pick<MomentumReel, "accountHandle" | "accountName">) => (r.accountHandle ?? r.accountName).replace(/^@/, "").toLowerCase();

/**
 * Hooks and topics across the niche's Reels: distinct accounts that used each in the last WINDOW_DAYS and in the
 * WINDOW_DAYS before, and how the recent Reels did against their usual (median). Pass only the niche's Reels.
 * `beforeKnown`: whether every Reel of the week before was checked; when not, there is no week-before count. Pure.
 */
export function patternsOf(reels: MomentumReel[], now: Date, beforeKnown = true): Map<string, Pattern> {
  const acc = new Map<string, { kind: "hook" | "topic"; label: string; now: Set<string>; before: Set<string>; mults: number[] }>();
  for (const r of reels) {
    const t = r.publishedAt ? Date.parse(r.publishedAt) : NaN;
    if (!Number.isFinite(t)) continue;
    const age = (now.getTime() - t) / DAY;
    if (age < 0 || age > 2 * WINDOW_DAYS) continue;
    const recent = age <= WINDOW_DAYS;
    const keys: [string, "hook" | "topic", string][] = [
      ...r.structures.map((s): [string, "hook" | "topic", string] => [`hook:${s.toLowerCase()}`, "hook", s]),
      ...r.topics.map((s): [string, "hook" | "topic", string] => [`topic:${s.toLowerCase()}`, "topic", s]),
    ];
    for (const [k, kind, label] of keys) {
      const g = acc.get(k) ?? { kind, label, now: new Set<string>(), before: new Set<string>(), mults: [] };
      (recent ? g.now : g.before).add(who(r));
      if (recent && r.multiplier != null) g.mults.push(r.multiplier);
      acc.set(k, g);
    }
  }
  const out = new Map<string, Pattern>();
  for (const [k, g] of acc) {
    const m = [...g.mults].sort((a, b) => a - b);
    const medianMult = m.length ? (m.length % 2 ? m[(m.length - 1) / 2] : (m[m.length / 2 - 1] + m[m.length / 2]) / 2) : null;
    out.set(k, { key: k, kind: g.kind, label: g.label, creatorsNow: g.now.size, creatorsBefore: beforeKnown ? g.before.size : null, medianMult });
  }
  return out;
}

/** The Reel's most widely used hook or topic this week (at least two accounts), or null. Pure. */
export function patternFor(r: Pick<MomentumReel, "structures" | "topics">, patterns: Map<string, Pattern>): Pattern | null {
  const mine = [...r.structures.map((s) => `hook:${s.toLowerCase()}`), ...r.topics.map((s) => `topic:${s.toLowerCase()}`)]
    .map((k) => patterns.get(k)).filter((p): p is Pattern => p != null && p.creatorsNow >= 2);
  return mine.sort((a, b) => b.creatorsNow - a.creatorsNow || (a.creatorsBefore ?? 0) - (b.creatorsBefore ?? 0))[0] ?? null;
}

export type TrendRead = {
  status: TrendStatus;
  /** Counted from Instagram's numbers, the line the status rests on first. */
  evidence: string[];
  ageHours: number;
  viewsPerDay: number | null;
  growth: Growth | null;
  pattern: Pattern | null;
  /** Place among Reels of the same status. */
  score: number;
};

const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${(Math.round(n / 100) / 10).toString()}K` : String(Math.round(n)));
const times = (m: number) => `${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, "")}×`;
const span = (h: number) => (h < 36 ? `${Math.round(h)} hours` : `${Math.round(h / 24)} days`);

/**
 * Where one Reel is in its life, from its numbers, SOCIA's readings of it and the niche's hooks and topics; null
 * when nothing supports a status (it then stays out of Trending). Pure.
 */
export function trendRead(r: MomentumReel, obs: Observation[], patterns: Map<string, Pattern>, now: Date): TrendRead | null {
  const t = r.publishedAt ? Date.parse(r.publishedAt) : NaN;
  if (!Number.isFinite(t) || r.views == null || r.views < MIN_VIEWS) return null;
  const ageHours = Math.max(0, (now.getTime() - t) / HOUR);
  const ageDays = ageHours / 24;
  const growth = growthOf(obs, now);
  const fresh = growth != null && now.getTime() - Date.parse(growth.until) <= RECENT_HOURS * HOUR ? growth : null;
  const viewsPerDay = ageHours >= 12 ? r.views / Math.max(ageDays, 0.5) : null;
  const pat = patternFor(r, patterns);
  // Speeding up, large enough to matter.
  const speeding = fresh?.pace === "faster" && fresh.perDay >= PACE_MIN_PER_DAY;
  const growingAdoption = pat != null && pat.creatorsBefore != null && pat.creatorsNow >= RISING_CREATORS && pat.creatorsNow > pat.creatorsBefore;
  const newPattern = pat != null && pat.creatorsBefore === 0;
  const mult = r.basis === "views" ? r.multiplier : null;
  const ahead = r.multiplier;

  let status: TrendStatus | null = null;
  if (ageDays > WINDOW_DAYS) {
    // An older Reel only with measured growth speeding up now.
    if (speeding) status = "rising";
  } else if (fresh?.pace === "slower" && ageDays > EARLY_DAYS) status = "declining";
  else if (pat && pat.creatorsNow >= SATURATED_CREATORS && pat.medianMult != null && pat.medianMult < SATURATED_MULT) status = "saturated";
  else if (ageDays <= EARLY_DAYS && ((ahead ?? 0) >= EARLY_AT || speeding)) status = "emerging";
  else if (speeding || (growingAdoption && (ahead ?? 0) >= EARLY_AT)) status = "rising";
  else if ((ahead ?? 0) >= TRENDING_AT) status = "trending";
  else if (ageDays <= EARLY_DAYS && newPattern && (ahead ?? 0) >= 1) status = "emerging";
  if (!status) return null;

  // Every line SOCIA can count, the one the status rests on first (the card shows that one).
  const lines: { kind: "ahead" | "rate" | "gained" | "pace" | "pattern" | "patternResult"; text: string }[] = [];
  if (ahead != null) lines.push({ kind: "ahead", text: `${times(ahead)} this account's usual ${r.basis === "views" ? "views" : "likes and comments"}` });
  if (viewsPerDay != null) lines.push({ kind: "rate", text: `About ${short(viewsPerDay)} views a day since it was posted` });
  if (fresh) {
    lines.push({ kind: "gained", text: `Gained ${short(fresh.gained)} views over ${span(fresh.hours)}, between two of SOCIA's readings` });
    if (fresh.pace === "faster" && fresh.previousPerDay != null) lines.push({ kind: "pace", text: `Gaining faster than before: about ${short(fresh.perDay)} views a day, up from ${short(fresh.previousPerDay)}` });
    if (fresh.pace === "slower" && fresh.previousPerDay != null) lines.push({ kind: "pace", text: `Gaining more slowly than before: about ${short(fresh.perDay)} views a day, down from ${short(fresh.previousPerDay)}` });
  }
  if (pat) {
    const before = pat.creatorsBefore == null ? "" : `, ${pat.creatorsBefore === 0 ? "none" : pat.creatorsBefore} the week before`;
    lines.push({ kind: "pattern", text: pat.kind === "hook"
      ? `${pat.creatorsNow} niche accounts SOCIA reads for you used the "${pat.label}" hook in the last 7 days${before}`
      : `${pat.creatorsNow} niche accounts SOCIA reads for you posted about ${pat.label} in the last 7 days${before}` });
    if (status === "saturated" && pat.medianMult != null) lines.push({ kind: "patternResult", text: `Their Reels did ${times(pat.medianMult)} their usual on the median` });
  }
  const restsOn: (typeof lines)[number]["kind"][] =
    status === "saturated" ? ["pattern", "patternResult"]
    : status === "declining" || (status === "rising" && speeding) ? ["pace", "gained"]
    : status === "rising" ? ["pattern", "ahead"]
    : status === "emerging" && !((ahead ?? 0) >= EARLY_AT) ? (speeding ? ["pace"] : ["pattern"])
    : ["ahead"];
  const rank = (k: (typeof lines)[number]["kind"]) => { const i = restsOn.indexOf(k); return i < 0 ? restsOn.length : i; };
  const evidence = [...lines].sort((a, b) => rank(a.kind) - rank(b.kind)).map((l) => l.text);

  const lift = Math.min(Math.log2(Math.max(1, mult ?? ahead ?? 1)), 5) / 5;
  const recency = Math.max(0, 1 - ageDays / WINDOW_DAYS);
  const pace = speeding ? 0.5 : 0;
  return { status, evidence, ageHours, viewsPerDay, growth: fresh, pattern: pat, score: lift + recency + pace };
}

/** Reels with a status, early ones first, then by their score. Pure. */
export function byLifecycle<T extends { trend: TrendRead }>(list: T[]): T[] {
  return [...list].sort((a, b) => STATUS_ORDER[a.trend.status] - STATUS_ORDER[b.trend.status] || b.trend.score - a.trend.score);
}
