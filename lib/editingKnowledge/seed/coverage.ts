// What Library 2 covers, category by category (roadmap item 4a). Pure.
//
// Every technique category in the type (types.ts TECHNIQUE_CATEGORIES) is either covered by seed entries, or has
// sourced entries written but held back from the seed (./heldBack.ts says why), or has no source in the repository
// yet. A seed entry is either sent to the model as knowledge (reach "text", the default) or an editor rule (reach
// "editor_rule": a rule the editor already applies, held apart by retrieval and recorded on the decision record, never
// sent); the table says which. "No source yet" means no entry has been written from a source for that category, so
// the library has none and none is invented. It does not claim the editor does nothing there: workstream B
// (2026-12-07) described the house style, the editing styles, the pacing rules, the cut check and the speech edit;
// Phase 4 (2026-12-07) the music, sound, caption motion, takes, placement, colour correction, render check, punch-in
// and idea-writing code. A seed entry may also be a combination of techniques (types.ts combinationSpec), marked in
// the table. Held-back entries are grouped by their reason (./heldBack.ts HELD_BACK_GROUPS).
//
// The table in docs/editing-knowledge/README.md ("Professional library: what it covers") is generated from this;
// coverage.test.ts fails while the two differ (rewrite it with UPDATE_COVERAGE_DOC=1 npx vitest run
// lib/editingKnowledge/seed/coverage.test.ts).

import { TECHNIQUE_CATEGORIES, type TechniqueCategory } from "../types";
import { HELD_BACK, HELD_BACK_GROUPS, HELD_BACK_REASONS } from "./heldBack";
import { SEED_TECHNIQUES, type SeedTechnique } from "./techniques";

export type CoverageStatus = "covered" | "held_back" | "no_source_yet";
/**
 * `editorRules`: the seed entries of the category marked reach "editor_rule"; `combinations`: those that are a
 * combination of techniques (types.ts combinationSpec). Both are subsets of `entries`.
 */
export type CategoryCoverage = { category: TechniqueCategory; status: CoverageStatus; entries: string[]; editorRules: string[]; combinations: string[]; staged: string[]; heldBack: string[] };

export function techniqueCoverage(seed: readonly SeedTechnique[] = SEED_TECHNIQUES, held: readonly SeedTechnique[] = HELD_BACK): CategoryCoverage[] {
  return TECHNIQUE_CATEGORIES.map((category) => {
    const entries = seed.filter((s) => s.technique.category === category).map((s) => s.technique.id).sort();
    const editorRules = seed.filter((s) => s.technique.category === category && s.technique.reach === "editor_rule").map((s) => s.technique.id).sort();
    const combinations = seed.filter((s) => s.technique.category === category && s.technique.combination).map((s) => s.technique.id).sort();
    const staged = seed.filter((s) => s.technique.category === category && s.technique.reach === "staged").map((s) => s.technique.id).sort();
    const heldBack = held.filter((s) => s.technique.category === category).map((s) => s.technique.id).sort();
    return { category, status: entries.length ? "covered" : heldBack.length ? "held_back" : "no_source_yet", entries, editorRules, combinations, staged, heldBack };
  });
}

export const COVERAGE_START = "<!-- technique-coverage:start -->";
export const COVERAGE_END = "<!-- technique-coverage:end -->";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ids = (xs: string[]) => xs.map((x) => `\`${x}\``).join(", ");

function statusText(c: CategoryCoverage): string {
  if (c.status === "covered") return `covered (${plural(c.entries.length, "entry", "entries")}${c.editorRules.length ? `, ${c.editorRules.length === c.entries.length ? (c.entries.length === 1 ? "an editor rule" : "all editor rules") : `${c.editorRules.length} of them ${c.editorRules.length === 1 ? "an editor rule" : "editor rules"}`}` : ""})`;
  if (c.status === "held_back") return `sourced, held back (${plural(c.heldBack.length, "entry", "entries")}, not in the seed)`;
  return "no source yet";
}

/** The README section between the markers, generated. */
export function coverageSection(rows: CategoryCoverage[] = techniqueCoverage()): string {
  const count = (s: CoverageStatus) => rows.filter((r) => r.status === s).length;
  const entries = rows.reduce((n, r) => n + r.entries.length, 0);
  const held = rows.reduce((n, r) => n + r.heldBack.length, 0);
  const rules = rows.reduce((n, r) => n + r.editorRules.length, 0);
  const combos = rows.reduce((n, r) => n + r.combinations.length, 0);
  const stagedN = rows.reduce((n, r) => n + r.staged.length, 0);
  const heldIds = rows.flatMap((r) => r.heldBack);
  const groups = HELD_BACK_GROUPS.map((g) => ({ reason: g.reason, ids: heldIds.filter((id) => HELD_BACK_REASONS[id] === g.reason).sort() })).filter((g) => g.ids.length);
  return [
    COVERAGE_START,
    `<!-- Generated from lib/editingKnowledge/seed/coverage.ts. Do not edit by hand: UPDATE_COVERAGE_DOC=1 npx vitest run lib/editingKnowledge/seed/coverage.test.ts -->`,
    "",
    `${rows.length} categories: ${count("covered")} covered by ${plural(entries, "seed entry", "seed entries")}, ${count("held_back")} with sourced entries held back from the seed, ${count("no_source_yet")} with no source yet. ${plural(rules, "seed entry is an editor rule", "seed entries are editor rules")} (\`reach: "editor_rule"\`, in *italics* below): rules the editor already applies to every cut or by its own genre and editing style, held apart by retrieval and never sent to the model, and recorded on a cut's decision record when the decision step makes it. ${plural(combos, "seed entry is a combination", "seed entries are combinations")} of techniques (marked "(combination)": returned by retrieval as a structured group when its members are eligible, never sent as text). ${plural(stagedN, "seed entry is staged", "seed entries are staged")} (\`reach: "staged"\`, marked "(staged)": in the library, not yet released to cuts; retrieval sets them aside until \`EDITING_KNOWLEDGE_STAGED\` is "1"). ${plural(held, "entry is", "entries are")} held back in all (\`lib/editingKnowledge/seed/heldBack.ts\`), for these reasons:`,
    "",
    ...groups.map((g) => `- ${g.reason} (${g.ids.map((x) => `\`${x}\``).join(", ")})`),
    "",
    "\"No source yet\" means no entry has been written from a source in the repository or a recorded decision of the owner's, so there is none and none is invented. It does not mean the editor does nothing there: the sources read so far are the house style, the editing styles, the pacing rules, the cut check, the speech edit, and (Phase 4, 2026-12-07) the music, sound, caption motion, takes, text placement, colour correction, render check, punch-in and idea-writing code with the studies behind them.",
    "",
    "| Category | Coverage | Seed entries | Held back |",
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.category} | ${statusText(r)} | ${r.entries.map((x) => (r.editorRules.includes(x) ? `*\`${x}\`*` : `\`${x}\`${r.combinations.includes(x) ? " (combination)" : r.staged.includes(x) ? " (staged)" : ""}`)).join(", ")} | ${ids(r.heldBack)} |`),
    COVERAGE_END,
  ].join("\n");
}
