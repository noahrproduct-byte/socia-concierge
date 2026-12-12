// Which of a brand's videos SOCIA studies (brief section 5). Not every video,
// and not only the most viewed: "Do not assume that the most-viewed videos
// necessarily represent the customer's preferred editing style. Performance and
// preference are separate concepts." Pure and deterministic: the same videos
// in, the same sample out, whatever their order and however often one is
// offered.
//
// What the sample does, exactly, in this order, until it holds `target` videos
// (never more than `ceiling`):
//   1. The customer's favourites that SOCIA can read, newest first. If there
//      are more than the sample holds, the newest are taken and the rest are
//      told why.
//   2. One video of each kind the brand is known to make, the most common kind
//      first, while it can come in. Kinds that could not are named in a note.
//   3. The most recent third, the third closest to the brand's usual, and the
//      videos furthest above usual. Room left over goes to more of the usual,
//      then more of the recent.
// Videos that did better than usual are limited to a share of the sample (a
// third by default), whatever they are in it for: once the sample holds that
// many, another one is not taken as recent, for its kind or for anything else.
// Two things only go past that share, and the sample says so in a note when
// they do: the customer's own favourites, which are taken whatever they did,
// and the last resort, when an account has no other video left to study and
// would otherwise be studied short.
// Left out before any of that: a video the customer excluded, a collaborator's
// post, and, when SOCIA can read at least one file, every video whose file it
// cannot read. Every choice carries its reasons and every video left out says
// why.
//
// "Better than usual" compares like with like only. Views on Instagram, views
// on YouTube and interactions on Facebook are three different numbers, so each
// platform-and-number group has its own usual, and a group with too few
// numbers calls none of its videos better or worse.
//
// Nothing here fetches or measures a video, and nothing here decides what the
// brand prefers. It only chooses what to look at.

import { MIN_SAMPLE } from "@/lib/postResults";
import type { PerformanceClass } from "@/lib/editingKnowledge/types";
import type { Platform } from "@/lib/editingKnowledge/style";
import type { SampleReason, SamplingRecord, VideoOrigin } from "./types";

export type MetricKind = "views" | "interactions";

export type SampleCandidate = {
  /** The platform's own id of the post, or "upload:<fingerprint>". */
  ref: string;
  origin: Extract<VideoOrigin, "connected" | "own_upload">;
  platform: Platform | null;
  publishedAt: string | null;
  /** SOCIA may read the video file itself through authorised access. */
  hasFile: boolean;
  /** One number the platform reported for the post, and which number it is; both null when it reported none. */
  metric: number | null;
  metricKind: MetricKind | null;
  /** The kind of video, when known; null when not. Never guessed here. */
  format: string | null;
  /** The customer marked it as a favourite. */
  favorite: boolean;
  /** The customer took it out of their profile. */
  excluded: boolean;
  /** Another account's post the brand joined as a collaborator: not this brand's editing. */
  collab: boolean;
};

export type SamplingConfig = {
  /** How many videos to study when that many are available. */
  target: number;
  /** Fewer usable videos than this is reported, so a thin profile is never presented as a full one. */
  floor: number;
  /** Never more than this, whatever is asked. */
  ceiling: number;
  /** The most of the sample that may be videos that did better than usual, whatever they are in it for (the customer's favourites and the last resort apart). */
  highShareMax: number;
  /** A video did better than usual at this many times its group's own median. */
  outperformAt: number;
  /** And worse than usual at this share of it. */
  underperformAt: number;
};

/**
 * The brief's "approximately 10–20 representative videos". Noah, 2026-12-01: "The representative sampling strategy
 * is approved, including limiting high-performing videos to approximately one-third of the sample."
 */
export const DEFAULT_SAMPLING: SamplingConfig = { target: 15, floor: 10, ceiling: 20, highShareMax: 1 / 3, outperformAt: 1.5, underperformAt: 0.5 };

export const SAMPLING_STRATEGY = "mixed-v2";

export type Baseline = { median: number; sample: number };
export type Chosen = { ref: string; reasons: SampleReason[]; performance: PerformanceClass; hasFile: boolean };
export type Sample = {
  strategy: string;
  /** Every video offered, before anything was left out; one offered twice counts once. */
  considered: number;
  /** audiovisual: the sample is videos SOCIA can watch. metadata_only: no video file could be read, and the profile must say so. */
  access: "audiovisual" | "metadata_only" | "none";
  chosen: Chosen[];
  skipped: { ref: string; reason: string }[];
  /** Each group's own usual, keyed "<platform>:<number>" ("instagram:views"), for groups with at least MIN_SAMPLE numbers and a usual above zero. */
  baselines: Record<string, Baseline>;
  /** What a person should know about this sample, in words. */
  notes: string[];
};

export const SKIP = {
  excluded: "The customer took this video out of their profile.",
  collab: "Posted by another account the brand collaborated with, so it is not this brand's editing.",
  noFile: "SOCIA may not read this video's file, only its published details. Upload it to have it studied.",
  favoriteNoFile: "Marked as a favourite, but SOCIA may not read this video's file. Upload it to have it studied.",
  favoriteOverLimit: (n: number) => `Marked as a favourite, but one study holds ${n} videos and newer favourites filled it.`,
  notNeeded: "Not needed for a representative sample.",
} as const;

const time = (c: Pick<SampleCandidate, "publishedAt">): number => (c.publishedAt ? Date.parse(c.publishedAt) || 0 : 0);
const byRef = (a: SampleCandidate, b: SampleCandidate) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0);
const newestFirst = (a: SampleCandidate, b: SampleCandidate) => time(b) - time(a) || byRef(a, b);
const usable = (m: number | null): m is number => m != null && Number.isFinite(m) && m >= 0;
const num = (v: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The group a video's number can be compared within; null when it has no number. */
export const groupOf = (c: Pick<SampleCandidate, "platform" | "metric" | "metricKind">): string | null =>
  usable(c.metric) && c.metricKind ? `${c.platform ?? "upload"}:${c.metricKind}` : null;

/**
 * One video from every time it was offered. The same ref can arrive twice with
 * different marks (two readers, a stale copy); the answer must not depend on
 * which came first, and a mark the customer made must never be lost. So: it is
 * excluded, a favourite or a collaborator's post if ANY copy says so; it has a
 * file if any copy has one; and of everything else the copy that sorts first by
 * its whole content is kept.
 */
function mergeSame(copies: SampleCandidate[]): SampleCandidate {
  const text = (c: SampleCandidate) => JSON.stringify([c.publishedAt, c.metric, c.metricKind, c.format, c.platform, c.origin, c.hasFile, c.favorite, c.excluded, c.collab]);
  const sorted = [...copies].sort((a, b) => (text(a) < text(b) ? -1 : text(a) > text(b) ? 1 : 0));
  const withNumber = sorted.find((c) => groupOf(c) != null);
  return {
    ...sorted[0],
    publishedAt: sorted.find((c) => c.publishedAt)?.publishedAt ?? null,
    metric: withNumber?.metric ?? null,
    metricKind: withNumber?.metricKind ?? null,
    format: sorted.find((c) => c.format)?.format ?? null,
    hasFile: copies.some((c) => c.hasFile),
    favorite: copies.some((c) => c.favorite),
    excluded: copies.some((c) => c.excluded),
    collab: copies.some((c) => c.collab),
  };
}

/** A video's class against its own group's usual; unknown without a usual or a number. Pure. */
export function performanceOf(metric: number | null, baseline: { median: number } | null | undefined, cfg: Pick<SamplingConfig, "outperformAt" | "underperformAt"> = DEFAULT_SAMPLING): PerformanceClass {
  if (!usable(metric) || !baseline || !(baseline.median > 0)) return "unknown";
  const ratio = metric / baseline.median;
  return ratio >= cfg.outperformAt ? "outperformer" : ratio <= cfg.underperformAt ? "underperformer" : "typical";
}

/** The sample. Pure. */
export function sampleVideos(all: SampleCandidate[], config: Partial<SamplingConfig> = {}): Sample {
  const d = DEFAULT_SAMPLING;
  // A setting that is not a number falls back to the default; it never switches a limit off.
  const cfg: SamplingConfig = {
    target: num(config.target as number, d.target), floor: num(config.floor as number, d.floor), ceiling: num(config.ceiling as number, d.ceiling),
    highShareMax: Math.min(1, Math.max(0, num(config.highShareMax as number, d.highShareMax))),
    outperformAt: num(config.outperformAt as number, d.outperformAt), underperformAt: num(config.underperformAt as number, d.underperformAt),
  };
  const ceiling = Math.max(1, Math.floor(cfg.ceiling));
  const target = Math.max(1, Math.min(ceiling, Math.floor(cfg.target)));
  const skipped: Sample["skipped"] = [];
  const notes: string[] = [];

  const byRefMap = new Map<string, SampleCandidate[]>();
  for (const c of all) byRefMap.set(c.ref, [...(byRefMap.get(c.ref) ?? []), c]);
  // In the order they arrived. Nothing below depends on that order: every ranking is a total order (ties end on the ref).
  const unique = [...byRefMap.values()].map(mergeSame);

  let pool = unique.filter((c) => {
    if (c.excluded) { skipped.push({ ref: c.ref, reason: SKIP.excluded }); return false; }
    if (c.collab) { skipped.push({ ref: c.ref, reason: SKIP.collab }); return false; }
    return true;
  });

  // What SOCIA can watch comes first. Only when it can watch nothing is the sample the published details alone.
  const watchable = pool.filter((c) => c.hasFile);
  let access: Sample["access"] = "none";
  if (watchable.length) {
    access = "audiovisual";
    for (const c of pool) if (!c.hasFile) skipped.push({ ref: c.ref, reason: c.favorite ? SKIP.favoriteNoFile : SKIP.noFile });
    pool = watchable;
  } else if (pool.length) {
    access = "metadata_only";
    notes.push("SOCIA could not read any of these videos' files, so this sample holds only what the platforms publish about each post. Editing pace, typography, captions, transitions, camera movement and music cannot be determined from that.");
  }

  // Each group's usual, from every usable video with a number, not only the ones chosen.
  const groups = new Map<string, number[]>();
  for (const c of pool) { const g = groupOf(c); if (g) groups.set(g, [...(groups.get(g) ?? []), c.metric!]); }
  const baselines: Sample["baselines"] = {};
  let tooFew = 0, zero = 0;
  for (const [g, xs] of [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (xs.length < MIN_SAMPLE) { tooFew++; continue; }
    const med = median(xs)!;
    if (med > 0) baselines[g] = { median: med, sample: xs.length }; else zero++;
  }
  const base = (c: SampleCandidate): Baseline | null => { const g = groupOf(c); return g ? baselines[g] ?? null : null; };
  const klass = (c: SampleCandidate): PerformanceClass => performanceOf(c.metric, base(c), cfg);
  // Why some or all videos are not called better or worse than usual, said exactly.
  const noNumber = pool.some((c) => groupOf(c) == null);
  const why = [
    ...(tooFew ? [`fewer than ${MIN_SAMPLE} of them share a platform and a kind of number`] : []),
    ...(zero ? ["the usual on their platform is zero"] : []),
    ...(noNumber ? ["they came with no number to compare"] : []),
  ].join(", or ");
  if (pool.length && !Object.keys(baselines).length) {
    notes.push(`None of these videos is called better or worse than usual: ${why}.`);
  } else if (why) {
    notes.push(`Some of these videos are not called better or worse than usual: ${why}.`);
  }

  const n = Math.min(target, pool.length);
  // The most of the sample that may be videos that did better than usual, whatever they are in the sample for.
  const highCap = Math.floor(n * cfg.highShareMax);
  const isHigh = (c: SampleCandidate) => klass(c) === "outperformer";
  let highIn = 0;
  const picked = new Map<string, Set<SampleReason>>();
  /**
   * Takes a video for a reason. One already in gains the reason. A new one is
   * refused when the sample is full, or when it did better than usual and the
   * sample already holds its share of those; `always` is for the customer's
   * own favourites and for the last resort below, which that share never refuses.
   */
  const add = (c: SampleCandidate, reason: SampleReason, always = false): boolean => {
    const has = picked.get(c.ref);
    if (has) { has.add(reason); return false; }
    if (picked.size >= n) return false;
    if (!always && isHigh(c) && highIn >= highCap) return false;
    picked.set(c.ref, new Set([reason]));
    if (isHigh(c)) highIn++;
    return true;
  };
  /** The first `count` of a ranked list are in the sample for this reason, as far as `add` lets them in. */
  const take = (ranked: SampleCandidate[], reason: SampleReason, count: number, always = false) => {
    for (const c of ranked.slice(0, Math.max(0, Math.floor(count)))) add(c, reason, always);
  };
  /** Room left over: further down a ranked list, new videos only, until the sample is full. A video already in keeps the reasons it was taken for and gains none. */
  const fill = (ranked: SampleCandidate[], reason: SampleReason, always = false) => {
    for (const c of ranked) {
      if (picked.size >= n) break;
      if (!picked.has(c.ref)) add(c, reason, always);
    }
  };

  // 1. The customer's favourites, newest first, as many as the sample holds, whatever they did.
  const favourites = pool.filter((c) => c.favorite).sort(newestFirst);
  take(favourites, "customer_favorite", n, true);
  const favouritesLeft = new Set(favourites.filter((c) => !picked.has(c.ref)).map((c) => c.ref));

  // 2. One of each kind the brand is known to make, most common kind first: its newest example that may come in.
  const kinds = new Map<string, SampleCandidate[]>();
  for (const c of pool) if (c.format) kinds.set(c.format, [...(kinds.get(c.format) ?? []), c]);
  if (kinds.size > 1) {
    const missed: string[] = [];
    for (const [name, list] of [...kinds.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))) {
      const newest = [...list].sort(newestFirst);
      const inAlready = newest.find((c) => picked.has(c.ref));
      if (inAlready) add(inAlready, "format_variety");
      else if (!newest.some((c) => add(c, "format_variety"))) missed.push(name);
    }
    if (missed.length) notes.push(`Not every kind of video is in this sample: ${missed.length} kind${missed.length === 1 ? " is" : "s are"} left out (${missed.slice(0, 5).join(", ")}${missed.length > 5 ? ", and more" : ""}). The sample was full, or the kind's only videos did better than usual and the sample already held its share of those.`);
  }

  // 3. Thirds: the most recent, the closest to usual, and the furthest above usual.
  const third = Math.max(1, Math.ceil(n / 3));
  const recent = [...pool].sort(newestFirst);
  take(recent, "recent", third);
  const distance = (c: SampleCandidate) => { const b = base(c); return b && usable(c.metric) && c.metric > 0 ? Math.abs(Math.log(c.metric / b.median)) : Number.POSITIVE_INFINITY; };
  const typical = pool.filter((c) => klass(c) === "typical").sort((a, b) => distance(a) - distance(b) || newestFirst(a, b));
  take(typical, "typical", third);
  // Ranked by how far above its own group's usual, so a platform with larger numbers does not crowd out another.
  const lift = (c: SampleCandidate) => (c.metric ?? 0) / (base(c)?.median ?? 1);
  const high = pool.filter(isHigh).sort((a, b) => lift(b) - lift(a) || newestFirst(a, b));
  take(high, "high_performing", highCap);
  // Room left: more of the usual, then more of the recent, still never past the share of videos that did well.
  fill(typical, "typical");
  fill(recent, "recent");
  // Last resort: nothing else is left to study. A small account is studied whole rather than left short, and the sample says so.
  if (picked.size < n) {
    fill(recent, "recent", true);
    if (highIn > highCap) notes.push(`${highIn} of the ${picked.size} videos in this sample did better than usual, more than the usual limit of ${highCap}, because there was no other video left to study${favourites.some(isHigh) ? " or the customer marked them as favourites" : ""}.`);
  } else if (highIn > highCap) {
    notes.push(`${highIn} of the ${picked.size} videos in this sample did better than usual, more than the usual limit of ${highCap}, because the customer marked them as favourites.`);
  }

  const chosen: Chosen[] = pool.filter((c) => picked.has(c.ref)).sort(newestFirst).map((c) => ({
    ref: c.ref, reasons: order([...picked.get(c.ref)!]), performance: klass(c), hasFile: c.hasFile,
  }));
  for (const c of pool) if (!picked.has(c.ref)) skipped.push({ ref: c.ref, reason: favouritesLeft.has(c.ref) ? SKIP.favoriteOverLimit(n) : SKIP.notNeeded });
  if (favouritesLeft.size) notes.push(`${favouritesLeft.size} favourite${favouritesLeft.size === 1 ? " was" : "s were"} left out because one study holds ${n} videos. The newest favourites were taken.`);

  if (!pool.length) notes.push(unique.length ? "No video is left to study after the ones that were excluded, are not this brand's own, or cannot be read." : "There are no videos to study yet.");
  else if (chosen.length < cfg.floor) notes.push(`Only ${chosen.length} video${chosen.length === 1 ? "" : "s"} could be studied. A profile from fewer than ${cfg.floor} is a first read, not an established style.`);

  return { strategy: SAMPLING_STRATEGY, considered: unique.length, access, chosen, skipped: skipped.sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)), baselines, notes };
}

const REASON_ORDER: readonly SampleReason[] = ["customer_favorite", "customer_added", "format_variety", "style_variety", "recent", "typical", "high_performing"];
const order = (rs: SampleReason[]): SampleReason[] => REASON_ORDER.filter((r) => rs.includes(r));

/** The sample as the profile row keeps it (lib/editingDna/types.ts samplingRecord), within that record's limits. Pure. */
export function samplingRecordOf(s: Sample): SamplingRecord {
  return {
    strategy: s.strategy,
    considered: s.considered,
    chosen: s.chosen.slice(0, 60).map((c) => ({ ref: c.ref, reasons: c.reasons })),
    skipped: s.skipped.slice(0, 200),
    // The lists are bounded; the counts are not, so a long tail is never silently lost.
    chosenTotal: s.chosen.length,
    skippedTotal: s.skipped.length,
  };
}
