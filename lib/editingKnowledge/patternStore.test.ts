// patternStore.ts loadBrandPatterns: another brand's rows are dropped, and nothing is capped in the loader (inventory
// D16: removal.ts caps patterns after the platform filter, on the record). A fake client, no database.

import { describe, expect, it } from "vitest";
import { loadBrandPatterns } from "./patternStore";
import { studyPatterns } from "@/lib/editPatterns/seed";

const MINE = "aaaaaaaa-1111-4000-8000-000000000001";
const THEIRS = "bbbbbbbb-1111-4000-8000-000000000002";

const row = (i: number, workspaceId: string | null) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, workspace_id: workspaceId, key: `test-${i}`, source: "scan", niche: "restaurant",
  category: "pacing", platform: "instagram", technique: "TEST", summary: "TEST", characteristics: {}, applies_to: ["any"], evidence: [],
  observed: { reels: 1, accounts: 1, measured: 0, medianMultiplier: null }, confidence: "low", limitations: [], verified_at: "2026-11-29T00:00:00.000Z",
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fakeSvc = (rows: unknown[]): any => ({ from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: rows, error: null }) }) }) }) });

describe("loadBrandPatterns", () => {
  it("drops another brand's rows and caps nothing, so this brand gets all 45 of its rows", async () => {
    // Newest first: 20 of another brand, then 45 of this brand or of no brand.
    const rows = [...Array.from({ length: 20 }, (_, i) => row(i, THEIRS)), ...Array.from({ length: 45 }, (_, i) => row(100 + i, i % 2 ? MINE : null))];
    const got = await loadBrandPatterns(fakeSvc(rows), "owner", MINE);
    const scanned = got.slice(0, got.length - studyPatterns().length);
    expect(scanned).toHaveLength(45);
    expect(scanned.every((p) => p.workspaceId !== THEIRS)).toBe(true);
  });

  it("throws when the table cannot be read", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const broken: any = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { message: "TEST outage" } }) }) }) }) };
    await expect(loadBrandPatterns(broken, "owner", MINE)).rejects.toThrow("TEST outage");
  });
});
