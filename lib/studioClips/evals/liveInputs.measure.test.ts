// What filling a live cut's request (lib/editingKnowledge/cutInputs.ts) changes, measured with no model, both switches
// on (the decision step, staged knowledge released): for four cuts, the techniques eligible, selected (their values
// compete on the ladder), in the package, planned, guided and executed, before (today's step-on request) and after; the
// guide against its 1,200-character cap; the block against its 2,000; and what the package's 4,000-character budget
// left out, by section. And the budget rule a filled request carries (docs/editor/CREATIVE_DECISIONS.md section 20):
// the footage analysis, the brand line and SOCIA's guidance are never left out for a technique, the package carries
// only the techniques the plan sends, with their capability lines. Each request is built as the decision runner builds
// a live cut's (decisions.ts) over its fixtures: TEST Brand A's preferences (with one for its kind "talking head"), the
// whole seed, the competitor Reel, a brief with SOCIA's fuller version and guidance. The numbers are printed with
// SHOW_MEASURES=1 (EVALUATIONS.md, "What a live cut's request leaves out"). The cuts:
//   talk + kind   the kind of video "talking head" chosen;
//   demo + plan   the kind "product demo", and a plan post's platform and objective (no cut path knows a destination
//                 today: it is given to the pure function as a plan post would give it);
//   started Reel  started from the competitor's Reel, its row held by the brand (a started cut keeps the Reel's look);
//   nothing       nothing chosen: must be today's request exactly.
import { describe, expect, it } from "vitest";
import { CUT_LIMITS, cutBrief, requestFor, type CutKnowledgeArgs } from "@/lib/editingKnowledge/cut";
import type { CutSources } from "@/lib/editingKnowledge/cutInputs";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { keyWordsRule } from "@/lib/editingKnowledge/personalize";
import { PROTECTED_PARTS, retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { P1, WS_A, deps, seedTechniques } from "@/lib/editingKnowledge/testFixtures";
import { PLAN_LIMITS, planTechniques, sentIds } from "@/lib/creativeDecision/plan";
import { footageForRetrieval, styleBeforeCut } from "@/lib/creativeDecision/decide";
import { DECISION_ACCOUNT, KIND_PREFERENCE, PREFERENCES, REFERENCE, answerOf, decideClipsOf, decisionClips, stepCutAndRecord, stepRequest, type DecisionCase } from "./decisions";
import type { Ask } from "@/lib/creativeDecision/answer";

const OBJECTIVE = "more people coming in for lunch";
const PARTS = {
  prompt: "Make a short video about our fresh pizza.",
  expanded: "A short reel of the fresh pizza coming out of the oven, the owner saying why it is made every morning.",
  guide: "Your look: clean white captions, short lines, the pizza first.",
  chosen: null,
};

type Cut = { name: string; sources: CutSources; lookKept?: boolean; product?: boolean };
const CUTS: Cut[] = [
  { name: "talk + kind", sources: { kind: "talking head" } },
  { name: "demo + plan", sources: { kind: "product demo", destination: { platform: "instagram", objective: OBJECTIVE, from: "plan_post" } } },
  { name: "started Reel", sources: { startedReel: "TEST_red_box_pizza" }, lookKept: true },
  { name: "nothing", sources: {} },
  // Branch ws-auto: nothing chosen, the format from the brand's own studied videos (cutInputs.ts dnaFormat).
  { name: "talk, DNA", sources: { dna: { format: "talking_head", from: "dna_dominant" } } },
  { name: "product clip, DNA", sources: { dna: { format: "product_demo", from: "dna_dominant" } }, product: true },
  { name: "product clip, nothing", sources: {}, product: true },
];

async function measure(cut: Cut, filled: boolean) {
  // A product clip cut: the fixture's silent oven clip alone, no speech.
  const clips = decisionClips("plain").filter((c) => !cut.product || c.id !== "clip-talk");
  const footage = footageForRetrieval({ clips: decideClipsOf(clips) });
  const args: CutKnowledgeArgs = { client: null, ownerId: "u-test", wsId: WS_A, brief: cutBrief(PARTS, Boolean(cut.lookKept)), industry: DECISION_ACCOUNT.niche, projectId: P1, decisionStep: true, footage, plan: true, ...(cut.sources.kind ? { kind: cut.sources.kind } : {}), ...(filled ? { sources: cut.sources } : {}) };
  const { req, deps: d, filled: f } = await requestFor(args, deps({ prefs: [...PREFERENCES, KIND_PREFERENCE], refs: [REFERENCE], techniques: seedTechniques(), stagedReleased: true }));
  const pkg = await retrieveEditingContext(req!, d);
  const { text: block } = contextBlock(pkg, { keyWords: keyWordsRule(args.brief), maxChars: CUT_LIMITS.blockChars, namesBudgetCuts: true });
  // The plan as the server makes it after retrieval (techniquePlanFor), over the same package.
  const before = styleBeforeCut({ clips: decideClipsOf(clips), brief: PARTS });
  const plan = planTechniques({ pkg, classification: { style: before, format: f?.format ?? null }, footage: footage.counts, objective: Boolean(f?.objective), lookKept: Boolean(cut.lookKept), personSpoke: true })!;
  const fates = plan.items.flatMap((i) => [i.fate, ...i.members.map((m) => m.fate)]);
  const lengthCut = pkg.budget.omitted.filter((o) => o.stage === "budget");
  const bySection = Object.entries(lengthCut.reduce<Record<string, number>>((n, o) => ({ ...n, [o.part]: (n[o.part] ?? 0) + 1 }), {})).map(([k, v]) => `${k} ${v}`).join(", ");
  return {
    req, pkg, plan, block,
    row: {
      format: req?.format ?? null,
      eligible: pkg.planning!.techniques.length,
      selected: pkg.planning!.techniques.filter((t) => t.fit > 0).length,
      inPackage: pkg.parts.professional.length,
      planned: plan.items.length,
      guided: fates.filter((x) => x === "guide").length,
      executed: fates.filter((x) => x === "execute").length,
      recordOnly: fates.filter((x) => x === "record_only").length,
      guideChars: plan.guide?.length ?? 0,
      blockChars: block.length,
      packageChars: pkg.stats.chars,
      leftOut: lengthCut.length,
      leftOutBySection: bySection || "none",
      unplannedSetAside: pkg.filtered.counts.find((c) => c.inventory === "D70")?.count ?? 0,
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
        expect(m.row.packageChars, cut.name).toBeLessThanOrEqual(CUT_LIMITS.packageChars);
      }
      rows.push({ cut: cut.name, when: "before", ...a.row }, { cut: cut.name, when: "after", ...b.row });
      if (cut.name.endsWith("nothing")) {
        expect(JSON.stringify(b.req)).toBe(JSON.stringify(a.req));
        // The package, apart from how long retrieval took.
        const timeless = (p: typeof a.pkg) => JSON.stringify({ ...p, stats: { ...p.stats, latencyMs: 0 } });
        expect(timeless(b.pkg)).toBe(timeless(a.pkg));
        expect(b.block).toBe(a.block);
        expect(JSON.stringify(b.plan.record)).toBe(JSON.stringify(a.plan.record));
      }
    }
    const after = (name: string) => rows.find((r) => r.cut === name && r.when === "after")!;
    expect(after("talk + kind").format).toBe("talking_head");
    expect(after("demo + plan").format).toBe("product_demo");
    expect(after("talk, DNA").format).toBe("talking_head");
    expect(after("product clip, DNA").format).toBe("product_demo");
    if (process.env.SHOW_MEASURES === "1") console.table(rows);
  });

  // Branch ws-exec (2026-12-08): the destination from a plan post, and look values read from the person's typed words,
  // through the decision runner's live request and the step's own execution (decisions.ts stepRequest, stepCutAndRecord),
  // with a stand-in answer. "executed" is the plan's techniques set by rule; "look applied" the person's look values
  // set by personalizeEdl's rules at the instruction's rank; "after asks" the plan re-run over the same package.
  it("a plan post's destination, typed caption words, and nothing chosen: eligible, planned, guided, executed", async () => {
    const ask = (quote: string, set: NonNullable<Ask["set"]>): Ask => ({ target: "captions", operation: "change", scope: "whole", quote, set });
    const base: DecisionCase = { id: "measure", level: 3, why: "measure", brief: { prompt: PARTS.prompt }, reading: null, footage: "plain", knowledge: { preferences: true, technique: true, reference: true }, objective: OBJECTIVE, expected: [], mustNot: [], plan: {}, standIn: { decision: { style: "none", asks: [] } } };
    const runs: [string, DecisionCase][] = [
      ["plan post (Instagram, its purpose)", { ...base, live: { plan: { platform: "Instagram", purpose: OBJECTIVE } } }],
      ["typed: subtitle style captions at the top", { ...base, brief: { prompt: "Make a short video about our pizza with subtitle style captions at the top." }, standIn: { decision: { style: "none", asks: [ask("subtitle style captions at the top", { captionStyle: "subtitle", captionPlacement: "top" })] } } }],
      ["nothing chosen", base],
    ];
    const rows: Record<string, unknown>[] = [];
    for (const [name, c] of runs) {
      const r = await stepRequest(c);
      const made = stepCutAndRecord(r, answerOf(c.standIn!));
      const fates = (r.planned?.items ?? []).flatMap((i) => [i.fate, ...i.members.map((m) => m.fate)]);
      const look = made.decision.properties.filter((p) => ["captions.style", "captions.placement"].includes(p.path) && p.source?.rank === "project_instruction");
      rows.push({
        cut: name, platform: r.filled?.platform ?? null, objective: Boolean(r.filled?.objective),
        eligible: r.pkg.planning?.techniques.length ?? 0, planned: r.planned?.items.length ?? 0,
        guided: fates.filter((x) => x === "guide").length, executed: fates.filter((x) => x === "execute").length,
        lookApplied: look.filter((p) => p.execution === "applied").length,
        afterAsks: JSON.stringify(made.decision.properties.find((p) => p.path === "plan.after_asks")?.value ?? null),
        guideChars: r.planned?.guide?.length ?? 0,
      });
      if (name === "nothing chosen") {
        // Nothing filled: the request and the record are what they were (no `request` on the record).
        expect(r.filled?.platform ?? null).toBeNull();
        expect(made.decision.request).toBeUndefined();
      }
    }
    const row = (n: string) => rows.find((x) => String(x.cut).startsWith(n))!;
    expect(row("plan post")).toMatchObject({ platform: "instagram", objective: true });
    expect(row("typed")).toMatchObject({ lookApplied: 2, executed: 0 });
    if (process.env.SHOW_MEASURES === "1") console.table(rows);
  });

  it("with a format filled: the footage analysis, the brand line and SOCIA's guidance stay in the package (the footage analysis in the block too); only the plan's techniques are carried, with their capability lines", async () => {
    for (const cut of CUTS.filter((c) => c.sources.kind)) {
      const { pkg, plan, block } = await measure(cut, true);
      // Protected: present, and never in budget.omitted.
      for (const part of PROTECTED_PARTS) expect(pkg.parts[part].length, `${cut.name}: ${part}`).toBeGreaterThan(0);
      expect(pkg.budget.omitted.filter((o) => PROTECTED_PARTS.includes(o.part)), cut.name).toEqual([]);
      // In the block: the footage analysis (a data line, kept with the requirements). SOCIA's guidance and the brand's
      // industry line are never block lines (contextBlock.ts: the cut's own text carries them under their own headings).
      expect(block, cut.name).toContain("Footage, as described");
      // The package's techniques are exactly those the plan sends; each is there, with its capability lines.
      const sent = sentIds(plan);
      expect(sent.size, cut.name).toBeGreaterThan(0);
      const carried = new Set(pkg.parts.professional.map((i) => i.provenance.entryId));
      expect(carried, cut.name).toEqual(sent);
      for (const line of pkg.parts.capabilities) expect(sent.has(line.text.split(" needs ")[0]), `${cut.name}: ${line.text}`).toBe(true);
      // Every capability line a sent technique has is carried (none was left out for length).
      expect(pkg.budget.omitted.filter((o) => o.part === "capabilities"), cut.name).toEqual([]);
      // The rest are counted, not lost: set aside under D70, and named on the plan's record.
      expect(pkg.filtered.counts.find((c) => c.inventory === "D70")?.count, cut.name).toBeGreaterThan(0);
    }
  });
});
