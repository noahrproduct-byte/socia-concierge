import { describe, expect, it } from "vitest";
import { plainReason } from "./plainReason";
import { applyEdits, type GrowthStrategy } from "./strategy";

describe("plainReason", () => {
  it("says what a code stands for (the real plan of 2026-12-20)", () => {
    expect(plainReason("Pizza levels compared (tests experiment emw1c21u00)")).toBe("Pizza levels compared (part of a test in your strategy)");
    expect(plainReason("Pillar: Pizza against the clock. Tests experiment emw1c21u01 (time limit, short version).")).toBe("Pillar: Pizza against the clock. Part of a test in your strategy (time limit, short version).");
    expect(plainReason("Menu favorites pillar; tests whether P13's result repeats (priority: learn which formats beat your median)")).toBe("Menu favorites pillar; tests whether an earlier post's result repeats (priority: learn which formats beat your median)");
    expect(plainReason("Built on [R2], for experiment [emw1c21u00]")).toBe("Built on a Reel in your niche, for a test in your strategy");
  });
  it("knows every id a strategy gives its experiments", () => {
    const cur = { v: 1, primary_objective: "Grow", secondary_objectives: [], audience: "", pillars: [], frequency: { posts_per_week: 3, why: "" }, experiments: [], priorities: [], milestones: [], based_on: [], generated_at: "2026-12-01T00:00:00.000Z", edited_at: null } as GrowthStrategy;
    const four = ["a", "b", "c", "d"].map((x) => ({ hypothesis: x, test: x, measure: x }));
    for (const at of ["2026-01-01T00:00:00.000Z", "2026-12-20T19:00:00.000Z", "2031-06-01T00:00:00.000Z"]) {
      const ids = applyEdits(cur, { experiments: four }, new Date(at)).experiments.map((e) => e.id!);
      expect(ids).toHaveLength(4);
      for (const id of ids) expect(plainReason(`Tests experiment ${id}`), id).toBe("Part of a test in your strategy");
    }
  });
  it("leaves ordinary words alone", () => {
    for (const t of ["Behind the counter pillar; drives catering bookings", "An experiment everybody understands", "Tests talking to camera as a new format for Salvo's", "Posts at 7pm, P.S. bring friends"]) expect(plainReason(t)).toBe(t);
  });
});
