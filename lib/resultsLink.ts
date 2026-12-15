// Where a published post's results are, so a post in Plan leads to how it did
// in Home. Instagram posts open their own breakdown on Home
// (/dashboard?post=<media id>, read by components/dashboard/Dashboard.tsx);
// the other platforms' posts are listed in Analytics. Client-safe.

/** The query Home reads to open one post's breakdown. */
export const POST_PARAM = "post";

export function resultsHref(p: { platform?: string | null; mediaId?: string | null }): string {
  const platform = p.platform ?? "instagram";
  if (platform === "instagram") return p.mediaId ? `/dashboard?${POST_PARAM}=${encodeURIComponent(p.mediaId)}` : "/analytics#content";
  return `/analytics?platform=${encodeURIComponent(platform)}#content`;
}
