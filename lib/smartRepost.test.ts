import { describe, expect, it } from "vitest";
import { isNotForRepost, isTimeBound, normalizeRepostSettings, repostPicks, REPOST_DEFAULTS, type HeldPost, type RepostSettings } from "./smartRepost";
import type { RepurposePost } from "./repurpose";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-10T12:00:00Z");
const ON: RepostSettings = { ...REPOST_DEFAULTS, enabled: true };
const post = (o: Partial<RepurposePost> & { ageDays: number }): RepurposePost => ({
  ref: { kind: "instagram", id: o.externalId ?? "m1" }, platform: "instagram", externalId: "m1", caption: "How we roll our croissants by hand",
  kind: "video", format: "Reel", thumb: null, permalink: null, multiplier: 2.4, sample: 12, metric: "interactions",
  ...o, postedAt: new Date(NOW - o.ageDays * DAY).toISOString(),
});
const pick = (posts: RepurposePost[], held: HeldPost[] = [], settings = ON, connected = ["instagram" as const]) =>
  repostPicks({ posts, held, connected: [...connected], settings, now: NOW });

describe("smart reposting", () => {
  it("is off by default and offers nothing when off", () => {
    expect(normalizeRepostSettings(null).enabled).toBe(false);
    expect(pick([post({ ageDays: 120 })], [], REPOST_DEFAULTS)).toEqual([]);
  });

  it("offers an evergreen top performer old enough, for the same platform", () => {
    const [p] = pick([post({ ageDays: 120 })]);
    expect(p.targets).toEqual(["instagram"]);
    expect(p.ageDays).toBe(120);
  });

  it("respects the minimum age and the one-year window", () => {
    expect(pick([post({ ageDays: 30 })])).toEqual([]);
    expect(pick([post({ ageDays: 400 })])).toEqual([]);
  });

  it("never offers from a small sample or a post below the bar", () => {
    expect(pick([post({ ageDays: 120, sample: 3 })])).toEqual([]);
    expect(pick([post({ ageDays: 120, multiplier: 1.2 })])).toEqual([]);
  });

  it("leaves out promotions, events and dated posts", () => {
    for (const c of ["20% off all week", "Black Friday sale", "Grand opening this Saturday", "Christmas menu is here", "See you Dec 14th", "Best of 2025"]) {
      expect(isTimeBound(c)).toBe(true);
      expect(pick([post({ ageDays: 120, caption: c })])).toEqual([]);
    }
    expect(isTimeBound("How we roll our croissants by hand")).toBe(false);
  });

  it("never suggests closures, hiring, apologies, tributes or posts that tag other people", () => {
    for (const c of ["We are closed on Mondays now", "Sorry for the wait, we apologize", "We're hiring a barista", "Rest in peace Gus", "Thanks @someone_else for the shot", "Back in stock: the blue one"]) {
      expect(isNotForRepost(c)).toBe(true);
      expect(pick([post({ ageDays: 120, caption: c })])).toEqual([]);
    }
    expect(isNotForRepost("How we roll our croissants by hand")).toBe(false);
  });

  it("only ever returns suggestions: no schedule, time or publish fields, so nothing can go out without a person", () => {
    const [p] = pick([post({ ageDays: 120 })]);
    expect(Object.keys(p).filter((k) => /schedul|publish|^at$|^when$/i.test(k))).toEqual([]);
  });

  it("prevents duplicates: a copy waiting in SOCIA, or one sent within the gap", () => {
    const caption = "How we roll our croissants by hand";
    expect(pick([post({ ageDays: 120 })], [{ caption, status: "scheduled", platforms: ["instagram"], at: null }])).toEqual([]);
    expect(pick([post({ ageDays: 120 })], [{ caption, status: "draft", platforms: [], at: null }])).toEqual([]);
    const recent = new Date(NOW - 20 * DAY).toISOString();
    expect(pick([post({ ageDays: 120 })], [{ caption, status: "published", platforms: ["instagram"], at: recent }])).toEqual([]);
    const old = new Date(NOW - 200 * DAY).toISOString();
    expect(pick([post({ ageDays: 120 })], [{ caption, status: "published", platforms: ["instagram"], at: old }])).toHaveLength(1);
    // A cancelled copy doesn't block.
    expect(pick([post({ ageDays: 120 })], [{ caption, status: "cancelled", platforms: [], at: null }])).toHaveLength(1);
  });

  it("does not offer a post reposted on the platform within the gap, and offers each text once", () => {
    const original = post({ ageDays: 200, externalId: "a" });
    const repost = post({ ageDays: 40, externalId: "b" });
    expect(pick([original, repost])).toEqual([]);
    const twin = post({ ageDays: 180, externalId: "c", multiplier: 2.0 });
    expect(pick([original, twin], [], { ...ON, gapDays: 30 })).toHaveLength(1);
  });

  it("only for chosen, connected platforms, at most 3, best first", () => {
    expect(pick([post({ ageDays: 120 })], [], { ...ON, platforms: ["facebook"] })).toEqual([]);
    expect(pick([post({ ageDays: 120 })], [], ON, [] as never)).toEqual([]);
    const many = [1, 2, 3, 4, 5].map((i) => post({ ageDays: 100 + i, externalId: `m${i}`, caption: `Behind the counter part ${"abcde"[i - 1]}`, multiplier: 1.5 + i }));
    const out = pick(many);
    expect(out).toHaveLength(3);
    expect(out.map((p) => p.multiplier)).toEqual([6.5, 5.5, 4.5]);
  });

  it("normalizes stored and sent settings into their ranges", () => {
    const s = normalizeRepostSettings({ enabled: true, min_age_days: 5, gap_days: 9999, platforms: ["instagram", "tiktok", "nope"] });
    expect(s).toEqual({ enabled: true, minAgeDays: 30, gapDays: 365, platforms: ["instagram"], toCalendar: false });
  });
});
