import { notFound } from "next/navigation";
import AnalyticsShell from "@/components/AnalyticsShell";
import YouTubeAnalytics from "@/components/YouTubeAnalytics";
import FacebookAnalytics from "@/components/FacebookAnalytics";
import TikTokAnalytics from "@/components/TikTokAnalytics";
import { buildYouTubeAnalytics } from "@/lib/metrics/youtube";
import { buildFacebookAnalytics } from "@/lib/metrics/facebook";
import { buildTikTokAnalytics } from "@/lib/metrics/tiktok";
import { buildAllPlatforms } from "@/lib/metrics/allPlatforms";
import { facebookSummary, youtubeSummary, tiktokSummary, instagramSummary } from "@/lib/platformSummaries";
import type { YouTubeAnalytics as YtLive, YtDailyExt, YtVideoStat } from "@/lib/youtubeData";
import type { YtVideo } from "@/lib/youtube";
import type { FbSnapshot } from "@/lib/facebookSync";
import type { TtVideo } from "@/lib/tiktokAuth";

export const metadata = { title: "Analytics lab", robots: { index: false, follow: false } };

// Analytics on fixture data, to check the shared frame (controls, sections,
// cards, limits) on every platform without real accounts. ?tt=zeros shows a
// TikTok connection whose per-video counts TikTok withheld, ?tt=ended one TikTok stopped
// accepting 22 days ago (dead picture links too), ?tt=late a late sync, ?tt=paused one paused by the plan, ?tt=first an account connected today. Development and
// preview builds only: production answers 404.
const NOW = new Date();
const DAY = 86400000;
const day = (n: number) => new Date(NOW.getTime() - n * DAY).toISOString().slice(0, 10);

function yt(): YtLive {
  const daily: YtDailyExt[] = Array.from({ length: 60 }, (_, i) => {
    const v = 60 + ((i * 37) % 50) + (i >= 30 ? 30 : 0);
    return { day: day(61 - i), views: v, minutes: v * 2, subsGained: 3, subsLost: 1, likes: 3, comments: 1, shares: 1 };
  });
  const stat = (id: string, views: number): YtVideoStat => ({ videoId: id, views, minutes: views * 2, avgViewDurationSec: 95, avgViewPercentage: 41, likes: Math.round(views / 40), comments: 3, shares: 2, subsGained: 1 });
  const meta = (id: string, i: number): YtVideo => ({ videoId: id, title: `Kitchen video ${id.toUpperCase()}`, publishedAt: new Date(NOW.getTime() - (i * 5 + 2) * DAY).toISOString(), thumb: null, views: 1000, likes: 10, comments: 2, durationSec: 40 + i * 60 });
  const stats = [stat("a", 4200), stat("b", 900), stat("c", 760), stat("d", 610), stat("e", 300)];
  return {
    channel: { title: "Lab Kitchen", handle: "@labkitchen", avatar: null, subscribers: 1240, totalViews: 90000, videoCount: 5 },
    range: { views: 3000, minutes: 6000, subs: 60 }, series: [], topVideos: [],
    demographics: [{ label: "25-34", value: 60 }], genders: [{ label: "Female", value: 52 }, { label: "Male", value: 48 }], note: null,
    deep: {
      daily, avgViewPercentage: { current: 41, previous: 39 }, videoStats: stats,
      videoMeta: Object.fromEntries(stats.map((s, i) => [s.videoId, meta(s.videoId, i)])), shortsIds: ["d", "e"],
      contentTypes: [{ key: "VIDEO_ON_DEMAND", views: 5860, minutes: 11000 }, { key: "SHORTS", views: 910, minutes: 600 }],
      traffic: [{ key: "YT_SEARCH", views: 700, minutes: 1400 }], devices: [{ key: "MOBILE", views: 800, minutes: 1500 }], countries: [{ key: "US", views: 900, minutes: 1800 }],
      uploads: stats.map((s, i) => meta(s.videoId, i)),
    },
  };
}

const fb: FbSnapshot = {
  page_id: "p1", page_name: "Lab Kitchen", username: "labkitchen", followers_count: 1210, picture_url: null, last_synced_at: NOW.toISOString(), status: "connected",
  capabilities: { followers: true, reactions: true, comments: true, shares: true, posts: true, views: false },
  posts: [4, 9, 15, 22].map((n, i) => ({ id: `f${i}`, message: `Special of the day ${i + 1}`, created_time: new Date(NOW.getTime() - n * DAY).toISOString(), permalink_url: "https://facebook.com", reactions: 20 + i * 7, comments: 3 + i, shares: i })),
};

function ttVideos(zeros: boolean): TtVideo[] {
  return Array.from({ length: 8 }, (_, i) => ({
    id: `t${i}`, createdAt: new Date(NOW.getTime() - (i * 4 + 3) * DAY).toISOString(), cover: null, url: "https://www.tiktok.com", caption: `Behind the counter, part ${i + 1}`, durationSec: 20,
    views: zeros ? 0 : 1200 + ((i * 731) % 5000), likes: zeros ? 0 : 80 + i * 9, comments: zeros ? 0 : 4 + i, shares: zeros ? 0 : i,
  }));
}

export default async function AnalyticsLab({ searchParams }: { searchParams: Promise<{ tt?: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  const { tt } = await searchParams;
  const days = 30, rangeLabel = "Last 30 days";
  const ytLive = yt();
  const ytData = buildYouTubeAnalytics({ yt: ytLive, days, rangeLabel, now: NOW });
  const fbData = buildFacebookAnalytics({ snap: fb, snapshots: [], days, rangeLabel, now: NOW, insights: null });
  const ttRow = { display_name: "Lab Kitchen", username: "labkitchen", avatar_url: null as string | null, is_verified: false, follower_count: 3400, likes_count: 152000, video_count: 61, videos: ttVideos(tt === "zeros"), last_synced_at: new Date(NOW.getTime() - (tt === "ended" ? 22 * DAY : tt === "late" ? 5 * 3600000 : 12 * 60000)).toISOString(), refresh_expires_at: new Date(NOW.getTime() + (tt === "ended" ? -21 : 300) * DAY).toISOString(), plan_suspended_at: tt === "paused" ? NOW.toISOString() : null };
  const dead = "/dev/analytics-lab/expired-cover.jpg";
  if (tt === "ended") { ttRow.videos = ttRow.videos.map((v) => ({ ...v, cover: dead })); ttRow.avatar_url = dead; }
  const ttData = buildTikTokAnalytics({ row: ttRow, days, rangeLabel, now: NOW, snapshots: tt === "ended" || tt === "first" ? [] : Array.from({ length: 12 }, (_, i) => ({ day: day(12 - i), followers: 3300 + i * 9, views: i === 4 ? null : 300 + ((i * 397) % 900), likes: i === 4 || i === 7 ? null : 20 + ((i * 13) % 30), comments: i === 4 ? null : 2 + (i % 4), shares: i === 4 ? null : i % 3, source: "tiktok_observed" })) });
  const allData = buildAllPlatforms([instagramSummary(null), facebookSummary(fb, fbData), youtubeSummary(ytLive), tiktokSummary(ttRow, ttData)]);
  return (
    <main style={{ maxWidth: 1180, margin: "0 auto", padding: "24px 20px" }}>
      <AnalyticsShell
        tabs={[{ id: "all", label: "All Platforms" }, { id: "facebook", label: "Facebook" }, { id: "youtube", label: "YouTube" }, { id: "tiktok", label: "TikTok" }]}
        initial="tiktok"
        panels={{ facebook: <FacebookAnalytics data={fbData} />, youtube: <YouTubeAnalytics data={ytData} />, tiktok: <TikTokAnalytics data={ttData} canReconnect canUpdate /> }}
        allData={allData}
        overlay={{ lines: [], note: "Daily views from the platforms that report a real daily series." }}
        today={NOW.toISOString().slice(0, 10)}
        maxDays={365}
        rangeDays={days}
      />
    </main>
  );
}
