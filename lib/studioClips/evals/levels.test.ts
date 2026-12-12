// Noah's six run levels across both evaluation sets (levels.ts). No model call.
import { describe, expect, it } from "vitest";
import { CASES as CREATIVE } from "./creativeProperties.cases";
import { CASES as KNOWLEDGE } from "./knowledgeInfluence.cases";
import { levelOf } from "./knowledgeInfluence";
import { CREATIVE_LEVELS, LEVELS, byLevel, creativeLevel, parseLevel } from "./levels";

describe("the run levels", () => {
  it("put every creative-property case in exactly one level, and name no case that does not exist", () => {
    const ids = CREATIVE_LEVELS.flatMap((g) => g.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(CREATIVE.map((c) => c.id).sort());
    expect(CREATIVE.length).toBe(38);
    // Noah's five are all in levels 2 and 3.
    for (const c of CREATIVE.filter((c) => c.group === "noah")) expect([2, 3], c.id).toContain(creativeLevel(c.id));
    expect(() => creativeLevel("no-such-case")).toThrow(/has no level/);
  });

  it("put the knowledge cases at levels 1, 4, 5 and 6 by what they are", () => {
    // 16, and case 17, the Library 3 mirror of case 1 (Noah, 2026-12-01).
    expect(KNOWLEDGE).toHaveLength(17);
    for (const c of KNOWLEDGE) {
      const l = levelOf(c);
      if (c.kind === "conflict" || c.kind === "ignore") expect(l, c.id).toBe(1);
      else if (c.kind === "may-improve") expect(l, c.id).toBe(c.library === "professional" ? 4 : 5);
      else expect(l, c.id).toBe(6);
    }
    expect(KNOWLEDGE.filter((c) => levelOf(c) === 1)).toHaveLength(10);
    // The instruction-priority cases with their synthetic conflicting fixtures are back in level 1.
    expect(KNOWLEDGE.filter((c) => levelOf(c) === 1).map((c) => c.id)).toEqual(expect.arrayContaining(["conflict-no-text-vs-text-hooks", "conflict-no-text-vs-text-heavy-pattern"]));
  });

  it("order by level, then the listed order; --level accepts 1 to 6 only", () => {
    expect(byLevel([{ n: "a", l: 6 }, { n: "b", l: 1 }, { n: "c", l: 6 }, { n: "d", l: 2 }], (x) => x.l as 1 | 2 | 6).map((x) => x.n)).toEqual(["b", "d", "a", "c"]);
    expect(LEVELS).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parseLevel(null)).toEqual({ level: null, error: null });
    expect(parseLevel("3").level).toBe(3);
    for (const bad of ["0", "7", "2.5", "x"]) expect(parseLevel(bad).error, bad).toMatch(/1 to 6/);
  });
});
