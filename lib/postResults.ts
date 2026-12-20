// Results for posts SOCIA published: the closed loop between the Content Plan,
// the Calendar and what the platforms later reported. Everything here reads
// data SOCIA already holds (the stored Instagram and Facebook snapshots, and
// the owner's own YouTube uploads) and compares a post with the account's OWN
// baseline — the median of its recent posts — never an industry number.
//
// Honesty rules:
//   • A post the platform has not reported yet is "measuring", never 0.
//   • A baseline needs at least MIN_SAMPLE posts; below that the raw number is
//     shown with no multiplier.
//   • Engagement settles over the first days; anything measured inside
//     SETTLE_HOURS of publishing is labelled early.
import type { IgMediaItem } from "./instagramSync";
import type { FbPost } from "./facebookSync";
import type { YtVideo } from "./youtube";
import type { TtVideo } from "./tiktokAuth";
import { interactionsTotal } from "./engagement";
import { fbPostEngagement } from "./metrics/facebook";
import { SETTLE_HOURS, median } from "./metrics";
import type { Platform } from "./publishing/types";
import { fmtMultiplier } from "./multiplier";

/** Posts needed before a median is a defensible baseline. */
export const MIN_SAMPLE = 5;

/** What each platform exposes per post, from data SOCIA stores. */
export type MeasureSources = {
  /** Synced Instagram media (null = no Instagram connection to read). */
  instagram: IgMediaItem[] | null;
  /** Synced Facebook Page posts. */
  facebook: FbPost[] | null;
  /** The owner's YouTube videos by id, for the published ids asked for. */
  youtube: Record<string, YtVideo> | null;
  /** The channel's recent uploads, the YouTube baseline. */
  youtubeRecent: YtVideo[] | null;
  /** The TikTok account's latest videos with their totals, as SOCIA's daily sync stored them (tiktok_connections.videos). */
  tiktok?: TtVideo[] | null;
  /** Instagram media SOCIA published as Trial Reels: shown to a different audience, so never compared with the usual. */
  trials?: ReadonlySet<string>;
  /** Which account each platform's numbers belong to and when they were read (lib/growthEngine/store.ts records them). */
  from?: Partial<Record<Platform, { account: string | null; at: string | null }>>;
};

export const EMPTY_SOURCES: MeasureSources = { instagram: null, facebook: null, youtube: null, youtubeRecent: null };

export type Measurement = {
  platform: Platform;
  externalPostId: string;
  /** true only when the platform's data for THIS post was found. */
  found: boolean;
  /** What is compared: interactions (likes + comments + saves + shares; reactions + comments + shares on Facebook) or views (YouTube). */
  metric: "interactions" | "views";
  value: number | null;
  views: number | null;
  /** The account's median for the metric, when at least MIN_SAMPLE posts exist. */
  median: number | null;
  multiplier: number | null;
  sampleSize: number;
  /** Not one of the account's own normal posts, so its number stands alone. */
  apart?: "trial" | "collab";
  /** The platform's numbers couldn't be read at all, which says nothing about this post. */
  unread?: true;
};

const unmeasured = (platform: Platform, externalPostId: string, metric: Measurement["metric"], med: number | null, sampleSize: number): Measurement => ({
  platform, externalPostId, found: false, metric, value: null, views: null, median: med, multiplier: null, sampleSize,
});

const baseline = (xs: number[]): { median: number | null; sampleSize: number } => {
  const med = xs.length >= MIN_SAMPLE ? median(xs) : null;
  return { median: med != null && med > 0 ? med : null, sampleSize: xs.length };
};

/** One published destination against the platform data in `sources`. */
export function measureDestination(platform: Platform, externalPostId: string, sources: MeasureSources): Measurement {
  const m = measured(platform, externalPostId, sources);
  return m.multiplier == null && !m.apart && unreadable(platform, sources) ? { ...m, unread: true } : m;
}

/** Nothing came back for the platform: a failed read, or an account that is no longer connected. */
const unreadable = (platform: Platform, s: MeasureSources): boolean =>
  platform === "youtube" ? !Object.keys(s.youtube ?? {}).length || !s.youtubeRecent?.length : s[platform] == null;

function measured(platform: Platform, externalPostId: string, sources: MeasureSources): Measurement {
  if (platform === "instagram") {
    const media = sources.instagram ?? [];
    // The usual is the account's own normal posts: a collab post is another account's, and a Trial Reel has another audience.
    const dated = media.filter((m) => m.timestamp && !m.collab_owner && !(m.id && sources.trials?.has(m.id)));
    const b = baseline(dated.map(interactionsTotal));
    const hit = media.find((m) => m.id === externalPostId);
    if (!hit) return unmeasured(platform, externalPostId, "interactions", b.median, b.sampleSize);
    const value = interactionsTotal(hit);
    const apart = sources.trials?.has(externalPostId) ? "trial" as const : hit.collab_owner ? "collab" as const : null;
    return { platform, externalPostId, found: true, metric: "interactions", value, views: hit.insights?.views ?? null, median: b.median, multiplier: b.median && !apart ? value / b.median : null, sampleSize: b.sampleSize, ...(apart ? { apart } : {}) };
  }
  if (platform === "facebook") {
    const posts = sources.facebook ?? [];
    const counted = posts.map(fbPostEngagement).filter((v): v is number => v != null);
    const b = baseline(counted);
    const hit = posts.find((p) => p.id === externalPostId);
    const value = hit ? fbPostEngagement(hit) : null;
    if (!hit || value == null) return unmeasured(platform, externalPostId, "interactions", b.median, b.sampleSize);
    return { platform, externalPostId, found: true, metric: "interactions", value, views: null, median: b.median, multiplier: b.median ? value / b.median : null, sampleSize: b.sampleSize };
  }
  if (platform === "youtube") {
    const recent = (sources.youtubeRecent ?? []).filter((v) => v.videoId !== externalPostId && v.views != null);
    const b = baseline(recent.map((v) => v.views as number));
    const hit = sources.youtube?.[externalPostId];
    if (!hit || hit.views == null) return unmeasured(platform, externalPostId, "views", b.median, b.sampleSize);
    return { platform, externalPostId, found: true, metric: "views", value: hit.views, views: hit.views, median: b.median, multiplier: b.median ? hit.views / b.median : null, sampleSize: b.sampleSize };
  }
  // TikTok: the stored per-video totals. SOCIA's publisher does not learn the id it created, so this measures only a
  // video the person linked from their own account (Already posted).
  const vids = (sources.tiktok ?? []).filter((v) => v.views != null);
  const b = baseline(vids.filter((v) => v.id !== externalPostId).map((v) => v.views as number));
  const hit = vids.find((v) => v.id === externalPostId);
  if (!hit) return unmeasured(platform, externalPostId, "views", b.median, b.sampleSize);
  return { platform, externalPostId, found: true, metric: "views", value: hit.views as number, views: hit.views, median: b.median, multiplier: b.median ? (hit.views as number) / b.median : null, sampleSize: b.sampleSize };
}

export const PLATFORM_NAME: Record<Platform, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };

/** "2.1×" / "0.8×": see lib/multiplier.ts (client-safe). */
export { fmtMultiplier };

export type ResultLine = {
  /** One plain sentence about the post against the account's own baseline. */
  text: string;
  /** Shorter form for a chip: "2.1× your median" / "measuring" / "412 views". */
  short: string;
  multiplier: number | null;
  /** Measured inside SETTLE_HOURS of publishing: the number will still move. */
  early: boolean;
  /** false while the platform has not reported this post yet. */
  measured: boolean;
  /** The platform's number for this post, when it reported every part of it: what an experiment may compare. */
  value?: number;
  /** A Trial Reel or a collab post: a number, never a comparison. */
  apart?: "trial" | "collab";
  /** The platform's numbers couldn't be read, so there may be a result SOCIA doesn't have. */
  unread?: true;
  /** Set when the post was deleted from the platform through SOCIA; the line is then frozen. */
  deletedAt?: string | null;
};

const hoursSince = (iso: string | null, now: Date): number | null => (iso ? (now.getTime() - new Date(iso).getTime()) / 3_600_000 : null);

/** The sentence for one measurement, or the honest "measuring" state. */
export function resultLine(m: Measurement, publishedAt: string | null, now: Date = new Date()): ResultLine {
  const name = PLATFORM_NAME[m.platform];
  const unit = m.metric === "views" ? "views" : "interactions";
  if (!m.found || m.value == null) {
    const text = m.platform === "tiktok"
      ? "TikTok results can't be matched to this post yet."
      : `${name} hasn't reported this post yet. SOCIA measures it against your median once the numbers arrive.`;
    return { text, short: "measuring", multiplier: null, early: false, measured: false, ...(m.unread ? { unread: true as const } : {}) };
  }
  const h = hoursSince(publishedAt, now);
  const early = h != null && h < SETTLE_HOURS;
  const when = early ? ` so far (${Math.max(1, Math.round((h ?? 0) / 24))} day${Math.round((h ?? 0) / 24) === 1 ? "" : "s"} after posting)` : "";
  const n = m.value.toLocaleString("en-US");
  if (m.apart) {
    const why = m.apart === "trial" ? "Instagram shows a Trial Reel to people who don't follow you first" : "Another account posted this one with you";
    return { text: `${n} ${unit}${when}. ${why}, so it isn't compared with your usual posts.`, short: `${n} ${unit}`, multiplier: null, early, measured: true, apart: m.apart };
  }
  if (m.multiplier == null && m.unread) {
    return { text: `${n} ${unit}${when}. SOCIA couldn't read your other ${name} posts just now, so there's nothing to compare it with yet.`, short: `${n} ${unit}`, multiplier: null, early, measured: true, unread: true };
  }
  if (m.multiplier == null) {
    return {
      text: `${n} ${unit}${when}. SOCIA needs ${MIN_SAMPLE} ${name} posts before it can compare this with your median (${m.sampleSize} so far).`,
      short: `${n} ${unit}`,
      multiplier: null, early, measured: true,
    };
  }
  const mult = fmtMultiplier(m.multiplier);
  return {
    text: `${mult} your typical ${name} post${when} — ${n} ${unit} against a median of ${Math.round(m.median!).toLocaleString("en-US")} over ${m.sampleSize} posts.`,
    short: `${mult} your median${early ? " so far" : ""}`,
    multiplier: m.multiplier, early, measured: true,
  };
}

/** "Oct 21, 2026" in UTC, so the server and the browser print the same date. */
const fmtDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * The frozen line for a post deleted from its platform through SOCIA. It
 * reports the last measurement taken before the deletion and never says
 * "measuring": the platform will not report the post again.
 */
export function deletedResultLine(platform: Platform, frozen: (Measurement & { measuredAt?: string }) | null | undefined, deletedAt: string): ResultLine {
  const name = PLATFORM_NAME[platform];
  const head = `Deleted from ${name} on ${fmtDay(deletedAt)}.`;
  if (!frozen || !frozen.found || frozen.value == null) {
    return { text: `${head} No result was recorded before the deletion.`, short: "deleted", multiplier: null, early: false, measured: false, deletedAt };
  }
  const unit = frozen.metric === "views" ? "views" : "interactions";
  const n = frozen.value.toLocaleString("en-US");
  const last = frozen.multiplier != null && frozen.median != null
    ? `Last measured: ${fmtMultiplier(frozen.multiplier)} your typical ${name} post (${n} ${unit} against a median of ${Math.round(frozen.median).toLocaleString("en-US")} over ${frozen.sampleSize} posts).`
    : `Last measured: ${n} ${unit}.`;
  return { text: `${head} ${last}`, short: "deleted", multiplier: frozen.multiplier, early: false, measured: true, deletedAt };
}

/** Whether the platform reported every part of the post's number. Interactions count an unreported save or share as none, which is fine beside a median and not for a kept reading. (Facebook leaves shares out when there are none.) */
function wholeNumber(platform: Platform, id: string, s: MeasureSources): boolean {
  if (platform === "instagram") {
    const m = s.instagram?.find((x) => x.id === id);
    return m?.like_count != null && m.comments_count != null && m.insights?.saved != null && m.insights.shares != null;
  }
  if (platform === "facebook") {
    const p = s.facebook?.find((x) => x.id === id);
    return p?.reactions != null && p.comments != null;
  }
  return true; // views: one number, or none
}

/** One published destination's line: frozen when deleted, otherwise measured against `sources`. */
export function destinationLine(
  d: { platform: Platform; externalPostId: string; publishedAt: string | null; deletedAt?: string | null; deletedResult?: (Measurement & { measuredAt?: string }) | null },
  sources: MeasureSources,
  now: Date = new Date(),
): ResultLine {
  if (d.deletedAt) return deletedResultLine(d.platform, d.deletedResult ?? null, d.deletedAt);
  const m = measureDestination(d.platform, d.externalPostId, sources);
  return { ...resultLine(m, d.publishedAt, now), ...(m.found && m.value != null && wholeNumber(d.platform, d.externalPostId, sources) ? { value: m.value } : {}) };
}
