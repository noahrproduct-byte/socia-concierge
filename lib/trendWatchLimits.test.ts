import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("Trending's spending limits", () => {
  it("default to Noah's ceilings and can be changed by environment variable without new code", async () => {
    vi.resetModules();
    const { TREND_LIMITS } = await import("./trendWatchLimits");
    expect(TREND_LIMITS).toMatchObject({ autoPerBrandDay: 5, autoPerAccountDay: 10, manualPerRefresh: 5, maxAttempts: 2 });
    vi.stubEnv("TREND_AUTO_PER_BRAND_DAY", "3");
    vi.stubEnv("TREND_GLOBAL_USD_DAY", "nonsense");
    vi.resetModules();
    const again = (await import("./trendWatchLimits")).TREND_LIMITS;
    expect(again.autoPerBrandDay).toBe(3);
    expect(again.globalUsdDay).toBe(15);
    vi.unstubAllEnvs();
  });
});

describe("trend-watch.sql", () => {
  const sql = readFileSync(join(__dirname, "..", "supabase", "trend-watch.sql"), "utf8");
  it("keeps automatic discovery off until the customer turns it on", () => {
    expect(sql).toMatch(/auto boolean not null default false/);
  });
  it("is service-role only and holds no brand data in the shared watches", () => {
    expect(sql).toMatch(/alter table public\.reel_watches enable row level security/);
    expect(sql).toMatch(/alter table public\.trend_discovery enable row level security/);
    expect(sql).not.toMatch(/create policy/i);
    const watches = sql.slice(sql.indexOf("create table if not exists public.reel_watches"), sql.indexOf("create index if not exists reel_watches_watched"));
    expect(watches).not.toMatch(/owner_id|user_id|workspace|brand/);
  });
});

describe("the routes", () => {
  const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
  it("lets only the owner or an admin change the setting, and keeps refreshes behind a cooldown and a daily number", () => {
    expect(read("app/api/discover/trending/settings/route.ts")).toMatch(/can\(ctx, "manage_workspace"\)/);
    const refresh = read("app/api/discover/trending/refresh/route.ts");
    expect(refresh).toMatch(/startManual\(/);
    expect(refresh).toMatch(/undoManual\(/);
    expect(refresh).toMatch(/manualRefreshesPerAccountDay/);
    expect(refresh).not.toMatch(/import [^\n]*(credit|meter|usage)/i);
  });
});
