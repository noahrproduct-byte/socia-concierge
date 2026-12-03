import { describe, expect, it } from "vitest";
import { STATUS_LABEL, byLifecycle, growthOf, patternFor, patternsOf, trendRead, type MomentumReel, type Observation } from "./trendMomentum";

const NOW = new Date("2026-12-02T12:00:00Z");
const H = 3_600_000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * H).toISOString();
const reading = (hoursAgo: number, views: number): Observation => ({ at: ago(hoursAgo), views, likes: null, comments: null });
let i = 0;
const reel = (over: Partial<MomentumReel> = {}): MomentumReel => ({
  url: `https://www.instagram.com/reel/MOM${i++}abc/`, accountHandle: `acct${i}`, accountName: `acct${i}`, publishedAt: ago(24),
  views: 40_000, multiplier: 1, basis: "views", structures: [], topics: [], ...over,
});

describe("Growth between SOCIA's readings", () => {
  it("needs two readings at least six hours apart, and never counts readings from the future", () => {
    expect(growthOf([reading(10, 1000)], NOW)).toBeNull();
    expect(growthOf([reading(4, 1000), reading(1, 9000)], NOW)).toBeNull();
    expect(growthOf([reading(30, 1000), reading(-5, 9_000_000)], NOW)).toBeNull();
    const g = growthOf([reading(30, 10_000), reading(6, 34_000)], NOW)!;
    expect(g.gained).toBe(24_000);
    expect(g.perDay).toBeCloseTo(24_000);
    expect(g.pace).toBeNull();
  });
  it("says faster or slower only with a third reading", () => {
    expect(growthOf([reading(60, 60_000), reading(36, 90_000), reading(6, 160_000)], NOW)!.pace).toBe("faster");
    expect(growthOf([reading(70, 120_000), reading(40, 200_000), reading(8, 230_000)], NOW)!.pace).toBe("slower");
    expect(growthOf([reading(48, 100), reading(24, 1100), reading(0, 2100)], NOW)!.pace).toBe("steady");
  });
});

describe("Hooks and topics across the niche", () => {
  it("counts distinct accounts this week against the week before", () => {
    const rs = [
      reel({ accountHandle: "a", structures: ["POV"], publishedAt: ago(24), multiplier: 2 }),
      reel({ accountHandle: "a", structures: ["POV"], publishedAt: ago(30), multiplier: 4 }),
      reel({ accountHandle: "b", structures: ["POV"], publishedAt: ago(48), multiplier: 3 }),
      reel({ accountHandle: "c", structures: ["POV"], publishedAt: ago(24 * 10) }),
      reel({ accountHandle: "d", structures: ["POV"], publishedAt: ago(24 * 20) }),
    ];
    const p = patternsOf(rs, NOW).get("hook:pov")!;
    expect(p).toMatchObject({ creatorsNow: 2, creatorsBefore: 1, medianMult: 3 });
    expect(patternFor({ structures: ["POV"], topics: [] }, patternsOf(rs, NOW))?.label).toBe("POV");
    expect(patternFor({ structures: ["Question"], topics: [] }, patternsOf(rs, NOW))).toBeNull();
  });
});

describe("A Reel's place in its life", () => {
  const none = new Map();
  it("gives no status without evidence, and never one under the view floor", () => {
    expect(trendRead(reel({ multiplier: 1.1 }), [], none, NOW)).toBeNull();
    expect(trendRead(reel({ views: 2_000, multiplier: 8 }), [], none, NOW)).toBeNull();
    expect(trendRead(reel({ views: null, multiplier: 8 }), [], none, NOW)).toBeNull();
    expect(trendRead(reel({ publishedAt: null, multiplier: 8 }), [], none, NOW)).toBeNull();
  });
  it("calls a young Reel ahead of its creator's usual Emerging, and an older one well ahead Trending", () => {
    expect(trendRead(reel({ publishedAt: ago(30), multiplier: 2 }), [], none, NOW)!.status).toBe("emerging");
    expect(trendRead(reel({ publishedAt: ago(24 * 5), multiplier: 2 }), [], none, NOW)).toBeNull();
    expect(trendRead(reel({ publishedAt: ago(24 * 5), multiplier: 4 }), [], none, NOW)!.status).toBe("trending");
  });
  it("keeps an old viral Reel out unless its growth is speeding up now", () => {
    const old = reel({ publishedAt: ago(24 * 20), views: 3_000_000, multiplier: 30 });
    expect(trendRead(old, [], none, NOW)).toBeNull();
    expect(trendRead(old, [reading(70, 2_900_000), reading(40, 2_905_000), reading(8, 2_950_000)], none, NOW)!.status).toBe("rising");
  });
  it("reads Rising and Declining from measured pace, with the numbers it rests on", () => {
    const up = trendRead(reel({ publishedAt: ago(24 * 4), views: 160_000, multiplier: 1.2 }), [reading(60, 60_000), reading(36, 90_000), reading(6, 160_000)], none, NOW)!;
    expect(up.status).toBe("rising");
    expect(up.evidence[0]).toMatch(/^Gaining faster than before: about 56K views a day, up from 30K/);
    const down = trendRead(reel({ publishedAt: ago(24 * 6), views: 230_000, multiplier: 2 }), [reading(70, 120_000), reading(40, 200_000), reading(8, 230_000)], none, NOW)!;
    expect(down.status).toBe("declining");
    expect(down.evidence[0]).toMatch(/^Gaining more slowly than before/);
  });
  it("calls a hook most of the niche used this week with ordinary results Saturated", () => {
    const rs = Array.from({ length: 5 }, (_, k) => reel({ accountHandle: `s${k}`, structures: ["Before and after"], multiplier: 0.9, publishedAt: ago(24 + k * 12) }));
    const r = trendRead(rs[0], [], patternsOf(rs, NOW), NOW)!;
    expect(r.status).toBe("saturated");
    expect(r.evidence[0]).toMatch(/^5 niche accounts SOCIA reads for you used the "Before and after" hook in the last 7 days, none the week before/);
    expect(r.evidence[1]).toBe("Their Reels did 0.9× their usual on the median");
  });
  it("puts early Reels first: Emerging, Rising, Trending, then Saturated and Declining", () => {
    const mk = (status: keyof typeof STATUS_LABEL, score: number) => ({ trend: { status, score } as never });
    expect(byLifecycle([mk("declining", 9), mk("trending", 9), mk("emerging", 1), mk("rising", 1), mk("saturated", 9), mk("emerging", 2)]).map((x) => (x.trend as { status: string; score: number }).status + (x.trend as { score: number }).score))
      .toEqual(["emerging2", "emerging1", "rising1", "trending9", "saturated9", "declining9"]);
  });
  it("puts a two-day-old Reel ahead of a three-week-old viral one", () => {
    const fresh = reel({ publishedAt: ago(48), views: 30_000, multiplier: 2 });
    const old = reel({ publishedAt: ago(24 * 21), views: 5_000_000, multiplier: 40 });
    const list = [old, fresh].map((r) => ({ r, trend: trendRead(r, [], new Map(), NOW) })).filter((x) => x.trend) as { r: MomentumReel; trend: NonNullable<ReturnType<typeof trendRead>> }[];
    expect(byLifecycle(list).map((x) => x.r.url)).toEqual([fresh.url]);
  });
});

describe("Review round 1", () => {
  it("never calls a speed-up Rising or Emerging below 2,000 views a day", () => {
    const small = reel({ publishedAt: ago(24 * 5), multiplier: 0.5 });
    expect(trendRead(small, [reading(60, 30_000), reading(36, 30_030), reading(6, 30_090)], new Map(), NOW)).toBeNull();
    const fromZero = reel({ publishedAt: ago(24 * 5), multiplier: 0.5 });
    expect(trendRead(fromZero, [reading(60, 30_000), reading(36, 30_000), reading(6, 30_500)], new Map(), NOW)).toBeNull();
  });
  it("makes no week-before claim, and no status that needs one, when last week isn't fully checked", () => {
    const rs = Array.from({ length: 3 }, (_, k) => reel({ accountHandle: `p${k}`, structures: ["POV"], multiplier: 1.6, publishedAt: ago(24 * 4) }));
    const known = trendRead(rs[0], [], patternsOf(rs, NOW, true), NOW)!;
    expect(known.status).toBe("rising");
    expect(known.evidence[0]).toMatch(/none the week before$/);
    expect(trendRead(rs[0], [], patternsOf(rs, NOW, false), NOW)).toBeNull();
    const young = rs.map((r) => ({ ...r, publishedAt: ago(30), multiplier: 1 }));
    expect(trendRead(young[0], [], patternsOf(young, NOW, false), NOW)).toBeNull();
    expect(trendRead(young[0], [], patternsOf(young, NOW, true), NOW)!.status).toBe("emerging");
  });
});
