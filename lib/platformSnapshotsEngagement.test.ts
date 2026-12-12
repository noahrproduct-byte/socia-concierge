import { describe, it, expect } from "vitest";
import { writePlatformSnapshot, readPlatformSnapshots } from "./platformSnapshots";

// A stand-in database whose table lacks the engagement columns until `hasColumns`.
function fakeDb(hasColumns: boolean) {
  const writes: Record<string, unknown>[] = [];
  const selects: string[] = [];
  return {
    writes, selects,
    from: () => ({
      upsert: async (row: Record<string, unknown>) => {
        if (!hasColumns && ("likes" in row || "comments" in row || "shares" in row)) return { error: { message: "column does not exist" } };
        writes.push(row);
        return { error: null };
      },
      select: (cols: string) => {
        selects.push(cols);
        type Q = { eq: () => Q; order: () => Promise<{ data: unknown; error: unknown }> };
        const q: Q = { eq: () => q, order: async () => (!hasColumns && /likes/.test(cols) ? { data: null, error: { message: "no column" } } : { data: [{ day: "2026-12-10", followers: 5 }], error: null }) };
        return q;
      },
    }),
  };
}

const ROW = { user_id: "u", platform: "tiktok", account_id: "a", day: "2026-12-10" };

describe("TikTok engagement snapshot columns", () => {
  it("writes them when the columns exist", async () => {
    const db = fakeDb(true);
    expect(await writePlatformSnapshot(db, ROW, { followers: 5, views: 10, likes: 3, comments: 1, shares: 0, source: "tiktok_observed" })).toBe(true);
    expect(db.writes[0]).toMatchObject({ likes: 3, comments: 1, shares: 0, views: 10 });
  });

  it("still records followers and views before the SQL has run, without the new columns", async () => {
    const db = fakeDb(false);
    expect(await writePlatformSnapshot(db, ROW, { followers: 5, views: 10, likes: 3, comments: 1, shares: 0, source: "tiktok_observed" })).toBe(true);
    expect(db.writes).toHaveLength(1);
    expect(db.writes[0]).not.toHaveProperty("likes");
    expect(db.writes[0]).toMatchObject({ followers: 5, views: 10 });
  });

  it("reads followers history before the SQL has run instead of returning nothing", async () => {
    const rows = await readPlatformSnapshots(fakeDb(false), "u", "tiktok", "a");
    expect(rows).toHaveLength(1);
  });
});
