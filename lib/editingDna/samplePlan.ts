// From what a brand's connected accounts offer to the rows SOCIA will study
// (brief sections 4 to 6, the steps "Retrieving available videos" and
// "Selecting representative content"). Pure: the caller loads the data it
// already holds through its authorised connections and passes it in; nothing
// is fetched, measured or classified here.
//
// What goes in a planned row is only what is known before a file is opened:
// the post's own id, link and date, the numbers the platform reported, its
// class against the brand's usual, why the sample took it, and its kind when
// the brand read or the customer named one. `availability.footage` is false on
// every planned row: SOCIA has not had the picture yet. The analysis sets it
// when the file has really been read, and until then the database refuses any
// visual fact for the row.

import type { IgMediaItem } from "@/lib/instagramSync";
import type { VisualFormat } from "@/lib/intel/reelReadCore";
import type { Platform } from "@/lib/editingKnowledge/style";
import { candidatesFromInstagram, candidatesFromPublished, type PublishedPost } from "./candidates";
import { formatNames, formatsByVideo, type KnownFormat } from "./formats";
import { sampleVideos, samplingRecordOf, type Sample, type SampleCandidate, type SamplingConfig } from "./sampling";
import type { DnaVideo, DnaVideoInput, SamplingRecord } from "./types";

export type SampleSources = {
  /** The account's Instagram media as the last sync holds it; null when Instagram is not connected. */
  instagram: IgMediaItem[] | null;
  /** Posts of platforms that give no file, as their readers hold them. */
  published?: { platform: Exclude<Platform, "instagram">; posts: (PublishedPost & { permalink?: string | null })[] }[];
  /** SOCIA's read of the account's Reels into kinds, and the kinds the person kept (lib/editingDna/formats.ts). */
  readFormats?: Pick<VisualFormat, "name" | "ids">[] | null;
  keptFormats?: { name: string }[] | null;
  /** The brand's rows so far, every post as stored (lib/editingDna/store.ts listVideos). */
  existing: Pick<DnaVideo, "origin" | "platform" | "sourceRef" | "sampleReasons" | "excludedAt" | "format" | "formatBasis">[];
};

export type SamplePlan = {
  sample: Sample;
  /** One row to list for each chosen video, in the sample's order. */
  videos: DnaVideoInput[];
  /** What the profile row keeps of the sample. */
  record: SamplingRecord;
  /** How many videos each platform offered, before anything was left out: the "Retrieving available videos" step's real count. */
  retrieved: Partial<Record<Platform, number>>;
};

/** The sample for a brand, and the rows to list. `now` dates the numbers. Pure. */
export function planSample(src: SampleSources, now: Date, config: Partial<SamplingConfig> = {}): SamplePlan {
  const connected = src.existing.filter((v) => v.origin === "connected");
  const kinds = formatsByVideo(src.readFormats, src.keptFormats);
  // A kind the customer set on a video by hand comes before anything read.
  const byHand = new Map<string, KnownFormat>(connected.filter((v) => v.format && v.formatBasis === "customer").map((v) => [v.sourceRef, { format: v.format!, basis: "customer" as const }]));
  const kindOf = (ref: string): KnownFormat | null => byHand.get(ref) ?? kinds.get(ref) ?? null;
  const names = formatNames(kinds);
  for (const [ref, k] of byHand) names.set(ref, k.format);
  const marks = {
    favorites: new Set(connected.filter((v) => v.sampleReasons.includes("customer_favorite")).map((v) => v.sourceRef)),
    excluded: new Set(connected.filter((v) => v.excludedAt).map((v) => v.sourceRef)),
    formats: names,
  };

  const ig = src.instagram ?? [];
  const candidates: SampleCandidate[] = [
    ...candidatesFromInstagram(ig, marks),
    ...(src.published ?? []).flatMap((p) => candidatesFromPublished(p.platform, p.posts, marks)),
  ];
  const retrieved: SamplePlan["retrieved"] = {};
  for (const c of candidates) if (c.platform) retrieved[c.platform] = (retrieved[c.platform] ?? 0) + 1;

  const sample = sampleVideos(candidates, config);
  const igById = new Map(ig.filter((m) => m.id).map((m) => [m.id!, m]));
  const pubById = new Map((src.published ?? []).flatMap((p) => p.posts.map((x) => [x.id, { platform: p.platform, post: x }] as const)));
  const at = now.toISOString();

  const videos: DnaVideoInput[] = sample.chosen.map((c) => {
    const m = igById.get(c.ref);
    const pub = pubById.get(c.ref);
    const cand = candidates.find((x) => x.ref === c.ref)!;
    const kind = kindOf(c.ref);
    // Only numbers the platform returned; one it did not return is left out, never written as zero.
    const metrics = m
      ? { ...(m.insights?.views != null ? { views: m.insights.views } : {}), ...(m.like_count != null ? { likes: m.like_count } : {}), ...(m.comments_count != null ? { comments: m.comments_count } : {}) }
      : pub?.post.views != null ? { views: pub.post.views } : {};
    return {
      origin: "connected" as const,
      platform: cand.platform,
      sourceRef: c.ref,
      permalink: validUrl(m?.permalink ?? pub?.post.permalink),
      publishedAt: cand.publishedAt,
      availability: { metadata: true, thumbnail: Boolean(m?.thumbnail_url), footage: false, audio: false, transcript: false },
      sampleReasons: c.reasons,
      metrics,
      metricsAt: Object.keys(metrics).length ? at : null,
      performance: c.performance,
      format: kind?.format ?? null,
      formatBasis: kind?.basis ?? "unknown",
      analysisStatus: "pending" as const,
    };
  });
  return { sample, videos, record: samplingRecordOf(sample), retrieved };
}

function validUrl(v: string | null | undefined): string | null {
  if (!v) return null;
  try { const u = new URL(v); return u.protocol === "https:" && v.length <= 1000 ? v : null; } catch { return null; }
}
