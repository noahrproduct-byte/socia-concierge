import { describe, expect, it } from "vitest";
import { candidatesFromInstagram, candidatesFromPublished, comparable } from "./candidates";
import { sampleVideos } from "./sampling";

const FILE = "https://scontent.cdninstagram.com/v/TEST.mp4";
const reel = (id: string, over: Record<string, unknown> = {}) => ({ id, media_type: "VIDEO", media_product_type: "REELS", timestamp: "2026-11-01T10:00:00+0000", media_url: FILE, like_count: 10, comments_count: 2, ...over });

describe("what Instagram offers the sample", () => {
  it("takes the account's videos, not its photos, with the file when Instagram gives one from its own hosts", () => {
    const out = candidatesFromInstagram([reel("TEST-1"), { id: "TEST-2", media_type: "IMAGE", media_url: FILE }, reel("TEST-3", { media_url: undefined }), reel("TEST-4", { media_url: "https://example.com/x.mp4" })]);
    expect(out.map((c) => [c.ref, c.hasFile])).toEqual([["TEST-1", true], ["TEST-3", false], ["TEST-4", false]]);
    expect(out.every((c) => c.origin === "connected" && c.platform === "instagram")).toBe(true);
  });

  it("uses views when reported, else likes plus comments only when Instagram returned both, and says which number it is", () => {
    const [views, inter, none, likesOnly, commentsOnly, zero] = candidatesFromInstagram([
      reel("TEST-1", { insights: { views: 4200 } }), reel("TEST-2"),
      reel("TEST-3", { like_count: undefined, comments_count: undefined }),
      reel("TEST-4", { like_count: 7, comments_count: undefined }),
      reel("TEST-5", { like_count: undefined, comments_count: 4 }),
      reel("TEST-6", { like_count: 0, comments_count: 0 }),
    ]);
    expect([views.metric, views.metricKind]).toEqual([4200, "views"]);
    expect([inter.metric, inter.metricKind]).toEqual([12, "interactions"]);
    expect([none.metric, none.metricKind]).toEqual([null, null]);
    // One of the two did not come back: adding the other to nothing would count the missing one as zero.
    expect([likesOnly.metric, likesOnly.metricKind]).toEqual([null, null]);
    expect([commentsOnly.metric, commentsOnly.metricKind]).toEqual([null, null]);
    // A real zero is a number.
    expect([zero.metric, zero.metricKind]).toEqual([0, "interactions"]);
  });

  it("a number that is not a count is no number", () => {
    expect(comparable(Number.NaN, 3, 4)).toEqual({ metric: 7, metricKind: "interactions" });
    expect(comparable(-1, null, 4)).toEqual({ metric: null, metricKind: null });
    expect(comparable(undefined, Number.POSITIVE_INFINITY, 4)).toEqual({ metric: null, metricKind: null });
    expect(comparable(0, 3, 4)).toEqual({ metric: 0, metricKind: "views" });
  });

  it("marks a collaborator's post, a favourite, an excluded video and a known kind, and invents none", () => {
    const out = candidatesFromInstagram([reel("TEST-1", { collab_owner: "other" }), reel("TEST-2"), reel("TEST-3"), reel("TEST-4")], {
      favorites: new Set(["TEST-2"]), excluded: new Set(["TEST-3"]), formats: new Map([["TEST-2", "TEST making of"]]),
    });
    expect(out.map((c) => [c.collab, c.favorite, c.excluded, c.format])).toEqual([
      [true, false, false, null], [false, true, false, "TEST making of"], [false, false, true, null], [false, false, false, null],
    ]);
  });

  it("keeps an unreadable date as no date", () => {
    expect(candidatesFromInstagram([reel("TEST-1", { timestamp: "not a date" })])[0].publishedAt).toBeNull();
    expect(candidatesFromInstagram([reel("TEST-1")])[0].publishedAt).toBe("2026-11-01T10:00:00.000Z");
  });
});

describe("platforms that give no file", () => {
  it("are offered as published details only, whatever they are", () => {
    for (const p of ["youtube", "facebook", "tiktok"] as const) {
      const out = candidatesFromPublished(p, [{ id: "TEST-a", views: 900, publishedAt: "2026-10-01T00:00:00Z" }, { id: "TEST-b", interactions: 40 }, { id: "TEST-c" }]);
      expect(out.every((c) => c.hasFile === false && c.platform === p)).toBe(true);
      expect(out.map((c) => [c.metric, c.metricKind])).toEqual([[900, "views"], [40, "interactions"], [null, null]]);
    }
  });

  it("beside Instagram files they are left out with the reason; alone they make a metadata-only sample", () => {
    const ig = candidatesFromInstagram([reel("TEST-1"), reel("TEST-2")]);
    const yt = candidatesFromPublished("youtube", [{ id: "TEST-y1", views: 10 }, { id: "TEST-y2", views: 20 }]);
    const mixed = sampleVideos([...ig, ...yt]);
    expect(mixed.access).toBe("audiovisual");
    expect(mixed.chosen.map((c) => c.ref)).toEqual(["TEST-1", "TEST-2"]);
    expect(mixed.skipped.filter((s) => /Upload it to have it studied/.test(s.reason))).toHaveLength(2);
    expect(sampleVideos(yt).access).toBe("metadata_only");
  });
});
