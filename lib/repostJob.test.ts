import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { suggestionDue } from "./repostJob";
import { normalizeRepostSettings, REPOST_DEFAULTS } from "./smartRepost";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-14T15:00:00Z");
const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

describe("repost suggestions to the Calendar (Suggest only)", () => {
  it("is off by default, and only a person's setting turns it on", () => {
    expect(REPOST_DEFAULTS.toCalendar).toBe(false);
    expect(REPOST_DEFAULTS.enabled).toBe(false);
    expect(normalizeRepostSettings({ enabled: true }).toCalendar).toBe(false);
    expect(normalizeRepostSettings({ enabled: true, calendar_drafts: true }).toCalendar).toBe(true);
  });

  it("makes no second suggestion while one is waiting, and none too soon", () => {
    expect(suggestionDue([], NOW)).toBe(true);
    expect(suggestionDue([{ created_at: new Date(NOW - 3 * DAY).toISOString() }], NOW)).toBe(false);
    expect(suggestionDue([{ created_at: new Date(NOW - 9 * DAY).toISOString() }], NOW)).toBe(true);
  });

  it("can only ever make a draft: no schedule time, no publish action, no write to a platform", () => {
    const job = src("./repostJob.ts").replace(/\/\/.*$/gm, "");
    const draft = src("./repurposeDraft.ts").replace(/\/\/.*$/gm, "");
    expect(job).not.toMatch(/action:\s*"(schedule|publish)/);
    expect(job).not.toMatch(/from\("scheduled_posts"\)\s*\.(insert|update|upsert)/);
    expect(job).not.toMatch(/runner|publishNow|publishPost|adapters\//);
    expect(draft).toMatch(/scheduledAt: null/);
    expect(draft).toMatch(/action: "draft"/);
    expect(draft).toMatch(/saveItem\(client, ownerId, payload, "draft"\)/);
    expect(draft).not.toMatch(/"scheduled"|action:\s*"(schedule|publish)/);
  });

  it("uses the same guards as the Dashboard suggestions (duplicate, too soon, expired promotion, sensitive)", () => {
    const job = src("./repostJob.ts");
    expect(job).toMatch(/loadRepurposeAndReposts/);
    expect(job).toMatch(/repost: settings/);
  });
});
