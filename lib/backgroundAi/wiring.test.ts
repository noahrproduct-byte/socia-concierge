// Where the active-brand rule is wired, and where it must never be: only paid AI is gated (Noah, 2026-12-06).
// Syncing, snapshots, analytics, insights and publishing keep running for every brand.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("the active-brand rule's reach", () => {
  it("is asked by every scheduled job that pays for AI on its own", () => {
    expect(read("lib/nicheScan/run.ts")).toMatch(/openGate\(svc, "niche_scan"/);
    expect(read("app/api/jobs/niche-scan/route.ts")).toMatch(/refreshDue\(/);
    expect(read("app/api/jobs/niche-scan/route.ts")).not.toMatch(/duePlaybooks|refreshBrand/);
    expect(read("lib/trendWatchServer.ts")).toMatch(/openGate\(svc, "trend_watch"/);
    expect(read("lib/weeklyPlanJob.ts")).toMatch(/openGate\(svc, "weekly_plan"/);
  });

  it("leaves comments entirely alone: nothing that reads, drafts or answers comments uses it", () => {
    const files = [
      ...readdirSync(join(process.cwd(), "lib")).filter((f) => f.startsWith("comment")).map((f) => `lib/${f}`),
      "components/CommentsInbox.tsx", "app/(app)/comments/page.tsx", "app/api/jobs/comment-replies/route.ts",
      ...readdirSync(join(process.cwd(), "app/api/comments")).map((d) => `app/api/comments/${d}/route.ts`),
    ];
    expect(files.length).toBeGreaterThan(5);
    for (const p of files) expect(read(p), p).not.toMatch(/backgroundAi/);
    expect(read("lib/backgroundAi/rule.ts")).not.toMatch(/inbox_drafts|auto_replies/);
  });

  it("never reaches syncing, snapshots, insights or publishing", () => {
    for (const p of [
      "app/api/sync/daily/route.ts", "app/api/sync/instagram/route.ts", "app/api/schedule/publish/route.ts",
      "app/api/jobs/intel-refresh/route.ts", "app/api/jobs/ai-poll/route.ts", "app/api/jobs/studio-purge/route.ts",
      "lib/igSyncJob.ts", "lib/instagramSync.ts", "lib/facebookSync.ts", "lib/tiktokSync.ts", "lib/snapshotJob.ts",
      "lib/platformSnapshots.ts", "lib/youtubeSnapshots.ts", "lib/alertRun.ts", "lib/competitorHistory.ts",
      "lib/publishing/runner.ts", "lib/intel/dailyRun.ts",
    ]) expect(read(p), p).not.toMatch(/backgroundAi/);
  });

  it("reads notes by exact key, never by scanning niche_trends with a wildcard", () => {
    expect(read("lib/backgroundAi/load.ts")).not.toMatch(/\.like\(/);
  });

  it("shows no value for the switch until it is read, and offers a retry when it can't be", () => {
    // Component tests can't run TSX here: the rendering rules are checked in the source.
    const src = read("components/settings/AutomaticAiSwitch.tsx");
    expect(src).toMatch(/useState<boolean \| null>\(initial\?\.on \?\? null\)/);
    expect(src).toMatch(/\{on != null && <Switch /);
    expect(src).toMatch(/Loading this setting\./);
    expect(src).toMatch(/Try again/);
    expect(src).not.toMatch(/j\.on !== false/);
  });

  it("keeps /api/profile from undoing the switch: it merges into the workspace row as saved now", () => {
    const src = read("app/api/profile/route.ts");
    expect(src).toMatch(/from\("workspaces"\)\.select\("brand_detail"\)\.eq\("owner_id", ctx\.ownerId\)\.eq\("id", brandWs\.id\)/);
    expect(src).not.toMatch(/existing = \(brandWs\.brand_detail \?\? \{\}\) as BrandDetail;/);
  });

  it("is told when a person opens a brand", () => {
    expect(read("app/(app)/layout.tsx")).toMatch(/noteBrandOpened\(ctx\)/);
    expect(read("app/api/workspaces/[id]/route.ts")).toMatch(/noteBrandOpened\(/);
  });
});
