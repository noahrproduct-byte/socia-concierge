// Fixes from the 2026-12-12 live Guided Creation test.
import { describe, expect, it } from "vitest";
import { cleanBeats, cleanBuilt, sanitizePlanItems, BEATS_MAX } from "./planItems";
import { keepOwnedFootage } from "./guidedCreationServer";
import { shortLabel } from "./videoWorkspace";
import { planStage } from "./planStage";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const beat = (k: number) => ({ label: `Shot ${k + 1}`, from: k * 2, to: k * 2 + 2, show: `Film ${k + 1}` });

describe("a planned video keeps all its shots", () => {
  it("keeps nine shots (it kept four before)", () => {
    expect(cleanBeats(Array.from({ length: 9 }, (_, k) => beat(k)))).toHaveLength(9);
  });
  it("still has a ceiling", () => {
    expect(cleanBeats(Array.from({ length: 30 }, (_, k) => beat(k)))).toHaveLength(BEATS_MAX);
  });
});

describe("Build My Video is remembered on the post", () => {
  it("keeps a valid record and drops a broken one", () => {
    expect(cleanBuilt({ project: ID(1), clips: [ID(2), "x"] })).toEqual({ project: ID(1), clips: [ID(2)] });
    expect(cleanBuilt({ project: "nope", clips: [ID(2)] })).toBeUndefined();
    expect(cleanBuilt({ project: ID(1), clips: [] })).toBeUndefined();
  });
  it("survives the plan save", () => {
    const [item] = sanitizePlanItems([{ day: "Friday", concept: "c", hook: "h", format: "Reel", built: { project: ID(1), clips: [ID(2)] } }]);
    expect(item.built).toEqual({ project: ID(1), clips: [ID(2)] });
  });
  it("is dropped when the owner doesn't own the project", () => {
    const [kept] = keepOwnedFootage([{ built: { project: ID(1), clips: [ID(2)] } }], new Set(), new Set());
    expect(kept.built).toBeUndefined();
    const [own] = keepOwnedFootage([{ built: { project: ID(1), clips: [ID(2)] } }], new Set([ID(1)]), new Set());
    expect(own.built?.project).toBe(ID(1));
  });
});

describe("shot names", () => {
  it("are cut at a word, never mid-word", () => {
    const l = shortLabel("Sauce ladled on and spread in a spiral out to the edge");
    expect(l.length).toBeLessThanOrEqual(40);
    expect("Sauce ladled on and spread in a spiral out to the edge".startsWith(l)).toBe(true);
    expect(l.endsWith("spiral")).toBe(true);
    expect(shortLabel("Pie baking")).toBe("Pie baking");
  });
});

describe("a post's step follows its footage", () => {
  it("counts footage (or a skip) for every shot as filmed", () => {
    const t = (chosen: string | null, skipped = false) => ({ clips: chosen ? [chosen] : [], chosen, skipped });
    expect(planStage({ beats: [{ takes: t(ID(1)) }, { takes: t(null, true) }] })).toBe(2);
    expect(planStage({ beats: [{ takes: t(ID(1)) }, { takes: null }] })).toBe(1);
    expect(planStage({ beats: [{ takes: t(null, true) }] })).toBe(1);
  });
});
