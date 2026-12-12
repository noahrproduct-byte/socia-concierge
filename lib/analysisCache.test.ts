import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fakeCacheTable } from "./analysisCache.testkit";

vi.mock("@/lib/events", () => ({ trackEvent: async () => undefined }));

import { ANALYSIS_CACHE_MAX_AGE_MS, ANALYSIS_CACHE_PREFIXES, ownerKey, pruneAnalysisCache, subjectOf } from "./analysisCache";

const OWNER = "11111111-1111-4111-8111-111111111111";
const now = new Date("2026-12-07T03:30:00Z");
const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString();

describe("the analysis cache", () => {
  it("prunes every prefix's rows past 30 days, and nothing else", async () => {
    const t = fakeCacheTable();
    const put = (k: string, daysAgo: number) => t.rows.set(k, { niche: k, data: {}, updated_at: at(daysAgo) });
    put(`cover-style:v1-a:${OWNER}:ig:AAAAA1`, 31);
    put(`cover-style:v1-a:${OWNER}:ig:AAAAA2`, 29);
    put(`ref-breakdown:v1-b:${OWNER}:default:0123456789abcdef:ig:AAAAA1`, 40);
    put(`ref-breakdown:v0-old:${OWNER}:default:0123456789abcdef:file:${"a".repeat(64)}`, 30.5);
    put(`${OWNER}:coffee`, 400);
    put(`saved:${OWNER}`, 400);
    expect(await pruneAnalysisCache(t.svc, now)).toEqual([]);
    expect([...t.rows.keys()].sort()).toEqual([`${OWNER}:coffee`, `cover-style:v1-a:${OWNER}:ig:AAAAA2`, `saved:${OWNER}`].sort());
    expect(t.calls.deletes).toBe(ANALYSIS_CACHE_PREFIXES.length);
    expect(ANALYSIS_CACHE_MAX_AGE_MS).toBe(30 * 86_400_000);
  });

  it("says which prefixes it could not prune", async () => {
    expect(await pruneAnalysisCache(null, now)).toEqual([...ANALYSIS_CACHE_PREFIXES]);
  });

  it("runs from the nightly studio-purge job, which is scheduled daily", () => {
    const route = readFileSync(join(process.cwd(), "app/api/jobs/studio-purge/route.ts"), "utf8");
    expect(route).toMatch(/await pruneAnalysisCache\(svc\)/);
    const cron = readFileSync(join(process.cwd(), "supabase/studio-purge-cron.sql"), "utf8");
    expect(cron).toMatch(/'\d+ \d+ \* \* \*'/);
    expect(cron).toMatch(/api\/jobs\/studio-purge/);
  });

  it("keys are the owner's, with every part held to a strict pattern", () => {
    expect(ownerKey("cover-style", "v1-a", OWNER, [], subjectOf({ code: "AAAAA1" }))).toBe(`cover-style:v1-a:${OWNER}:ig:AAAAA1`);
    expect(subjectOf({ code: "../x" })).toBeNull();
    expect(subjectOf({ code: "a:b%c" })).toBeNull();
    expect(subjectOf({ fingerprint: "XYZ" })).toBeNull();
    expect(ownerKey("cover-style", "v1-a", "not-a-uuid", [], "ig:AAAAA1")).toBeNull();
    expect(ownerKey("cover-style", "v1-a", OWNER, ["a:b"], "ig:AAAAA1")).toBeNull();
    expect(ownerKey("cover-style", "v1-a", OWNER, [], "ig:AA%")).toBeNull();
  });
});
