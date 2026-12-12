import { describe, expect, it } from "vitest";
import { cleanDismissed, cleanPosted, linkPlatform, matchPosts, plannedDateOf, postKey, postUrl, postedByHand, postedFromPlatform, strongMatch, type OwnPost, type PostPlatform } from "./planPosted";
import { planStage } from "./planStage";
import { sanitizePlanItems } from "./planItems";

const NOW = new Date("2026-12-12T12:00:00Z");
const post = (id: string, caption: string, days: number, platform: PostPlatform = "instagram"): OwnPost => ({ id, platform, caption, timestamp: new Date(NOW.getTime() - days * 86400000).toISOString(), permalink: `https://www.instagram.com/reel/${id}/`, thumb: null, type: "VIDEO" });
const plan = { title: "Double crust versus regular", hook: "Which pizza crust wins?", concept: "Two pies cut live" };

describe("Already posted", () => {
  it("accepts only https links to the four platforms, and knows which one", () => {
    expect(postUrl("https://www.instagram.com/reel/abc/")).toBe("https://www.instagram.com/reel/abc/");
    expect(linkPlatform("https://youtu.be/xyz")).toBe("youtube");
    expect(linkPlatform("https://vm.tiktok.com/abc")).toBe("tiktok");
    expect(linkPlatform("https://fb.watch/abc")).toBe("facebook");
    expect(postUrl("http://www.instagram.com/reel/abc/")).toBeNull();
    expect(postUrl("https://evil.example.com/instagram.com")).toBeNull();
  });
  it("records a platform link only with the post it was confirmed against; anything else is the person's report", () => {
    expect(cleanPosted({ source: "platform", platform: "tiktok", mediaId: "7301", url: "https://www.tiktok.com/@a/video/7301", at: NOW.toISOString() })).toMatchObject({ source: "platform", platform: "tiktok", mediaId: "7301" });
    expect(cleanPosted({ source: "platform", mediaId: "1789", at: NOW.toISOString() })).toMatchObject({ platform: "instagram" });
    expect(cleanPosted({ source: "platform", url: "https://www.instagram.com/reel/a/" })).toMatchObject({ source: "manual", platform: "instagram" });
    expect(cleanPosted({ source: "manual", url: "javascript:alert(1)" })).not.toHaveProperty("url");
    expect(cleanPosted({ source: "other" })).toBeNull();
    expect(postedByHand("https://youtu.be/x", NOW)).toEqual({ at: NOW.toISOString(), source: "manual", platform: "youtube", url: "https://youtu.be/x" });
    expect(postedFromPlatform(post("99", "x", 1, "facebook"), NOW)).toMatchObject({ source: "platform", platform: "facebook", mediaId: "99" });
  });
  it("matches by shared words and date, leaves out taken posts, and asks only about one clear match", () => {
    const posts = [post("a", "Our new menu", 1), post("b", "Double crust pizza, which wins?", 3), post("c", "Sunday hours", 0), post("d", "Double crust pizza again", 2, "tiktok")];
    const out = matchPosts(plan, posts, { plannedAt: NOW });
    expect(out[0]).toMatchObject({ id: "b", likely: true });
    expect(matchPosts(plan, posts, { plannedAt: NOW, taken: new Set(["instagram:b"]) }).map((p) => p.id)).not.toContain("b");
    expect(strongMatch(plan, posts, { plannedAt: NOW })?.id).toBe("b");
    expect(strongMatch(plan, posts, { plannedAt: NOW, dismissed: ["instagram:b"] })?.id).toBe("d");
    expect(strongMatch(plan, [post("x", "Our new menu", 1)], { plannedAt: NOW })).toBeNull();
    // Two shared words but posted weeks away from the plan: not asked.
    expect(strongMatch(plan, [post("y", "Double crust", 40)], { plannedAt: NOW })).toBeNull();
    expect(postKey({ platform: "youtube", id: "v1" })).toBe("youtube:v1");
    // Two equally good posts: left to the person, never guessed.
    expect(strongMatch(plan, [post("p", "Double crust pizza wins", 1), post("q", "Double crust pizza wins again", 1)], { plannedAt: NOW })).toBeNull();
    // A plan for TikTok is not matched to an Instagram post.
    expect(strongMatch({ ...plan, platform: "TikTok" }, [post("r", "Double crust pizza wins", 1)], { plannedAt: NOW })).toBeNull();
  });
  it("puts a plan day on the week it was made for", () => {
    expect(plannedDateOf("2026-12-08T10:00:00", "Friday")?.getDate()).toBe(11); // made Tuesday: this week
    expect(plannedDateOf("2026-12-10T10:00:00", "Monday")?.getDate()).toBe(14); // made Thursday: next week
    expect(plannedDateOf(null, "Friday")).toBeNull();
  });
  it("counts a video posted outside SOCIA as posted, and keeps the mark and dismissed matches through a save", () => {
    expect(planStage({ posted: postedByHand(null, NOW) }, null)).toBe(4);
    const [item] = sanitizePlanItems([{ day: "Tuesday", concept: "Pie", hook: "Which crust?", format: "Reel", posted: { source: "manual", url: "https://www.instagram.com/reel/a/", at: NOW.toISOString() }, postedDismissed: ["instagram:1", "bad key", "tiktok:2"] }]);
    expect(item.posted).toEqual({ at: NOW.toISOString(), source: "manual", platform: "instagram", url: "https://www.instagram.com/reel/a/" });
    expect(item.postedDismissed).toEqual(["instagram:1", "tiktok:2"]);
    expect(cleanDismissed("x")).toBeUndefined();
  });
});
