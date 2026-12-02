// Which of a brand's videos SOCIA studies (brief section 5). Not every video,
// and not only the most viewed: "Do not assume that the most-viewed videos
// necessarily represent the customer's preferred editing style. Performance and
// preference are separate concepts." The sample mixes recent videos, videos
// that did about as well as the brand's usual, videos that did better, and at
// least one of every kind of video the brand makes, with the customer's own
// favourites always in. Every choice carries its reasons and every video left
// out says why. Pure and deterministic: the same videos in, the same sample
// out, whatever their order.
//
// Nothing here fetches or measures a video, and nothing here decides what the
// brand prefers. It only chooses what to look at.

import { MIN_SAMPLE } from "@/lib/postResults";
import type { PerformanceClass } from "@/lib/editingKnowledge/types";
import type { Platform } from "@/lib/editingKnowledge/style";
import type { SampleReason, SamplingRecord, VideoOrigin } from "./types";

export type SampleCandidate = {
  /** The platform's own id of the post, or "upload:<fingerprint>". */
  ref: string;
  origin: Extract<VideoOrigin, "connected" | "own_upload">;
  platform: Platform | null;
  publishedAt: string | null;
  /** SOCIA may read the video file itself through authorised access. */
  hasFile: boolean;
  /** One comparable number for the post: its views, or its interactions when views are not published; null when neither is. */
  metric: number | null;
  /** The kind of video, in the brand's own confirmed terms; null when not known. Never guessed here. */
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
  /** The most of the sample that may be there only for doing well. */
  highShareMax: number;
  /** A video did better than usual at this many times the brand's own median. */
  outperformAt: number;
  /** And worse than usual at this share of it. */
  underperformAt: number;
};

/** The brief's "approximately 10-20 representative videos". */
export const DEFAULT_SAMPLING: SamplingConfig = { target: 15, floor: 10, ceiling: 20, highShareMax: 1 / 3, outperformAt: 1.5, underperformAt: 0.5 };

export const SAMPLING_STRATEGY = "mixed-v1";

export type Chosen = { ref: string; reasons: SampleReason[]; performance: PerformanceClass; hasFile: boolean };
export type Sample = {
  strategy: string;
  /** Every video offered, before anything was left out. */
  considered: number;
  /** audiovisual: the sample is videos SOCIA can watch. metadata_only: no video file could be read, and the profile must say so. */
  access: "audiovisual" | "metadata_only" | "none";
  chosen: Chosen[];
  skipped: { ref: string; reason: string }[];
  /** The brand's own median of the comparable number, when at least MIN_SAMPLE videos have one. */
  baseline: { median: number; sample: number } | null;
  /** What a person should know about this sample, in words. */
  notes: string[];
};

export const SKIP = {
  excluded: "The customer took this video out of their profile.",
  collab: "Posted by another account the brand collaborated with, so it is not this brand's editing.",
  noFile: "SOCIA may not read this video's file, only its published details. Upload it to have it studied.",
  notNeeded: "Not needed for a representative sample.",
} as const;

const time = (c: SampleCandidate): number => (c.publishedAt ? Date.parse(c.publishedAt) || 0 : 0);
const byRef = (a: SampleCandidate, b: SampleCandidate) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0);
const newestFirst = (a: SampleCandidate, b: SampleCandidate) => time(b) - time(a) || byRef(a, b);

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** A video's class against the brand's own usual; unknown without a baseline or a number. Pure. */
export function performanceOf(metric: number | null, baseline: { median: number } | null, cfg: Pick<SamplingConfig, "outperformAt" | "underperformAt"> = DEFAULT_SAMPLING): PerformanceClass {
  if (metric == null || !baseline || baseline.median <= 0) return "unknown";
  const ratio = metric / baseline.median;
  return ratio >= cfg.outperformAt ? "outperformer" : ratio <= cfg.underperformAt ? "underperformer" : "typical";
}

/** The sample. Pure. */
export function sampleVideos(all: SampleCandidate[], config: Partial<SamplingConfig> = {}): Sample {
  const cfg = { ...DEFAULT_SAMPLING, ...config };
  const ceiling = Math.max(1, Math.floor(cfg.ceiling));
  const target = Math.max(1, Math.min(ceiling, Math.floor(cfg.target)));
  const skipped: Sample["skipped"] = [];
  const notes: string[] = [];

  // One row per video: the same ref offered twice is one video.
  const seen = new Set<string>();
  const unique = [...all].sort(byRef).filter((c) => (seen.has(c.ref) ? false : (seen.add(c.ref), true)));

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
    for (const c of pool) if (!c.hasFile) skipped.push({ ref: c.ref, reason: SKIP.noFile });
    pool = watchable;
  } else if (pool.length) {
    access = "metadata_only";
    notes.push("SOCIA could not read any of these videos' files, so this sample holds only what the platforms publish about each post. Editing pace, typography, captions, transitions, camera movement and music cannot be determined from that.");
  }

  // The brand's usual, from every usable video with a number, not only the ones chosen.
  const numbers = pool.map((c) => c.metric).filter((m): m is number => m != null && Number.isFinite(m) && m >= 0);
  const med = numbers.length >= MIN_SAMPLE ? median(numbers) : null;
  const baseline = med != null && med > 0 ? { median: med, sample: numbers.length } : null;
  if (!baseline && pool.length) notes.push(`Fewer than ${MIN_SAMPLE} of these videos have a number to compare, so none is called better or worse than usual.`);

  const n = Math.min(target, pool.length);
  const picked = new Map<string, Set<SampleReason>>();
  const add = (c: SampleCandidate, reason: SampleReason): boolean => {
    const has = picked.get(c.ref);
    if (has) { has.add(reason); return false; }
    if (picked.size >= n) return false;
    picked.set(c.ref, new Set([reason]));
    return true;
  };
  /** Takes up to `quota` NEW videos from a ranked list; a video already in gains the reason while the quota is open. */
  const take = (ranked: SampleCandidate[], reason: SampleReason, quota: number) => {
    let fresh = 0;
    for (const c of ranked) {
      if (fresh >= quota || (picked.size >= n && !picked.has(c.ref))) break;
      if (add(c, reason)) fresh++;
    }
  };

  // 1. The customer's own favourites, always.
  take(pool.filter((c) => c.favorite).sort(newestFirst), "customer_favorite", n);

  // 2. One of every kind of video the brand makes, most common kind first, its newest example.
  const kinds = new Map<string, SampleCandidate[]>();
  for (const c of pool) if (c.format) kinds.set(c.format, [...(kinds.get(c.format) ?? []), c]);
  if (kinds.size > 1) {
    const ordered = [...kinds.entries()].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
    const slots = Math.max(1, Math.ceil(n / 3));
    for (const [, list] of ordered.slice(0, slots)) {
      const newest = [...list].sort(newestFirst);
      const inAlready = newest.find((c) => picked.has(c.ref));
      if (inAlready) add(inAlready, "format_variety"); else if (newest[0]) add(newest[0], "format_variety");
    }
  }

  // 3. Thirds: recent, about as usual, and better than usual. Doing well never fills more than its share.
  const third = Math.max(1, Math.ceil(n / 3));
  const recent = [...pool].sort(newestFirst);
  take(recent, "recent", third);
  if (baseline) {
    const distance = (c: SampleCandidate) => (c.metric == null || c.metric <= 0 ? Number.POSITIVE_INFINITY : Math.abs(Math.log(c.metric / baseline.median)));
    const typical = pool.filter((c) => performanceOf(c.metric, baseline, cfg) === "typical").sort((a, b) => distance(a) - distance(b) || newestFirst(a, b));
    take(typical, "typical", third);
    const high = pool.filter((c) => performanceOf(c.metric, baseline, cfg) === "outperformer").sort((a, b) => (b.metric ?? 0) - (a.metric ?? 0) || newestFirst(a, b));
    take(high, "high_performing", Math.max(0, Math.min(Math.floor(n * cfg.highShareMax), n - picked.size)));
    // 4. Room left: more of the usual, then more of the recent. Never more of the best.
    take(typical, "typical", n);
  }
  take(recent, "recent", n);

  const chosen: Chosen[] = pool.filter((c) => picked.has(c.ref)).sort(newestFirst).map((c) => ({
    ref: c.ref, reasons: order([...picked.get(c.ref)!]), performance: performanceOf(c.metric, baseline, cfg), hasFile: c.hasFile,
  }));
  for (const c of pool) if (!picked.has(c.ref)) skipped.push({ ref: c.ref, reason: SKIP.notNeeded });

  if (!pool.length) notes.push(unique.length ? "No video is left to study after the ones that were excluded or are not this brand's own." : "There are no videos to study yet.");
  else if (chosen.length < cfg.floor) notes.push(`Only ${chosen.length} video${chosen.length === 1 ? "" : "s"} could be studied. A profile from fewer than ${cfg.floor} is a first read, not an established style.`);

  return { strategy: SAMPLING_STRATEGY, considered: unique.length, access, chosen, skipped: skipped.sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)), baseline, notes };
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
    // The list is bounded; the count is not, so a long tail is never silently lost.
    skippedTotal: s.skipped.length,
  };
}
