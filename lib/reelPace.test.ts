import { describe, expect, it } from "vitest";
import { reelVerdict } from "./reelPace";

const now = Date.parse("2026-12-24T12:00:00Z");
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

describe("reelVerdict", () => {
  it("gives no verdict without views, never zero", () => {
    expect(reelVerdict(null, 1000, daysAgo(3), now)).toBeNull();
  });
  it("says it is too early for a Reel under a day old", () => {
    expect(reelVerdict(50, 1000, daysAgo(0.5), now)).toEqual({ label: "Too early to tell", tone: "early" });
  });
  it("gives no verdict without a usual", () => {
    expect(reelVerdict(500, null, daysAgo(3), now)).toBeNull();
    expect(reelVerdict(500, 0, daysAgo(3), now)).toBeNull();
  });
  it("compares views with the usual", () => {
    expect(reelVerdict(2300, 1000, daysAgo(3), now)).toEqual({ label: "2.3× your usual", tone: "up" });
    expect(reelVerdict(1100, 1000, daysAgo(3), now)).toEqual({ label: "About your usual", tone: "even" });
    expect(reelVerdict(400, 1000, daysAgo(3), now)).toEqual({ label: "0.4× your usual", tone: "down" });
    expect(reelVerdict(17_400, 1000, daysAgo(3), now)).toEqual({ label: "17× your usual", tone: "up" });
  });
});
