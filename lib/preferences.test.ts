import { describe, expect, it } from "vitest";
import type { IgMediaItem } from "./instagramSync";
import { PREFS_MAX_AGE_DAYS, PREFS_MIN_POSTS, SOURCE_LABEL, blockOf, buildPreferences, preferencesKey, preferencesOld, preferencesPrompt, readPreferences } from "./preferences";
import { brandContext } from "./prompt";

const NOW = new Date("2027-01-01T12:00:00Z");
let n = 0;
/** One post: `kind` VIDEO/IMAGE/CAROUSEL_ALBUM, `likes`, posted at `iso`, with a caption of `len` characters. */
const post = (kind: string, likes: number, iso: string, len = 20, extra: Partial<IgMediaItem> = {}): IgMediaItem =>
  ({ id: `p${++n}`, media_type: kind, like_count: likes, comments_count: 0, timestamp: iso, caption: "x".repeat(len), ...extra });

// Reels in the evening do well; photos in the morning don't.
const evening = (d: number) => `2026-12-${String(d).padStart(2, "0")}T19:30:00Z`;
const morning = (d: number) => `2026-12-${String(d).padStart(2, "0")}T08:30:00Z`;
const media = [
  post("VIDEO", 100, evening(1)), post("VIDEO", 120, evening(2)), post("VIDEO", 90, evening(3)), post("VIDEO", 110, evening(4)),
  post("IMAGE", 20, morning(5), 400), post("IMAGE", 30, morning(6), 400), post("IMAGE", 25, morning(7), 400), post("IMAGE", 35, morning(8), 400),
];

describe("what works on the account's own posts", () => {
  it("names the format, caption length and time whose median leads the account's own, with the numbers", () => {
    const p = buildPreferences({ media, growth: null, tz: "UTC", now: NOW });
    expect(p.thin).toBe(false);
    expect(p.posts).toBe(8);
    const byId = Object.fromEntries(p.items.map((i) => [i.id, i]));
    expect(byId["posts:format"]).toMatchObject({ source: "posts", value: "Reels", basis: { posts: 4, median: 105, overall: 62.5, of: 8 } });
    expect(byId["posts:length"]).toMatchObject({ value: "Short captions, under 80 characters" });
    expect(byId["posts:hour"]).toMatchObject({ value: "6 PM to 9 PM" });
    expect(p.at).toBe(NOW.toISOString());
  });

  it("claims nothing below the minimum number of posts", () => {
    const p = buildPreferences({ media: media.slice(0, PREFS_MIN_POSTS - 1), growth: null, tz: "UTC", now: NOW });
    expect(p.thin).toBe(true);
    expect(p.items).toEqual([]);
  });

  it("claims nothing when no group leads by enough, or only one kind was posted", () => {
    const flat = Array.from({ length: 9 }, (_, i) => post(i % 2 ? "VIDEO" : "IMAGE", 50, evening(i + 1)));
    expect(buildPreferences({ media: flat, growth: null, tz: "UTC", now: NOW }).items).toEqual([]);
    const reelsOnly = media.map((m) => ({ ...m, media_type: "VIDEO" }));
    expect(buildPreferences({ media: reelsOnly, growth: null, tz: "UTC", now: NOW }).items.find((i) => i.id === "posts:format")).toBeUndefined();
  });

  it("leaves out a collaborator's posts and posts with no numbers, never counting them as zero", () => {
    const extra = [post("IMAGE", 0, morning(9), 20, { collab_owner: "other" }), { ...post("IMAGE", 0, morning(10)), like_count: undefined, comments_count: undefined }];
    expect(buildPreferences({ media: [...media, ...extra], growth: null, tz: "UTC", now: NOW }).posts).toBe(8);
  });

  it("reads the time of day in the brand's own time zone", () => {
    expect(blockOf("2026-12-01T19:30:00Z", "UTC")).toBe("6 PM to 9 PM");
    expect(blockOf("2026-12-01T19:30:00Z", "America/Chicago")).toBe("12 PM to 3 PM");
    expect(blockOf("not a date", "UTC")).toBeNull();
    expect(buildPreferences({ media, growth: null, tz: "Not/AZone", now: NOW }).tz).toBe("UTC");
  });
});

describe("what the person told SOCIA", () => {
  it("is kept apart, labelled 'you told us', in their own answers", () => {
    const p = buildPreferences({
      media: [], tz: "UTC", now: NOW,
      growth: { main_goal: "followers", other_goals: ["views"], routine: { post_days: 4, formats: ["tutorials", "vlogs"], style: "batch" } },
    });
    expect(p.thin).toBe(true);
    expect(p.items.every((i) => i.source === "told" && i.basis === null)).toBe(true);
    expect(p.items.map((i) => [i.label, i.value])).toEqual([
      ["Posting target", "4 days a week"], ["What you make", "Tutorials and Vlogs"], ["How you work", "Batch creator"],
      ["Main goal", "Gain followers"], ["Other goals", "Increase views"],
    ]);
    expect(SOURCE_LABEL).toEqual({ posts: "from your posts", told: "you told us" });
  });
});

describe("in prompts", () => {
  it("prints what the posts show as SOCIA's reading, never under the settings the user saved", () => {
    // Measured now: brandContext leaves out a reading older than PREFS_MAX_AGE_DAYS.
    const preferences = buildPreferences({ media, growth: { main_goal: "followers" }, tz: "UTC", now: new Date() });
    const text = brandContext({ voice: "Casual", preferences });
    const [settings, reading] = text.split("# SOCIA's reading");
    expect(settings).toContain("Brand voice: Casual");
    expect(settings).not.toContain("Reels");
    expect(reading).toMatch(/the customer did not say this/);
    expect(reading).toContain("- Format that did best so far: Reels, with a median 105 interactions on 4 posts, against 63 on all 8.");
    expect(reading).toContain("- Posting time that did best so far: 6 PM to 9 PM (UTC), with");
    expect(reading).not.toContain("Gain followers");
    expect(brandContext({ preferences })).toMatch(/^\n# SOCIA's reading/);
  });

  it("prints nothing when there is nothing from the posts, or the saved value isn't one", () => {
    expect(preferencesPrompt(buildPreferences({ media: [], growth: { main_goal: "views" }, tz: "UTC", now: NOW }))).toBe("");
    expect(preferencesPrompt({ v: 2 })).toBe("");
    expect(readPreferences("nope")).toBeNull();
    expect(brandContext({})).toBe("");
  });
});

describe("staying current", () => {
  it("keys the reading by the account's post count and the answers, so a change in either is seen without reading the posts", () => {
    const k = preferencesKey({ mediaCount: 40, growth: { main_goal: "followers" } });
    expect(preferencesKey({ mediaCount: 40, growth: { main_goal: "followers" } })).toBe(k);
    expect(preferencesKey({ mediaCount: 41, growth: { main_goal: "followers" } })).not.toBe(k);
    expect(preferencesKey({ mediaCount: 40, growth: { main_goal: "views" } })).not.toBe(k);
    expect(preferencesKey({ mediaCount: null, growth: null })).toMatch(/^-:/);
    const p = buildPreferences({ media, growth: null, tz: "UTC", now: NOW, key: k });
    expect(readPreferences(JSON.parse(JSON.stringify(p)))?.key).toBe(k);
  });

  it("is left out of prompts once older than PREFS_MAX_AGE_DAYS", () => {
    const p = buildPreferences({ media, growth: null, tz: "UTC", now: NOW });
    const day = 86_400_000;
    expect(preferencesOld(p, new Date(NOW.getTime() + PREFS_MAX_AGE_DAYS * day - 1))).toBe(false);
    expect(preferencesPrompt(p, new Date(NOW.getTime() + 10 * day))).toContain("# SOCIA's reading");
    expect(preferencesOld(p, new Date(NOW.getTime() + PREFS_MAX_AGE_DAYS * day + 1))).toBe(true);
    expect(preferencesPrompt(p, new Date(NOW.getTime() + 31 * day))).toBe("");
  });
});
