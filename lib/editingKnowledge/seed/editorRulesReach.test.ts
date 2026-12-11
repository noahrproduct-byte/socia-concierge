// The editor rules in the seed (reach "editor_rule", moved from ./heldBack.ts on branch ws-rules) and what a cut's
// model reads. Proof that adding them changed nothing that is sent: every evaluation case of the knowledge-influence
// set (lib/studioClips/evals/knowledgeInfluence.cases.ts, the format-named ones included), with the whole seed loaded,
// is built twice with the evaluation's own request builder (caseRequests) at the production limits, once with the seed
// as it is and once with the editor rules taken out, and for both conditions of every case:
//   - the knowledge block is byte for byte the same;
//   - the model's request (opportunityEdl's params, @/lib/anthropic stood in, no call made) is byte for byte the same;
//   - the package is the same object but for its own timing and the `editorRules` list it now carries.
// The two cut functions' requests are pinned by lib/studioClips/cutKnowledgeOn.parity.test.ts against a snapshot
// written before these entries existed; that file passes unchanged.
// Then retrieval's own handling: held apart, never named, selected, counted or lending a value.

import { describe, expect, it, vi } from "vitest";
import type { KnowledgeCase } from "@/lib/studioClips/evals/knowledgeInfluence";
import type { EditingContextPackage, Technique } from "../types";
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

const RULES = SEED_TECHNIQUES.filter((s) => s.technique.reach === "editor_rule").map((s) => s.technique.id).sort();

/**
 * A package as JSON without what differs by design: its own timing, the editor rules it holds apart, and their count
 * (stats.considered counts every row read; filtered.counts says how many were held apart, D67). Every item, decision,
 * constraint, budget record and named drop is compared.
 */
const sameness = (p: EditingContextPackage | null | undefined) => {
  if (!p) return null;
  const { editorRules: _r, stats, filtered, ...rest } = p;
  void _r;
  return JSON.stringify({ ...rest, stats: { ...stats, latencyMs: 0, considered: 0 }, filtered: { ...filtered, counts: filtered.counts.filter((c) => c.inventory !== "D67") } });
};

type Built = { block: string; params: string; pkg: string | null; rules: string[] };

/** Every case, both conditions, the whole seed loaded; `without` takes the editor rules out of the seed first. */
async function build(without: boolean): Promise<Map<string, Built>> {
  vi.resetModules();
  if (without) {
    vi.doMock("@/lib/editingKnowledge/seed/techniques", async (orig) => {
      const m = await orig<typeof import("./techniques")>();
      return { ...m, SEED_TECHNIQUES: m.SEED_TECHNIQUES.filter((s) => s.technique.reach !== "editor_rule") };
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
      out.set(`${c0.id}/${r.condition}`, { block: r.acct.knowledge ?? "", params: JSON.stringify(h.params), pkg: sameness(r.knowledge?.pkg), rules: (r.knowledge?.pkg.editorRules ?? []).map((x) => x.id) });
    }
  }
  vi.doUnmock("@/lib/editingKnowledge/seed/techniques");
  vi.resetModules();
  return out;
}

describe("the editor rules in the seed and what a cut's model reads", () => {
  it("are the 18 rules moved from heldBack.ts and the 6 of Phase 4 (2026-12-07), each marked editor_rule", () => {
    expect(RULES).toEqual([
      "action-sound-leads", "ask-in-post-caption", "calm-premium-long-shots", "clean-cut-no-glitches", "cut-on-action", "dissolve-only-without-speech", "end-on-the-payoff",
      "ending-room-to-land", "energetic-quick-cuts", "fewer-segments-hold-longer", "hook-inside-three-seconds", "no-shot-drags", "one-hero-hold",
      "one-take-per-line", "opener-on-the-action", "punch-in-for-variety", "safe-zone-for-text", "short-form-average-cut", "short-text-lines", "speech-pauses-tightened", "sports-montage-build",
      "text-starts-and-ends-with-its-shot", "text-time-to-read", "voice-first-quiet-b-roll",
    ]);
  });

  it("leave every case's knowledge block, model request and package byte for byte as they were, both conditions, the whole seed loaded", async () => {
    const before = await build(true), after = await build(false);
    const { CASES } = await import("@/lib/studioClips/evals/knowledgeInfluence.cases");
    expect(before.size).toBe(2 * CASES.length);
    expect(after.size).toBe(before.size);
    let withBlock = 0, formatNamed = 0;
    for (const [key, a] of after) {
      const b = before.get(key)!;
      expect(a.block, `${key}: block`).toBe(b.block);
      expect(a.params, `${key}: model params`).toBe(b.params);
      expect(a.pkg, `${key}: package`).toBe(b.pkg);
      expect(b.rules, key).toEqual([]);
      // The "with" condition loads the whole seed, so its package holds every editor rule; "without" holds the case's base only.
      if (key.endsWith("/with") && a.pkg) expect(a.rules, key).toEqual(RULES);
      else expect([[], RULES], key).toContainEqual(a.rules);
      if (a.block) withBlock++;
      if (a.block && CASES.find((c) => key.startsWith(`${c.id}/`))?.format) formatNamed++;
    }
    // Not vacuous: most cases send a block, and format-named ones (where a format-scoped rule would have been selected) are among them.
    expect(withBlock).toBeGreaterThan(CASES.length);
    expect(formatNamed).toBeGreaterThan(3);
    // None of their names or ids is in anything sent.
    const sent = [...after.values()].map((x) => x.params).join("\n");
    for (const id of RULES) expect(sent, id).not.toContain(`technique ${id} `);
  }, 300_000);
});

describe("retrieval holds editor rules apart", () => {
  const ALL = seedTechniques();
  // Made once: each call makes new ids, and the two packages compared must read the same rows.
  const PREFS = brandAPrefs();
  const textOnly = ALL.filter((t) => t.reach !== "editor_rule");
  const req = (o: Record<string, unknown> = {}) => ({ brandId: WS_A, brief: { prompt: "A calm, premium cut of the room. Cut on action, hook inside 3 s, short text lines.", expanded: null, chosen: null, guide: null }, industry: "spa", platform: "instagram" as const, maxChars: CUT_LIMITS.packageChars, ...o });
  const both = async (o: Record<string, unknown> = {}, techniques: Technique[] = ALL) => ({
    on: await retrieveEditingContext(req(o), deps({ prefs: PREFS, techniques })),
    off: await retrieveEditingContext(req(o), deps({ prefs: PREFS, techniques: textOnly })),
  });

  it("names, selects, lists and counts none of them, even when the person's words name them or a format is named", async () => {
    for (const o of [{}, { format: "restaurant" }, { format: "product_demo", techniqueCategories: ["cutting", "retention", "typography"] }]) {
      const { on, off } = await both(o);
      expect(sameness(on), JSON.stringify(o)).toBe(sameness(off));
      // Counted as read, and said where they went.
      expect(on.stats.considered - off.stats.considered).toBe(RULES.length);
      expect(on.filtered.counts.filter((c) => c.inventory === "D67")).toEqual([expect.objectContaining({ library: "techniques", count: RULES.length })]);
      expect(on.editorRules?.map((r) => r.id)).toEqual(RULES);
      expect(off.editorRules).toBeUndefined();
      const sent = JSON.stringify({ ...on, editorRules: undefined });
      for (const id of RULES) expect(sent, id).not.toContain(`"${id}"`);
      expect(contextBlock(on, { keyWords: "stated", maxChars: CUT_LIMITS.blockChars }).text).toBe(contextBlock(off, { keyWords: "stated", maxChars: CUT_LIMITS.blockChars }).text);
    }
  });

  it("each held rule carries its library provenance and its evaluation lines, and no style value", async () => {
    const { on } = await both();
    const calm = on.editorRules!.find((r) => r.id === "calm-premium-long-shots")!;
    expect(calm.provenance).toMatchObject({ library: "techniques", entryId: "calm-premium-long-shots", version: 1, evidence: "professional_principle" });
    expect(calm.evaluation).toEqual(["Shots average 2.5 to 6 s", "At most one text line", "The last shot runs at least 2.5 s"]);
    expect(Object.keys(calm).sort()).toEqual(["category", "evaluation", "id", "name", "provenance"]);
  });

  it("holds only active ones; a deprecated editor rule is not held and not counted", async () => {
    const deprecated = ALL.map((t) => (t.id === "one-hero-hold" ? { ...t, status: "deprecated" as const } : t));
    const { on, off } = await both({}, deprecated);
    expect(on.editorRules!.map((r) => r.id)).toEqual(RULES.filter((id) => id !== "one-hero-hold"));
    // Counted with the other techniques that are not active (D39), never named.
    const d39 = (p: EditingContextPackage) => p.filtered.counts.find((c) => c.inventory === "D39")?.count ?? 0;
    expect(d39(on) - d39(off)).toBe(1);
    expect(JSON.stringify(on.filtered.items)).not.toContain("one-hero-hold");
    const noD39 = (p: EditingContextPackage) => ({ ...p, filtered: { ...p.filtered, counts: p.filtered.counts.filter((c) => c.inventory !== "D39") } });
    expect(sameness(noD39(on))).toBe(sameness(noD39(off)));
  });

  it("a package with no editor rules is the object it was: no editorRules key", async () => {
    const pkg = await retrieveEditingContext(req(), deps({ techniques: textOnly }));
    expect("editorRules" in pkg).toBe(false);
  });
});
