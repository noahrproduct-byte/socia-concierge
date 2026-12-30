import { describe, expect, it } from "vitest";
import type { PostCard } from "./overview";
import { AGE_UNKNOWN, TOO_YOUNG, WAIT_A_WEEK, postWhy } from "./postWhy";
import { ageWhenRead } from "./reelPace";

const READ = "2026-12-30T12:00:00.000Z";
const daysBefore = (n: number) => new Date(Date.parse(READ) - n * 86_400_000).toISOString();

const post = (o: Partial<PostCard> = {}): PostCard => ({
  id: "p1", title: "A post", caption: "A post", format: "Reel", published: daysBefore(30), platform: "instagram", isVideo: true,
  views: 1000, reach: 800, likes: 10, comments: 2, saves: 1, shares: 1, engagements: 14, multiplier: 0.4, thumb: null, permalink: null,
  ...o,
} as PostCard);

describe("ageWhenRead", () => {
  it("is settled at exactly a week and young just under it", () => {
    expect(ageWhenRead(post({ published: daysBefore(7) }), READ)).toBe("settled");
    expect(ageWhenRead(post({ published: daysBefore(6.99) }), READ)).toBe("young");
  });
  it("is unknown without a read time, with a bad date, or for a post dated after the read", () => {
    expect(ageWhenRead(post(), null)).toBe("unknown");
    expect(ageWhenRead(post(), "not a date")).toBe("unknown");
    expect(ageWhenRead(post({ published: "nope" }), READ)).toBe("unknown");
    expect(ageWhenRead(post({ published: daysBefore(-1) }), READ)).toBe("unknown");
  });
});

describe("postWhy", () => {
  it("calls a post a week or older below the median", () => {
    const w = postWhy(post({ published: daysBefore(8) }), 35, null, READ);
    expect(w.interpretation).toMatch(/^Below your own median/);
    expect(w.recommendation).toMatch(/^Re-shoot/);
  });

  it("never calls a post under a week old below the median", () => {
    const w = postWhy(post({ published: daysBefore(2) }), 35, null, READ);
    expect(w.interpretation).toBe(TOO_YOUNG);
    expect(w.recommendation).toBe(WAIT_A_WEEK);
    expect(w.interpretation).not.toMatch(/Below/);
  });

  it("does not tell a young low post that people aren't reacting", () => {
    const w = postWhy(post({ published: daysBefore(1), reach: 100_000, engagements: 5 }), 35, null, READ);
    expect(w.recommendation).toBe(WAIT_A_WEEK);
  });

  it("does not call a post behind when the read time is missing", () => {
    const w = postWhy(post({ published: daysBefore(40) }), 35, null, null);
    expect(w.interpretation).toBe(AGE_UNKNOWN);
    expect(w.recommendation).toBe(WAIT_A_WEEK);
  });

  it("still calls a young post well above the median, and a middling one around it", () => {
    expect(postWhy(post({ published: daysBefore(1), multiplier: 2 }), 35, null, READ).interpretation).toMatch(/^Well above your median/);
    expect(postWhy(post({ published: daysBefore(1), multiplier: 1 }), 35, null, READ).interpretation).toMatch(/^Around your median/);
  });

  it("keeps the observed numbers, the median multiple included, at any age", () => {
    const w = postWhy(post({ published: daysBefore(1) }), 35, 2000, READ);
    expect(w.observed).toContain("0.4× your median post (35 engagements)");
    expect(w.observed.some((o) => o.includes("vs. your usual"))).toBe(true);
  });

  it("reads a post with no baseline as before, at any age", () => {
    const w = postWhy(post({ multiplier: null, published: daysBefore(1) }), null, null, READ);
    expect(w.interpretation).toMatch(/^Around your median/);
  });

  it("promises nothing about new numbers for this post (a stale sync or a deleted post gets none)", () => {
    expect(WAIT_A_WEEK).not.toMatch(/look again|still arriving|will/i);
  });

  it("has no em dashes in the new lines", () => {
    for (const s of [TOO_YOUNG, AGE_UNKNOWN, WAIT_A_WEEK]) expect(s).not.toMatch(/—/);
  });
});
