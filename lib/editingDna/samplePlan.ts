// From what a brand's connected accounts offer to the rows SOCIA will study
// (brief sections 4 to 6, the steps "Retrieving available videos" and
// "Selecting representative content"). Pure: the caller loads the data it
// already holds through its authorised connections and passes it in; nothing
// is fetched, measured or classified here.
//
// What goes in a planned row is only what is known before a file is opened:
// the post's own id, link and date, the numbers the platform reported, its
// class against its own platform's usual, why the sample took it, and its kind
// when SOCIA's read of the brand's Reels gives it one. `availability.footage` is false on
// every planned row: SOCIA has not had the picture yet. The analysis sets it
// when the file has really been read. Until then the database refuses a visual
// characteristic, a visual observation or a file measurement on the row; the
// kind is not one of those and is not covered by that rule
// (supabase/editing-dna.sql, section 3).

import type { IgMediaItem } from "@/lib/instagramSync";
import type { VisualFormat } from "@/lib/intel/reelReadCore";
import { PLATFORMS, type Platform } from "@/lib/editingKnowledge/style";
import { candidatesFromInstagram, candidatesFromPublished, type PublishedPost } from "./candidates";
import { formatNames, formatsByVideo } from "./formats";
import { sampleVideos, samplingRecordOf, type Sample, type SampleCandidate, type SamplingConfig } from "./sampling";
import { LISTING_NOTES, isReference, type DnaVideo, type DnaVideoInput, type SamplingRecord } from "./types";

export type SampleSources = {
  /**
   * The account's Instagram media as the last sync holds it, and when that
   * sync read it from Instagram (lib/instagramSync.ts `last_synced_at`); null
   * when Instagram is not connected.
   */
  instagram: { media: IgMediaItem[]; collectedAt: string | null } | null;
  /** Posts of platforms that give no file, as their readers hold them, and when each reader read them. */
  published?: { platform: Exclude<Platform, "instagram">; collectedAt: string | null; posts: (PublishedPost & { permalink?: string | null })[] }[];
  /** SOCIA's read of the account's Reels into kinds, and the kinds the person kept (lib/editingDna/formats.ts). */
  readFormats?: Pick<VisualFormat, "name" | "ids">[] | null;
  keptFormats?: { name: string }[] | null;
  /**
   * The brand's rows so far: every one of them, as stored
   * (lib/editingDna/store.ts listVideos, which reads them all or fails). The
   * customer's marks are read from here, so a partial list would lose some.
   */
  existing: Pick<DnaVideo, "origin" | "platform" | "sourceRef" | "fingerprint" | "sampleReasons" | "excludedAt" | "format" | "formatBasis">[];
};

export type SamplePlan = {
  sample: Sample;
  /** One row to list for each chosen video, in the sample's order (lib/editingDna/store.ts listVideoForStudy). */
  videos: DnaVideoInput[];
  /** What the profile row keeps of the sample. */
  record: SamplingRecord;
  /** How many videos each platform offered, before anything was left out: the "Retrieving available videos" step's real count. */
  retrieved: Partial<Record<Platform, number>>;
  /** Posts left out because another platform's post has the same id: which id, which platform's post was kept, which was left out. Also said in the sample's notes. */
  sharedIds: { ref: string; kept: Platform | null; leftOut: Platform }[];
};

export const CLASS_NUMBER_NOT_KEPT = LISTING_NOTES.classNumberNotKept;
export const NO_NUMBERS_DATE = LISTING_NOTES.noNumbersDate;

/**
 * The sample for a brand, and the rows to list. Pure: the same sources give
 * the same plan, and nothing here reads a clock.
 *
 * The customer's marks, from the brand's stored rows:
 *   - A favourite is a connected video whose row carries the customer's mark.
 *   - Excluded is decided as the evidence is counted (./evidence.ts): a file
 *     the customer excluded under any of the brand's own posts is out under
 *     every one of them, so a connected post that holds an excluded upload's
 *     file is left out too. A reference the customer picked is a different
 *     class and excludes nothing here.
 *   - A kind the customer set on a video by hand comes before SOCIA's read
 *     when the sample looks for one of each kind.
 *
 * The rows to list never carry a kind as the customer's. A listed row says
 * only what SOCIA's read gives the video now ("observed") or nothing; the
 * store keeps a kind the customer set, whatever is listed (listVideoForStudy).
 */
export function planSample(src: SampleSources, config: Partial<SamplingConfig> = {}): SamplePlan {
  const own = src.existing.filter((v) => !isReference(v.origin));
  const connected = own.filter((v) => v.origin === "connected");
  const excludedFiles = new Set(own.filter((v) => v.excludedAt && v.fingerprint).map((v) => v.fingerprint!));
  const observed = formatsByVideo(src.readFormats, src.keptFormats);
  const names = formatNames(observed);
  for (const v of connected) if (v.format && v.formatBasis === "customer") names.set(v.sourceRef, v.format);
  const marks = {
    favorites: new Set(connected.filter((v) => v.sampleReasons.includes("customer_favorite")).map((v) => v.sourceRef)),
    excluded: new Set(connected.filter((v) => v.excludedAt || (v.fingerprint && excludedFiles.has(v.fingerprint))).map((v) => v.sourceRef)),
    formats: names,
  };

  const ig = src.instagram?.media ?? [];
  // Platforms in one fixed order (Instagram, then the list's own order), so nothing below depends on the order
  // the caller happened to pass them in.
  const published = [...(src.published ?? [])].sort((x, y) => PLATFORMS.indexOf(x.platform) - PLATFORMS.indexOf(y.platform));
  const offered: SampleCandidate[] = [
    ...candidatesFromInstagram(ig, marks),
    ...published.flatMap((p) => candidatesFromPublished(p.platform, p.posts, marks)),
  ];
  const retrieved: SamplePlan["retrieved"] = {};
  for (const c of offered) if (c.platform) retrieved[c.platform] = (retrieved[c.platform] ?? 0) + 1;
  // A brand's rows are told apart by the post's id, so an id two platforms both use can be one row only. The
  // platform that keeps it is the one the brand's stored row for that id already has, else the first in that order;
  // the other platform's post is left out, by name. So a row is not put together from two different posts, in one
  // plan or from one plan to the next (the store refuses the same: listVideoForStudy). The ids in use today do not overlap.
  const from = new Map<string, SampleCandidate["platform"]>();
  for (const v of connected) if (!from.has(v.sourceRef)) from.set(v.sourceRef, v.platform);
  const sharedIds: SamplePlan["sharedIds"] = [];
  for (const c of offered) {
    if (!from.has(c.ref)) from.set(c.ref, c.platform);
    else if (from.get(c.ref) !== c.platform && c.platform && !sharedIds.some((x) => x.ref === c.ref && x.leftOut === c.platform)) sharedIds.push({ ref: c.ref, kept: from.get(c.ref)!, leftOut: c.platform });
  }
  const candidates = offered.filter((c) => from.get(c.ref) === c.platform);

  const sample = sampleVideos(candidates, config);
  if (sharedIds.length) sample.notes.push(`${sharedIds.length} post${sharedIds.length === 1 ? " was" : "s were"} left out because a post on another platform has the same id, and a brand's videos are told apart by that id (${sharedIds.slice(0, 5).map((x) => `${x.ref} on ${x.leftOut}`).join(", ")}${sharedIds.length > 5 ? ", and more" : ""}).`);
  const igById = new Map(ig.filter((m) => m.id).map((m) => [m.id!, m]));
  const igAt = validDate(src.instagram?.collectedAt);
  const pubById = new Map<string, { post: PublishedPost & { permalink?: string | null }; at: string | null }>();
  for (const p of published) for (const x of p.posts) if (!pubById.has(`${p.platform}:${x.id}`)) pubById.set(`${p.platform}:${x.id}`, { post: x, at: validDate(p.collectedAt) });
  const candidateByRef = new Map(candidates.map((c) => [c.ref, c]));

  const videos: DnaVideoInput[] = sample.chosen.map((c) => {
    const cand = candidateByRef.get(c.ref)!;
    const m = cand.platform === "instagram" ? igById.get(c.ref) : undefined;
    const pub = cand.platform === "instagram" ? undefined : pubById.get(`${cand.platform}:${c.ref}`);
    const kind = observed.get(c.ref);
    // Only numbers the platform returned; one it did not return is left out, never written as zero.
    const reported = m
      ? { ...(count(m.insights?.views) ? { views: m.insights!.views! } : {}), ...(count(m.like_count) ? { likes: m.like_count! } : {}), ...(count(m.comments_count) ? { comments: m.comments_count! } : {}) }
      : count(pub?.post.views) ? { views: pub!.post.views! } : {};
    // Dated by when they were read from the platform, never by when this plan was made. With no such date they are not kept.
    const at = m ? igAt : pub?.at ?? null;
    const has = Object.keys(reported).length > 0;
    return {
      origin: "connected" as const,
      platform: cand.platform,
      sourceRef: c.ref,
      permalink: validUrl(m?.permalink ?? pub?.post.permalink),
      publishedAt: cand.publishedAt,
      availability: { metadata: true, thumbnail: Boolean(m?.thumbnail_url), footage: false, audio: false, transcript: false },
      sampleReasons: c.reasons,
      metrics: has && at ? reported : {},
      metricsAt: has && at ? at : null,
      performance: c.performance,
      format: kind?.format ?? null,
      formatBasis: kind ? ("observed" as const) : ("unknown" as const),
      analysisStatus: "pending" as const,
      // The class came from a number; when that number is not on the row, the row says so.
      limitations: has && !at ? [NO_NUMBERS_DATE] : !has && c.performance !== "unknown" ? [CLASS_NUMBER_NOT_KEPT] : [],
    };
  });
  // The record names each chosen video by its id and its platform: the id alone does not say which post it is.
  const record = samplingRecordOf(sample);
  const named = { ...record, chosen: record.chosen?.map((c) => ({ ...c, platform: candidateByRef.get(c.ref)?.platform ?? null })) };
  return { sample, videos, record: named, retrieved, sharedIds };
}

/** A whole number not below zero, which is what the store keeps as a platform's number. */
const count = (v: number | null | undefined): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function validDate(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function validUrl(v: string | null | undefined): string | null {
  if (!v) return null;
  try { const u = new URL(v); return u.protocol === "https:" && v.length <= 1000 ? v : null; } catch { return null; }
}
