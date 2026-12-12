// Staged techniques (reach "staged", types.ts TECHNIQUE_REACHES) and what a cut's model reads. With the setting
// EDITING_KNOWLEDGE_STAGED not exactly "1" (lib/editingKnowledge/stagedFlag.ts; set nowhere), every evaluation case of the
// knowledge-influence set, with the whole seed loaded (SOCIA's own entries and every Phase 4 research entry, since the
// integration step), is built with the evaluation's own request builder at the production limits twice, with the seed as
// it is and with every staged entry, and every combination with a staged member, taken out, and for both conditions:
//   - the knowledge block is byte for byte the same;
//   - the model's request (opportunityEdl's params, @/lib/anthropic stood in, no call made) is byte for byte the same;
//   - the package is the same object but for its timing, the rows it read, D69's count and the `staged` list.
// Then with the setting "1": a staged technique is selected and sent exactly as the same technique marked text.

import { describe, expect, it, vi } from "vitest";
import type { KnowledgeCase } from "@/lib/studioClips/evals/knowledgeInfluence";
import type { EditingContextPackage, TechniqueCategory } from "../types";
import { contextBlock } from "../contextBlock";
import { CUT_LIMITS } from "../cut";
import { retrieveEditingContext } from "../retrieve";
import { brandAPrefs, deps, seedTechniques, WS_A } from "../testFixtures";
import { SEED_TECHNIQUES } from "./techniques";
import { RESEARCH_TECHNIQUES } from "./research/index";
import { BLOCK_MAX } from "../contextBlock";

const h = vi.hoisted(() => ({ params: [] as unknown[] }));
vi.mock("@/lib/anthropic", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  anthropic: { messages: { create: async (p: unknown) => { h.params.push(p); return { stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: {} }; } } },
  modelFor: () => "claude-sonnet-5-5",
  effortFor: () => ({}),
}));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

const STAGED = SEED_TECHNIQUES.filter((s) => s.technique.reach === "staged").map((s) => s.technique.id).sort();
const STAGED_IDS = new Set(STAGED);
/** A combination with a staged member follows its members (types.ts combinationSpec): out with them. */
const withStagedMember = (t: { combination?: { members: { id: string }[] } | null }) => Boolean(t.combination?.members.some((m) => STAGED_IDS.has(m.id)));
/** SOCIA's own three staged judgements (before the research joined the seed). */
const OWN_STAGED = ["no-setup-opening", "one-hue-one-accent", "slow-push-or-hold"];
/** What the targeted request below measured (the integration step, 2026-12-07). */
// One music technique is kept: the other six eligible ones are removed by the package's character budget (4000), and
// recorded in budget.omitted, as any supporting text is.
const MEASURED_TARGETED = { techniques: 1, category: 7, blockChars: 1927, budget: 2000, packageChars: 1895, packageBudget: 4000 };

/**
 * A package as JSON without what differs by design: its own timing, the staged ids it lists, and their count
 * (stats.considered counts every row read; filtered.counts says how many were set aside, D69). Every item, decision,
 * constraint, budget record and named drop is compared.
 */
const sameness = (p: EditingContextPackage | null | undefined) => {
  if (!p) return null;
  const { staged: _s, stats, filtered, ...rest } = p;
  void _s;
  // D68 counts the combinations read: the research's, with staged members, are taken out with them.
  return JSON.stringify({ ...rest, stats: { ...stats, latencyMs: 0, considered: 0 }, filtered: { ...filtered, counts: filtered.counts.filter((c) => c.inventory !== "D69" && c.inventory !== "D68") } });
};

type Built = { block: string; params: string; pkg: string | null; rules: string[] };

/** Every case, both conditions, the whole seed loaded; `without` takes the staged entries out of the seed first. */
async function build(without: boolean): Promise<Map<string, Built>> {
  vi.resetModules();
  if (without) {
    vi.doMock("@/lib/editingKnowledge/seed/techniques", async (orig) => {
      const m = await orig<typeof import("./techniques")>();
      return { ...m, SEED_TECHNIQUES: m.SEED_TECHNIQUES.filter((s) => s.technique.reach !== "staged" && !withStagedMember(s.technique)) };
    });
  } else vi.doUnmock("@/lib/editingKnowledge/seed/techniques");
  const { CASES } = await import("@/lib/studioClips/evals/knowledgeInfluence.cases");
  const { caseRequests } = await import("@/lib/studioClips/evals/knowledgeInfluence");
  const { opportunityEdl } = await import("@/lib/studioClips/analysis");
  const out = new Map<string, Built>();
  for (const c0 of CASES) {
    const c = { ...c0, underTest: { ...c0.underTest, techniques: "all" as const } } as KnowledgeCase;
    const reqs = await caseRequests(c);
    for (const r of [reqs.without, reqs.with]) {
      h.params.length = 0;
      await opportunityEdl(r.opp, r.clips, r.acct, undefined, r.text, null, r.pick.id);
      out.set(`${c0.id}/${r.condition}`, { block: r.acct.knowledge ?? "", params: JSON.stringify(h.params), pkg: sameness(r.knowledge?.pkg), rules: r.knowledge?.pkg.staged ?? [] });
    }
  }
  vi.doUnmock("@/lib/editingKnowledge/seed/techniques");
  vi.resetModules();
  return out;
}

describe("staged techniques and what a cut's model reads, the setting off", () => {
  it("the seed stages the three judgements that changed pinned cases, and every Phase 4 research technique", () => {
    const research = RESEARCH_TECHNIQUES.map((s) => s.technique);
    expect(STAGED).toEqual([...OWN_STAGED, ...research.filter((t) => !t.combination).map((t) => t.id)].sort());
    expect(STAGED.length).toBe(174);
    // Every research combination has a staged member, so it is taken out with them.
    for (const t of research.filter((x) => x.combination)) expect(withStagedMember(t), t.id).toBe(true);
  });

  it("leave every case's knowledge block, model request and package byte for byte as they were, both conditions, the whole seed loaded", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "");
    const before = await build(true), after = await build(false);
    const { CASES } = await import("@/lib/studioClips/evals/knowledgeInfluence.cases");
    expect(before.size).toBe(2 * CASES.length);
    expect(after.size).toBe(before.size);
    let withBlock = 0, listed = 0;
    for (const [key, a] of after) {
      const b = before.get(key)!;
      expect(a.block, `${key}: block`).toBe(b.block);
      expect(a.params, `${key}: model params`).toBe(b.params);
      expect(a.pkg, `${key}: package`).toBe(b.pkg);
      expect(b.rules, key).toEqual([]);
      if (a.block) withBlock++;
      if (a.rules.length) listed++;
    }
    // Not vacuous: most cases send a block, and the staged entries were read and listed as what would have been used.
    expect(withBlock).toBeGreaterThan(CASES.length);
    expect(listed).toBeGreaterThan(0);
    const sent = [...after.values()].map((x) => x.params).join("\n");
    for (const id of STAGED) expect(sent, id).not.toContain(`technique ${id} `);
    vi.unstubAllEnvs();
  }, 600_000);
});

describe("retrieval and staged techniques", () => {
  const ALL = seedTechniques();
  const PREFS = brandAPrefs();
  const asText = ALL.map((t) => (t.reach === "staged" ? (({ reach: _r, ...rest }) => { void _r; return rest; })(t) : t));
  const req = (o: Record<string, unknown> = {}) => ({ brandId: WS_A, brief: { prompt: "Open on the result, no setup before the point.", expanded: null, chosen: null, guide: null }, industry: "cafe", platform: "instagram" as const, maxChars: CUT_LIMITS.packageChars, techniqueCategories: ["spoken_hooks", "color_grading", "cinematography"] as TechniqueCategory[], ...o });
  const plain = (p: EditingContextPackage) => JSON.stringify({ ...p, stats: { ...p.stats, latencyMs: 0 } });

  it("off (the default): set aside, counted under D69, listed by id where they would have been eligible, nothing else of them in the package", async () => {
    const off = await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: ALL, stagedReleased: false }));
    const none = await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: ALL.filter((t) => t.reach !== "staged" && !withStagedMember(t)), stagedReleased: false }));
    // Listed: the staged entries that would have been eligible (in a category asked for, in scope), and the combinations
    // every member of which would have been; SOCIA's own three among them.
    expect(off.staged).toEqual(expect.arrayContaining(OWN_STAGED));
    for (const id of off.staged ?? []) {
      const t = ALL.find((x) => x.id === id)!;
      expect(t.reach === "staged" || withStagedMember(t), id).toBe(true);
      if (!t.combination) expect(["spoken_hooks", "color_grading", "cinematography"], id).toContain(t.category);
    }
    expect(off.filtered.counts.filter((c) => c.inventory === "D69")).toEqual([expect.objectContaining({ library: "techniques", count: STAGED.length })]);
    expect(sameness(off)).toBe(sameness(none));
    const sent = JSON.stringify({ ...off, staged: undefined });
    for (const id of STAGED) expect(sent, id).not.toContain(`"${id}"`);
    // Unset, and anything but exactly "1", is off.
    for (const v of [undefined, "", "true", " 1", "0"]) {
      vi.stubEnv("EDITING_KNOWLEDGE_STAGED", v as string);
      expect((await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: ALL }))).staged, String(v)).toEqual(off.staged);
      vi.unstubAllEnvs();
    }
  });

  it("not eligible (a category not asked for): not listed", async () => {
    // SOCIA's own entries: none of the three staged is in captions.
    const own = ALL.filter((t) => !RESEARCH_TECHNIQUES.some((r) => r.technique.id === t.id));
    const p = await retrieveEditingContext(req({ techniqueCategories: ["captions"] as TechniqueCategory[] }), deps({ prefs: PREFS, techniques: own, stagedReleased: false }));
    expect("staged" in p).toBe(false);
    // The whole seed: only staged captions entries (and combinations of eligible members) are listed, none of another category.
    const all = await retrieveEditingContext(req({ techniqueCategories: ["captions"] as TechniqueCategory[] }), deps({ prefs: PREFS, techniques: ALL, stagedReleased: false }));
    for (const id of all.staged ?? []) { const t = ALL.find((x) => x.id === id)!; if (!t.combination) expect(t.category, id).toBe("captions"); }
    for (const id of OWN_STAGED) expect(all.staged ?? [], id).not.toContain(id);
  });

  it("on (the setting exactly \"1\"): a staged technique is selected and sent exactly as the same technique marked text", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1");
    const on = await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: ALL }));
    vi.unstubAllEnvs();
    const text = await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: asText, stagedReleased: false }));
    expect(plain(on)).toBe(plain(text));
    expect("staged" in on).toBe(false);
    const item = on.parts.professional.find((i) => i.provenance.entryId === "no-setup-opening")!;
    expect(item.why).toContain("in a category asked for");
    const block = contextBlock(on, { keyWords: "stated", maxChars: CUT_LIMITS.blockChars }).text;
    expect(block).toContain("No setup before the point");
  });
});

describe("targeted retrieval, the staged setting on: one category and one format", () => {
  // The owner: "Do not place the entire curriculum into every AI request. Use targeted retrieval." With every research
  // entry released, a request for one category and one format gets techniques of that category in scope for it, a
  // bounded number, and the knowledge block stays inside its budget (BLOCK_MAX). Measured at the integration step.
  const ALL = seedTechniques();
  const PREFS = brandAPrefs();
  const ask = { brandId: WS_A, brief: { prompt: "A short cut of the finished dish with music under it.", expanded: null, chosen: null, guide: null }, industry: "cafe", platform: "instagram" as const, format: "restaurant" as const, maxChars: CUT_LIMITS.packageChars, techniqueCategories: ["music"] as TechniqueCategory[] };

  it("returns only that category's techniques, a bounded number, and a block within the budget", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1");
    const p = await retrieveEditingContext(ask, deps({ prefs: PREFS, techniques: ALL }));
    vi.unstubAllEnvs();
    const ids = p.parts.professional.filter((i) => i.kind === "technique").map((i) => i.provenance.entryId!);
    // The music techniques in scope for this request (a technique made for other formats or platforms is not eligible).
    const inCategory = ALL.filter((t) => t.category === "music" && !t.combination && t.reach !== "editor_rule"
      && (!t.formats.length || t.formats.includes("restaurant")) && (!t.platforms.length || t.platforms.includes("instagram"))).map((t) => t.id);
    for (const id of ids) expect(inCategory, id).toContain(id);
    // Not the library: of the seed's 270 entries, at most the category's own.
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThanOrEqual(inCategory.length);
    // What the budget removed is recorded, by id: nothing of the category is dropped silently.
    const omitted = p.budget.omitted.filter((o) => o.kind === "technique").map((o) => o.entryId!);
    expect([...ids, ...omitted].filter((id) => inCategory.includes(id)).length).toBe(inCategory.length);
    const block = contextBlock(p, { keyWords: "stated", maxChars: CUT_LIMITS.blockChars }).text;
    expect(block.length).toBeLessThanOrEqual(BLOCK_MAX);
    // The measurement, pinned: change it on purpose only.
    expect({ techniques: ids.length, category: inCategory.length, blockChars: block.length, budget: CUT_LIMITS.blockChars, packageChars: p.budget.chars, packageBudget: p.budget.maxChars }).toEqual(MEASURED_TARGETED);
  });
});
