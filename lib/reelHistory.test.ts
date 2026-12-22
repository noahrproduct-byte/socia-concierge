import { describe, it, expect } from "vitest";
import { HISTORY_DAYS, recordReelHistory, reelDayRows, watchColumnsMissing } from "./reelHistory";
import type { IgMediaItem } from "./instagramSync";

const NOW = new Date("2026-11-05T12:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const reel = (id: string, days: number, extra: Partial<IgMediaItem> = {}): IgMediaItem => ({ id, media_type: "VIDEO", timestamp: ago(days), like_count: 40, comments_count: 3, insights: { views: 900, reach: 700, saved: 5 }, ...extra });

describe("a Reel's numbers, kept once a day", () => {
  it("writes one row per recent Reel with only what Instagram reported", () => {
    const rows = reelDayRows("u1", "ig1", [reel("a", 2), reel("b", 10, { insights: { views: 1200 } })], NOW);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ user_id: "u1", ig_user_id: "ig1", media_id: "a", day: "2026-11-05", views: 900, reach: 700, likes: 40, comments: 3, saved: 5, shares: null });
    // A metric Instagram did not return stays null, never 0.
    expect(rows[1]).toMatchObject({ views: 1200, reach: null, saved: null, shares: null });
  });
  it("leaves out photos, collab posts from another account, Reels past their first 30 days, and a Reel with nothing reported", () => {
    const rows = reelDayRows("u1", "ig1", [
      reel("photo", 2, { media_type: "IMAGE" }), reel("collab", 2, { collab_owner: "other" }), reel("old", HISTORY_DAYS + 1),
      { id: "bare", media_type: "VIDEO", timestamp: ago(1) }, { media_type: "VIDEO", timestamp: ago(1), like_count: 2 },
    ], NOW);
    expect(rows).toEqual([]);
  });
  it("keeps the day's first observation, and never throws when the table is missing or the write fails", async () => {
    const calls: unknown[] = [];
    const ok = { from: (t: string) => ({ upsert: async (rows: unknown, opts: unknown) => { calls.push([t, rows, opts]); return { error: null }; } }) };
    expect(await recordReelHistory(ok, "u1", "ig1", [reel("a", 2)], NOW)).toBe(1);
    expect(calls[0]).toMatchObject(["reel_history", [{ media_id: "a" }], { onConflict: "user_id,ig_user_id,media_id,day", ignoreDuplicates: true }]);
    const missing = { from: () => ({ upsert: async () => ({ error: { code: "42P01" } }) }) };
    expect(await recordReelHistory(missing, "u1", "ig1", [reel("a", 2)], NOW)).toBe(0);
    const broken = { from: () => { throw new Error("down"); } };
    expect(await recordReelHistory(broken, "u1", "ig1", [reel("a", 2)], NOW)).toBe(0);
    expect(await recordReelHistory(ok, "u1", null, [reel("a", 2)], NOW)).toBe(0);
  });
});

describe("watch time and skip rate, kept with the day's numbers (stage 5)", () => {
  it("keeps Instagram's watch time (ms) and skip rate (%) when it gave them, and null otherwise", () => {
    const rows = reelDayRows("u1", "ig1", [reel("a", 2, { media_product_type: "REELS", insights: { views: 900, ig_reels_avg_watch_time: 9741.4, reels_skip_rate: 32.44 } }), reel("b", 3)], NOW);
    expect(rows.map((r) => [r.media_id, r.avg_watch_time_ms, r.skip_rate])).toEqual([["a", 9741, 32.4], ["b", null, null]]);
    expect(reelDayRows("u1", "ig1", [reel("c", 2, { insights: { views: 9, reels_skip_rate: 140 } })], NOW)[0].skip_rate).toBeNull();
  });

  it("still writes the rest of the day before supabase/reel-watch-time.sql has run", async () => {
    const calls: Record<string, unknown>[][] = [];
    const before = { from: () => ({ upsert: async (rows: Record<string, unknown>[]) => {
      calls.push(rows);
      return rows.some((r) => "avg_watch_time_ms" in r) ? { error: { code: "PGRST204", message: "Could not find the 'avg_watch_time_ms' column of 'reel_history' in the schema cache" } } : { error: null };
    } }) };
    expect(await recordReelHistory(before, "u1", "ig1", [reel("a", 2, { insights: { views: 900, ig_reels_avg_watch_time: 5000 } })], NOW)).toBe(1);
    expect(calls).toHaveLength(2);
    expect(calls[1][0]).not.toHaveProperty("avg_watch_time_ms");
    expect(calls[1][0]).toMatchObject({ media_id: "a", views: 900 });
  });

  it("tells a missing watch-time column from any other error", () => {
    expect(watchColumnsMissing({ code: "42703", message: "column reel_history.skip_rate does not exist" })).toBe(true);
    expect(watchColumnsMissing({ code: "42P01", message: 'relation "reel_history" does not exist' })).toBe(false);
    expect(watchColumnsMissing({ code: "57014", message: "canceling statement due to statement timeout" })).toBe(false);
  });
});
