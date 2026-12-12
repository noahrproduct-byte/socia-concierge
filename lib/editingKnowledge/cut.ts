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
//   - the brief: the cut's own BriefParts (lib/studioClips/briefParts.ts), as
//     the brief route kept them apart. The person's words are `prompt` and
//     their choices `chosen` (a ready-made style, the style sheet they
//     approved, plus a reference video to follow, added here), the two parts
//     askedOf reads; these become customer instructions. `expanded` (SOCIA's
//     fuller version of the prompt) and `guide` (SOCIA's own guidance, such as
//     the style it read from the account) go as SOCIA guidance only, never as
//     the person's words (retrieve.ts).
//   - the content format, the platform, the objective and the chosen reference:
//     only with the decision step (decisionStepFor), filled by requestFor from
//     what the server knows for this cut (cutInputs.ts filledInputs; the source
//     table is docs/editor/CREATIVE_DECISIONS.md section 20), each with its
//     source on the record. With the step off they are null and none is
//     assumed; the brand's niche is passed as its industry, which only orders
//     what is listed and never sets the format (R9).
//   - the brand's own kind of video: only on a cut made from a brief where the
//     person chose one ("Kind of video", lib/editingDna/cutKinds.ts) and the
//     confirmed profile governs; buildOpportunity and every other cut name none.
//   - the pattern scope: the brand's niche scan scope (lib/context.ts
//     nicheScopeId), so the brand's own scan patterns are read
//     (patternStore.ts loadBrandPatterns); without it only the study patterns.
//   - the brand's existing style: the brand_detail the cut already read
//     (accountContext, which reads the profile for a default brand and the
//     workspace for the others), so no wrong row. It is read a second time
//     from the store in one case only: that read gave nothing and a part of
//     the captions as seen would otherwise be carried into the editor's
//     settings (retrieve.ts confirmNoBrandDetail).
// The admin page builds its debug request with cutRequest too, so it shows
// what a cut gets.
//
// On only for a brand whose owner is on the editing knowledge account list, while
// EDITING_KNOWLEDGE=1 (flag.ts editingKnowledgeFor, checked here for both build
// paths). Never breaks or slows a cut much: with the master switch off nothing
// runs, not even the list check; a brand whose owner is not listed reads nothing
// but the list; a failure or a retrieval slower than CUT_RETRIEVAL_TIMEOUT_MS
// (the list check included) is logged and the cut is made without knowledge,
// exactly as with the switch off.

import { createServiceClient } from "@/lib/supabase/service";
import { BLOCK_MAX, contextBlock, type ContextBlock } from "./contextBlock";
import { editingKnowledgeFor, editingKnowledgeMasterOn } from "./flag";
import { decisionEngineOn } from "@/lib/creativeDecision/decide";
import { planTechniques, sentIds } from "@/lib/creativeDecision/plan";
import { keyWordsRule, type KeyWordsRule } from "./personalize";
import { DEFAULT_MAX_CHARS, retrieveEditingContext, storeDeps, type RetrievalDeps, type RetrieveInput } from "./retrieve";
import type { BriefParts } from "@/lib/studioClips/briefParts";
import { filledInputs, anyFilled, type CutSources, type FilledInputs } from "./cutInputs";
import type { TechniqueCategory } from "./types";
import type { ContentFormat, Platform } from "./style";
import type { EditAsset, EditingContextPackage } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/**
 * The production limits a cut uses, in one place: the package's character budget (retrieval's removal step) and the
 * block's (contextBlock.ts). Interim for Phase 2 (Noah, 2026-12-01: "an interim context budget, not a permanent
 * knowledge scaling solution"); knowledge scales by retrieval and ranking, not by a larger block. Every
 * demonstration and wiring test reads them from here (productionLimits.test.ts checks that none passes its own).
 */
export const CUT_LIMITS = { packageChars: DEFAULT_MAX_CHARS, blockChars: BLOCK_MAX } as const;

/** How long a cut waits for its editing knowledge before it is made without it. */
export const CUT_RETRIEVAL_TIMEOUT_MS = 1500;

/**
 * What a cut's caller adds for the editing knowledge, beyond the brief's parts
 * the cut function already holds. Optional on the cut functions; absent, the
 * brand's look is applied and only the study patterns are read.
 */
export type CutKnowledgeInputs = {
  /**
   * The person chose this cut's look (a ready-made style). The brand's
   * preferences are then not applied over it (server.ts personalized); a
   * reference video counts the same and is known to the cut function itself.
   */
  lookChosen?: boolean;
  /** The brand's niche scan scope (lib/context.ts nicheScopeId). */
  patternScope?: string | null;
  /**
   * Which style system governs the personal side of this cut, decided once by whoever starts it
   * (lib/editingDna/cutAuthority.ts). Absent: decided where the cut is built.
   */
  personal?: { governs: "legacy" | "dna"; reason: string };
  /**
   * The kind of video the person said this cut is, as a key, already matched by the brief route against the kinds
   * offered (lib/editingDna/cutKinds.ts chosenKind). Read only where the confirmed profile governs the cut; absent on
   * every other way a cut is made.
   */
  kind?: string | null;
  /**
   * The Instagram short code of the public Reel the person started "make a video like this" from (the brief route's
   * reference code). Read only by a cut the decision step makes (cutInputs.ts filledInputs: the brand's reference row
   * for that Reel); absent on every other way a cut is made.
   */
  startedReel?: string | null;
  /**
   * Where the video is going, where the cut was started from a plan post (the brief route's `plan`, read from the plan
   * by its id, this brand's only; cutInputs.ts destinationOfPlanPost). A read deferred until the cut knows the decision
   * step makes it: called only then, so with the step off nothing is read. Absent on every other way a cut is made.
   */
  destination?: () => Promise<CutSources["destination"]>;
};

/**
 * Preferences a cut leaves unread, and what the package says about them: the ones whose `source` is one of
 * `sources`, and the ones a mark in `marks` names. A mark with a replacement holds only while that replacement is
 * itself among the brand's preferences in use, so what was replaced comes back when its replacement is removed.
 */
export type HeldBack = { sources: readonly string[]; marks?: readonly { preferenceId: string; replacedBy: string | null }[]; inventory: string; what: string; reason: string };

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
  /**
   * The brand's own kind of video this cut is, as a key (kindScope.ts kindKey), only where the person said it
   * (RetrieveInput.kind). Passed by buildFromBrief alone, from the brief route's "Kind of video" (kindScope.ts
   * CUTS_NAME_KINDS); no other caller names one.
   */
  kind?: string | null;
  platform?: Platform | null;
  objective?: string | null;
  /** The references the person chose for this edit, by id (RetrieveInput.referenceIds). Only from requestFor. */
  referenceIds?: string[] | null;
  /** Only techniques in these categories (RetrieveInput.techniqueCategories). No cut sends any (cutInputs.ts). */
  techniqueCategories?: TechniqueCategory[] | null;
  projectId?: string | null;
  /**
   * Preferences this cut does not read, told by where they were stated, with why (recorded in the package's counts
   * under `inventory`). Null or absent: every preference of the brand is read.
   */
  holdBack?: HeldBack | null;
  /**
   * The decision step's inputs (roadmap 6d), passed only by a cut made with CREATIVE_DECISION_ENGINE=1
   * (lib/creativeDecision/decide.ts footageForRetrieval): a footage summary from the clip cards (counts and what each
   * clip is, no transcript text), the counts, each clip's role as far as the cut knows it, and the account's lessons and
   * niche playbook as labelled items instead of free text beside the package. Absent: the request is as it was.
   */
  footage?: { summary: string; counts: NonNullable<RetrieveInput["footageCounts"]>; assets: EditAsset[] } | null;
  lessons?: string | null;
  playbook?: string | null;
  /** The decision step makes this cut (decisionStepFor): the block names what the package's budget removed (contextBlock namesBudgetCuts). */
  decisionStep?: boolean;
  /**
   * The decision step makes this cut AND staged knowledge is released (stagedFlag.ts): retrieval is asked for the
   * technique plan's candidates (RetrieveInput.plan, package `planning`). Absent: the request is as it was.
   */
  plan?: boolean;
  /**
   * What the server knows for this cut before the model is asked, passed only by a cut the decision step makes: the
   * request's format, platform, objective and chosen reference are then filled from it (requestFor, cutInputs.ts
   * filledInputs). Absent: the request is as it was.
   */
  sources?: CutSources | null;
};

/**
 * `keyWords`: who decides the brand's stored "no key words" for this cut, from the brief's parts
 * (personalize.ts keyWordsRule): "stated" to the model in the block, or "enforced" by the editor.
 */
export type CutKnowledge = {
  pkg: EditingContextPackage;
  block: string;
  keyWords: KeyWordsRule;
  /**
   * What the block kept and left out for length, line by line (stage "block", priority, reason, where it came from),
   * beside the package's own records (pkg.budget.omitted, pkg.filtered): the block is a second place lines are left out.
   */
  blockRecord: Omit<ContextBlock, "text">;
};

const text = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);

/**
 * The brief's parts for retrieval: the cut's own parts, each kept where it
 * is, with the person's choice to follow a reference video added to what they
 * chose. Null when no part has text.
 */
export function cutBrief(parts: BriefParts | null | undefined, reference: boolean): BriefParts | null {
  const chosen = [parts?.chosen, reference ? "Follow the reference video they added: its structure, pacing and look." : null].map(text).filter(Boolean).join("\n") || null;
  const out: BriefParts = { prompt: text(parts?.prompt), expanded: text(parts?.expanded), chosen, guide: text(parts?.guide) };
  return out.prompt || out.expanded || out.chosen || out.guide ? out : null;
}

/** Deps over the store for this brand; the brand's style comes from what the cut already read. */
function depsFor(a: CutKnowledgeArgs, svc: Supa | null): RetrievalDeps | null {
  if (!svc || !a.wsId) return null;
  const base = storeDeps({ client: a.client, ownerId: a.ownerId, workspace: { id: a.wsId } }, svc, { patternScope: a.patternScope ?? null });
  // `brandDetail` is what the cut read, and that read answers "nothing" both where nothing is saved and where it
  // failed (lib/profile.ts). So where it is empty, retrieval may ask the store's own loader once more before it
  // carries a part of the captions as seen into the editor's settings (retrieve.ts confirmNoBrandDetail).
  return { ...base, loadBrandDetail: async () => (a.brandDetail ? { workspaceId: a.wsId!, detail: a.brandDetail } : null), confirmNoBrandDetail: base.loadBrandDetail };
}

/**
 * The same loaders, with the preferences named by `hold` left unread. They are read here, once, so that what is
 * held back is counted before retrieval starts and the package says how many there were and why
 * (package.filtered.counts, under `hold.inventory`). A read that fails is failed again inside retrieval, which says
 * the library could not be read, exactly as without this.
 */
async function holdingBack(deps: RetrievalDeps, hold: HeldBack): Promise<RetrievalDeps> {
  let loaded: Awaited<ReturnType<RetrievalDeps["loadPreferences"]>> | null = null;
  let failed: unknown = null;
  try { loaded = await deps.loadPreferences(); } catch (e) { failed = e ?? new Error("the preferences could not be read"); }
  if (!loaded) return { ...deps, loadPreferences: async () => { throw failed; } };
  const inUse = new Set(loaded.map((p) => p.id));
  const marked = new Set((hold.marks ?? []).filter((m) => m.replacedBy == null || inUse.has(m.replacedBy)).map((m) => m.preferenceId));
  const out = (p: { id: string; source: string }) => hold.sources.includes(p.source) || marked.has(p.id);
  const held = loaded.filter(out);
  const kept = loaded.filter((p) => !out(p));
  return {
    ...deps,
    loadPreferences: async () => kept,
    knownGaps: [...(deps.knownGaps ?? []), ...(held.length ? [{ inventory: hold.inventory, stage: "load" as const, library: "preferences" as const, what: hold.what, reason: hold.reason, count: held.length }] : [])],
  };
}

/** The retrieval request for this cut (also the admin page's debug request). */
export function cutRequest(a: CutKnowledgeArgs): RetrieveInput | null {
  if (!a.wsId) return null;
  return {
    brandId: a.wsId,
    brief: a.brief ?? null,
    industry: a.industry ?? null,
    format: a.format ?? null,
    kind: a.kind ?? null,
    platform: a.platform ?? null,
    objective: a.objective ?? null,
    projectId: a.projectId ?? null,
    maxChars: CUT_LIMITS.packageChars,
    // Only when a decision step's cut sends them, so every other request is the object it was.
    ...(a.referenceIds?.length ? { referenceIds: a.referenceIds } : {}),
    ...(a.techniqueCategories?.length ? { techniqueCategories: a.techniqueCategories } : {}),
    ...(a.footage ? { footageSummary: a.footage.summary, footageCounts: a.footage.counts, assets: a.footage.assets } : {}),
    ...(a.lessons?.trim() ? { lessons: a.lessons } : {}),
    ...(a.playbook?.trim() ? { playbook: a.playbook } : {}),
    ...(a.plan ? { plan: true } : {}),
  };
}

/**
 * The retrieval request for this cut and the loaders to answer it, with the decision step's honest inputs filled
 * (cutInputs.ts filledInputs) where the cut passes `sources`; without them, cutRequest's request and the same loaders.
 * A started Reel's reference row is found among the brand's references as retrieval loads them: they are read once
 * here and that read is handed to retrieval (a read that fails is failed again inside retrieval, which says the
 * library could not be read), so nothing is read twice. Nothing filled: the request is cutRequest's, unchanged, and so
 * are the loaders. Filled: the loaders also protect the brand's confirmed preferences and requirements, then the footage
 * analysis, the brand line and SOCIA's guidance, from the budget and, where the plan was asked for, bound the package's
 * techniques to those the plan sends (retrieve.ts
 * RetrievalDeps.protectSupport, planBound; docs/editor/CREATIVE_DECISIONS.md section 20).
 * Shared by knowledgeForCut and the decision runner (lib/studioClips/evals/decisions.ts stepRequest).
 */
export async function requestFor(a: CutKnowledgeArgs, deps: RetrievalDeps): Promise<{ req: RetrieveInput | null; deps: RetrievalDeps; filled: FilledInputs | null }> {
  if (!a.sources) return { req: cutRequest(a), deps, filled: null };
  let d = deps;
  let references: Awaited<ReturnType<RetrievalDeps["loadReferences"]>> | null = null;
  if (a.sources.startedReel || a.sources.myStyle?.length) {
    let failed: unknown = null;
    try { references = await deps.loadReferences(); } catch (e) { failed = e ?? new Error("the references could not be read"); }
    const held = references;
    d = { ...deps, loadReferences: held ? async () => held : async () => { throw failed; } };
  }
  const filled = filledInputs(a.sources, { brandId: a.wsId, references });
  if (!anyFilled(filled)) return { req: cutRequest(a), deps: d, filled };
  // The plan's choice reads only the package's candidates, its decisions, its editor rules and whether the footage has
  // speech (plan.ts sentIds), so it is made here once on what retrieval resolved, before the budget.
  const counts = a.footage?.counts ?? null;
  const planBound = a.plan ? (draft: Parameters<NonNullable<RetrievalDeps["planBound"]>>[0]) => {
    const p = planTechniques({ pkg: draft, classification: { style: null, format: filled.format }, footage: counts });
    return p ? sentIds(p) : null;
  } : undefined;
  // My editing style's references lend as a started Reel does (retrieve.ts chosenIds), whatever library row source they have.
  // Only the videos the person added there: a started Reel's matched row lends only when it is user_selected (retrieve.ts).
  const mine = filled.myStyleIds?.length ? new Set(filled.myStyleIds) : null;
  d = { ...d, protectSupport: true, lendChosen: true, ...(mine ? { chosenIds: mine } : {}), ...(planBound ? { planBound } : {}) };
  return { req: cutRequest({ ...a, format: filled.format, platform: filled.platform, objective: filled.objective, referenceIds: filled.referenceIds, techniqueCategories: filled.techniqueCategories }), deps: d, filled };
}

/**
 * Why a cut has no package: `off` (the master switch, the account list, no brand), `timed_out` (over
 * CUT_RETRIEVAL_TIMEOUT_MS), `failed` (an error), `empty` (read, with nothing the block would show; the record does
 * not call that "not read", so it passes no reason for it).
 */
export type KnowledgeNotRead = "off" | "timed_out" | "failed" | "empty";

/**
 * Whether the decision step (lib/creativeDecision/decide.ts) makes this cut: CREATIVE_DECISION_ENGINE exactly "1" AND
 * the editing knowledge is on for the brand's owner, by the same function and the same account list as the package
 * (flag.ts editingKnowledgeFor: the master switch EDITING_KNOWLEDGE=1 and the owner listed), read now, no cache. With
 * the setting anything but "1" nothing is read, not even the list. `opts.svc` replaces the service-role client (tests).
 */
export async function decisionStepFor(a: { ownerId: string; wsId: string | null }, opts: { svc?: Supa | null; timeoutMs?: number } = {}): Promise<boolean> {
  if (!decisionEngineOn()) return false;
  // The same discipline as retrieval: within the time limit or off, and a failure is off; the cut proceeds either way.
  const limit = opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), limit); });
  const work = (async () => {
    try {
      const svc = opts.svc === undefined ? createServiceClient() : opts.svc;
      return (await editingKnowledgeFor(svc, { ownerId: a.ownerId, wsId: a.wsId })).on;
    } catch (e) {
      console.error("[creative-decision] the account check failed; the step is off for this cut:", (e as Error)?.message ?? "error");
      return false;
    }
  })();
  const on = await Promise.race([work, late]);
  clearTimeout(timer);
  return on;
}

/**
 * The package and its block for this cut, or null: master switch off, the
 * brand's owner not on the account list, no brand, nothing to show, a failure,
 * or no answer within the time limit (both logged). `deps` replaces the store
 * in tests; `opts.svc` replaces the service-role client (the account list check,
 * and the store when no `deps`). Tests only: production passes neither.
 */
/**
 * The same loaders, telling `report` the brand's preferences this cut reads (after any held back), as retrieval loads
 * them; nothing is read twice and a read that fails reports nothing. For the brand's confirmed look (server.ts
 * withBrandLook), which needs the preferences' own scope and value rather than the package's decisions.
 */
function reporting(deps: RetrievalDeps, report: ((prefs: Awaited<ReturnType<RetrievalDeps["loadPreferences"]>>) => void) | undefined): RetrievalDeps {
  if (!report) return deps;
  return { ...deps, loadPreferences: async () => { const p = await deps.loadPreferences(); try { report(p); } catch { /* a report never costs the cut */ } return p; } };
}

export async function knowledgeForCut(a: CutKnowledgeArgs, deps?: RetrievalDeps | null, opts: { timeoutMs?: number; svc?: Supa | null; onNull?: (why: KnowledgeNotRead, pkg?: EditingContextPackage) => void; onInputs?: (filled: FilledInputs) => void; onPreferences?: (prefs: Awaited<ReturnType<RetrievalDeps["loadPreferences"]>>) => void } = {}): Promise<CutKnowledge | null> {
  // Why there is no package, for the cut's decision record (lib/creativeDecision/record.ts knowledgeNotRead). The first
  // reason given is the one kept: retrieval that answers after the time limit has run out changes nothing. A package
  // read with nothing to show is handed over with its reason, so the record can say it was read.
  let told = false;
  const none = (why: KnowledgeNotRead, pkg?: EditingContextPackage): null => { if (!told) { told = true; opts.onNull?.(why, pkg); } return null; };
  if (!editingKnowledgeMasterOn()) return none("off");
  const limit = opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS;
  const work = (async (): Promise<CutKnowledge | null> => {
    try {
      const svc = opts.svc === undefined ? createServiceClient() : opts.svc;
      // The account that owns the brand decides, from the database; nothing from the request can turn it on.
      if (!(await editingKnowledgeFor(svc, { ownerId: a.ownerId, wsId: a.wsId })).on) return none("off");
      const loaders = deps ?? depsFor(a, svc);
      if (!cutRequest(a) || !loaders) return none("off");
      const held = reporting(a.holdBack ? await holdingBack(loaders, a.holdBack) : loaders, opts.onPreferences);
      const { req, deps: d, filled } = await requestFor(a, held);
      if (!req) return none("off");
      // What the request was filled with, for the cut's record, whether or not the block has anything to show.
      if (filled) opts.onInputs?.(filled);
      const pkg = await retrieveEditingContext(req, d);
      const keyWords = keyWordsRule(a.brief);
      const { text: block, ...blockRecord } = contextBlock(pkg, { keyWords, maxChars: CUT_LIMITS.blockChars, ...(a.decisionStep ? { namesBudgetCuts: true } : {}) });
      return block ? { pkg, block, keyWords, blockRecord } : none("empty", pkg);
    } catch (e) {
      console.error("[editing-knowledge] retrieval for a cut failed; the cut is made without it:", (e as Error)?.message ?? e);
      return none("failed");
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => { timer = setTimeout(() => resolve("late"), limit); });
  const out = await Promise.race([work, late]);
  clearTimeout(timer);
  if (out === "late") {
    console.error(`[editing-knowledge] retrieval for a cut took longer than ${limit} ms; the cut is made without it.`);
    return none("timed_out");
  }
  return out;
}
