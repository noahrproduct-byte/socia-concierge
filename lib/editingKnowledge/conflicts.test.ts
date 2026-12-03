// The conflict ladder (brief 15; CREATIVE_DECISIONS.md R3, R8, R16, R17),
// resolved one style path at a time, with the winner, losers, rule and reason.

import { describe, expect, it } from "vitest";
import { blockedPath, hasRejected, leaves, resolveConflicts, type Candidate } from "./conflicts";
import { CONFLICT_PRIORITY, type ConflictRank, type Provenance } from "./types";
import type { StyleSpec } from "./style";

const prov = (source: string): Provenance => ({ library: "request", source, evidence: "inferred", confidence: "unknown" });
const cand = (rank: ConflictRank, style: StyleSpec, label: string, order = 0): Candidate => ({ rank, style, label, order, provenance: prov(label) });

describe("the priority ladder", () => {
  it("is in the order of brief 15, written out here so a reorder of CONFLICT_PRIORITY fails", () => {
    expect([...CONFLICT_PRIORITY]).toEqual([
      "capability_or_security", "project_instruction", "brand_requirement", "confirmed_preference",
      "professional_principle", "observed_preference", "competitive_pattern", "hypothesis",
    ]);
  });

  it("each rank beats every rank below it, on the same path", () => {
    // The literal ladder, not CONFLICT_PRIORITY, so the resolver is checked against the brief's order itself.
    const ranks: ConflictRank[] = ["project_instruction", "brand_requirement", "confirmed_preference", "professional_principle", "observed_preference", "competitive_pattern", "hypothesis"];
    for (let i = 0; i < ranks.length; i++) {
      for (let j = i + 1; j < ranks.length; j++) {
        const { decisions } = resolveConflicts([cand(ranks[j], { pacing: { rhythm: "slow" } }, "weaker"), cand(ranks[i], { pacing: { rhythm: "fast" } }, "stronger")]);
        expect(decisions[0].winner, `${ranks[i]} over ${ranks[j]}`).toMatchObject({ rank: ranks[i], value: "fast" });
        expect(decisions[0].losers).toEqual([expect.objectContaining({ rank: ranks[j], value: "slow" })]);
      }
    }
  });

  it("resolves per path: a project can change the pace and keep the brand's text", () => {
    const { decisions, resolved } = resolveConflicts([
      cand("confirmed_preference", { pacing: { rhythm: "slow" } }, "brand pace"),
      cand("confirmed_preference", { typography: { background: { kind: "none" } } }, "brand text"),
      cand("project_instruction", { pacing: { rhythm: "fast" } }, "this project"),
    ]);
    expect(resolved).toEqual({ pacing: { rhythm: "fast" }, typography: { background: { kind: "none" } } });
    expect(decisions.map((d) => [d.path, d.winner.rank])).toEqual([["pacing.rhythm", "project_instruction"], ["typography.background", "confirmed_preference"]]);
  });

  it("at the same rank the caller's order decides, and the rule says so", () => {
    const { decisions } = resolveConflicts([cand("confirmed_preference", { pacing: { rhythm: "slow" } }, "older", 1), cand("confirmed_preference", { pacing: { rhythm: "steady" } }, "for this format", 0)]);
    expect(decisions[0].winner.value).toBe("steady");
    expect(decisions[0].rule).toContain("At the same priority the entry for this format comes first");
  });

  it("agreeing sources are not losers; a lone source says it stands alone", () => {
    const { decisions } = resolveConflicts([cand("professional_principle", { transitions: { frequency: "minimal" } }, "a"), cand("competitive_pattern", { transitions: { frequency: "minimal" } }, "b")]);
    expect(decisions[0].losers).toEqual([]);
    expect(decisions[0].why).toContain("1 other source agrees");
    expect(decisions[0].rule).toBe("Only professional principle speaks to this, so it stands.");
  });
});

describe("rule 1: capability", () => {
  it("a path the editor cannot do has no winner and becomes a constraint", () => {
    expect(blockedPath("typography.position")?.id).toBe("text_free_position");
    expect(blockedPath("typography.background")).toBeNull();
    const { decisions, constraints, resolved } = resolveConflicts([cand("project_instruction", { typography: { position: { x: 0.2, y: 0.3 } } }, "this project")]);
    expect(decisions[0]).toMatchObject({ path: "typography.position", winner: { rank: "capability_or_security", value: null } });
    expect(decisions[0].losers[0].rank).toBe("project_instruction");
    expect(decisions[0].rule).toMatch(/^Rule 1/);
    expect(constraints).toEqual([expect.objectContaining({ kind: "unsupported_capability", text: expect.stringContaining("text_free_position") })]);
    expect(resolved).toEqual({});
  });
});

describe("rejected preferences", () => {
  const reject = { rank: "confirmed_preference" as const, label: "no boxes", style: { captions: { background: { kind: "box" as const } } }, provenance: prov("customer") };

  it("strike weaker candidates that have the rejected value, and stand as an avoid constraint", () => {
    const { decisions, constraints } = resolveConflicts([
      cand("competitive_pattern", { captions: { background: { kind: "box", color: "#000000" } } }, "reference"),
      cand("hypothesis", { captions: { background: { kind: "none" } } }, "guess"),
    ], [reject]);
    expect(decisions[0].winner).toMatchObject({ rank: "hypothesis", value: { kind: "none" } });
    expect(decisions[0].why).toContain("reference (competitive reference, rejected by the customer)");
    expect(constraints).toContainEqual(expect.objectContaining({ kind: "avoid", text: 'The customer rejected: no boxes (captions.background {"kind":"box"})' }));
  });

  it("do not overrule an explicit instruction for this project", () => {
    const { decisions } = resolveConflicts([cand("project_instruction", { captions: { background: { kind: "box" } } }, "this project")], [reject]);
    expect(decisions[0].winner).toMatchObject({ rank: "project_instruction", value: { kind: "box" } });
  });

  it("match by subset: every rejected key, every rejected list item", () => {
    expect(hasRejected({ kind: "box", color: "#000000" }, { kind: "box" })).toBe(true);
    expect(hasRejected({ kind: "none" }, { kind: "box" })).toBe(false);
    expect(hasRejected(["cut", "whip"], ["whip"])).toBe(true);
    expect(hasRejected("fast", "fast")).toBe(true);
  });
});

it("leaves lists every section.leaf", () => {
  expect(Array.from(leaves({ pacing: { rhythm: "fast", slowMotion: "none" }, cta: { kind: "follow" } }).keys())).toEqual(["pacing.rhythm", "pacing.slowMotion", "cta.kind"]);
});

describe("telling a path decided by a rejection from a value to use", () => {
  it("only a decision the resolver made from a rejection is one", async () => {
    const { decidedByRejection } = await import("./conflicts");
    const r = resolveConflicts(
      [cand("observed_preference", { pacing: { rhythm: "fast" }, captions: { style: "subtitle" } }, "TEST seen")],
      [{ rank: "confirmed_preference", label: "TEST not fast", style: { pacing: { rhythm: "fast" } }, provenance: prov("TEST not fast") }],
    );
    const by = new Map(r.decisions.map((d) => [d.path, d]));
    expect(by.get("pacing.rhythm")!.winner.value).toEqual({ avoid: "fast" });
    expect([decidedByRejection(by.get("pacing.rhythm")!), decidedByRejection(by.get("captions.style")!)]).toEqual([true, false]);
    // A value that merely looks like one is not: the resolver's own rule sentence is part of the test.
    expect(decidedByRejection({ winner: { rank: "confirmed_preference", provenance: prov("TEST"), value: { avoid: "fast" } }, rule: "Only confirmed preference speaks to this, so it stands." })).toBe(false);
    expect(decidedByRejection({ winner: { rank: "confirmed_preference", provenance: prov("TEST"), value: "fast" }, rule: by.get("pacing.rhythm")!.rule })).toBe(false);
  });
});
