// One section navigation for every Analytics platform (Overview, Content
// Performance, Audience, Posting Times, Growth), and what each platform can
// honestly fill in each section. Switching platform changes the data, never
// the navigation: a section a platform cannot fill still exists, and says why
// in plain words instead of showing zeros or an invented chart. Pure.

export type SectionId = "overview" | "content" | "audience" | "times" | "growth";

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "content", label: "Content Performance" },
  { id: "audience", label: "Audience" },
  { id: "times", label: "Posting Times" },
  { id: "growth", label: "Growth" },
];

/** A section id from a URL hash (#content, #an-times, #posts), or null. */
export function sectionFromHash(hash: string): SectionId | null {
  const id = hash.replace(/^#(an-)?/, "");
  if (id === "posts") return "content";
  return SECTIONS.find((s) => s.id === id)?.id ?? null;
}

export type AnalyticsPlatform = "instagram" | "facebook" | "youtube" | "tiktok";
export type Support = "full" | "partial" | "none";
export type Capability = { support: Support; note: string };

/**
 * What each platform's API gives SOCIA per section. "partial" means the
 * section shows real data with a stated gap; "none" means the section shows
 * only the reason. Kept in one place so the All Platforms view and each
 * platform's own sections say the same thing.
 */
export const CAPABILITIES: Record<AnalyticsPlatform, Record<SectionId, Capability>> = {
  instagram: {
    overview: { support: "full", note: "Daily views, reach and interactions from Instagram." },
    content: { support: "full", note: "Per-post views, reach and interactions." },
    audience: { support: "full", note: "Follower history and demographics (100+ followers)." },
    times: { support: "full", note: "When your posts did best, in your time zone." },
    growth: { support: "full", note: "Trends for reach, views, followers and engagement." },
  },
  facebook: {
    overview: { support: "partial", note: "Page views where Page Insights report them; engagement from your posts." },
    content: { support: "partial", note: "Reactions, comments and shares per post. Facebook doesn't report post views." },
    audience: { support: "partial", note: "Follower history only. Facebook doesn't give SOCIA Page audience demographics." },
    times: { support: "full", note: "When your posts did best, by engagement." },
    growth: { support: "partial", note: "Follower history from SOCIA's daily snapshots, and Page views." },
  },
  youtube: {
    overview: { support: "full", note: "Daily views, watch time and subscribers from YouTube Analytics." },
    content: { support: "full", note: "Per-video views, watch time and retention." },
    audience: { support: "full", note: "Countries, devices and traffic sources." },
    times: { support: "full", note: "When your videos did best." },
    growth: { support: "full", note: "Daily views, watch time and subscriber trends." },
  },
  tiktok: {
    overview: { support: "partial", note: "Followers, lifetime likes and per-video totals. TikTok gives no daily series; SOCIA measures daily views itself from its once-a-day sync." },
    content: { support: "partial", note: "Lifetime totals for your 40 most recent videos, as TikTok reports them." },
    audience: { support: "partial", note: "Follower count only. TikTok's developer API gives no demographics." },
    times: { support: "none", note: "TikTok gives lifetime totals per video, not when people watched, so a fair best-time read isn't possible." },
    growth: { support: "partial", note: "Follower history and measured daily views, both from SOCIA's once-a-day sync. Nothing before TikTok was connected." },
  },
};

/**
 * Where a number comes from, so no figure passes as something it isn't:
 * - native: the platform reports it for a period (YouTube Analytics, Page Insights, Instagram insights);
 * - observed: SOCIA measured it itself from comparable snapshots (TikTok daily views, follower changes);
 * - lifetime: a running total as of the last read (followers, lifetime likes, a post's totals so far);
 * - unavailable: the platform doesn't give it; shown as a dash with the reason, never zero.
 */
export type MetricBasis = "native" | "observed" | "lifetime" | "unavailable";

export const BASIS_LABEL: Record<MetricBasis, string> = {
  native: "Platform-reported",
  observed: "Measured by SOCIA",
  lifetime: "Running total",
  unavailable: "Not available",
};

/** The basis of each KPI tile, by platform and tile key. A tile with no data is "unavailable" whatever its key. */
export const TILE_BASIS: Partial<Record<AnalyticsPlatform, Record<string, MetricBasis>>> = {
  youtube: { views: "native", watch: "native", subs: "native", avd: "native" },
  facebook: { followers: "lifetime", views: "native", engagement: "lifetime", avg: "lifetime", posts: "observed" },
  tiktok: { followers: "lifetime", likes: "lifetime", videos: "lifetime", typical: "lifetime", avg: "lifetime" },
};

export function tileBasis(platform: AnalyticsPlatform, key: string, status?: "ok" | "unavailable" | "collecting"): MetricBasis | undefined {
  if (status === "unavailable") return "unavailable";
  return TILE_BASIS[platform]?.[key];
}
