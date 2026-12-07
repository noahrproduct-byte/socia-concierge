// Where the active-brand rule is wired, and where it must never be: only paid AI is gated (Noah, 2026-12-06).
// Syncing, snapshots, analytics, insights and publishing keep running for every brand.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("the active-brand rule's reach", () => {
  it("is asked by every scheduled job that pays for AI on its own", () => {
    expect(read("lib/nicheScan/run.ts")).toMatch(/openGate\(svc, "niche_scan"/);
    expect(read("app/api/jobs/niche-scan/route.ts")).toMatch(/refreshDue\(/);
    expect(read("app/api/jobs/niche-scan/route.ts")).not.toMatch(/duePlaybooks|refreshBrand/);
    expect(read("lib/commentAuto.ts")).toMatch(/openGate\(svc, "inbox_drafts"/);
    expect(read("lib/trendWatchServer.ts")).toMatch(/openGate\(svc, "trend_watch"/);
    expect(read("lib/weeklyPlanJob.ts")).toMatch(/openGate\(svc, "weekly_plan"/);
  });

  it("never pauses automatic comment replies: the customer turned them on to work while they are away", () => {
    const src = read("lib/commentAuto.ts");
    expect(src).not.toMatch(/auto_replies/);
    expect(src).not.toMatch(/autoReplies/);
    expect(read("app/(app)/comments/page.tsx")).not.toMatch(/backgroundAi/);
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

  it("is told when a person opens a brand", () => {
    expect(read("app/(app)/layout.tsx")).toMatch(/noteBrandOpened\(ctx\)/);
    expect(read("app/api/workspaces/[id]/route.ts")).toMatch(/noteBrandOpened\(/);
  });
});
