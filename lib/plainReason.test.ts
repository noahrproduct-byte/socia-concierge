import { describe, expect, it } from "vitest";
import { plainRead, plainReason, postNames } from "./plainReason";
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

describe("the codes left in the second real plan (2026-12-20)", () => {
  const names = postNames([{ id: "P3", title: "No, we don't do half pies" }, { id: "P13", title: "Square pie. Cut fresh." }, { id: "P9", title: "(no caption)" }]);
  it.each([
    // The words around a code already name the post: the code goes.
    ["your median: aim for 1.5x (about 36). Your square pie Reel [P13] did about 2.2x.", "your median: aim for 1.5x (about 36). Your square pie Reel did about 2.2x."],
    ["aim to beat it clearly; your catering Reel [P17] had 69 likes and comments", "aim to beat it clearly; your catering Reel had 69 likes and comments"],
    ["Built on your own catering Reel [P17] (12,997 views, 6.6x your median views)", "Built on your own catering Reel (12,997 views, 6.6x your median views)"],
    ["Own data: [P13] 'Square pie. Cut fresh.' reached 29,668 views", "Own data: 'Square pie. Cut fresh.' reached 29,668 views"],
    ["far past its usual audience: [P13] Square pie cut fresh at 29,668 views and [P17] the catering pitch at 12,997 views, against a 1,969 median.", "far past its usual audience: Square pie cut fresh at 29,668 views and the catering pitch at 12,997 views, against a 1,969 median."],
    ["Four 'We got you' Reels [P8, P9, P10, P16] got 121 to 735 views. Two 'Pizza night?' Reels [P11, P12] got 739 and 1,221.", "Four 'We got you' Reels got 121 to 735 views. Two 'Pizza night?' Reels got 739 and 1,221."],
    ["The repeated generic captions ([P8] to [P12], [P16], [P23], [P24]) all fell short.", "The repeated generic captions all fell short."],
    ["your menu Reel P21 did 57", "your menu Reel did 57"],
    // The code stands for the post: it becomes the post's own words, or says what it is.
    ["[P3] reached 67,712 views with 2,176 shares", "Your post \u201cNo, we don't do half pies\u201d reached 67,712 views with 2,176 shares"],
    ["Catering already has a proof point: [P17] earned 69 likes and comments", "Catering already has a proof point: an earlier post earned 69 likes and comments"],
    ["It worked. [P1] and [P5] got 0 comments", "It worked. Earlier posts got 0 comments"],
    ["The static [P3] is a different case: 67,712 views", "The static is a different case: 67,712 views"],
    ["aim to beat it; P7, your last come-visit Reel, drew 25", "aim to beat it; an earlier post, your last come-visit Reel, drew 25"],
    ["named in [P21], one of your strongest. If it lands near [P6] (1,933 views, a cut-and-basil Reel), the subject mattered more", "named in an earlier post, one of your strongest. If it lands near an earlier post (1,933 views, a cut-and-basil Reel), the subject mattered more"],
    ["Salvo's own strongest kitchen Reel [P13], a single satisfying action", "Salvo's own strongest kitchen Reel, a single satisfying action"],
    ["above your median views ([P7] 3,433; [P4] 2,107)", "above your median views (an earlier post 3,433; an earlier post 2,107)"],
    ["Pizza levels compared pillar; experiment emw1c21u00 test 2 of 3", "Pizza levels compared pillar; test 2 of 3 in your strategy"],
    ["Pizza levels compared pillar; a test in your strategy test 2 of 3", "Pizza levels compared pillar; test 2 of 3 in your strategy"],
  ])("%s", (from, to) => {
    expect(plainReason(from, { names })).toBe(to);
    expect(plainReason(to, { names })).toBe(to);
  });
  it("touches only codes in brackets where the words may name a product", () => {
    expect(plainReason("Film it on the P30. Takes the cut-fresh idea from your square pie Reel [P13].", { bracketedOnly: true })).toBe("Film it on the P30. Takes the cut-fresh idea from your square pie Reel.");
  });
  it("leaves the codes the page lists beside the text", () => {
    expect(plainReason("[P3] had 412 likes, like [P4].", { keep: new Set(["P3"]) })).toBe("[P3] had 412 likes, like an earlier post.");
  });
  it("reads the whole audit, and an older plan without every part", () => {
    const d = plainRead({ auditSummary: "[P3] did best.", strengths: ["Your menu Reel [P21] did 57"], problems: [{ issue: "Repeats ([P8])", evidence: "[P8] got 121", impact: "Lost reach" }], topFixes: [{ fix: "Do more like [P3]", why: "w", expectedImpact: "e" }], competitorInsights: [] }, names);
    expect(JSON.stringify(d)).not.toMatch(/\b[PR]\d{1,2}\b/);
    expect(d.problems[0].issue).toBe("Repeats");
    expect(plainRead({} as never)).toMatchObject({ strengths: [], problems: [] });
  });
});
