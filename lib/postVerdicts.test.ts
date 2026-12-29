import { describe, expect, it } from "vitest";
import type { PostCard } from "@/lib/overview";
import { captionAsks, postVerdicts, standout } from "./postVerdicts";

const post = (id: string, o: Partial<PostCard> = {}): PostCard => ({
  id, title: id, caption: "", published: "2026-11-01T12:00:00Z", format: "Reel", platform: "instagram", isVideo: true,
  views: 1000, reach: 1000, likes: 40, comments: 10, saves: 5, shares: 5, engagements: 60, multiplier: 1, thumb: null, permalink: null, ...o,
});
/** When Instagram's numbers were read: the posts above were a month old by then. */
const READ = "2026-12-01T00:00:00Z";
const others = ["a", "b", "c", "d", "e"].map((id) => post(id));

describe("standout", () => {
  it("names only posts well off the usual", () => {
    expect(standout(post("x", { multiplier: 2.4 }), READ)?.word).toBe("Breakout");
    expect(standout(post("x", { multiplier: 1.4 }), READ)?.word).toBe("Above usual");
    expect(standout(post("x", { multiplier: 0.4 }), READ)).toEqual({ word: "Below usual", tone: "bad" });
    expect(standout(post("x", { multiplier: 1 }), READ)).toBeNull();
    expect(standout(post("x", { multiplier: null }), READ)).toBeNull();
  });
  it("never calls a post under a week old behind, but still says when it is ahead", () => {
    const young = { published: "2026-11-28T12:00:00Z" };
    expect(standout(post("y", { multiplier: 0.2, ...young }), READ)).toBeNull();
    expect(standout(post("y", { multiplier: 2.4, ...young }), READ)?.word).toBe("Breakout");
    // Exactly a week old when read counts as settled; without a read time the age is unknown.
    expect(standout(post("w", { multiplier: 0.2, published: "2026-11-24T00:00:00Z" }), READ)?.word).toBe("Below usual");
    expect(standout(post("x", { multiplier: 0.2 }), null)).toBeNull();
  });
});

describe("captionAsks", () => {
  it("finds an ask", () => {
    expect(captionAsks("Comment WAREHOUSE and I'll send it")).toBe(true);
    expect(captionAsks("What would you do?")).toBe(true);
    expect(captionAsks("Day 4 at the shop")).toBe(false);
  });
});

describe("postVerdicts", () => {
  it("measures a post against the other posts", () => {
    const v = postVerdicts(post("x", { views: 3000, reach: 3000, engagements: 360, comments: 90, caption: "Comment below" }), [...others, post("x")], READ);
    expect(v.map((r) => r.id)).toEqual(["reach", "reaction", "spread", "ask"]);
    expect(v[0].tone).toBe("good");
    expect(v[0].line).toBe("3× your usual views");
    expect(v[1].tone).toBe("good");
    expect(v[3].tone).toBe("good");
    expect(v[3].line.startsWith("The caption asks for something")).toBe(true);
  });
  it("says so when there is no ask and comments are ordinary", () => {
    const v = postVerdicts(post("x"), others, READ);
    expect(v[3].tone).toBe("bad");
    expect(v[3].line).toContain("No ask in the caption");
  });
  it("claims nothing without enough posts or numbers", () => {
    expect(postVerdicts(post("x"), [post("a")], READ).every((r) => r.tone === "none")).toBe(true);
    const v = postVerdicts(post("x", { views: null, reach: null, saves: null, shares: null }), others, READ);
    expect(v[0].tone).toBe("none");
    expect(v[2].tone).toBe("none");
  });
  // One rule for "your usual views" everywhere (lib/reelPace.ts; docs/team/decisions.md 2026-12-29).
  it("reads views like Home's latest Reels: same kind, own posts, a week or older, this post left out", () => {
    const photos = ["p1", "p2", "p3", "p4", "p5"].map((id) => post(id, { isVideo: false, format: "Photo", views: 100 }));
    const collab = post("c", { views: 90_000, collabWith: "bigaccount" });
    const young = post("y", { views: 90_000, published: "2026-11-28T12:00:00Z" });
    const all = [...others, ...photos, collab, young];
    // A Reel is measured against the five own Reels of 1,000, not the photos, the collab or the three-day-old one.
    expect(postVerdicts(post("x", { views: 2300 }), [...all, post("x", { views: 2300 })], READ)[0]).toMatchObject({ tone: "good", line: "2.3× your usual views" });
    // A photo post is measured against photo posts.
    expect(postVerdicts(post("p0", { isVideo: false, format: "Photo", views: 100 }), all, READ)[0]).toMatchObject({ tone: "ok", line: "About your usual views" });
    // Its own number never counts toward its usual.
    expect(postVerdicts(post("a", { views: 50_000 }), [post("a", { views: 50_000 }), ...others.slice(1), post("f")], READ)[0].line).toBe("50× your usual views");
  });
  it("never calls a post under a week old behind, and says so when it is already ahead", () => {
    const slow = postVerdicts(post("y", { views: 10, published: "2026-11-28T12:00:00Z" }), others, READ)[0];
    expect(slow).toMatchObject({ tone: "none", line: "Under a week old, too early to compare its views." });
    const fast = postVerdicts(post("y", { views: 4000, published: "2026-11-28T12:00:00Z" }), others, READ)[0];
    expect(fast).toMatchObject({ tone: "good", line: "4× your usual views already" });
  });
  it("gives no views reading for a collab post, without a read time, or with fewer than five to compare", () => {
    expect(postVerdicts(post("c", { views: 90_000, collabWith: "bigaccount" }), others, READ)[0]).toMatchObject({ tone: "none", line: "Another account published this one, so it isn't compared with your usual views." });
    expect(postVerdicts(post("x"), others, null)[0]).toMatchObject({ tone: "none", line: "Sync Instagram to compare its views with your usual." });
    expect(postVerdicts(post("x"), others.slice(0, 4), READ)[0]).toMatchObject({ tone: "none", line: "Needs 5 other Reels a week or older to compare against." });
  });
});
