import { describe, it, expect } from "vitest";
import { carryBases, observeDay, type TtVideoWithBase } from "./tiktokDaily";
import { buildTikTokAnalytics } from "./metrics/tiktok";
import type { TtVideo } from "./tiktokAuth";

const v = (id: string, views: number | null, createdAt = "2026-11-01T10:00:00Z"): TtVideo => ({ id, createdAt, cover: null, url: null, caption: id, durationSec: 10, views, likes: 5, comments: 1, shares: 0 });
const based = (id: string, views: number, baseViews: number, day: string, at = `${day}T00:10:00Z`): TtVideoWithBase => ({ ...v(id, views), base: { day, at, views: baseViews } });

const DEC10 = new Date("2026-12-10T00:20:00Z");
const LIKES = 172000;

describe("carryBases", () => {
  it("keeps today's base through later syncs and sets a new one on a new day", () => {
    const first = carryBases(null, [v("a", 100)], DEC10);
    expect(first[0].base).toEqual({ day: "2026-12-10", at: DEC10.toISOString(), views: 100 });
    const later = carryBases(first, [v("a", 150)], new Date("2026-12-10T18:00:00Z"));
    expect(later[0].base?.views).toBe(100);
    const nextDay = carryBases(later, [v("a", 190)], new Date("2026-12-11T00:15:00Z"));
    expect(nextDay[0].base).toMatchObject({ day: "2026-12-11", views: 190 });
  });
});

describe("observeDay", () => {
  const prev = [based("a", 140, 100, "2026-12-09"), based("b", 60, 50, "2026-12-09"), based("gone", 10, 5, "2026-12-09")];

  it("sums each listed video's gain since yesterday's first sync", () => {
    const o = observeDay(prev, [v("a", 160), v("b", 70)], LIKES, DEC10);
    expect(o).toMatchObject({ views: 60 + 20, compared: 2, dropped: 1, corrected: 0, since: "2026-12-09T00:10:00Z" });
  });

  it("counts a video posted inside the window from zero, and skips older unseen ones", () => {
    const o = observeDay(prev, [v("a", 160), v("new", 30, "2026-12-09T15:00:00Z"), v("old", 900, "2026-11-01T10:00:00Z")], LIKES, DEC10);
    expect(o.views).toBe(60 + 30);
    expect(o.newVideos).toBe(1);
  });

  it("leaves out a count that went down instead of subtracting it", () => {
    const o = observeDay(prev, [v("a", 90), v("b", 70)], LIKES, DEC10);
    expect(o).toMatchObject({ views: 20, corrected: 1 });
  });

  it("gives nothing across a missed day, on a later sync of the same day, or for withheld zeros", () => {
    expect(observeDay([based("a", 140, 100, "2026-12-08")], [v("a", 200)], LIKES, DEC10).views).toBeNull();
    expect(observeDay([based("a", 140, 100, "2026-12-10")], [v("a", 200)], LIKES, DEC10).views).toBeNull();
    expect(observeDay(null, [v("a", 200)], LIKES, DEC10).views).toBeNull();
    expect(observeDay(prev, [v("a", 0), v("b", 0)], LIKES, DEC10).views).toBeNull();
  });
});

describe("measured views in the TikTok analytics", () => {
  const row = { follower_count: 3876, likes_count: LIKES, videos: [v("a", 100)] };
  it("charts only measured days, blank elsewhere, labelled as measured", () => {
    const d = buildTikTokAnalytics({ row, days: 7, rangeLabel: "Last 7 days", now: new Date("2026-12-10T12:00:00Z"), snapshots: [
      { day: "2026-12-09", followers: 3870, views: 400, source: "tiktok_observed" },
      { day: "2026-12-10", followers: 3876, views: 250, source: "tiktok_observed" },
      { day: "2026-12-08", followers: 3860, views: 999, source: "socia_snapshot" },
    ] });
    expect(d.viewsSeries?.provenance).toBe("snapshot");
    expect(d.viewsSeries?.total).toBe(650);
    expect(d.viewsSeries?.current.filter((p) => p.value != null)).toHaveLength(2);
    expect(d.viewsSeries?.prevTotal).toBeNull();
    expect(d.viewsComplete).toBe(false);
    expect(d.viewsSeries?.note).toMatch(/not reported by TikTok/);
  });
});
