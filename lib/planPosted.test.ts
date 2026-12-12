import { describe, expect, it } from "vitest";
import { cleanPosted, postUrl, postedByHand, postedFromPlatform, suggestPosts, type OwnPost } from "./planPosted";
import { planStage } from "./planStage";
import { sanitizePlanItems } from "./planItems";

const NOW = new Date("2026-12-12T12:00:00Z");
const post = (id: string, caption: string, days: number): OwnPost => ({ id, caption, timestamp: new Date(NOW.getTime() - days * 86400000).toISOString(), permalink: `https://www.instagram.com/reel/${id}/`, thumb: null, type: "VIDEO" });

describe("Already posted", () => {
  it("accepts only https links to the platforms SOCIA knows", () => {
    expect(postUrl("https://www.instagram.com/reel/abc/")).toBe("https://www.instagram.com/reel/abc/");
    expect(postUrl("https://youtu.be/xyz")).toBe("https://youtu.be/xyz");
    expect(postUrl("http://www.instagram.com/reel/abc/")).toBeNull();
    expect(postUrl("https://evil.example.com/instagram.com")).toBeNull();
    expect(postUrl("not a link")).toBeNull();
  });
  it("records a platform link only with the post it was confirmed against; anything else is the person's report", () => {
    expect(cleanPosted({ source: "platform", mediaId: "1789", url: "https://www.instagram.com/reel/a/", at: NOW.toISOString() })).toMatchObject({ source: "platform", mediaId: "1789" });
    expect(cleanPosted({ source: "platform", url: "https://www.instagram.com/reel/a/" })).toMatchObject({ source: "manual" });
    expect(cleanPosted({ source: "manual", url: "javascript:alert(1)" })).not.toHaveProperty("url");
    expect(cleanPosted({ source: "other" })).toBeNull();
    expect(postedByHand(null, NOW)).toEqual({ at: NOW.toISOString(), source: "manual" });
    expect(postedFromPlatform(post("99", "x", 1), NOW)).toMatchObject({ source: "platform", mediaId: "99", url: "https://www.instagram.com/reel/99/" });
  });
  it("suggests the account's posts that share words with the plan first, and never marks a weak match as likely", () => {
    const out = suggestPosts({ title: "Double crust versus regular", hook: "Which pizza crust wins?" }, [post("a", "Our new menu", 1), post("b", "Double crust pizza, which wins?", 3), post("c", "Sunday hours", 0)]);
    expect(out[0]).toMatchObject({ id: "b", likely: true });
    expect(out.filter((p) => p.likely).map((p) => p.id)).toEqual(["b"]);
    expect(out[1].id).toBe("c");
  });
  it("counts a video posted outside SOCIA as posted, and keeps the mark through a save", () => {
    expect(planStage({ posted: postedByHand(null, NOW) }, null)).toBe(4);
    expect(planStage({}, null)).toBe(1);
    const [item] = sanitizePlanItems([{ day: "Tuesday", concept: "Pie", hook: "Which crust?", format: "Reel", posted: { source: "manual", url: "https://www.instagram.com/reel/a/", at: NOW.toISOString() } }]);
    expect(item.posted).toEqual({ at: NOW.toISOString(), source: "manual", url: "https://www.instagram.com/reel/a/" });
  });
});
