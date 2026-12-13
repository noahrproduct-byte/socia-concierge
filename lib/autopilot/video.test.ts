import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { madeVideo } from "./video";

const src = (p: string) => readFileSync(p, "utf8");
const row = (o: Partial<{ render_path: string | null; render_status: string | null; rendered_at: string | null; updated_at: string | null }> = {}) => ({
  render_path: "u/1/build.mp4", render_status: "done", rendered_at: "2026-12-13T10:00:00.000Z", updated_at: "2026-12-13T10:00:01.000Z", ...o,
});

describe("the made video's kept file", () => {
  it("is shown only when a file was made and kept", () => {
    expect(madeVideo(row(), "https://x/f.mp4")).toEqual({ url: "https://x/f.mp4", renderedAt: "2026-12-13T10:00:00.000Z", older: false });
    expect(madeVideo(row({ render_path: null }), "https://x/f.mp4")).toBeNull();
    expect(madeVideo(row(), null)).toBeNull();
    expect(madeVideo(row({ render_status: "failed" }), "https://x/f.mp4")).toBeNull();
  });
  it("says so when the cut was edited after the file was made, and claims nothing without the dates", () => {
    expect(madeVideo(row({ updated_at: "2026-12-13T11:00:00.000Z" }), "u")?.older).toBe(true);
    expect(madeVideo(row({ rendered_at: null, updated_at: null }), "u")?.older).toBe(false);
  });
});

describe("making the file of a video Autopilot made costs nothing more", () => {
  const route = src("app/api/studio/builds/[id]/export/route.ts");
  it("the export never counts it, and a failed export gives back nothing it didn't take", () => {
    expect(route).toMatch(/if \(await isAutopilotBuild\(ctx\.client, ctx\.ownerId, id\)\) return NextResponse\.json\(\{ path, usage: null \}\);/);
    expect(route.indexOf("isAutopilotBuild(ctx.client")).toBeLessThan(route.indexOf("handOverCut(ctx.client"));
    expect(route).toMatch(/isAutopilotBuild\(ctx\.client, ctx\.ownerId, id\)\) return NextResponse\.json\(\{ ok: true, refunded: false \}\)/);
    expect(src("lib/studioClips/cutMeter.ts")).toMatch(/from\("autopilot_opportunities"\)\.select\("id"\)\.eq\("user_id", ownerId\)\.eq\("build_id", buildId\)/);
  });
  it("opening its cut (the card making the file, or the editor) never counts a build again", () => {
    const get = src("app/api/studio/builds/[id]/route.ts");
    expect(get).toMatch(/if \(manual \|\| !\(await isAutopilotBuild\(ctx\.client, ctx\.ownerId, id\)\)\) \{\s*const handed = await handOverCut/);
  });
  it("the card renders through the shared renderBuild and keeps the file with the video, never as a Calendar post", () => {
    const card = src("components/autopilot/AutopilotVideo.tsx");
    expect(card).toMatch(/renderBuild\(data,/);
    expect(card).toMatch(/\/api\/studio\/builds\/\$\{buildId\}\/export/);
    expect(card).toMatch(/action: "keep_file"/);
    expect(card).not.toMatch(/\/draft`|\/publish|scheduled_at|status: "scheduled"/);
    const keep = src("app/api/autopilot/opportunities/[id]/route.ts");
    const block = keep.slice(keep.indexOf('if (action === "keep_file")'), keep.indexOf('if (action === "link_post" || action === "unlink_post")'));
    expect(block).toMatch(/verifyExportPath\(path, viewerId, opp\.buildId\)/);
    expect(block).not.toMatch(/scheduled_posts|post_id/);
  });
  it("one rule for 'going out through SOCIA' (never a Calendar draft), used by the page, link_post and the results", () => {
    expect(src("lib/autopilot/goingOut.ts")).toMatch(/new Set\(\["scheduled", "publishing", "published"\]\)/);
    expect(src("app/api/autopilot/route.ts")).toMatch(/buildsGoingOut\(/);
    expect(src("app/api/autopilot/opportunities/[id]/route.ts")).toMatch(/buildsGoingOut\(svc, ctx\.ownerId, \[opp\.buildId\]\)/);
    expect(src("lib/autopilot/learning.ts")).toMatch(/filter\(\(b\) => goesOut\(statusOf\.get\(b\.post_id\)\)\)/);
  });
});

import { goesOut } from "./goingOut";
describe("going out through SOCIA", () => {
  it("is scheduled, publishing or published; never a draft, failed, cancelled or unknown post", () => {
    for (const st of ["scheduled", "publishing", "published"]) expect(goesOut(st)).toBe(true);
    for (const st of ["draft", "failed", "cancelled", null, undefined, ""]) expect(goesOut(st)).toBe(false);
  });
});
