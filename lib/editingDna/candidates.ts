// What a brand's connected accounts offer the sample (lib/editingDna/sampling.ts),
// built from data SOCIA already holds through its authorised connections. Pure:
// the caller loads the snapshots (lib/instagramSync.ts getIgSnapshot and the
// other platforms' readers) and passes them in. Nothing is fetched here.
//
// Access, by platform, as the code that fetches really gets it:
//   Instagram  the account's own Reels come with their video file
//              (lib/instagramSync.ts media_url), readable only from Instagram's
//              own hosts (lib/nicheScan/frames.ts readableVideo)
//   Facebook, YouTube, TikTok
//              only what the platform publishes about a post; never a file.
//              A video from these is offered as "published details only" and is
//              studied only when the customer uploads it.

import type { IgMediaItem } from "@/lib/instagramSync";
import { readableVideo } from "@/lib/nicheScan/frames";
import type { Platform } from "@/lib/editingKnowledge/style";
import type { SampleCandidate } from "./sampling";

export type CandidateMarks = {
  /** Refs the customer marked as favourites. */
  favorites?: ReadonlySet<string>;
  /** Refs the customer took out of their profile. */
  excluded?: ReadonlySet<string>;
  /** The kind of each video, in the brand's own confirmed terms (the brand read's kinds); absent = not known. */
  formats?: ReadonlyMap<string, string>;
};

const isVideo = (m: IgMediaItem) => m.media_product_type === "REELS" || m.media_type === "VIDEO";

/**
 * The account's own Instagram videos. Views when Instagram reported them, else
 * likes plus comments when it reported either, else no number at all: a
 * metric Instagram did not return is never counted as zero.
 */
export function candidatesFromInstagram(media: IgMediaItem[], marks: CandidateMarks = {}): SampleCandidate[] {
  return media.filter((m): m is IgMediaItem & { id: string } => Boolean(m.id) && isVideo(m)).map((m) => {
    const interactions = m.like_count == null && m.comments_count == null ? null : (m.like_count ?? 0) + (m.comments_count ?? 0);
    return {
      ref: m.id, origin: "connected" as const, platform: "instagram" as const, publishedAt: validDate(m.timestamp),
      hasFile: Boolean(readableVideo(m.media_url)),
      metric: m.insights?.views ?? interactions,
      format: marks.formats?.get(m.id) ?? null,
      favorite: marks.favorites?.has(m.id) ?? false,
      excluded: marks.excluded?.has(m.id) ?? false,
      collab: Boolean(m.collab_owner),
    };
  });
}

/** A post on a platform that gives SOCIA no video file: its published details only. */
export type PublishedPost = { id: string; publishedAt?: string | null; views?: number | null; interactions?: number | null };

/** Facebook, YouTube or TikTok videos: never a file through the platform. */
export function candidatesFromPublished(platform: Exclude<Platform, "instagram">, posts: PublishedPost[], marks: CandidateMarks = {}): SampleCandidate[] {
  return posts.filter((p) => p.id).map((p) => ({
    ref: p.id, origin: "connected" as const, platform, publishedAt: validDate(p.publishedAt), hasFile: false,
    metric: p.views ?? p.interactions ?? null,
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
