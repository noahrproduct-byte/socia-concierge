import { describe, expect, it } from "vitest";
import { accountQuality, bestSourcesFirst, creditedHandle, repostDisclaimer, repostRead } from "./accountQuality";
import { stageA, type GateAccount, type GatePost } from "./relevance";

const now = new Date("2026-12-21T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const post = (days: number, caption: string, views: number | null = 1000): GatePost => ({ caption, publishedAt: ago(days), views, format: "VIDEO" });
const OWN = "Fresh dough every morning at our shop, come by and try the new margherita with friends tonight";
const acct = (posts: GatePost[], over: Partial<GateAccount> = {}): GateAccount => ({ handle: "pizzaplace", name: "Pizza Place", bio: "Wood fired pizza in Nashville", posts, ...over });
const days = [2, 5, 9, 14, 20, 27, 35, 44, 52, 60];

describe("repost accounts (P3: filtering irrelevant viral content)", () => {
  it("reads who a caption credits, and not ordinary words", () => {
    expect(creditedHandle("So good 😂 credit: @Funny.Clips")).toBe("funny.clips");
    expect(creditedHandle("via @someone.")).toBe("someone");
    expect(creditedHandle("🎥 @studio_films")).toBe("studio_films");
    expect(creditedHandle("Pay by credit card at the counter, or via the app. Thanks @everyone")).toBeNull();
    expect(creditedHandle(null)).toBeNull();
  });
  it("knows the usual repost disclaimers", () => {
    expect(repostDisclaimer("DM for credit or removal")).toBe(true);
    expect(repostDisclaimer("No copyright infringement intended. All rights belong to their respective owners")).toBe(true);
    expect(repostDisclaimer("We own the best oven in town")).toBe(false);
  });
  it("flags a page that credits many different creators", () => {
    const posts = days.map((d, i) => post(d, i < 5 ? `lol credit: @creator${i}` : "tag a friend who needs this"));
    expect(repostRead(acct(posts))).toMatchObject({ reposts: true, creditShare: 0.5, creditedHandles: 5 });
  });
  it("does not flag a business that credits the same videographer on its own videos", () => {
    const posts = days.map((d) => post(d, `${OWN} 🎥 @localfilms`));
    expect(repostRead(acct(posts))).toMatchObject({ reposts: false, creditShare: 1, creditedHandles: 1 });
  });
  it("flags the disclaimer on a fifth of posts, or in the bio with one credited post, and needs five posts for a share", () => {
    expect(repostRead(acct(days.map((d, i) => post(d, i < 2 ? "DM for credit" : OWN)))).reposts).toBe(true);
    expect(repostRead(acct([post(1, "via @a_creator"), post(2, OWN)], { bio: "Best food videos. DM for removal" })).reposts).toBe(true);
    expect(repostRead(acct([post(1, "credit: @a1"), post(2, "credit: @a2"), post(3, "credit: @a3")]))).toMatchObject({ reposts: false, creditShare: null });
    expect(repostRead(acct(days.map((d) => post(d, "love this credit: @pizzaplace")))).reposts).toBe(false);
  });
  it("fails Stage A for a repost account and passes the business", () => {
    const ctx = { now, brandLanguage: null, dismissed: null, isOwn: () => false };
    expect(stageA(acct(days.map((d, i) => post(d, `so true credit: @creator${i}`))), ctx).fails).toEqual(["reposts"]);
    expect(stageA(acct(days.map((d) => post(d, OWN))), ctx)).toMatchObject({ pass: true, fails: [] });
  });
});

describe("account quality grade (P3)", () => {
  it("is strong with enough recent Reels measured on views", () => {
    expect(accountQuality(acct(days.map((d, i) => post(d, OWN, 1000 + i * 100))), now)).toMatchObject({ grade: "strong", reelsIn90Days: 10, oneHit: false, perWeek: 0.8 });
  });
  it("is thin under five Reels in 90 days, and says why", () => {
    const q = accountQuality(acct([1, 9, 30, 100, 120, 150].map((d) => post(d, OWN))), now);
    expect(q).toMatchObject({ grade: "thin", reelsIn90Days: 3 });
    expect(q.reasons[0]).toBe("only 3 Reels in 90 days, too few to know its usual");
  });
  it("is usable, not strong, when views are missing or one Reel carries it", () => {
    expect(accountQuality(acct(days.map((d) => post(d, OWN, null))), now)).toMatchObject({ grade: "usable", measuredOnViews: 0 });
    const oneHit = accountQuality(acct(days.map((d, i) => post(d, OWN, i === 0 ? 500_000 : 1000 + i))), now);
    expect(oneHit).toMatchObject({ grade: "usable", oneHit: true });
    expect(oneHit.reasons).toContain("one Reel far above the rest: one result, not a pattern");
  });
  it("orders sources best first and keeps the found order inside a grade", () => {
    const list = [{ h: "a", g: "thin" as const }, { h: "b", g: "strong" as const }, { h: "c", g: "usable" as const }, { h: "d", g: "strong" as const }];
    expect(bestSourcesFirst(list, (x) => x.g).map((x) => x.h)).toEqual(["b", "d", "c", "a"]);
  });
});
