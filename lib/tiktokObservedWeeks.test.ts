import { describe, it, expect } from "vitest";
import { completeWeekSums } from "./alertRun";

const NOW = new Date("2026-12-13T15:00:00Z");
const row = (day: string, views: number | null) => ({ day, followers: null, views, followers_gained: null, watch_time_minutes: null, source: "tiktok_observed" });
const days = (from: string, n: number, v: number) => Array.from({ length: n }, (_, i) => row(new Date(Date.parse(from + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10), v));

describe("completeWeekSums", () => {
  it("sums a week only when all 7 days were measured", () => {
    const full = [...days("2026-11-30", 7, 10), ...days("2026-12-07", 7, 20)];
    expect(completeWeekSums(full, (r) => r.views, NOW)).toEqual({ cur: 140, prev: 70 });
  });

  it("gives null for a week with a missing day, so a gap never reads as a drop", () => {
    const gap = [...days("2026-11-30", 7, 10), ...days("2026-12-07", 6, 20)];
    expect(completeWeekSums(gap, (r) => r.views, NOW)).toEqual({ cur: null, prev: 70 });
    const hole = [...days("2026-11-30", 7, 10), ...days("2026-12-07", 7, 20)].map((r, i) => (i === 3 ? { ...r, views: null } : r));
    expect(completeWeekSums(hole, (r) => r.views, NOW).prev).toBeNull();
  });
});
