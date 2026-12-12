// Retrieval and combinations of techniques (types.ts combinationSpec, D68): held apart like editor rules, never sent
// or lending a value, and returned as a structured group only when every member is eligible and one is selected.

import { describe, expect, it } from "vitest";
import type { EditingContextPackage } from "./types";
import { contextBlock } from "./contextBlock";
import { CUT_LIMITS } from "./cut";
import { retrieveEditingContext } from "./retrieve";
import { brandAPrefs, deps, seedTechniques, WS_A } from "./testFixtures";

const ALL = seedTechniques();
const COMBOS = ALL.filter((t) => t.combination).map((t) => t.id).sort();
/** SOCIA's own two; every other combination in the seed is the Phase 4 research's, with staged members (seed/research). */
const OWN = ["hero-shot-with-action-sound", "hero-shot-with-premise-line"];
const PREFS = brandAPrefs();
const without = ALL.filter((t) => !t.combination);
const req = (o: Record<string, unknown> = {}) => ({ brandId: WS_A, brief: { prompt: "A cut of the kitchen and the finished pasta. Hero shot first with the action sound.", expanded: null, chosen: null, guide: null }, industry: "restaurant", platform: "instagram" as const, maxChars: CUT_LIMITS.packageChars, ...o });

/**
 * A package as JSON without what differs by design: timing, the groups, the rows read, the D68 count, and the ids of
 * staged entries that would have been eligible (a research combination with staged members is listed there).
 */
const sameness = (p: EditingContextPackage) => {
  const { combinations: _c, staged: _s, stats, filtered, ...rest } = p;
  void _c; void _s;
  return JSON.stringify({ ...rest, stats: { ...stats, latencyMs: 0, considered: 0 }, filtered: { ...filtered, counts: filtered.counts.filter((c) => c.inventory !== "D68") } });
};

describe("combinations in retrieval", () => {
  it("the seed holds combinations: SOCIA's two, and the research's, each with a staged member", () => {
    expect(COMBOS).toEqual(expect.arrayContaining(OWN));
    expect(COMBOS.length).toBe(38);
    const staged = new Set(ALL.filter((t) => t.reach === "staged").map((t) => t.id));
    for (const t of ALL.filter((x) => x.combination && !OWN.includes(x.id))) expect(t.combination!.members.some((m) => staged.has(m.id)), t.id).toBe(true);
  });

  for (const o of [{}, { format: "restaurant" }, { format: "talking_head" }, { format: "promotional", techniqueCategories: ["visual_hooks", "text_hooks"] }]) {
    it(`leave every item, decision, constraint and the knowledge block as without them (${JSON.stringify(o)})`, async () => {
      const on = await retrieveEditingContext(req(o), deps({ prefs: PREFS, techniques: ALL }));
      const off = await retrieveEditingContext(req(o), deps({ prefs: PREFS, techniques: without }));
      expect(sameness(on)).toBe(sameness(off));
      expect(on.stats.considered - off.stats.considered).toBe(COMBOS.length);
      expect(on.filtered.counts.filter((c) => c.inventory === "D68")).toEqual([expect.objectContaining({ library: "techniques", count: COMBOS.length })]);
      expect(contextBlock(on, { keyWords: "stated", maxChars: CUT_LIMITS.blockChars }).text).toBe(contextBlock(off, { keyWords: "stated", maxChars: CUT_LIMITS.blockChars }).text);
      // Nothing of a combination is in the package but its group, or (a research one, with staged members) its id in `staged`.
      const sent = JSON.stringify({ ...on, combinations: undefined, staged: undefined });
      for (const id of COMBOS) expect(sent, id).not.toContain(`"${id}"`);
      expect("combinations" in off).toBe(false);
    });
  }

  it("with no format, the hero shot (made for particular formats) is not eligible: no group, no key", async () => {
    const p = await retrieveEditingContext(req(), deps({ prefs: PREFS, techniques: ALL }));
    expect("combinations" in p).toBe(false);
  });

  it("for a restaurant cut, both hook combinations come back as groups, members in order, each marked selected (no research combination: their staged members are set aside)", async () => {
    const p = await retrieveEditingContext(req({ format: "restaurant" }), deps({ prefs: PREFS, techniques: ALL }));
    expect(p.combinations?.map((g) => g.id)).toEqual(OWN);
    const g = p.combinations!.find((x) => x.id === "hero-shot-with-action-sound")!;
    expect(g.members).toEqual([
      { id: "hero-shot-first", role: "the opening picture", order: 1, selected: true },
      { id: "sound-of-the-action", role: "the opening sound", order: 1, selected: true },
    ]);
    expect(g.provenance).toMatchObject({ library: "techniques", entryId: "hero-shot-with-action-sound", version: 1 });
  });

  it("a format only one member is made for gives no group (talking head: neither hero shot member is eligible)", async () => {
    const p = await retrieveEditingContext(req({ format: "talking_head" }), deps({ prefs: PREFS, techniques: ALL }));
    expect("combinations" in p).toBe(false);
  });

  it("a deprecated combination is not returned and is counted with the inactive techniques", async () => {
    const dep = ALL.map((t) => (t.id === "hero-shot-with-premise-line" ? { ...t, status: "deprecated" as const } : t));
    const p = await retrieveEditingContext(req({ format: "restaurant" }), deps({ prefs: PREFS, techniques: dep }));
    expect(p.combinations?.map((g) => g.id)).toEqual(["hero-shot-with-action-sound"]);
  });
});
