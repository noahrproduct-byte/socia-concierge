import { describe, it, expect } from "vitest";
import { buildTikTokAnalytics, ttVideoEngagement, ttCountsWithheld } from "./tiktok";
import { SECTIONS, sectionFromHash, CAPABILITIES } from "../analyticsSections";
import type { TtVideo } from "../tiktokAuth";

const NOW = new Date("2026-09-30T12:00:00Z");

const video = (over: Partial<TtVideo> = {}): TtVideo => ({
  id: "v1", createdAt: "2026-09-20T10:00:00Z", cover: null, url: "https://tiktok.com/v1", caption: "A clip", durationSec: 20,
  views: 1000, likes: 100, comments: 10, shares: 5, ...over,
});

describe("ttVideoEngagement", () => {
  it("sums all three counts, null when any is missing (never a partial sum)", () => {
    expect(ttVideoEngagement(video({ likes: 100, comments: 10, shares: 5 }))).toBe(115);
    expect(ttVideoEngagement(video({ likes: null, comments: null, shares: null }))).toBeNull();
    expect(ttVideoEngagement(video({ likes: 100, comments: null, shares: 5 }))).toBeNull();
  });
});

describe("buildTikTokAnalytics", () => {
  const row = {
    display_name: "Salvo's", username: "salvos", avatar_url: null, is_verified: true,
    follower_count: 5000, likes_count: 120000, video_count: 42,
    videos: [video({ id: "a", views: 500 }), video({ id: "b", views: 9000, likes: 800 }), video({ id: "c", views: 100 })],
  };

  it("shows real profile counts as stats", () => {
    const d = buildTikTokAnalytics({ row, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.stats.find((s) => s.key === "followers")?.value).toBe("5,000");
    expect(d.stats.find((s) => s.key === "videos")?.value).toBe("42");
    expect(d.profile.verified).toBe(true);
  });

  it("ranks top videos by views when present", () => {
    const d = buildTikTokAnalytics({ row, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.topVideos[0].id).toBe("b"); // 9000 views
  });

  it("never fabricates a daily trend — states history is unavailable", () => {
    const d = buildTikTokAnalytics({ row, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.historyNote).toMatch(/not views per day/i);
    expect(d.viewsSeries).toBeNull();
    expect(d.unavailable.map((u) => u.label).join(" ")).toMatch(/Daily performance trend/);
  });

  it("degrades honestly with an empty connection", () => {
    const d = buildTikTokAnalytics({ row: {}, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.stats.find((s) => s.key === "followers")?.value).toBe("—");
    expect(d.stats.find((s) => s.key === "followers")?.status).toBe("unavailable");
    expect(d.topVideos).toHaveLength(0);
  });

  it("says how old the counts are instead of calling them current", () => {
    const d = buildTikTokAnalytics({ row: { ...row, last_synced_at: "2026-09-27T12:00:00Z" }, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.syncedLabel).toBe("updated 3d ago");
    expect(d.stats.find((s) => s.key === "followers")?.note).toBe("from TikTok, updated 3d ago");
    const unknown = buildTikTokAnalytics({ row, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(unknown.syncedAt).toBeNull();
    expect(unknown.stats.find((s) => s.key === "followers")?.note).not.toMatch(/current/);
  });
});

describe("TikTok counts TikTok withheld", () => {
  const zeros = [
    video({ id: "a", views: 0, likes: 0, comments: 0, shares: 0, createdAt: "2026-09-01T10:00:00Z" }),
    video({ id: "b", views: 0, likes: 0, comments: 0, shares: 0, createdAt: "2026-09-10T10:00:00Z" }),
  ];
  const row = { follower_count: 5000, likes_count: 120000, video_count: 42, videos: zeros };

  it("treats all-zero settled videos beside lifetime likes as not reported", () => {
    expect(ttCountsWithheld(120000, zeros, NOW)).toBe(true);
    const d = buildTikTokAnalytics({ row, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.countsNote).toMatch(/not reported instead of zero/);
    expect(d.videos.every((v) => v.views == null && v.likes == null && v.comments == null)).toBe(true);
    expect(d.rankBasis).toBe("recent");
    expect(d.topVideos[0].id).toBe("b"); // newest first, not ranked on zeros
    expect(d.stats.find((s) => s.key === "avg")?.value).toBe("—");
  });

  it("keeps a count that is non-zero on any video (production: real comments beside 0 views and 0 likes)", () => {
    const withComments = { ...row, videos: [zeros[0], { ...zeros[1], comments: 7 }] };
    const d = buildTikTokAnalytics({ row: withComments, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.videos.map((v) => v.comments)).toEqual([7, 0]);
    expect(d.videos.every((v) => v.views == null && v.likes == null && v.shares == null)).toBe(true);
  });

  it("keeps real zeros: a brand-new video, or an account with no likes at all", () => {
    expect(ttCountsWithheld(120000, [video({ views: 0, createdAt: "2026-09-30T08:00:00Z" })], NOW)).toBe(false);
    expect(ttCountsWithheld(0, zeros, NOW)).toBe(false);
    expect(ttCountsWithheld(120000, [...zeros, video({ id: "c", views: 40, createdAt: "2026-09-05T10:00:00Z" })], NOW)).toBe(false);
  });

  it("never ranks on missing views", () => {
    const mixed = { ...row, videos: [video({ id: "x", views: null, createdAt: "2026-09-25T10:00:00Z" }), video({ id: "y", views: 9000, createdAt: "2026-09-01T10:00:00Z" })] };
    const d = buildTikTokAnalytics({ row: mixed, days: 30, rangeLabel: "Last 30 days", now: NOW });
    expect(d.rankBasis).toBe("engagement");
  });

  it("summarises SOCIA's follower snapshots inside the range only", () => {
    const d = buildTikTokAnalytics({ row: { ...row, videos: [] }, days: 30, rangeLabel: "Last 30 days", now: NOW, snapshots: [
      { day: "2026-08-01", followers: 4000 }, { day: "2026-09-10", followers: 4800 }, { day: "2026-09-29", followers: 5000 }, { day: "2026-09-20", followers: null },
    ] });
    expect(d.followerStats.net).toBe(200);
    expect(d.followerStats.days).toBe(3);
    expect(d.followerPoints).toHaveLength(2);
  });
});

describe("one section navigation for every platform", () => {
  it("has the same five sections, and every platform says what it offers in each", () => {
    expect(SECTIONS.map((s) => s.label)).toEqual(["Overview", "Content Performance", "Audience", "Posting Times", "Growth"]);
    for (const caps of Object.values(CAPABILITIES)) for (const s of SECTIONS) expect(caps[s.id].note.length).toBeGreaterThan(10);
  });
  it("reads old links", () => {
    expect(sectionFromHash("#posts")).toBe("content");
    expect(sectionFromHash("#an-times")).toBe("times");
    expect(sectionFromHash("#nope")).toBeNull();
  });
});
