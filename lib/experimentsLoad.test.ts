import { describe, it, expect } from "vitest";
import { reelWeeks } from "./experimentsLoad";

// A Reel read seven days after it went out, as the daily sync keeps it in reel_history.
const row = (media_id: string, extra: Record<string, unknown> = {}) => ({
  media_id, posted_at: "2026-12-01T12:00:00Z", retrieved_at: "2026-12-08T12:00:00Z", likes: 40, comments: 3, saved: 5, shares: 2, ...extra,
});

/** A reel_history reader that answers `answer(columns asked, call number)`. */
function client(answer: (cols: string, n: number) => { data: unknown[] | null; error: unknown }) {
  const asked: string[] = [];
  return {
    asked,
    from: () => ({
      select: (cols: string) => {
        asked.push(cols);
        const n = asked.length;
        const end = { limit: async () => answer(cols, n) };
        return { eq: () => ({ in: () => end }) };
      },
    }),
  };
}

describe("each Reel's week from reel_history, with watch time once the SQL has run (stage 5)", () => {
  it("reads watch time and skip rate beside the interactions", async () => {
    const c = client(() => ({ data: [row("a", { avg_watch_time_ms: 9741, skip_rate: 32.4 })], error: null }));
    expect(await reelWeeks(c, "u", ["a"])).toEqual(new Map([["a", { value: 50, watchMs: 9741, skipRate: 32.4 }]]));
    expect(c.asked[0]).toContain("avg_watch_time_ms");
  });

  it("before supabase/reel-watch-time.sql: reads the rest as before, and keeps asking without the new columns", async () => {
    const ids = Array.from({ length: 31 }, (_, i) => `r${i}`);
    const c = client((cols) => (cols.includes("avg_watch_time_ms")
      ? { data: null, error: { code: "42703", message: "column reel_history.avg_watch_time_ms does not exist" } }
      : { data: [row("r0")], error: null }));
    expect(await reelWeeks(c, "u", ids)).toEqual(new Map([["r0", { value: 50, watchMs: null, skipRate: null }]]));
    expect(c.asked).toHaveLength(3);
    expect(c.asked.slice(1).every((cols) => !cols.includes("avg_watch_time_ms"))).toBe(true);
  });

  it("still reads nothing when the table is missing, and still fails on any other error", async () => {
    expect(await reelWeeks(client(() => ({ data: null, error: { code: "42P01", message: 'relation "reel_history" does not exist' } })), "u", ["a"])).toEqual(new Map());
    await expect(reelWeeks(client(() => ({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } })), "u", ["a"])).rejects.toBeTruthy();
  });
});
