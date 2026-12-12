import { describe, it, expect } from "vitest";
import { linkedPostResults, onePerPost } from "./learning";
import { oppFromRow } from "./types";

const made = (posted: unknown, status = "created") => ({ id: "o1", kind: "process" as const, status: status as "created", posted: oppFromRow({ id: "o1", status, posted, updated_at: "", created_at: "" }).posted });

describe("drafts linked on the Autopilot page", () => {
  it("measures only a post chosen from the brand's own account", () => {
    const got = linkedPostResults([made({ at: "2026-12-12T00:00:00Z", source: "platform", platform: "tiktok", mediaId: "v123", publishedAt: "2026-12-10T09:00:00Z" })]);
    expect(got).toHaveLength(1);
    expect(got[0].d).toMatchObject({ platform: "tiktok", externalPostId: "v123", publishedAt: "2026-12-10T09:00:00.000Z" });
  });
  it("never measures a reported link, a mark without a post, or a draft that isn't made", () => {
    expect(linkedPostResults([made({ source: "manual", url: "https://www.instagram.com/reel/abc/" })])).toEqual([]);
    expect(linkedPostResults([made({ source: "platform" })])).toEqual([]);
    expect(linkedPostResults([made({ source: "platform", platform: "instagram", mediaId: "m1" }, "ready")])).toEqual([]);
    expect(linkedPostResults([made(null)])).toEqual([]);
  });
  it("counts the same post once however many places link it", () => {
    const d = (postId: string, platform: "instagram" | "tiktok", id: string) => ({ kind: "process", d: { postId, platform, status: "published", externalPostId: id, publishedAt: null, permalink: null, deletedAt: null, deletedResult: null } });
    const out = onePerPost([d("a", "instagram", "m1"), d("plan:1:2", "instagram", "m1"), d("b", "tiktok", "m1")]);
    expect(out.map((m) => m.d.postId)).toEqual(["a", "b"]);
  });
  it("reads a missing column as not linked", () => {
    expect(oppFromRow({ id: "o1", status: "created", updated_at: "", created_at: "" }).posted).toBeNull();
  });
});
