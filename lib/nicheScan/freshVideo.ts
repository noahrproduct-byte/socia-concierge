// A fresh video link for an Instagram Reel whose signed link has expired (research plan R0.2). Server only.
//
// Instagram's video links stop working after a while; a frame read that is refused asks for one fresh link, read
// through SOCIA's research account with Business Discovery (decision D3: the research account is the fallback).
// One read per Reel per watch or study, a quota cost and no fee. Null when there is no research account, the account
// can't be read, or the Reel is no longer among its recent posts.
import { businessDiscovery } from "@/lib/igBusinessDiscovery";
import { researchConnection } from "@/lib/igResearch";
import { igShortCode } from "@/lib/videoObservations/keys";

/** How many recent posts are read to find the Reel. */
const RECENT = 30;

export async function freshReelVideo(handle: string | null | undefined, url: string): Promise<string | null> {
  const code = igShortCode(url);
  const h = (handle ?? "").trim().replace(/^@/, "");
  if (!code || !h) return null;
  const conn = await researchConnection().catch(() => null);
  if (!conn) return null;
  const res = await businessDiscovery(conn.igUserId, conn.pageToken, h, RECENT).catch(() => null);
  if (!res?.ok) return null;
  return res.account.media.find((m) => igShortCode(m.permalink) === code)?.mediaUrl ?? null;
}

/** The reader a frame read is given, so it can ask for a fresh link once. */
export const freshFor = (r: { platform: string; url: string; accountHandle?: string | null; handle?: string | null }) =>
  r.platform === "instagram" ? () => freshReelVideo(r.accountHandle ?? r.handle ?? null, r.url) : undefined;
