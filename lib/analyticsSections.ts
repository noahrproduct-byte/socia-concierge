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
    content: { support: "partial", note: "Lifetime totals for your 20 most recent videos, as TikTok reports them." },
    audience: { support: "partial", note: "Follower count only. TikTok's developer API gives no demographics." },
    times: { support: "none", note: "TikTok gives lifetime totals per video, not when people watched, so a fair best-time read isn't possible." },
    growth: { support: "partial", note: "Follower history and measured daily views, both from SOCIA's once-a-day sync. Nothing before TikTok was connected." },
  },
};
