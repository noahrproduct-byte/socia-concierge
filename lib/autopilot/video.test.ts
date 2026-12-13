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
    expect(route).toMatch(/if \(await autopilotMade\(ctx\.client, ctx\.ownerId, row\.project_id\)\) return NextResponse\.json\(\{ path, usage: null \}\);/);
    expect(route.indexOf("autopilotMade(ctx.client")).toBeLessThan(route.indexOf("handOverCut(ctx.client"));
    expect(route).toMatch(/autopilotMade\(ctx\.client, ctx\.ownerId, row\.project_id\)\) return NextResponse\.json\(\{ ok: true, refunded: false \}\)/);
    expect(route).toMatch(/autopilot === "video"/);
  });
  it("the card renders through the editor's shared renderBuild and keeps the file through the editor's own routes", () => {
    const card = src("components/autopilot/AutopilotVideo.tsx");
    expect(card).toMatch(/renderBuild\(data,/);
    expect(card).toMatch(/\/api\/studio\/builds\/\$\{buildId\}\/export/);
    expect(card).toMatch(/\/api\/studio\/builds\/\$\{buildId\}\/draft/);
    expect(card).not.toMatch(/\/publish|scheduled_at|status: "scheduled"/);
  });
  it("a Calendar draft is not 'published through SOCIA'", () => {
    expect(src("app/api/autopilot/route.ts")).toMatch(/const GOING_OUT = new Set\(\["scheduled", "publishing", "published"\]\)/);
  });
});
