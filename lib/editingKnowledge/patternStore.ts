// Library 3's pattern loader for retrieval. Server only.
//
// lib/editPatterns/store.ts loadPatterns serves the niche scan and the older
// editor paths: it reads the pattern columns only and swallows read errors so
// a scan carries on. Retrieval needs more, so it has its own reader here and
// that one is left exactly as it is:
//   - the columns Phase 2 added (id, workspace_id, contradictions,
//     explanation, explanation_basis, reference_ids), so the explanations and
//     counts reach the package. reference_ids (Phase 5, 5c: the brand's
//     reference videos a scan pattern was counted from) is carried on the
//     pattern for the decision step to read and is not put into any text; a
//     database without that column is read without it. An id names a
//     reference_videos row with no foreign key: one with no row is a reference
//     the next scan replaced, and a reader takes it as gone;
//   - only this brand's rows: a scope (owner, or owner:workspace) can hold a
//     row stored for another of the owner's brands, so a row with a
//     workspace_id other than this brand's is dropped here (never named);
//   - no count cap: every scan pattern of the brand is returned, so the
//     platform filter runs before anything is capped and only removal.ts caps
//     patterns, in the one order, on the record (inventory D16);
//   - errors are thrown, never swallowed, so retrieval can say the library
//     could not be read (retrieve.ts load()).
//   - a scan pattern counted from fewer than LEND_MIN_REFERENCES Reels (each
//     one a reference video) is left out: too thin for the competitive
//     library to give a cut (Phase 5, 5c; docs/editing-knowledge/README.md,
//     "Competitive library"). The niche scan keeps it, and lib/editPatterns/
//     store.ts loadPatterns still serves it to its own callers.
// The study patterns ship with the code and are always added.

import { studyEvidenceLeftOut, studyPatterns } from "@/lib/editPatterns/seed";
import type { EditPattern, PatternEvidence } from "@/lib/editPatterns/types";
import type { PatternRecord } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** `evidenceLeftOut`: for a study pattern, how many study Reels of its niches are not listed as its evidence (only the top 5 by likes are, lib/editPatterns/seed.ts). */
export type BrandPattern = EditPattern & Partial<Pick<PatternRecord, "id" | "workspaceId" | "contradictions" | "explanation" | "explanationBasis" | "referenceIds">> & { evidenceLeftOut?: number };

/** The fewest Reels a scan pattern must be counted from before retrieval gives it to a cut. */
export const LEND_MIN_REFERENCES = 3;

const COLS = "id, workspace_id, key, source, niche, category, platform, technique, summary, characteristics, applies_to, evidence, observed, confidence, limitations, verified_at, contradictions, explanation, explanation_basis, reference_ids";

const COLS_BEFORE_REFERENCES = COLS.replace(", reference_ids", "");
const MISSING_REFERENCE_IDS = /reference_ids/i;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toPattern = (r: any): BrandPattern => ({
  id: r.id, workspaceId: r.workspace_id ?? null,
  key: r.key, source: r.source, niche: r.niche, category: r.category, platform: r.platform, technique: r.technique, summary: r.summary,
  characteristics: r.characteristics ?? {}, appliesTo: r.applies_to ?? [], evidence: r.evidence ?? [],
  observed: r.observed ?? { reels: 0, accounts: 0, measured: 0, medianMultiplier: null },
  confidence: r.confidence, limitations: r.limitations ?? [], verifiedAt: r.verified_at,
  contradictions: (Array.isArray(r.contradictions) ? r.contradictions : []) as PatternEvidence[],
  explanation: r.explanation ?? null,
  explanationBasis: r.explanation_basis ?? "hypothesis",
  referenceIds: Array.isArray(r.reference_ids) ? (r.reference_ids as unknown[]).map(String) : [],
});

/**
 * One brand's patterns: its scan patterns in the scope (rows stored for no
 * brand, or for this brand; never another brand's) counted from at least
 * LEND_MIN_REFERENCES Reels, newest first, all of them, then the study
 * patterns. Throws when the table cannot be read.
 */
export async function loadBrandPatterns(svc: Supa, scope: string | null, brandId: string | null): Promise<BrandPattern[]> {
  let scanned: BrandPattern[] = [];
  if (scope) {
    let { data, error } = await svc.from("edit_patterns").select(COLS).eq("scope", scope).order("verified_at", { ascending: false });
    // Before reference_ids exists (editing-knowledge.sql), the patterns are read without it, as
    // lib/editPatterns/store.ts saves them without it: the library is not reported unreadable for that alone.
    if (error && MISSING_REFERENCE_IDS.test(error.message ?? String(error))) {
      ({ data, error } = await svc.from("edit_patterns").select(COLS_BEFORE_REFERENCES).eq("scope", scope).order("verified_at", { ascending: false }));
    }
    if (error) throw new Error(error.message ?? String(error));
    scanned = ((data ?? []) as unknown[]).map(toPattern)
      .filter((p) => !p.workspaceId || (brandId !== null && p.workspaceId === brandId))
      .filter((p) => (p.observed?.reels ?? 0) >= LEND_MIN_REFERENCES);
  }
  const left = studyEvidenceLeftOut();
  return [...scanned, ...studyPatterns().map((p): BrandPattern => ({ ...p, evidenceLeftOut: left[p.key] ?? 0 }))];
}
