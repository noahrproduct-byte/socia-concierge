import { afterEach, describe, expect, it, vi } from "vitest";

const updates: { table: string; set: unknown; column: string; keys: string[] }[] = [];
let fail = false;
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      update: (set: unknown) => ({ in: async (column: string, keys: string[]) => { updates.push({ table, set, column, keys }); return { error: fail ? { message: "down" } : null }; } }),
    }),
  }),
}));

afterEach(() => { delete process.env.LIBRARY_WRITE; updates.length = 0; fail = false; vi.resetModules(); });

const reel = (code: string, frameFailure: string | null) => ({ url: `https://www.instagram.com/reel/${code}/`, frameFailure });

describe("what a failed fetch says about a Reel (E2)", () => {
  it("only an expired link and a missing video are facts about the Reel", async () => {
    const { availabilityFromFailure } = await import("./publicReels");
    expect(availabilityFromFailure("link_expired")).toBe("link_expired");
    expect(availabilityFromFailure("not_found")).toBe("gone");
    for (const f of ["timeout", "unreadable", "no_ffmpeg", "bad_host", "no_file", null, undefined]) expect(availabilityFromFailure(f)).toBeNull();
  });

  it("writes nothing unless LIBRARY_WRITE is 1", async () => {
    const { recordFetchFailures } = await import("./publicReels");
    expect(await recordFetchFailures([reel("AbC123xyz", "link_expired")])).toBe(0);
    expect(updates).toHaveLength(0);
  });

  it("changes only availability, by the shared key, once per Reel, and leaves the rest alone", async () => {
    process.env.LIBRARY_WRITE = "1";
    const { recordFetchFailures } = await import("./publicReels");
    const n = await recordFetchFailures([
      reel("AbC123xyz", "link_expired"), reel("AbC123xyz", "link_expired"), reel("GoneReel99", "not_found"),
      reel("Slow000001", "timeout"), reel("NoFile0001", "no_file"), reel("Fine000001", null),
      { url: "https://example.com/video", frameFailure: "link_expired" },
    ]);
    expect(n).toBe(2);
    expect(updates).toEqual([
      { table: "public_reels", set: { availability: "link_expired" }, column: "video_key", keys: ["ig:AbC123xyz"] },
      { table: "public_reels", set: { availability: "gone" }, column: "video_key", keys: ["ig:GoneReel99"] },
    ]);
  });

  it("never throws when the write fails", async () => {
    process.env.LIBRARY_WRITE = "1";
    fail = true;
    const { recordFetchFailures } = await import("./publicReels");
    expect(await recordFetchFailures([reel("AbC123xyz", "link_expired")])).toBe(0);
  });
});
