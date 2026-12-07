// What the entries of 2026-12-07 do to the knowledge a cut's model reads (roadmap workstream B). Built with the
// evaluation's own request builder (lib/studioClips/evals/knowledgeInfluence.ts caseRequests) at the production
// limits, switch on.
//   - Today no screen sends a format (cut.ts), and every new entry is scoped to a format: a format-less cut reads
//     exactly what it read before (the production-shaped case keeps its five techniques).
//   - Once a format is sent (workstream D), the restaurant entries are selected for a restaurant cut. On the demo
//     case with the whole seed loaded, nothing of a higher rank is pushed out: the brand's confirmed preferences and
//     the conflict they won stay, and the block stays within 2,000 characters. What goes is lower: the competitor
//     reference's data line (supporting text) leaves the package. Recorded here so a change to it is seen.

import { describe, expect, it } from "vitest";
import { CASES } from "@/lib/studioClips/evals/knowledgeInfluence.cases";
import { caseRequests } from "@/lib/studioClips/evals/knowledgeInfluence";
import { BLOCK_MAX } from "../contextBlock";
import { brandAPrefs } from "../testFixtures";
import { SEED_TECHNIQUES } from "./techniques";

const NEW = SEED_TECHNIQUES.filter((s) => s.technique.reviewedAt === "2026-12-07T00:00:00.000Z").map((s) => s.technique.id);
const techniquesIn = (block: string) => block.split("\n").map((l) => /\[technique ([a-z0-9-]+) v\d+/.exec(l)?.[1]).filter((x): x is string => !!x);
const blockFor = async (id: string, all = false) => {
  const c0 = CASES.find((c) => c.id === id)!;
  const c = all ? { ...c0, underTest: { ...c0.underTest, techniques: "all" as const } } : c0;
  return (await caseRequests(c)).with.acct.knowledge ?? "";
};

describe("the new seed entries and the knowledge a cut reads", () => {
  it("are all scoped to a format, so a cut that names none (every cut today) never reads them", () => {
    expect(NEW.length).toBe(9);
    for (const s of SEED_TECHNIQUES.filter((x) => NEW.includes(x.technique.id))) expect(s.technique.formats?.length, s.technique.id).toBeGreaterThan(0);
  });

  it("leave the production-shaped case exactly as it was: the same five techniques, within the limit", async () => {
    const block = await blockFor("production-today-seed-no-format");
    expect(techniquesIn(block)).toEqual(["change-one-element", "niche-repeated-opening-lines", "captions-vs-onscreen-text", "text-clear-of-captions", "caption-style-independent"]);
    expect(block.length).toBeLessThanOrEqual(BLOCK_MAX);
  }, 60_000);

  it("reach no evaluation case's block that names no format", async () => {
    for (const c of CASES.filter((x) => !x.format)) {
      const block = await blockFor(c.id, true);
      expect(techniquesIn(block).filter((t) => NEW.includes(t)), c.id).toEqual([]);
    }
  }, 120_000);

  it("once a format is sent, push out nothing of a higher rank on the demo case: confirmed preferences and their conflict stay, within 2,000 characters", async () => {
    const block = await blockFor("conflict-competitor-vs-confirmed-brand", true);
    expect(block.length).toBeLessThanOrEqual(BLOCK_MAX);
    for (const p of brandAPrefs()) expect(block, p.name).toContain(p.name);
    expect(block).toContain("pacing.avgShotSec: 2.5-4, by confirmed preference");
    // Observed 2026-12-07: a new restaurant entry is the technique sent, and the competitor reference's data line
    // (lower than a selected technique) is no longer in the package, so the block lists Data as not retrieved.
    expect(techniquesIn(block)).toEqual(["food-reel-text-led"]);
    expect(block).not.toContain("Cuts every half second");
    expect(block).toContain("## Nothing retrieved for: Data.");
  }, 60_000);
});
