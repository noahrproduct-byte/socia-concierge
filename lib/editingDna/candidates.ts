// What a brand's connected accounts offer the sample (lib/editingDna/sampling.ts),
// built from data SOCIA already holds through its authorised connections. Pure:
// the caller loads the snapshots (lib/instagramSync.ts getIgSnapshot and the
// other platforms' readers) and passes them in. Nothing is fetched here.
//
// Access, by platform, as the code that fetches really gets it:
//   Instagram  the account's own Reels come with their video file
//              (lib/instagramSync.ts media_url), readable only from Instagram's
//              and Facebook's media hosts, cdninstagram.com and fbcdn.net
//              (lib/nicheScan/frames.ts readableVideo)
//   Facebook, YouTube, TikTok
//              only what the platform publishes about a post; never a file.
//              A video from these is offered as "published details only" and is
//              studied only when the customer uploads it.

import type { IgMediaItem } from "@/lib/instagramSync";
import { readableVideo } from "@/lib/nicheScan/frames";
import type { Platform } from "@/lib/editingKnowledge/style";
import type { MetricKind, SampleCandidate } from "./sampling";

export type CandidateMarks = {
  /** Refs the customer marked as favourites. */
  favorites?: ReadonlySet<string>;
  /** Refs the customer took out of their profile. */
  excluded?: ReadonlySet<string>;
  /** The kind of each video, as far as one is known (SOCIA's read of the Reels, or the customer's own mark on the video); absent = not known. */
  formats?: ReadonlyMap<string, string>;
};

const isVideo = (m: IgMediaItem) => m.media_product_type === "REELS" || m.media_type === "VIDEO";

/**
 * One comparable number for a post, and which number it is. Views when the
 * platform reported them. Else interactions, but only when it reported BOTH
 * likes and comments: adding one that came back to one that did not would
 * count the missing one as zero. Else no number at all.
 */
const ok = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export function comparable(views: number | null | undefined, likes: number | null | undefined, comments: number | null | undefined): { metric: number | null; metricKind: MetricKind | null } {
  if (ok(views)) return { metric: views, metricKind: "views" };
  if (ok(likes) && ok(comments)) return { metric: likes + comments, metricKind: "interactions" };
  return { metric: null, metricKind: null };
}

/** The account's own Instagram videos. */
export function candidatesFromInstagram(media: IgMediaItem[], marks: CandidateMarks = {}): SampleCandidate[] {
  return media.filter((m): m is IgMediaItem & { id: string } => Boolean(m.id) && isVideo(m)).map((m) => {
    return {
      ref: m.id, origin: "connected" as const, platform: "instagram" as const, publishedAt: validDate(m.timestamp),
      hasFile: Boolean(readableVideo(m.media_url)),
      ...comparable(m.insights?.views, m.like_count, m.comments_count),
      format: marks.formats?.get(m.id) ?? null,
      favorite: marks.favorites?.has(m.id) ?? false,
      excluded: marks.excluded?.has(m.id) ?? false,
      collab: Boolean(m.collab_owner),
    };
  });
}

/**
 * A post on a platform that gives SOCIA no video file: its published details
 * only. `interactions` is the platform's own total when it reports one; it is
 * never a sum this code made from parts.
 */
export type PublishedPost = { id: string; publishedAt?: string | null; views?: number | null; interactions?: number | null };

/** Facebook, YouTube or TikTok videos: never a file through the platform. */
export function candidatesFromPublished(platform: Exclude<Platform, "instagram">, posts: PublishedPost[], marks: CandidateMarks = {}): SampleCandidate[] {
  return posts.filter((p) => p.id).map((p) => ({
    ref: p.id, origin: "connected" as const, platform, publishedAt: validDate(p.publishedAt), hasFile: false,
    ...(ok(p.views) ? { metric: p.views, metricKind: "views" as const }
      : ok(p.interactions) ? { metric: p.interactions, metricKind: "interactions" as const }
      : { metric: null, metricKind: null }),
    format: marks.formats?.get(p.id) ?? null,
    favorite: marks.favorites?.has(p.id) ?? false,
    excluded: marks.excluded?.has(p.id) ?? false,
    collab: false,
  }));
}

function validDate(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
