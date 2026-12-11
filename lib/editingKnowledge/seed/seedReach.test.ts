// What the entries of 2026-12-07 do to the knowledge a cut's model reads (roadmap workstream B). Built with the
// evaluation's own request builder (lib/studioClips/evals/knowledgeInfluence.ts caseRequests) at the production
// limits, switch on, once with the seed as it is and once with those entries taken out.
//   - Today no screen sends a format (cut.ts), and every new entry is scoped to a format: every evaluation case
//     that names no format gets a byte-identical knowledge block with and without them, the whole seed loaded.
//   - Once a format is sent (workstream D), the restaurant entries are selected for a restaurant cut. On the demo
//     case with the whole seed loaded, nothing of a higher rank is pushed out: the brand's confirmed preferences and
//     the conflict they won stay, and the block stays within 2,000 characters. What goes is lower: the competitor
//     reference's data line (supporting text) leaves the package. Recorded here so a change to it is seen.

import { describe, expect, it, vi } from "vitest";
import type { KnowledgeCase } from "@/lib/studioClips/evals/knowledgeInfluence";
import { BLOCK_MAX } from "../contextBlock";
import { brandAPrefs } from "../testFixtures";
import { SEED_TECHNIQUES } from "./techniques";

const NEW_AT = "2026-12-07T00:00:00.000Z";
// The editor rules added the same day (reach "editor_rule") are never sent at all: ./editorRulesReach.test.ts.
// Combinations and staged techniques (Phase 4, same date) are not sent either: ../retrieveCombinations.test.ts,
// ./stagedReach.test.ts.
const NEW = SEED_TECHNIQUES.filter((s) => s.technique.reviewedAt === NEW_AT && s.technique.reach !== "editor_rule" && s.technique.reach !== "staged" && !s.technique.combination).map((s) => s.technique.id);
const techniquesIn = (block: string) => block.split("\n").map((l) => /\[technique ([a-z0-9-]+) v\d+/.exec(l)?.[1]).filter((x): x is string => !!x);

/** Every case's "with" block, the whole seed loaded; `without` takes the new entries out of the seed first. */
async function blocks(without: boolean): Promise<Map<string, { format: string | null; block: string }>> {
  vi.resetModules();
  if (without) {
    vi.doMock("@/lib/editingKnowledge/seed/techniques", async (orig) => {
      const m = await orig<typeof import("./techniques")>();
      return { ...m, SEED_TECHNIQUES: m.SEED_TECHNIQUES.filter((s) => !NEW.includes(s.technique.id)) };
    });
  } else vi.doUnmock("@/lib/editingKnowledge/seed/techniques");
  const { CASES } = await import("@/lib/studioClips/evals/knowledgeInfluence.cases");
  const { caseRequests } = await import("@/lib/studioClips/evals/knowledgeInfluence");
  const out = new Map<string, { format: string | null; block: string }>();
  for (const c0 of CASES) {
    const c = { ...c0, underTest: { ...c0.underTest, techniques: "all" as const } } as KnowledgeCase;
    out.set(c0.id, { format: c0.format ?? null, block: (await caseRequests(c)).with.acct.knowledge ?? "" });
  }
  vi.doUnmock("@/lib/editingKnowledge/seed/techniques");
  vi.resetModules();
  return out;
}

describe("the new seed entries and the knowledge a cut reads", () => {
  it("are all scoped to a format, so a cut that names none (every cut today) never reads them", () => {
    expect(NEW.length).toBe(9);
    for (const s of SEED_TECHNIQUES.filter((x) => NEW.includes(x.technique.id))) expect(s.technique.formats?.length, s.technique.id).toBeGreaterThan(0);
  });

  it("leave every format-less case's whole knowledge block byte for byte as it was, the whole seed loaded", async () => {
    const before = await blocks(true), after = await blocks(false);
    const formatless = [...after].filter(([, v]) => !v.format);
    expect(formatless.length).toBeGreaterThan(3);
    for (const [id, v] of formatless) {
      expect(before.get(id)!.block.length, id).toBeGreaterThan(0);
      expect(v.block, id).toBe(before.get(id)!.block);
    }
    // The production-shaped case keeps its five techniques.
    expect(techniquesIn(after.get("production-today-seed-no-format")!.block)).toEqual(["change-one-element", "niche-repeated-opening-lines", "captions-vs-onscreen-text", "text-clear-of-captions", "caption-style-independent"]);
  }, 180_000);

  it("once a format is sent, push out nothing of a higher rank on the demo case: confirmed preferences and their conflict stay, within 2,000 characters", async () => {
    const block = (await blocks(false)).get("conflict-competitor-vs-confirmed-brand")!.block;
    expect(block.length).toBeLessThanOrEqual(BLOCK_MAX);
    for (const p of brandAPrefs()) expect(block, p.name).toContain(p.name);
    expect(block).toContain("pacing.avgShotSec: 2.5-4, by confirmed preference");
    // Observed 2026-12-07: a new restaurant entry is the technique sent, and the competitor reference's data line
    // (lower than a selected technique) is no longer in the package, so the block lists Data as not retrieved.
    expect(techniquesIn(block).every((t) => NEW.includes(t))).toBe(true);
    expect(block).not.toContain("Cuts every half second");
    expect(block).toContain("## Nothing retrieved for: Data.");
  }, 120_000);
});
