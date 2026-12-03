// The pure parts of the research server: an Instagram account's Reels compared with the account's own usual, and the
// shared pool kept only when a caption names one of the idea's words.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/anthropic", () => ({ anthropic: {}, effortFor: () => ({}), FAST_MODEL: "fast", MODEL: "main" }));
vi.mock("@/lib/studioClips/refToken", () => ({ signRefUrl: (viewer: string, url: string) => `signed:${viewer}:${url.length}` }));

const { igAccountReels, poolForIdea } = await import("./videoWorkspaceServer");

const media = (over: Record<string, unknown>[]) => over.map((o, i) => ({ id: String(i), caption: `post ${i}`, mediaType: "VIDEO", mediaUrl: null, thumbnailUrl: `https://scontent.cdninstagram.com/t${i}.jpg`, permalink: `https://www.instagram.com/reel/R${i}/`, timestamp: null, likes: null, comments: null, views: null, ...o }));

describe("Instagram Reels read by name", () => {
  it("compares each Reel with the account's median views", () => {
    const a = { username: "founder", name: null, biography: null, profilePicture: null, followers: 1000, mediaCount: 6, media: media([{ views: 1000 }, { views: 2000 }, { views: 2500 }, { views: 3000 }, { views: 12500 }, { mediaType: "IMAGE", views: 50 }]) };
    const r = igAccountReels(a, "viewer");
    expect(r).toHaveLength(5);
    expect(r[4]).toMatchObject({ creator: "@founder", multiplier: 5, basis: "views", format: "Reel", thumb: "https://scontent.cdninstagram.com/t4.jpg" });
  });
  it("falls back to likes, and gives no comparison with fewer than five to compare", () => {
    const likes = igAccountReels({ username: "a", name: null, biography: null, profilePicture: null, followers: null, mediaCount: null, media: media([{ likes: 10 }, { likes: 20 }, { likes: 20 }, { likes: 30 }, { likes: 60 }]) }, "v");
    expect(likes[4]).toMatchObject({ multiplier: 3, basis: "likes" });
    const few = igAccountReels({ username: "a", name: null, biography: null, profilePicture: null, followers: null, mediaCount: null, media: media([{ views: 10 }, { views: 20 }, { views: 30 }, { views: 40 }]) }, "v");
    expect(few.every((x) => x.multiplier == null)).toBe(true);
  });
});

describe("the shared pool, filtered by the idea", () => {
  const pool = [{ title: "Day 3 of building my app", line: null }, { title: "Postpartum update, week 6: daily progress", line: null }, { title: null, line: "My SaaS app hit $1k MRR" }, { title: "Happy apple season", line: null }];
  it("keeps only Reels whose caption names two of the idea's words, as whole words", () => {
    expect(poolForIdea(pool, ["app", "saas", "building", "mrr"]).map((r) => r.title ?? r.line)).toEqual(["Day 3 of building my app", "My SaaS app hit $1k MRR"]);
  });
  it("matches whole words only, symbols included", () => {
    expect(poolForIdea([{ title: "Happy apple season, approach", line: null }], ["app", "season"])).toEqual([]);
    expect(poolForIdea([{ title: "How I hit $10k with my app", line: null }], ["$10k", "app"])).toHaveLength(1);
  });
  it("never lets general words alone bring a Reel in", () => {
    expect(poolForIdea(pool, ["daily", "progress", "update", "app"])).toEqual([]);
  });
});
