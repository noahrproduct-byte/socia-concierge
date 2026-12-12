import type { CompetitorRow } from "@/lib/competitorIntel";
import type { ProvenReel, Tracked } from "@/components/competitors/types";
import type { Platform } from "@/lib/discoverStyle";
import type { FeedReel } from "@/lib/discoverFeed";

/** An account on Discover: a competitor the person tracks, or one SOCIA suggests. */
export type DiscoverAccount = CompetitorRow & {
  /** "you" added it, "socia" picked it before suggestions-only, null for a suggestion. */
  addedBy: "you" | "socia" | null;
  /** The style of its videos in words, when SOCIA has looked. */
  style: string | null;
  /** Its videos are made the way the brand's own are. */
  sameStyle: boolean;
  /** Instagram hasn't been read for it yet, or the last read is old: the background read is fetching it. */
  reading: boolean;
  /** Why it was suggested or picked, in a sentence. */
  why: string | null;
  /** On the copy list: added by the person ("you") or found by SOCIA from one of theirs ("found", via copyVia). */
  copy?: "you" | "found";
  copyVia?: string | null;
  /** A tracked competitor's place in SOCIA's ranking (lib/intel/rank.ts): marked a priority, and why it ranks there. */
  rank?: { pinned: boolean; reasons: string[] };
};

export type DiscoverData = {
  now: string;
  /** Instagram competitor data can be read (a linked Page, or SOCIA's research account). */
  igEnabled: boolean;
  igReason: string | null;
  ytConfigured: boolean;
  main: Platform | null;
  ownStyle: string | null;
  /** Where the viral Reels group comes from (lib/discoverRules.ts viralSource): the same kind of business anywhere, or the video style. */
  viralFrom: "kind" | "style" | null;
  /** Who "like yours" means in that group's heading. */
  viralWho: "businesses" | "creators";
  limit: number;
  tracked: Tracked[];
  competitors: DiscoverAccount[];
  suggestions: DiscoverAccount[];
  reelsToCopy: ProvenReel[];
  /** A few Reels from the niche: suggested accounts and SOCIA's niche research, never a competitor's. */
  nicheReels: ProvenReel[];
  /** Viral Reels made the way the brand's own are (its ownStyle), any topic: to copy the style, not the subject. */
  styleReels: ProvenReel[];
  /** Recommended for you (lib/discoverFeed.ts): every relevant Reel above in one ranked feed, each with its source. */
  recommended: FeedReel[];
  /** The first page of Trending: viral Reels from any industry SOCIA has read, never one already recommended. */
  trending: FeedReel[];
  /** Where the next page of Trending starts (app/api/discover/trending), or null when there is no more. */
  trendingNext: number | null;
  /** Recent Reels SOCIA can still check against the niche before they can show in Trending. */
  trendingWaiting: number;
  /** Automatic trend discovery for this brand (off until the customer turns it on). */
  trendAuto: boolean;
  /** When this brand's trends were last refreshed (manually or automatically); null before the first time. */
  trendUpdatedAt: string | null;
  /** The line saying automatic discovery is paused for this brand (lib/backgroundAi), or null. */
  trendPaused?: string | null;
  /** Whether the viewer may turn automatic trend discovery on or off (owner or admin). */
  trendCanManage: boolean;
  /** Reels with a saved adaptation for the business as it is now (their keys): reopening one is free. */
  adapted: string[];
  /** "Reels to copy" accounts: the ones the person added, then the ones SOCIA found from them. */
  copyFrom: DiscoverAccount[];
  reelsRead: { reels: number; accounts: number };
  /** Something is missing or old: the page asks for a background read once. */
  needsRead: boolean;
  lastRun: string | null;
  niche: string | null;
  nicheAccess: boolean;
  nicheUpgrade: string | null;
};
