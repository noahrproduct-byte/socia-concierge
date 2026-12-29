import { describe, expect, it } from "vitest";
import type { PostCard } from "./overview";
import { ownReels, reelVerdict, timesUsual, usualFor, usualViewsTile } from "./reelPace";

const read = "2026-12-24T12:00:00.000Z";
const readMs = Date.parse(read);
const at = (days: number) => new Date(readMs - days * 86_400_000).toISOString();
const reel = (id: string, days: number, views: number | null, extra: Partial<PostCard> = {}): PostCard => ({
  id, title: id, caption: id, published: at(days), format: "Reel", platform: "instagram", isVideo: true,
  views, reach: null, likes: null, comments: null, saves: null, shares: null, engagements: 0, multiplier: null,
  thumb: null, permalink: null, ...extra,
});
// Five settled Reels with a middle of 1,000 views.
const settled = [reel("s1", 10, 800), reel("s2", 12, 900), reel("s3", 14, 1000), reel("s4", 20, 1100), reel("s5", 25, 1200)];

describe("ownReels", () => {
  it("keeps the account's own videos and leaves out collab posts another account published", () => {
    const list = [reel("a", 1, 10), reel("b", 2, 10, { collabWith: "partner" }), reel("c", 3, 10, { isVideo: false })];
    expect(ownReels(list).map((p) => p.id)).toEqual(["a"]);
  });
});

describe("usualFor", () => {
  it("is the middle of the other settled Reels, never the Reel itself", () => {
    const six = [...settled, reel("s6", 30, 1300)];
    expect(usualFor(six[0], six, readMs)).toBe(1100);
    expect(usualFor(settled[0], settled, readMs)).toBeNull();
    expect(usualFor(reel("n", 8, 5000), settled, readMs)).toBe(1000);
  });
  it("needs at least five other settled Reels", () => {
    expect(usualFor(reel("n", 8, 5000), settled.slice(0, 4), readMs)).toBeNull();
  });
  it("only counts Reels that were a week old when read", () => {
    expect(usualFor(reel("n", 8, 5000), [...settled.slice(0, 4), reel("young", 3, 9999)], readMs)).toBeNull();
  });
});

describe("reelVerdict", () => {
  it("gives no verdict without views or a read time", () => {
    expect(reelVerdict(reel("n", 10, null), settled, read)).toBeNull();
    expect(reelVerdict(reel("n", 10, 500), settled, null)).toBeNull();
  });
  it("measures age at the read, not today", () => {
    // Posted 2 hours before the read: still gaining views, however long ago the read was.
    const fresh = { ...reel("n", 0, 100), published: new Date(readMs - 2 * 3_600_000).toISOString() };
    expect(reelVerdict(fresh, settled, read)?.label).toBe("Under a week old");
  });
  it("never calls a Reel under a week old behind, but says when it is already ahead", () => {
    expect(reelVerdict(reel("n", 2, 300), settled, read)).toMatchObject({ label: "Under a week old", tone: "early" });
    expect(reelVerdict(reel("n", 2, 2300), settled, read)).toMatchObject({ label: "2.3× your usual already", tone: "up" });
  });
  it("compares a settled Reel with the usual", () => {
    expect(reelVerdict(reel("n", 8, 2300), settled, read)).toMatchObject({ label: "2.3× your usual", tone: "up", spoken: "2.3 times your usual" });
    expect(reelVerdict(reel("n", 8, 1100), settled, read)).toMatchObject({ label: "About your usual", tone: "even" });
    expect(reelVerdict(reel("n", 8, 400), settled, read)).toMatchObject({ label: "0.4× your usual", tone: "down" });
    expect(reelVerdict(reel("n", 8, 17_400), settled, read)?.label).toBe("17× your usual");
  });
  it("never rounds a small result to zero", () => {
    expect(reelVerdict(reel("n", 8, 30), settled, read)?.label).toBe("Well below your usual");
  });
  it("counts a Reel exactly a week old at the read as settled", () => {
    expect(reelVerdict(reel("n", 7, 400), settled, read)).toMatchObject({ label: "0.4× your usual", tone: "down" });
  });
  it("gives no verdict for a Reel published after the read", () => {
    expect(reelVerdict(reel("n", -1, 400), settled, read)).toBeNull();
  });
  it("gives no verdict with too few Reels to compare", () => {
    expect(reelVerdict(reel("n", 8, 2300), settled.slice(0, 3), read)).toBeNull();
  });
});

describe("usualViewsTile", () => {
  const photo = (id: string, days: number, views: number) => reel(id, days, views, { isVideo: false, format: "Photo" });
  it("is the middle views of the account's own Reels a week or older, never the young or collab ones", () => {
    const list = [...settled, reel("young", 2, 90_000), reel("collab", 30, 90_000, { collabWith: "partner" }), photo("ph", 30, 5)];
    expect(usualViewsTile(list, read)).toEqual({ value: 1000, kind: "Reel" });
  });
  it("falls back to photo posts with too few Reels, and says nothing with too few of either or no read time", () => {
    const photos = [1, 2, 3, 4, 5].map((k) => photo(`p${k}`, 10 + k, k * 100));
    expect(usualViewsTile([...settled.slice(0, 4), ...photos], read)).toEqual({ value: 300, kind: "post" });
    expect(usualViewsTile(settled.slice(0, 4), read)).toBeNull();
    expect(usualViewsTile(settled, null)).toBeNull();
  });
});

describe("timesUsual", () => {
  it("gives the multiple for a settled post, and for a young one only when it is already ahead", () => {
    const six = [...settled, reel("s6", 30, 1300)];
    expect(timesUsual(reel("old", 9, 500), six, read)).toEqual({ usual: 1050, times: 500 / 1050 });
    expect(timesUsual(reel("young", 2, 500), six, read)).toBeNull();
    expect(timesUsual(reel("young", 2, 2100), six, read)).toEqual({ usual: 1050, times: 2 });
  });
  it("says nothing without views, a read time or five others", () => {
    expect(timesUsual(reel("x", 9, null), settled, read)).toBeNull();
    expect(timesUsual(reel("x", 9, 500), settled, null)).toBeNull();
    expect(timesUsual(reel("x", 9, 500), settled.slice(0, 4), read)).toBeNull();
  });
});
