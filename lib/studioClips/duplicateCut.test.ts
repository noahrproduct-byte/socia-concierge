import { describe, expect, it } from "vitest";
import { copiedCutRow, COPY_IDX_BASE, nextCopyIdx } from "./duplicateCut";
import { isOwnCutIdx } from "./server";

describe("duplicate a cut", () => {
  it("picks a free index that never collides with the manual cut, single-clip cuts or SOCIA's posts", () => {
    expect(nextCopyIdx([-1, 0, 1, 2, -1000, -1001])).toBe(COPY_IDX_BASE);
    expect(nextCopyIdx([-100_000, -100_001])).toBe(-100_002);
    expect(isOwnCutIdx(nextCopyIdx([]))).toBe(true);
  });

  it("copies the content into the same project and links no render or post", () => {
    const row = copiedCutRow({ project_id: "p1", edl: { segments: [{ clipId: "c1" }], text: [], audio: [], caption: "Hi" } as never, guide: [{ step: 1 }], caption: "Hi" }, "owner", "ws", -100_000, "2026-12-12T00:00:00Z");
    expect(row).toMatchObject({ project_id: "p1", user_id: "owner", workspace_id: "ws", opportunity_idx: -100_000, caption: "Hi", model: "copy", edl_history: [] });
    for (const k of ["post_id", "render_path", "render_status", "rendered_at", "scheduled_at", "status"]) expect(row).not.toHaveProperty(k);
    expect((row.edl as { segments: { clipId: string }[] }).segments[0].clipId).toBe("c1");
  });
});
