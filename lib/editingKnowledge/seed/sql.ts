// Turns Library 2's seed (./techniques.ts) into supabase/editing-knowledge-seed.sql.
// Written by scripts/editing-knowledge-seed.mjs; techniques.test.ts fails when
// the file and the seed differ. Pure, and type-only imports, so Node can run it
// straight from TypeScript without the app's path aliases.
//
// The SQL is a re-runnable upsert. A stored technique is overwritten only when
// the seed's version of it is higher than the version it last took from the
// seed (editing_techniques.seed_version), so re-running the same file changes
// nothing and an admin's correction made through the store stays until the
// seed itself is revised. A technique that exists without a seed_version (made
// by an admin, not by the seed) is never overwritten. A deprecated technique
// stays deprecated when a higher seed version updates it: only an admin,
// through the store, makes it active again.

import type { TechniqueInput } from "../types";
import type { SeedTechnique } from "./techniques";

/** The editing_techniques columns the seed writes, in order. */
export const SEED_COLUMNS = [
  "id", "name", "category", "description", "purpose", "use_cases", "avoid_cases", "industries", "formats", "platforms",
  "objectives", "examples", "mistakes", "capabilities", "related", "conflicts", "evaluation", "hook", "style", "evidence",
  "evidence_class", "confidence", "status", "reviewed_at", "is_synthetic", "reach", "detail", "seed_version", "change_reason",
] as const;

/** types.ts DETAIL_FIELDS, written out here so Node can run this file without the app's imports (a test keeps the two equal). */
export const SEED_DETAIL_FIELDS = ["kind", "rationale", "requires", "steps", "timingNotes", "parameters", "adapts", "support", "evaluationBasis", "combination"] as const;

/** The `detail` column: the technique's DETAIL_FIELDS that are set, or null when none is (store.ts detailRow, the same rule). */
function detail(t: TechniqueInput): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const k of SEED_DETAIL_FIELDS) if (t[k] !== undefined) out[k] = t[k];
  return Object.keys(out).length ? out : null;
}

type Literal = { t: "text" | "text[]" | "jsonb" | "timestamptz" | "bool" | "int"; v: unknown };

/** A seed entry as stored, with the schema's defaults applied (techniques.test.ts checks it equals the zod output). */
export function seedRow(t: TechniqueInput) {
  return {
    id: t.id, name: t.name, category: t.category, description: t.description, purpose: t.purpose,
    useCases: t.useCases, avoidCases: t.avoidCases, industries: t.industries ?? [], formats: t.formats ?? [], platforms: t.platforms ?? [],
    objectives: t.objectives ?? [], examples: t.examples ?? [], mistakes: t.mistakes ?? [], capabilities: t.capabilities ?? [],
    related: t.related ?? [], conflicts: t.conflicts ?? [], evaluation: t.evaluation ?? [], hook: t.hook ?? null, style: t.style ?? {},
    evidence: t.evidence, evidenceClass: t.evidenceClass, confidence: t.confidence, status: t.status ?? "active",
    reviewedAt: t.reviewedAt ?? null, isSynthetic: t.isSynthetic ?? false, reach: t.reach ?? "text", detail: detail(t),
  };
}

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

function literal({ t, v }: Literal): string {
  if (v === null || v === undefined) return "null";
  switch (t) {
    case "text": return quote(String(v));
    case "text[]": {
      const xs = v as string[];
      return xs.length ? `array[${xs.map(quote).join(", ")}]::text[]` : "'{}'::text[]";
    }
    case "jsonb": return `${quote(JSON.stringify(v))}::jsonb`;
    case "timestamptz": return `${quote(String(v))}::timestamptz`;
    case "bool": return v ? "true" : "false";
    case "int": return String(Math.trunc(Number(v)));
  }
}

function values(s: SeedTechnique): string {
  const r = seedRow(s.technique);
  const cols: Literal[] = [
    { t: "text", v: r.id }, { t: "text", v: r.name }, { t: "text", v: r.category }, { t: "text", v: r.description }, { t: "text", v: r.purpose },
    { t: "text[]", v: r.useCases }, { t: "text[]", v: r.avoidCases }, { t: "text[]", v: r.industries }, { t: "text[]", v: r.formats },
    { t: "text[]", v: r.platforms }, { t: "text[]", v: r.objectives }, { t: "jsonb", v: r.examples }, { t: "text[]", v: r.mistakes },
    { t: "text[]", v: r.capabilities }, { t: "text[]", v: r.related }, { t: "text[]", v: r.conflicts }, { t: "text[]", v: r.evaluation },
    { t: "jsonb", v: r.hook }, { t: "jsonb", v: r.style }, { t: "jsonb", v: r.evidence }, { t: "text", v: r.evidenceClass },
    { t: "text", v: r.confidence }, { t: "text", v: r.status }, { t: "timestamptz", v: r.reviewedAt }, { t: "bool", v: r.isSynthetic },
    { t: "text", v: r.reach }, { t: "jsonb", v: r.detail }, { t: "int", v: s.seedVersion }, { t: "text", v: `SOCIA seed, version ${s.seedVersion}` },
  ];
  return `(\n  ${cols.map(literal).join(",\n  ")}\n)`;
}

const HEADER = `-- Library 2 seed: SOCIA's first Professional Editing Mastery techniques.
--
-- GENERATED from lib/editingKnowledge/seed/techniques.ts by
-- \`node scripts/editing-knowledge-seed.mjs\`. Do not edit by hand: change the
-- seed, raise the entry's seedVersion, and regenerate (a test fails while this
-- file and the seed differ).
--
-- Run AFTER supabase/editing-knowledge.sql: Dashboard -> SQL Editor -> New
-- query -> paste -> Run. Safe to re-run. A stored technique is overwritten
-- only when this file carries a higher seed version of it than the one it last
-- took, so re-running changes nothing and a correction made since (through the
-- store, which keeps the version history) stays until the seed itself is
-- revised. A technique that exists without a seed version (made by an admin)
-- is never overwritten, and a deprecated technique stays deprecated (its
-- content is updated; an admin reactivates it through the store). Each
-- overwrite bumps the technique's version and keeps the old one in
-- editing_knowledge_history, like any other update.
--
-- ORDER: run this file only AFTER the code that reads \`reach\` is deployed (lib/editingKnowledge/store.ts and
-- retrieve.ts, branch ws-rules). Code from before it does not know the column and would read every technique marked
-- 'editor_rule' as an ordinary one, listing it in every cut's knowledge block. The code reads a database without the
-- column as before (every technique 'text').
--
-- The same order holds for \`detail\` (added 2026-12-07, lib/editingKnowledge/types.ts DETAIL_FIELDS): the research
-- format's fields and the combinations of techniques, one jsonb object. Code from before it does not know the column
-- and would read a combination as an ordinary technique, listing it in a cut's knowledge block; the code that knows it
-- holds every combination apart and never sends it. The code reads a database without the column as before (no
-- technique has those fields). Deploy first, then run this file.
--
-- And for \`reach = 'staged'\` (added 2026-12-07): code from before it reads 'staged' as 'text' and would send a staged
-- technique in a cut's knowledge block; the code that knows it sets it aside until EDITING_KNOWLEDGE_STAGED is "1".
`;

/** The whole seed file. */
export function seedSql(seeds: readonly SeedTechnique[]): string {
  // A deprecation made since (through the store) survives a seed revision: the content is updated, the status stays
  // deprecated. Bringing a technique back is a decision for an admin, through the store, never a side effect of the seed.
  const sets = SEED_COLUMNS.filter((c) => c !== "id")
    .map((c) => (c === "status"
      ? "  status = case when public.editing_techniques.status = 'deprecated' then 'deprecated' else excluded.status end,"
      : `  ${c} = excluded.${c},`))
    .join("\n");
  return `${HEADER}
-- The seed version each technique last took from this file (null: not from the seed).
alter table public.editing_techniques add column if not exists seed_version integer;
-- How a technique reaches a cut (lib/editingKnowledge/types.ts TECHNIQUE_REACHES): 'text' is every technique before
-- this column; 'editor_rule' is a rule the editor already applies, held apart by retrieval and never sent; 'staged' is
-- in the library but set aside by retrieval until released (EDITING_KNOWLEDGE_STAGED). The values
-- are checked where techniques are written (the technique schema); the code reads any other value as 'text'.
alter table public.editing_techniques add column if not exists reach text not null default 'text';
-- The fields added 2026-12-07 (lib/editingKnowledge/types.ts DETAIL_FIELDS), one object; null: none of them. Checked
-- where techniques are written (the technique schema).
alter table public.editing_techniques add column if not exists detail jsonb;

insert into public.editing_techniques (
  ${SEED_COLUMNS.join(", ")}
) values
${seeds.map(values).join(",\n")}
on conflict (id) do update set
${sets}
  change_kind = 'update'
where public.editing_techniques.seed_version is not null
  and public.editing_techniques.seed_version < excluded.seed_version;
`;
}
