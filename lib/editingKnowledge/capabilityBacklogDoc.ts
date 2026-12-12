// The capability backlog document, generated (2026-12-07, the Phase 4 integration step). Pure.
//
// docs/editing-knowledge/CAPABILITY-BACKLOG.md is this function's output: every capability the editor lacks
// (./capabilities.ts, status "none"), the techniques waiting on it (techniqueSupport, capabilityBacklog), and how many
// techniques sit at each support level. capabilityBacklogDoc.test.ts fails while the file and this differ (rewrite it
// with UPDATE_BACKLOG_DOC=1 npx vitest run lib/editingKnowledge/capabilityBacklogDoc.test.ts). The plan for building
// them, with the owner's ten, stays in docs/editing-knowledge/EDITOR-CAPABILITY-BACKLOG.md.

import { CAPABILITIES, SUPPORT_LEVELS, capabilityBacklog, techniqueSupport, type Capability, type SupportLevel } from "./capabilities";
import { HELD_BACK } from "./seed/heldBack";
import { RESEARCH_TECHNIQUES } from "./seed/research/index";
import { SEED_TECHNIQUES } from "./seed/techniques";

const LABEL: Record<SupportLevel, string> = {
  fully_executable: "fully executable", partially_executable: "partially executable", guidance_only: "guidance only", not_supported: "not supported",
};

export function capabilityBacklogDoc(): string {
  const research = new Set(RESEARCH_TECHNIQUES.map((s) => s.technique.id));
  const seed = SEED_TECHNIQUES.map((s) => s.technique);
  const held = HELD_BACK.map((s) => s.technique);
  const rows = techniqueSupport([...seed, ...held]);
  const backlog = capabilityBacklog(rows, { everyMissing: true });
  const groups: [string, (id: string) => boolean][] = [
    ["SOCIA's own seed entries", (id) => !research.has(id) && seed.some((t) => t.id === id)],
    ["Phase 4 research entries (staged)", (id) => research.has(id)],
    ["Held back (seed/heldBack.ts)", (id) => held.some((t) => t.id === id)],
  ];
  const count = (pick: (id: string) => boolean, level: SupportLevel) => rows.filter((r) => pick(r.id) && r.level === level).length;
  const waiting = backlog.filter((b) => b.neededBy.length).length;
  return [
    "# Capability backlog (generated)",
    "",
    "<!-- Generated from lib/editingKnowledge/capabilityBacklogDoc.ts. Do not edit by hand: UPDATE_BACKLOG_DOC=1 npx vitest run lib/editingKnowledge/capabilityBacklogDoc.test.ts -->",
    "",
    "What SOCIA's editor cannot do yet, from the capability map (`lib/editingKnowledge/capabilities.ts`, every capability with status `none`), and which techniques in the library wait on each. A technique's support level is derived from the map (`deriveSupport`): a technique that needs a missing capability is `not_supported` and is never promised to a cut. The plan for building these, with the owner's ten, is `EDITOR-CAPABILITY-BACKLOG.md`; this file is the list the code reads, kept in sync by a test.",
    "",
    "## Techniques by support level",
    "",
    `| | ${SUPPORT_LEVELS.map((l) => LABEL[l]).join(" | ")} | total |`,
    `| --- | ${SUPPORT_LEVELS.map(() => "---").join(" | ")} | --- |`,
    ...groups.map(([name, pick]) => `| ${name} | ${SUPPORT_LEVELS.map((l) => count(pick, l)).join(" | ")} | ${rows.filter((r) => pick(r.id)).length} |`),
    `| All | ${SUPPORT_LEVELS.map((l) => rows.filter((r) => r.level === l).length).join(" | ")} | ${rows.length} |`,
    "",
    `## Missing capabilities (${backlog.length}; ${waiting} with a technique waiting)`,
    "",
    "Most needed first. A capability no technique lists yet is named too, with none waiting.",
    "",
    "| Capability | What it would do | Techniques waiting |",
    "| --- | --- | --- |",
    ...backlog.map((b) => {
      const c = (CAPABILITIES as Record<string, Capability>)[b.capability];
      const what = c ? c.what.replace(/\|/g, "/") : "not in the capability map";
      return `| \`${b.capability}\` | ${what} | ${b.neededBy.length ? `${b.neededBy.length}: ${b.neededBy.map((x) => `\`${x}\``).join(", ")}` : "none yet"} |`;
    }),
    "",
  ].join("\n");
}
