// The editing knowledge for one cut the AI editor makes (Phase 2 plan,
// "Integration"). Server only.
//
// Why here, called by the cut functions in lib/studioClips/server.ts
// (buildFromBrief, buildOpportunity), and not inside accountContext:
// accountContext is shared by every Studio route (understand, style learn,
// voiceover, the animated script writer), none of which reads the block, and it
// knows nothing of the request. The cut functions know the brand (the
// workspace the caller's context resolved, never a value from the request
// body), what the person typed, and they are the only place the block is read
// (opportunityEdl) and the only place a cut is personalised. So only making a
// cut pays for the reads.
//
// What the request is made of:
//   - brand: the workspace id from the caller's context; owner: its owner.
//   - the person's typed words: carried as their own words (BriefParts.prompt)
//     and used only to order what is retrieved.
//   - the content format: only when the request names one. No screen sends one
//     yet, so today it is null and no format is assumed; the brand's niche is
//     passed as its industry, which informs relevance and never sets the
//     format (CREATIVE_DECISIONS.md R9).
//   - the brand's existing style: the brand_detail the cut already read
//     (accountContext, which reads the profile for a default brand and the
//     workspace for the others), so no second read and no wrong row.
//
// Never breaks a cut: with the switch off nothing runs; any failure is logged
// and the cut is made without knowledge, exactly as with the switch off.

import { createServiceClient } from "@/lib/supabase/service";
import { editingContextBlock } from "./contextBlock";
import { editingKnowledgeOn } from "./flag";
import { retrieveEditingContext, storeDeps, type RetrievalDeps, type RetrieveInput } from "./retrieve";
import type { ContentFormat, Platform } from "./style";
import type { EditingContextPackage } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

export type CutKnowledgeArgs = {
  client: Supa;
  ownerId: string;
  /** The brand: the caller's workspace (ctx.workspace.id). */
  wsId: string | null;
  /** What the person typed for this cut, when they typed anything. */
  prompt?: string | null;
  /** The brand's niche (informs relevance only). */
  industry?: string | null;
  /** The brand's brand_detail as the cut read it (AccountContext.brand). */
  brandDetail?: unknown;
  /** The brand's niche scan scope (pattern library), when known. */
  patternScope?: string | null;
  /** Only when the request names them. */
  format?: ContentFormat | null;
  platform?: Platform | null;
  projectId?: string | null;
};

export type CutKnowledge = { pkg: EditingContextPackage; block: string };

/** Deps over the store for this brand; the brand's style comes from what the cut already read. */
function depsFor(a: CutKnowledgeArgs): RetrievalDeps | null {
  const svc = createServiceClient();
  if (!svc || !a.wsId) return null;
  const base = storeDeps({ client: a.client, ownerId: a.ownerId, workspace: { id: a.wsId } }, svc, { patternScope: a.patternScope ?? null });
  return { ...base, loadBrandDetail: async () => (a.brandDetail ? { workspaceId: a.wsId!, detail: a.brandDetail } : null) };
}

/** The retrieval request for this cut (exported for tests). */
export function cutRequest(a: CutKnowledgeArgs): RetrieveInput | null {
  if (!a.wsId) return null;
  return {
    brandId: a.wsId,
    brief: { prompt: a.prompt?.trim() ? a.prompt : null },
    industry: a.industry ?? null,
    format: a.format ?? null,
    platform: a.platform ?? null,
    projectId: a.projectId ?? null,
  };
}

/**
 * The package and its block for this cut, or null: switch off, no brand,
 * nothing to show, or a failure (logged). `deps` replaces the store in tests.
 */
export async function knowledgeForCut(a: CutKnowledgeArgs, deps?: RetrievalDeps | null): Promise<CutKnowledge | null> {
  if (!editingKnowledgeOn()) return null;
  try {
    const req = cutRequest(a);
    const d = deps ?? depsFor(a);
    if (!req || !d) return null;
    const pkg = await retrieveEditingContext(req, d);
    const block = editingContextBlock(pkg);
    return block ? { pkg, block } : null;
  } catch (e) {
    console.error("[editing-knowledge] retrieval for a cut failed; the cut is made without it:", (e as Error)?.message ?? e);
    return null;
  }
}
