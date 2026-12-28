// Server-side assembly of a period Report for a workspace: fetch the stored
// Instagram snapshot and daily rows (and YouTube totals when a channel is
// connected), then hand them to the pure builder in lib/reports.ts. Shared by
// the Reports page, the CSV export and the print/client view, so they are built
// the same way. The page and the print view may reuse a good YouTube read for
// up to 15 minutes (lib/liveCache.ts); the CSV export always reads live, so its
// YouTube totals can be that much newer.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getIgSnapshot, readDailySnapshots } from "./instagramSync";
import { getYouTubeAnalytics } from "./youtubeData";
import { cachedLive } from "./liveCache";
import { engagementOf, median } from "./metrics";
import { buildReport, type Report, type ReportPeriod, type ReportPlatform } from "./reports";
import type { DailySnapshot } from "./dashboardMetrics";
import type { IgMediaItem } from "./instagramSync";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** A read fetched this recently was made by this very visit, not taken from an earlier one. */
const JUST_READ_MS = 20_000;

export async function loadReport(
  supabase: Supa,
  ownerId: string,
  workspaceName: string,
  period: ReportPeriod,
  platform: ReportPlatform | "all" = "all",
  /** The workspace being reported on (undefined: the person's active one). */
  workspaceId?: string | null,
  /**
   * Who is looking, as the Dashboard keys its live reads (lib/dashboardLoad.ts): given, the YouTube read is reused
   * for a few minutes (lib/liveCache.ts) and shared with the Dashboard's; a guest's is kept apart from the owner's.
   */
  liveScope?: Array<string | null>,
): Promise<Report> {
  const wantIg = platform === "all" || platform === "instagram";
  const wantYt = platform === "all" || platform === "youtube";

  // Instagram's stored snapshot and YouTube's live numbers are read together: neither waits for the other.
  const instagramP = (async (): Promise<Parameters<typeof buildReport>[0]["instagram"]> => {
    if (!wantIg) return null;
    const snap = await getIgSnapshot(supabase, ownerId, workspaceId ?? undefined).catch(() => null);
    if (!snap) return null;
    let daily: DailySnapshot[] = [];
    try {
      daily = await readDailySnapshots<DailySnapshot>(supabase, ownerId, snap.ig_user_id ?? null, "day, followers, reach, views, followers_gained, source");
    } catch { /* report still builds from posts */ }
    const media = (Array.isArray(snap.media) ? snap.media : []) as IgMediaItem[];
    const baseline = median(media.map(engagementOf).filter((v) => v > 0)) ?? null;
    return { handle: snap.username ?? null, media, daily, followers: snap.followers_count ?? null, baseline };
  })();

  const youtubeP = (async (): Promise<Parameters<typeof buildReport>[0]["youtube"]> => {
    if (!wantYt) return null;
    const read = () => getYouTubeAnalytics(supabase, ownerId, period.days, { workspaceId: workspaceId ?? undefined });
    // A good read is reused (lib/liveCache.ts keeps it up to 15 minutes). An older missing or degraded one is not:
    // the report asks YouTube again on this visit, as it did before reads were reused. A degraded answer that was
    // read just now, on this visit, is used as it is (asking twice in a row would only double the wait), and is the
    // fallback when the second ask returns nothing.
    const cached = liveScope ? await cachedLive(ownerId, ["yt", ...liveScope, period.days], read, (v) => v.note == null).catch(() => null) : null;
    const justRead = cached != null && Date.now() - Date.parse(cached.fetchedAt) < JUST_READ_MS;
    const yt = cached && (cached.value.note == null || justRead) ? cached.value : (await read().catch(() => null)) ?? cached?.value ?? null;
    return yt ? { title: yt.channel.title, views: yt.range?.views ?? null, minutes: yt.range?.minutes ?? null, subs: yt.range?.subs ?? null } : null;
  })();

  const [instagram, youtube] = await Promise.all([instagramP, youtubeP]);

  return buildReport({ workspaceName, now: period.now, days: period.days, instagram, youtube, platform });
}
