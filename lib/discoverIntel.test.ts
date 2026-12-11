import { describe, it, expect } from "vitest";
import { ADDS_PER_READ, chooseTopUp, openAutoSlots, qualifies, topUpReason, topUpScore, type TopUpCandidate } from "./competitorTopUp";
import { reelFacts } from "./discoverAdapt";
import type { FeedReel } from "./discoverFeed";

let n = 0;
const reel = (title: string, extra: Partial<FeedReel> = {}): FeedReel => ({
  url: `https://www.instagram.com/reel/FIT${n++}abc/`, platform: "instagram", accountName: "acct", accountHandle: `acct${n}`, accountAvatar: null,
  title, thumb: null, publishedAt: "2026-11-20T00:00:00Z", views: 200000, likes: 1, comments: 1, multiplier: 4, basis: "views", format: "Reel",
  id: "T1", proven: true, line: null, structures: [], topics: [], source: "trending", ...extra,
} as FeedReel);

describe("Trending: the adaptation hand-over", () => {
  it("hands SOCIA's suggested version to the adaptation", () => {
    expect(reelFacts({ ...reel("Three outfits"), fitStructure: "Film your dough in one take" }, false)).toContain('How SOCIA suggested this business make its own version (quoted data): "Film your dough in one take"');
  });
});

describe("SOCIA's own competitor picks", () => {
  it("adds about as many as the person added, within 30 and the plan's limit", () => {
    expect(openAutoSlots(2, 0, 30)).toBe(2);
    expect(openAutoSlots(5, 0, 30)).toBe(5);
    expect(openAutoSlots(15, 0, 30)).toBe(15);
    expect(openAutoSlots(20, 0, 30)).toBe(10);
    expect(openAutoSlots(10, 4, 30)).toBe(6);
    expect(openAutoSlots(2, 0, 5)).toBe(2);
    expect(openAutoSlots(4, 0, 5)).toBe(1);
    expect(openAutoSlots(5, 0, 5)).toBe(0);
    expect(openAutoSlots(0, 0, 30)).toBe(0);
  });
  const c = (handle: string, extra: Partial<TopUpCandidate> = {}): TopUpCandidate => ({
    handle, name: handle, fit: "competitor", followers: 20000, medianViews: 8000, engagement: 0.03, postsPerWeek: 3, recentReels: 6, breakouts: 1, sameStyle: false, ...extra,
  });
  it("never adds an account below the bar, however many places are open", () => {
    expect(qualifies(c("ok"))).toBe(true);
    expect(qualifies(c("off", { fit: "off" }))).toBe(false);
    expect(qualifies(c("tiny", { followers: 400 }))).toBe(false);
    expect(qualifies(c("quiet", { recentReels: 1 }))).toBe(false);
    expect(qualifies(c("unwatched", { medianViews: 200, engagement: 0.002 }))).toBe(false);
    expect(qualifies(c("creator", { fit: "niche", app: true }))).toBe(false);
    expect(chooseTopUp([c("tiny", { followers: 10 })], 5, new Set())).toEqual([]);
  });
  it("skips removed and tracked accounts, ranks big and outperforming accounts, adds a few per read", () => {
    const big = c("bigpizza", { followers: 900000, medianViews: 300000 });
    const small = c("smallbutstrong", { followers: 3000, medianViews: 40000, breakouts: 3 });
    const plain = c("plain", { followers: 50000, medianViews: 2000, breakouts: 0, postsPerWeek: 0.5 });
    const picks = chooseTopUp([plain, small, big, c("removed")], 10, new Set(["removed"]));
    expect(picks.map((p) => p.handle).slice(0, 2).sort()).toEqual(["bigpizza", "smallbutstrong"]);
    expect(picks[2].handle).toBe("plain");
    expect(topUpScore(small)).toBeGreaterThan(topUpScore(plain));
    expect(chooseTopUp(Array.from({ length: 12 }, (_, i) => c(`a${i}`)), 12, new Set())).toHaveLength(ADDS_PER_READ);
    expect(topUpReason(big)).toBe("A business like yours, 900K followers, Reels usually reach 300K views, 1 Reel at 3x its usual or more, posts 3.0 a week.");
  });
});
