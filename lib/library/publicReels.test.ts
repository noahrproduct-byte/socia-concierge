import { afterEach, describe, expect, it, vi } from "vitest";
import type { IgCompetitorPost } from "@/lib/igCompetitorData";

const upserts: { table: string; rows: unknown[]; opts: unknown }[] = [];
let fail = false;
let hasClient = true;
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => (hasClient ? { from: (table: string) => ({ upsert: async (rows: unknown[], opts: unknown) => { upserts.push({ table, rows, opts }); return { error: fail ? { message: 'relation "public_reels" does not exist' } : null }; } }) } : null),
}));

const at = new Date("2026-12-21T12:00:00Z");
const post = (code: string, over: Partial<IgCompetitorPost> = {}): IgCompetitorPost => ({
  permalink: `https://www.instagram.com/reel/${code}/`, caption: "Wood fired pizza night", thumbnail: null, likes: 100, comments: 10,
  timestamp: "2026-12-10T10:00:00+0000", mediaType: "VIDEO", views: 1000, video: "https://scontent.cdninstagram.com/v/x.mp4?oe=1", ...over,
} as IgCompetitorPost);
const five = (views = [1000, 2000, 3000, 4000, 5000]) => views.map((v, i) => post(`CodeA${i}xyz`, { views: v }));

afterEach(() => { delete process.env.LIBRARY_WRITE; upserts.length = 0; fail = false; hasClient = true; vi.resetModules(); });

describe("the shared record of a public Reel (R1.1)", () => {
  it("writes one row per video with its key, numbers and the creator's usual, and never the signed video link", async () => {
    const { publicReelRows } = await import("./publicReels");
    const rows = publicReelRows({ handle: "@PizzaPlace" }, [...five(), post("PhotoOne1", { mediaType: "IMAGE" })], at);
    expect(rows).toHaveLength(5);
    expect(rows[4]).toMatchObject({
      video_key: "ig:CodeA4xyz", platform: "instagram", url: "https://www.instagram.com/reel/CodeA4xyz/", account_handle: "pizzaplace",
      views: 5000, availability: "ok", multiplier: 1.67, perf_basis: "views", perf_confidence: "high", flags: [],
      baseline: { metric: "views", median: 3000, sample: 5 },
    });
    expect(JSON.stringify(rows)).not.toContain("cdninstagram");
    expect(rows[0]).not.toHaveProperty("first_seen_at");
  });
  it("keeps a missing number as null, never zero, and gives no multiplier without five measured posts", async () => {
    const { publicReelRows } = await import("./publicReels");
    const rows = publicReelRows({ handle: "a" }, [post("CodeB1xyz", { views: null, likes: null, comments: null }), post("CodeB2xyz")], at);
    expect(rows[0]).toMatchObject({ views: null, likes: null, comments: null, multiplier: null, perf_basis: null, perf_confidence: null, baseline: null });
    expect(rows[1].multiplier).toBeNull();
  });
  it("falls back to likes and comments as a weaker basis", async () => {
    const { publicReelRows } = await import("./publicReels");
    const rows = publicReelRows({ handle: "a" }, five().map((p, i) => ({ ...p, views: null, likes: 100 * (i + 1), comments: 0 })), at);
    expect(rows[4]).toMatchObject({ multiplier: 1.67, perf_basis: "likes_comments", perf_confidence: "low" });
  });
  it("marks a video Meta gave no file for, flags bait, and counts a repeated link once", async () => {
    const { publicReelRows } = await import("./publicReels");
    const rows = publicReelRows({ handle: "a" }, [post("CodeC1xyz", { video: null }), post("CodeC2xyz", { caption: "GIVEAWAY! Tag 2 friends to win" }), post("CodeC2xyz")], at);
    expect(rows.map((r) => [r.video_key, r.availability, r.flags])).toEqual([["ig:CodeC1xyz", "no_file", []], ["ig:CodeC2xyz", "ok", ["giveaway"]]]);
  });
  it("writes nothing unless LIBRARY_WRITE is 1", async () => {
    const { recordPublicReels } = await import("./publicReels");
    expect(await recordPublicReels({ handle: "a" }, five(), at)).toBe(0);
    expect(upserts).toHaveLength(0);
  });
  it("upserts by video key when on, and goes quiet after a failure", async () => {
    process.env.LIBRARY_WRITE = "1";
    const { recordPublicReels } = await import("./publicReels");
    expect(await recordPublicReels({ handle: "a" }, five(), at)).toBe(5);
    expect(upserts[0]).toMatchObject({ table: "public_reels", opts: { onConflict: "video_key" } });
    fail = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await recordPublicReels({ handle: "a" }, five(), at)).toBe(0);
    fail = false;
    expect(await recordPublicReels({ handle: "a" }, five(), at)).toBe(0);
    expect(upserts).toHaveLength(2);
    warn.mockRestore();
  });
});
