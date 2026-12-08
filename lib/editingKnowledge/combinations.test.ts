// Combinations of techniques and hook partners (types.ts combinationSpec, hookSpec; ./combinations.ts): the type
// keeps every earlier hook valid, refuses a malformed combination, and the library-wide rules catch what one entry
// cannot see.

import { describe, expect, it } from "vitest";
import { combinationGroup, combinationIssues } from "./combinations";
import { hookSpec, techniqueInput, type TechniqueInput } from "./types";
import { SEED_TECHNIQUES } from "./seed/techniques";

const base = (id: string, over: Partial<TechniqueInput> = {}): TechniqueInput => ({
  id, name: `TEST ${id}`, category: "visual_hooks", description: "d", purpose: "p", useCases: ["u"], avoidCases: ["a"],
  evidence: [{ kind: "technical_fact", source: "TEST", ref: "TEST", note: "n" }], evidenceClass: "technical_fact", confidence: "high", ...over,
});

describe("hookSpec, widened on 2026-12-07", () => {
  it("still reads every hook as written before (bare ids, one timing, no kind)", () => {
    expect(hookSpec.safeParse({ openingFootage: "x", timing: { atSec: 0, withinSec: 2 }, combinesWith: ["sound-of-the-action", "question-hook"] }).success).toBe(true);
  });

  it("takes a kind, per-part timing, and partners with a role and an order", () => {
    const r = hookSpec.safeParse({ kind: "visual", partTiming: { footage: { atSec: 0 }, text: { atSec: 0.3, withinSec: 3 } }, combinesWith: ["a-b", { id: "c-d", role: "sound", order: 1 }] });
    expect(r.success).toBe(true);
  });

  it("refuses an unknown kind, part or role", () => {
    expect(hookSpec.safeParse({ kind: "magic" }).success).toBe(false);
    expect(hookSpec.safeParse({ partTiming: { smell: { atSec: 0 } } }).success).toBe(false);
    expect(hookSpec.safeParse({ combinesWith: [{ id: "c-d", role: "smell" }] }).success).toBe(false);
  });

  it("a hook's kind must be one its style lists, and a hook does not combine with itself", () => {
    expect(techniqueInput.safeParse(base("h-one", { hook: { kind: "audio" }, style: { hooks: { kinds: ["visual"] } } })).success).toBe(false);
    expect(techniqueInput.safeParse(base("h-one", { hook: { combinesWith: [{ id: "h-one" }] } })).success).toBe(false);
  });
});

describe("combinationSpec", () => {
  const combo = (c: TechniqueInput["combination"], over: Partial<TechniqueInput> = {}) => techniqueInput.safeParse(base("combo-x", { combination: c, ...over }));
  const m = (id: string, order = 1) => ({ id, role: "a part", order });

  it("takes two members or more with a role and an order, when it works, and how to adapt it", () => {
    expect(combo({ members: [m("a-a"), m("b-b", 2)], effectiveWhen: ["w"], memberConflicts: [], adapt: [] }).success).toBe(true);
  });

  it("refuses one member, a repeated member, itself, an empty when, a member conflict naming a non-member, and an editor rule", () => {
    expect(combo({ members: [m("a-a")], effectiveWhen: ["w"] }).success).toBe(false);
    expect(combo({ members: [m("a-a"), m("a-a", 2)], effectiveWhen: ["w"] }).success).toBe(false);
    expect(combo({ members: [m("a-a"), m("combo-x")], effectiveWhen: ["w"] }).success).toBe(false);
    expect(combo({ members: [m("a-a"), m("b-b")], effectiveWhen: [] }).success).toBe(false);
    expect(combo({ members: [m("a-a"), m("b-b")], effectiveWhen: ["w"], memberConflicts: [{ a: "a-a", b: "z-z", why: "y" }] }).success).toBe(false);
    expect(combo({ members: [m("a-a"), m("b-b")], effectiveWhen: ["w"] }, { reach: "editor_rule" }).success).toBe(false);
  });
});

describe("combinationIssues (across the library)", () => {
  const m = (id: string) => ({ id, role: "r", order: 1 });
  it("finds a missing member, a member that is a combination, and an unexplained conflict between members", () => {
    const lib = [
      { id: "a-a", conflicts: ["b-b"] }, { id: "b-b", conflicts: ["a-a"] },
      { id: "c-c", combination: { members: [m("a-a"), m("z-z")], memberConflicts: [] } },
      { id: "d-d", combination: { members: [m("a-a"), m("b-b")], memberConflicts: [] } },
      { id: "e-e", combination: { members: [m("a-a"), m("b-b")], memberConflicts: [{ a: "b-b", b: "a-a", why: "the reveal follows the hero" }] } },
      { id: "f-f", combination: { members: [m("c-c"), m("b-b")], memberConflicts: [] } },
    ];
    expect(combinationIssues(lib)).toEqual([
      "c-c: member z-z is not in the library.",
      "d-d: members a-a and b-b conflict, and the combination does not say why it holds them together.",
      "f-f: member c-c is itself a combination.",
    ]);
  });

  it("hook partners: must exist; a partner that is a hook lists it back; one that is not a hook need not", () => {
    const lib = [
      { id: "h-a", hook: { combinesWith: ["h-b", { id: "shot-c" }, "nope-x"] } },
      { id: "h-b", hook: { combinesWith: [] } },
      { id: "shot-c" },
    ];
    expect(combinationIssues(lib)).toEqual(["h-a: hook partner h-b is a hook and does not list h-a back.", "h-a: hook partner nope-x is not in the library."]);
  });

  it("the seed keeps every rule", () => {
    expect(combinationIssues(SEED_TECHNIQUES.map((s) => s.technique))).toEqual([]);
  });
});

describe("combinationGroup", () => {
  const t = { id: "combo-x", name: "TEST", category: "visual_hooks" as const, version: 3, evidence: [{ source: "TEST source" }], combination: { members: [{ id: "b-b", role: "second", order: 2 }, { id: "a-a", role: "first", order: 1 }], effectiveWhen: ["w"], memberConflicts: [], adapt: [] } };
  it("is returned only when every member is eligible and one is selected, members in order, each marked", () => {
    expect(combinationGroup(t, new Set(["a-a"]), new Set(["a-a"]))).toBeNull();
    expect(combinationGroup(t, new Set(["a-a", "b-b"]), new Set())).toBeNull();
    expect(combinationGroup(t, new Set(["a-a", "b-b"]), new Set(["b-b"]))).toEqual({
      id: "combo-x", name: "TEST", category: "visual_hooks",
      members: [{ id: "a-a", role: "first", order: 1, selected: false }, { id: "b-b", role: "second", order: 2, selected: true }],
      effectiveWhen: ["w"], provenance: { library: "techniques", entryId: "combo-x", version: 3, source: "TEST source" },
    });
  });
});
