// A snapshot row the owner's own session wrote with a future fetched_at is never fresh: it is read again through the
// normal path instead of being reused for ever (lib/igCompetitorData.ts savedFresh).
import { describe, expect, it } from "vitest";
import { igRowStale, savedFresh } from "./igCompetitorData";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe("a saved Instagram read's age", () => {
  it("is fresh within six hours, stale after", () => {
    expect(savedFresh(ago(3_600_000), NOW)).toBe(true);
    expect(savedFresh(ago(7 * 3_600_000), NOW)).toBe(false);
  });
  it("is never fresh with a time in the future, or no time", () => {
    expect(savedFresh(new Date(NOW.getTime() + 3_600_000).toISOString(), NOW)).toBe(false);
    expect(savedFresh("2999-01-01T00:00:00Z", NOW)).toBe(false);
    expect(savedFresh("not a time", NOW)).toBe(false);
    expect(savedFresh(null, NOW)).toBe(false);
    expect(igRowStale({ found: true, fetchedAt: "2999-01-01T00:00:00Z", media: [] }, NOW)).toBe(true);
    expect(igRowStale({ found: true, fetchedAt: ago(60_000), media: [] }, NOW)).toBe(false);
  });
});
