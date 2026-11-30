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
// What the request is made of (CREATIVE_DECISIONS.md R1, R7, R9):
//   - brand: the workspace id from the caller's context; owner: its owner.
//   - brief.prompt: only what the person typed. The cut's prompt text is not
//     that: the brief route appends SOCIA's style lines to it before the cut
//     (withStyle), so the route hands the parts over separately
//     (briefKnowledgeParts below). A caller that cannot tell the person's words
//     from SOCIA's passes nothing, and the whole text goes as SOCIA's guidance,
//     never as the person's words.
//   - brief.chosen: what the person chose for this cut (a ready-made style, the
//     style sheet they approved, a reference video to follow), in words.
//   - brief.guide: SOCIA's own additions (the style it read from the account).
//   - the content format: only when the request names one. No screen sends one
//     yet, so today it is null and no format is assumed; the brand's niche is
//     passed as its industry, which only orders what is listed and never sets
//     the format (R9).
//   - the pattern scope: the brand's niche scan scope (lib/context.ts
//     nicheScopeId), so the brand's own scan patterns are read
//     (patternStore.ts loadBrandPatterns); without it only the study patterns.
//   - the brand's existing style: the brand_detail the cut already read
//     (accountContext, which reads the profile for a default brand and the
//     workspace for the others), so no second read and no wrong row.
// The admin page builds its debug request with cutRequest too, so it shows
// what a cut gets.
//
// Never breaks or slows a cut much: with the switch off nothing runs; a failure
// or a retrieval slower than CUT_RETRIEVAL_TIMEOUT_MS is logged and the cut is
// made without knowledge, exactly as with the switch off.

import { createServiceClient } from "@/lib/supabase/service";
import { editingContextBlock } from "./contextBlock";
import { editingKnowledgeOn } from "./flag";
import { retrieveEditingContext, storeDeps, type BriefParts, type RetrievalDeps, type RetrieveInput } from "./retrieve";
import type { ContentFormat, Platform } from "./style";
import type { EditingContextPackage } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** How long a cut waits for its editing knowledge before it is made without it. */
export const CUT_RETRIEVAL_TIMEOUT_MS = 1500;

/**
 * What a cut's caller knows about who wrote which part of the brief, and the
 * brand's pattern scope. Optional on the cut functions; absent, retrieval gets
 * no words of the person's and no scan patterns.
 */
export type CutKnowledgeInputs = {
  /** What the person typed, and nothing SOCIA added to it. */
  typed?: string | null;
  /** What the person chose for this cut, in words (a ready-made style, the approved sheet). */
  chosen?: string | null;
  /** SOCIA's own additions to the brief (the style it read from the account). */
  guide?: string | null;
  /**
   * The person chose this cut's look (a ready-made style). The brand's
   * preferences are then not applied over it (server.ts personalized); a
   * reference video counts the same and is known to the cut function itself.
   */
  lookChosen?: boolean;
  /** The brand's niche scan scope (lib/context.ts nicheScopeId). */
  patternScope?: string | null;
};

export type CutKnowledgeArgs = {
  client: Supa;
  ownerId: string;
  /** The brand: the caller's workspace (ctx.workspace.id). */
  wsId: string | null;
  /** The brief's parts, kept apart by who wrote them. Null: nothing was asked in words. */
  brief?: BriefParts | null;
  /** The brand's niche (orders what is listed only). */
  industry?: string | null;
  /** The brand's brand_detail as the cut read it (AccountContext.brand). */
  brandDetail?: unknown;
  /** The brand's niche scan scope (pattern library), when known. */
  patternScope?: string | null;
  /** Only when the request names them. */
  format?: ContentFormat | null;
  platform?: Platform | null;
  objective?: string | null;
  projectId?: string | null;
};

export type CutKnowledge = { pkg: EditingContextPackage; block: string };

const text = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);

/**
 * The brief route's parts for retrieval (app/api/studio/projects/[id]/brief).
 * `typed` is what the person sent; `styled` is that with the style lines the
 * route appended (withStyle). The appended lines are the person's choice when
 * they picked a ready-made style or approved the sheet (`styleChosen`), else
 * SOCIA's guidance (the style it read from the account's videos). Never are
 * they the person's words.
 */
export function briefKnowledgeParts(a: { typed: string | null; styled: string | null; styleChosen: boolean; styleName?: string | null }): Pick<CutKnowledgeInputs, "typed" | "chosen" | "guide"> {
  const typed = text(a.typed);
  const styled = text(a.styled);
  // withStyle puts the lines after the typed words and a blank line; what is left after them is what was added.
  const added = styled && styled !== typed ? text(typed && styled.startsWith(typed) ? styled.slice(typed.length) : styled) : null;
  if (!added) return { typed, chosen: null, guide: null };
  return a.styleChosen
    ? { typed, chosen: a.styleName ? `${a.styleName}. ${added}` : added, guide: null }
    : { typed, chosen: null, guide: added };
}

/**
 * The brief's parts for a cut function. With `inputs` the caller said who wrote
 * what. Without them (a caller that cannot tell), the prompt text goes whole as
 * SOCIA's guidance and nothing is the person's words. `reference` adds the
 * person's choice to follow a reference video.
 */
export function cutBrief(prompt: string | null, inputs: CutKnowledgeInputs | undefined, reference: boolean): BriefParts | null {
  const chosen = [inputs?.chosen, reference ? "Follow the reference video they added: its structure, pacing and look." : null].map(text).filter(Boolean).join("\n") || null;
  const parts: BriefParts = inputs
    ? { prompt: text(inputs.typed), chosen, guide: text(inputs.guide) }
    : { prompt: null, chosen, guide: text(prompt) };
  return parts.prompt || parts.chosen || parts.guide ? parts : null;
}

/** Deps over the store for this brand; the brand's style comes from what the cut already read. */
function depsFor(a: CutKnowledgeArgs): RetrievalDeps | null {
  const svc = createServiceClient();
  if (!svc || !a.wsId) return null;
  const base = storeDeps({ client: a.client, ownerId: a.ownerId, workspace: { id: a.wsId } }, svc, { patternScope: a.patternScope ?? null });
  return { ...base, loadBrandDetail: async () => (a.brandDetail ? { workspaceId: a.wsId!, detail: a.brandDetail } : null) };
}

/** The retrieval request for this cut (also the admin page's debug request). */
export function cutRequest(a: CutKnowledgeArgs): RetrieveInput | null {
  if (!a.wsId) return null;
  return {
    brandId: a.wsId,
    brief: a.brief ?? null,
    industry: a.industry ?? null,
    format: a.format ?? null,
    platform: a.platform ?? null,
    objective: a.objective ?? null,
    projectId: a.projectId ?? null,
  };
}

/**
 * The package and its block for this cut, or null: switch off, no brand,
 * nothing to show, a failure, or no answer within the time limit (both
 * logged). `deps` replaces the store in tests.
 */
export async function knowledgeForCut(a: CutKnowledgeArgs, deps?: RetrievalDeps | null, opts: { timeoutMs?: number } = {}): Promise<CutKnowledge | null> {
  if (!editingKnowledgeOn()) return null;
  const limit = opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS;
  const work = (async (): Promise<CutKnowledge | null> => {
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
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => { timer = setTimeout(() => resolve("late"), limit); });
  const out = await Promise.race([work, late]);
  clearTimeout(timer);
  if (out === "late") {
    console.error(`[editing-knowledge] retrieval for a cut took longer than ${limit} ms; the cut is made without it.`);
    return null;
  }
  return out;
}
