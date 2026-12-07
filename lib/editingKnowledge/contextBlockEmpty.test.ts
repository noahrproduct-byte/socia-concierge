// "Nothing retrieved for" is said only of a section nothing was retrieved for: a section whose items were retrieved and
// then removed by the package's own budget (pkg.budget.omitted) is named as left out for length instead, on a cut
// the decision step makes (namesBudgetCuts); otherwise the block is main's.
import { describe, expect, it } from "vitest";
import { EMPTY_LEAD, LEFT_LEAD, contextBlock } from "./contextBlock";
import type { EditingContextPackage, PackageItem } from "./types";

const prov = { library: "techniques" as const, entryId: "t1", version: 1, source: "TEST technique", evidence: "professional_principle" as const, confidence: "medium" as const };
const technique: PackageItem = { part: "professional", kind: "technique", provenance: prov, text: "TEST open on the result." };
const pkg = (omitted: EditingContextPackage["budget"]["omitted"]): EditingContextPackage => ({
  brandId: "b", evidence: [], constraints: [], decisions: [], assets: [],
  parts: { customer_instructions: [], socia_guidance: [], footage_analysis: [], dialogue: [], brand: [], personal_dna: [], professional: [technique], competitive: [], business_objectives: [], platform_requirements: [], capabilities: [] },
  sections: { footageUnderstanding: { status: "empty", items: [] }, contentClassification: { status: "empty", items: [] }, creativeDirection: { status: "filled", items: [technique] }, businessObjective: { status: "empty", items: [] }, editingExecution: { status: "empty", items: [] } },
  stats: { latencyMs: 0, considered: 2, returned: 1, chars: 10 },
  budget: { maxChars: 100, invalidMaxChars: null, chars: 10, mandatoryChars: 0, overBudget: false, omitted },
  filtered: { items: [], counts: [] },
});

describe("the block's empty sections", () => {
  it("a data section with nothing retrieved is named as such", () => {
    expect(contextBlock(pkg([])).text).toContain(`${EMPTY_LEAD}Brand preferences; Data; Constraints.`);
  });
  it("a reference retrieved and then cut by the package's budget is left out for length, not 'nothing retrieved'", () => {
    const omitted: EditingContextPackage["budget"]["omitted"] = [{ part: "competitive", kind: "data", source: "TEST reference", rank: "competitive_pattern", role: "winning_value", wins: [], chars: 300, stage: "budget", reason: "character budget" }];
    const text = contextBlock(pkg(omitted), { namesBudgetCuts: true }).text;
    expect(text).toContain(`${EMPTY_LEAD}Brand preferences; Constraints.`);
    expect(text).toContain(`${LEFT_LEAD}Data 1.`);
    // Without the decision step the block is main's, word for word.
    expect(contextBlock(pkg(omitted)).text).toBe(contextBlock(pkg([])).text);
  });
});
