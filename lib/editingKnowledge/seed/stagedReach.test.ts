// Staged techniques (reach "staged", types.ts TECHNIQUE_REACHES) and what a cut's model reads. With the setting
// EDITING_KNOWLEDGE_STAGED not exactly "1" (lib/editingKnowledge/stagedFlag.ts; set nowhere), every evaluation case of the
// knowledge-influence set, with the whole seed loaded, is built with the evaluation's own request builder at the
// production limits twice, with the seed as it is and with every staged entry taken out, and for both conditions:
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

const h = vi.hoisted(() => ({ params: [] as unknown[] }));
vi.mock("@/lib/anthropic", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  anthropic: { messages: { create: async (p: unknown) => { h.params.push(p); return { stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: {} }; } } },
  modelFor: () => "claude-sonnet-5-5",
  effortFor: () => ({}),
}));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

const STAGED = SEED_TECHNIQUES.filter((s) => s.technique.reach === "staged").map((s) => s.technique.id).sort();

/**
 * A package as JSON without what differs by design: its own timing, the staged ids it lists, and their count
 * (stats.considered counts every row read; filtered.counts says how many were set aside, D69). Every item, decision,
 * constraint, budget record and named drop is compared.
 */
const sameness = (p: EditingContextPackage | null | undefined) => {
  if (!p) return null;
  const { staged: _s, stats, filtered, ...rest } = p;
  void _s;
  return JSON.stringify({ ...rest, stats: { ...stats, latencyMs: 0, considered: 0 }, filtered: { ...filtered, counts: filtered.counts.filter((c) => c.inventory !== "D69") } });
};

type Built = { block: string; params: string; pkg: string | null; rules: string[] };

/** Every case, both conditions, the whole seed loaded; `without` takes the staged entries out of the seed first. */
async function build(without: boolean): Promise<Map<string, Built>> {
  vi.resetModules();
  if (without) {
    vi.doMock("@/lib/editingKnowledge/seed/techniques", async (orig) => {
      const m = await orig<typeof import("./techniques")>();
      return { ...m, SEED_TECHNIQUES: m.SEED_TECHNIQUES.filter((s) => s.technique.reach !== "staged") };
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
  it("the seed stages the three judgements that changed pinned cases", () => {
    expect(STAGED).toEqual(["no-setup-opening", "one-hue-one-accent", "slow-push-or-hold"]);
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
    const none = await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: ALL.filter((t) => t.reach !== "staged"), stagedReleased: false }));
    expect(off.staged).toEqual(STAGED);
    expect(off.filtered.counts.filter((c) => c.inventory === "D69")).toEqual([expect.objectContaining({ library: "techniques", count: STAGED.length })]);
    expect(sameness(off)).toBe(sameness(none));
    const sent = JSON.stringify({ ...off, staged: undefined });
    for (const id of STAGED) expect(sent, id).not.toContain(`"${id}"`);
    // Unset, and anything but exactly "1", is off.
    for (const v of [undefined, "", "true", " 1", "0"]) {
      vi.stubEnv("EDITING_KNOWLEDGE_STAGED", v as string);
      expect((await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: ALL }))).staged, String(v)).toEqual(STAGED);
      vi.unstubAllEnvs();
    }
  });

  it("not eligible (a category not asked for): not listed", async () => {
    const p = await retrieveEditingContext(req({ techniqueCategories: ["captions"] as TechniqueCategory[] }), deps({ prefs: PREFS, techniques: ALL, stagedReleased: false }));
    expect("staged" in p).toBe(false);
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
