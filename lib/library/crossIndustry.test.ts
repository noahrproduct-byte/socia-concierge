import { describe, expect, it } from "vitest";
import { crossIndustryInspiration, type IndustryPattern } from "./crossIndustry";

const K = "process|pacing.step_rhythm";
const row = (industry: string, status: IndustryPattern["status"], medianMultiplier: number | null = 2, pattern = K): IndustryPattern => ({ industry, pattern, status, medianMultiplier });

describe("cross-industry inspiration (R3.4)", () => {
  it("offers a pattern established in two other industries and says it is not yet seen here", () => {
    const [i] = crossIndustryInspiration([row("Food", "established", 2), row("Fitness", "established", 1.6)], "Beauty");
    expect(i).toMatchObject({ pattern: K, establishedIn: ["Fitness", "Food"], medianElsewhere: 1.8, here: "not_seen" });
    expect(i.wording).toBe(`${K}: established in Fitness and Food (median 1.8x the creators' usual there); not yet seen in Beauty. An idea to try, not evidence for Beauty.`);
  });
  it("needs two other industries: the brand's own does not count toward them", () => {
    expect(crossIndustryInspiration([row("Food", "established"), row("Beauty", "candidate")], "Beauty")).toEqual([]);
    expect(crossIndustryInspiration([row("Food", "established"), row("Fitness", "candidate")], "Beauty")).toEqual([]);
  });
  it("leaves out what is already established, faded or retired in the brand's own industry", () => {
    const elsewhere = [row("Food", "established"), row("Fitness", "established")];
    for (const s of ["established", "fading", "retired"] as const) expect(crossIndustryInspiration([...elsewhere, row("beauty ", s)], "Beauty")).toEqual([]);
    expect(crossIndustryInspiration([...elsewhere, row("Beauty", "candidate")], "Beauty")[0]).toMatchObject({ here: "early" });
  });
  it("leaves out a pattern the brand turned down recently, and ranks by how many industries then by result", () => {
    const rows = [
      row("Food", "established", 1.5), row("Fitness", "established", 1.5),
      row("Food", "established", 3, "pov|hooks.curiosity"), row("Fitness", "established", 3, "pov|hooks.curiosity"),
      row("Food", "established", 1.2, "list|hooks.question"), row("Fitness", "established", 1.2, "list|hooks.question"), row("Travel", "established", 1.2, "list|hooks.question"),
    ];
    expect(crossIndustryInspiration(rows, "Beauty").map((i) => i.pattern)).toEqual(["list|hooks.question", "pov|hooks.curiosity", K]);
    expect(crossIndustryInspiration(rows, "Beauty", { resting: new Set(["pov|hooks.curiosity"]), max: 1 }).map((i) => i.pattern)).toEqual(["list|hooks.question"]);
  });
  it("does not invent a median when none was measured", () => {
    const [i] = crossIndustryInspiration([row("Food", "established", null), row("Fitness", "established", null)], "Beauty", { label: () => "Step by step videos" });
    expect(i.medianElsewhere).toBeNull();
    expect(i.wording).toBe("Step by step videos: established in Fitness and Food; not yet seen in Beauty. An idea to try, not evidence for Beauty.");
  });
});
