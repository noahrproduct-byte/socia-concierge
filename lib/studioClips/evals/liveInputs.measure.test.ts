// What filling a live cut's request (lib/editingKnowledge/cutInputs.ts) changes, measured with no model, both switches
// on (the decision step, staged knowledge released): for four cuts, the techniques eligible, selected (their values
// compete on the ladder), planned, guided and executed, before (today's step-on request) and after; the guide against
// its 1,200-character cap; the block against its 2,000; and what the package's 4,000-character budget left out. Each
// request is built as the decision runner builds a live cut's (decisions.ts), over its fixtures: TEST Brand A's
// preferences, the whole seed, and the competitor Reel. The numbers are printed with SHOW_MEASURES=1 (docs:
// EVALUATIONS.md, "What a live cut's request leaves out"). The cuts:
//   talk + kind   footage measured as talk, the kind of video "talking head" chosen;
//   demo + plan   short footage, the kind "product demo", a plan post's platform and objective (no cut path knows a
//                 destination today: the destination is given to the pure function as a plan post would give it);
//   started Reel  short footage, started from the competitor's Reel, its row held by the brand (a started cut keeps the
//                 Reel's look: lookKept);
//   nothing       short footage, nothing chosen: must be today's request exactly.
import { describe, expect, it } from "vitest";
import { CUT_LIMITS, cutBrief, requestFor, type CutKnowledgeArgs } from "@/lib/editingKnowledge/cut";
import type { CutSources } from "@/lib/editingKnowledge/cutInputs";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { keyWordsRule } from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { P1, WS_A, deps, seedTechniques } from "@/lib/editingKnowledge/testFixtures";
import { PLAN_LIMITS, planTechniques } from "@/lib/creativeDecision/plan";
import { footageForRetrieval, styleBeforeCut } from "@/lib/creativeDecision/decide";
import { DECISION_ACCOUNT, PREFERENCES, REFERENCE, decideClipsOf, decisionClips, type Footage } from "./decisions";

const OBJECTIVE = "more people coming in for lunch";
const PROMPT = "Make a short video about our fresh pizza.";

type Cut = { name: string; footage: Footage; sources: (before: ReturnType<typeof styleBeforeCut>) => CutSources; lookKept?: boolean };
const CUTS: Cut[] = [
  { name: "talk + kind", footage: "plain", sources: (before) => ({ ...(before ? { styleBefore: before } : {}), kind: "talking head" }) },
  { name: "demo + plan", footage: "short", sources: (before) => ({ ...(before ? { styleBefore: before } : {}), kind: "product demo", destination: { platform: "instagram", objective: OBJECTIVE, from: "plan_post" } }) },
  { name: "started Reel", footage: "short", sources: (before) => ({ ...(before ? { styleBefore: before } : {}), startedReel: "TEST_red_box_pizza" }), lookKept: true },
  { name: "nothing", footage: "short", sources: (before) => (before ? { styleBefore: before } : {}) },
];

async function measure(cut: Cut, filled: boolean) {
  const clips = decisionClips(cut.footage);
  const parts = { prompt: PROMPT, expanded: null, chosen: null, guide: null };
  const before = styleBeforeCut({ clips: decideClipsOf(clips), brief: parts });
  const footage = footageForRetrieval({ clips: decideClipsOf(clips) });
  const args: CutKnowledgeArgs = { client: null, ownerId: "u-test", wsId: WS_A, brief: cutBrief(parts, Boolean(cut.lookKept)), industry: DECISION_ACCOUNT.niche, projectId: P1, decisionStep: true, footage, plan: true, ...(filled ? { sources: cut.sources(before) } : {}) };
  const { req, deps: d, filled: f } = await requestFor(args, deps({ prefs: PREFERENCES, refs: [REFERENCE], techniques: seedTechniques(), stagedReleased: true }));
  const pkg = await retrieveEditingContext(req!, d);
  const { text: block } = contextBlock(pkg, { keyWords: keyWordsRule(args.brief), maxChars: CUT_LIMITS.blockChars, namesBudgetCuts: true });
  const plan = planTechniques({ pkg, classification: { style: before, format: f?.format ?? null }, footage: footage.counts, objective: Boolean(f?.objective), lookKept: Boolean(cut.lookKept), personSpoke: true })!;
  const fates = plan.items.flatMap((i) => [i.fate, ...i.members.map((m) => m.fate)]);
  return {
    req, pkg, plan, block,
    row: {
      format: req?.format ?? null,
      eligible: pkg.planning!.techniques.length,
      selected: pkg.planning!.techniques.filter((t) => t.fit > 0).length,
      planned: plan.items.length,
      guided: fates.filter((x) => x === "guide").length,
      executed: fates.filter((x) => x === "execute").length,
      recordOnly: fates.filter((x) => x === "record_only").length,
      guideChars: plan.guide?.length ?? 0,
      blockChars: block.length,
      budgetLeftOut: pkg.budget.omitted.filter((o) => o.stage === "budget").length,
      // By the part each came from: which of what the cut was told the budget gave up.
      leftOutParts: Object.entries(pkg.budget.omitted.filter((o) => o.stage === "budget").reduce<Record<string, number>>((n, o) => ({ ...n, [o.part]: (n[o.part] ?? 0) + 1 }), {})).map(([k, v]) => `${k} ${v}`).join(", "),
      guidanceKept: pkg.parts.socia_guidance?.length ?? 0,
      referenceLends: pkg.decisions.filter((x) => x.winner.provenance.library === "references").length,
    },
  };
}

describe("a live cut's honest inputs, measured (both switches on, no model)", () => {
  it("the guide and the block stay within their caps; a cut with nothing chosen is exactly today's; the numbers", async () => {
    const rows: Record<string, unknown>[] = [];
    for (const cut of CUTS) {
      const [a, b] = [await measure(cut, false), await measure(cut, true)];
      for (const m of [a, b]) {
        expect(m.row.guideChars, cut.name).toBeLessThanOrEqual(PLAN_LIMITS.guideChars);
        expect(m.row.blockChars, cut.name).toBeLessThanOrEqual(CUT_LIMITS.blockChars);
      }
      rows.push({ cut: cut.name, when: "before", ...a.row }, { cut: cut.name, when: "after", ...b.row });
      if (cut.name === "nothing") {
        expect(JSON.stringify(b.req)).toBe(JSON.stringify(a.req));
        // The package, apart from how long retrieval took.
        const timeless = (p: typeof a.pkg) => JSON.stringify({ ...p, stats: { ...p.stats, latencyMs: 0 } });
        expect(timeless(b.pkg)).toBe(timeless(a.pkg));
        expect(b.block).toBe(a.block);
        expect(JSON.stringify(b.plan.record)).toBe(JSON.stringify(a.plan.record));
      }
    }
    // What changed, pinned so a change to retrieval or the plan is seen here first.
    const after = (name: string) => rows.find((r) => r.cut === name && r.when === "after")!;
    expect(after("talk + kind").format).toBe("talking_head");
    expect(after("demo + plan").format).toBe("product_demo");
    expect(after("started Reel").referenceLends).toBeGreaterThan(0);
    if (process.env.SHOW_MEASURES === "1") console.table(rows);
  });
});
