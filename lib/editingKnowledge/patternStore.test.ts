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
  observed: { reels: 3, accounts: 2, measured: 0, medianMultiplier: null }, confidence: "low", limitations: [], verified_at: "2026-11-29T00:00:00.000Z",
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

  it("leaves out a scan pattern counted from fewer than three Reels: too thin to give a cut", async () => {
    const thin = { ...row(1, MINE), observed: { reels: 2, accounts: 2, measured: 2, medianMultiplier: 2 } };
    const got = await loadBrandPatterns(fakeSvc([thin, row(2, MINE)]), "owner", MINE);
    expect(got.filter((p) => p.source === "scan").map((p) => p.key)).toEqual(["test-2"]);
    expect(got.filter((p) => p.source === "study")).toHaveLength(studyPatterns().length);
  });

  it("a database without reference_ids is read without it, not reported unreadable", async () => {
    const asked: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const before: any = { from: () => ({ select: (cols: string) => { asked.push(cols); return { eq: () => ({ order: async () => (cols.includes("reference_ids") ? { data: null, error: { message: 'column edit_patterns.reference_ids does not exist' } } : { data: [row(1, MINE)], error: null }) }) }; } }) };
    const got = await loadBrandPatterns(before, "owner", MINE);
    expect(got.filter((p) => p.source === "scan").map((p) => [p.key, p.referenceIds])).toEqual([["test-1", []]]);
    expect(asked.map((c) => c.includes("reference_ids"))).toEqual([true, false]);
  });

  it("throws when the table cannot be read", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const broken: any = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { message: "TEST outage" } }) }) }) }) };
    await expect(loadBrandPatterns(broken, "owner", MINE)).rejects.toThrow("TEST outage");
  });
});
