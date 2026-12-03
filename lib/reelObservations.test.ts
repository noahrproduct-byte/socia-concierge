import { describe, expect, it } from "vitest";
import { observationRows } from "./reelObservations";
import { recentFromRows } from "./discoverTrending";

const NOW = new Date("2026-12-02T13:17:00Z");
const post = (code: string, daysOld: number, views: number | null, over: Record<string, unknown> = {}) => ({
  permalink: `https://www.instagram.com/reel/${code}/`, caption: `Reel ${code}`, thumbnail: null, likes: 10, comments: 1,
  timestamp: new Date(NOW.getTime() - daysOld * 86_400_000).toISOString(), mediaType: "VIDEO", views, ...over,
});

describe("Reel observations", () => {
  it("keeps recent Reels only, one per Reel, in a six-hour window", () => {
    const rows = observationRows("Pizza", [post("A1234", 1, 500), post("A1234", 1, 600), post("B1234", 40, 900), post("C1234", 2, null, { likes: null, comments: null }), post("D1234", 2, 5, { mediaType: "IMAGE" })], NOW);
    expect(rows.map((r) => r.reel_key)).toEqual(["A1234"]);
    expect(rows[0]).toMatchObject({ handle: "pizza", views: 500, bucket: "2026-12-02T12:00:00.000Z" });
  });
  it("counts every read of an account, by any brand at any time, as a reading of its Reels", () => {
    const media1 = [post("R1234", 2, 10_000)];
    const media2 = [post("R1234", 2, 30_000)];
    const rows = [
      { handle: "pizza", display_name: "Pizza", profile_picture: null, followers: 1, media: media1, fetched_at: "2026-12-01T10:00:00Z" },
      { handle: "pizza", display_name: "Pizza", profile_picture: null, followers: 1, media: media2, fetched_at: "2026-12-02T10:00:00Z" },
    ];
    const kept = new Map([["R1234", [{ at: "2026-12-01T10:00:20Z", views: 10_000, likes: null, comments: null }]]]);
    const pool = recentFromRows(rows as never, kept, NOW);
    expect(pool.obs.get("R1234")!.map((o) => o.views)).toEqual([10_000, 30_000]);
    expect(pool.reels).toHaveLength(1);
    expect(pool.reels[0].views).toBe(30_000);
  });
});
