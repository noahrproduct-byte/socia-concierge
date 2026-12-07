// What Library 2 covers, category by category (roadmap item 4a). Pure.
//
// Every technique category in the type (types.ts TECHNIQUE_CATEGORIES) is either covered by seed entries, or has
// sourced entries written but held back from the seed (./heldBack.ts says why), or has no source in the repository
// yet. "No source yet" means no entry has been written from a source for that category, so the library has none and
// none is invented. It does not claim the editor does nothing there: workstream B (2026-12-07) described the house
// style, the editing styles, the pacing rules, the cut check and the speech edit; other code (the colour look, motion,
// music) has not been read for techniques yet.
//
// The table in docs/editing-knowledge/README.md ("Professional library: what it covers") is generated from this;
// coverage.test.ts fails while the two differ (rewrite it with UPDATE_COVERAGE_DOC=1 npx vitest run
// lib/editingKnowledge/seed/coverage.test.ts).

import { TECHNIQUE_CATEGORIES, type TechniqueCategory } from "../types";
import { HELD_BACK, HELD_BACK_REASON } from "./heldBack";
import { SEED_TECHNIQUES, type SeedTechnique } from "./techniques";

export type CoverageStatus = "covered" | "held_back" | "no_source_yet";
export type CategoryCoverage = { category: TechniqueCategory; status: CoverageStatus; entries: string[]; heldBack: string[] };

export function techniqueCoverage(seed: readonly SeedTechnique[] = SEED_TECHNIQUES, held: readonly SeedTechnique[] = HELD_BACK): CategoryCoverage[] {
  return TECHNIQUE_CATEGORIES.map((category) => {
    const entries = seed.filter((s) => s.technique.category === category).map((s) => s.technique.id).sort();
    const heldBack = held.filter((s) => s.technique.category === category).map((s) => s.technique.id).sort();
    return { category, status: entries.length ? "covered" : heldBack.length ? "held_back" : "no_source_yet", entries, heldBack };
  });
}

export const COVERAGE_START = "<!-- technique-coverage:start -->";
export const COVERAGE_END = "<!-- technique-coverage:end -->";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ids = (xs: string[]) => xs.map((x) => `\`${x}\``).join(", ");

function statusText(c: CategoryCoverage): string {
  if (c.status === "covered") return `covered (${plural(c.entries.length, "entry", "entries")})`;
  if (c.status === "held_back") return `sourced, held back (${plural(c.heldBack.length, "entry", "entries")}, not in the seed)`;
  return "no source yet";
}

/** The README section between the markers, generated. */
export function coverageSection(rows: CategoryCoverage[] = techniqueCoverage()): string {
  const count = (s: CoverageStatus) => rows.filter((r) => r.status === s).length;
  const entries = rows.reduce((n, r) => n + r.entries.length, 0);
  const held = rows.reduce((n, r) => n + r.heldBack.length, 0);
  return [
    COVERAGE_START,
    `<!-- Generated from lib/editingKnowledge/seed/coverage.ts. Do not edit by hand: UPDATE_COVERAGE_DOC=1 npx vitest run lib/editingKnowledge/seed/coverage.test.ts -->`,
    "",
    `${rows.length} categories: ${count("covered")} covered by ${plural(entries, "seed entry", "seed entries")}, ${count("held_back")} with sourced entries held back from the seed, ${count("no_source_yet")} with no source yet. ${plural(held, "entry is", "entries are")} held back in all (\`lib/editingKnowledge/seed/heldBack.ts\`): ${HELD_BACK_REASON}`,
    "",
    "\"No source yet\" means no entry has been written from a source in the repository or a recorded decision of the owner's, so there is none and none is invented. It does not mean the editor does nothing there: the sources read so far are the house style, the editing styles, the pacing rules, the cut check and the speech edit; other code (the colour look, motion, music) has not been read for techniques.",
    "",
    "| Category | Coverage | Seed entries | Held back |",
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.category} | ${statusText(r)} | ${ids(r.entries)} | ${ids(r.heldBack)} |`),
    COVERAGE_END,
  ].join("\n");
}
