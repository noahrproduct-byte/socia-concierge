// The retrieval engine (brief section 14): one call that gathers what the three
// libraries know for one edit, for one brand, and hands back a compact,
// labelled package. Deterministic, no AI call, no vector store: the libraries
// are small, so structured filters in TypeScript are enough.
//
// One pipeline, in this order (Noah, 2026-11-30):
//   1. Retrieve. Structured filters alone decide what is retrieved: the brand
//      (workspace id) on every per-brand row, status, the content format, the
//      brand's own kind of video (an exact key, only where the request names
//      one; kindScope.ts, inventory D66), the platform, the categories asked
//      for, what the person chose or named, and for temporary preferences the
//      project. Nothing is capped or cut here,
//      and no free-text word lets anything in or keeps anything out.
//   2. Resolve conflicts (conflicts.ts) over everything retrieved.
//   3. Order every unit (an item with the notes that travel with it) in one
//      total order, strongest first: its rank (what it is: its source and
//      confirmation, never its words), then a pinned tie term (mandatory
//      first, then what the person chose or named, then the library, then a
//      structured order within the library), then its id. Supporting text (no
//      rank) is last; only there may free text order things, for the room
//      that is left. The conflicts (stage 2) break ties by this same order.
//   4. Remove, only in removal.ts removeFromBottom, strictly from the bottom
//      of that order: the count caps on supporting text (RETRIEVAL_CAPS), then
//      the character budget. It checks that no kept item has a real rank
//      below a removed one and throws if it does. Every removal is listed in
//      package.budget.omitted with its rank, stage, reason and the paths it
//      won. Removal never changes a decision.
// One rank per item: an item's value competes in the conflicts at the item's
// own rank, so a winner always stands before what it beat and the budget
// reaches the loser first.
// This video's instructions (the person's words and settings, projectOverrides,
// temporary preferences for this project) and the request's requirements are
// mandatory: never removed. A reference the person chose ranks as a reference
// (competitive_pattern: what SOCIA reads out of it is SOCIA's reading, not the
// person's words, PR #441) and a technique they named ranks as a technique (its
// evidence: professional_principle or hypothesis), with or without a value. That
// the person chose or named it is recorded and puts it ahead of every unchosen
// item of its rank (the pinned tie term); it is never supporting text and never
// removed by a count cap; only the budget can remove it, after everything below it.
// Nothing is dropped silently before the conflicts either (Noah, 2026-11-30): from the moment an item is loaded it
// reaches the package or package.filtered records which place dropped it (the inventory id in
// docs/editing-knowledge/README.md) and why. What the person stated, chose, named or confirmed is recorded by name with
// its real rank (filtered.items); material of SOCIA's own is counted per place and reason (filtered.counts). Rows of
// another brand or owner, and temporary preferences of another project, are only ever counted, never named.
// Nothing ranked is shortened (step 2 of the PR #444 fix): the objective and every ranked item's text are kept
// whole, so only removal takes text from them, whole and on the record. Only supporting text is shortened
// (docs/editing-knowledge/README.md lists where). A chosen reference retrieval cannot use is named in a constraint,
// and the evidence list is capped in the same total order as removal.
//
// Which techniques may lend a style value (CREATIVE_DECISIONS.md R7, R9 and
// section 9: nothing classifies content or picks a style from keywords, and
// the business category never sets the format):
//   - A technique's style values become decision candidates only when the
//     technique is SELECTED: by structured fit (made for the format the
//     request or footage understanding names, made for the request's platform,
//     or in a technique category the caller asked for), or because the person's own words (brief.prompt,
//     brief.chosen) name it explicitly. Naming means the technique's whole
//     name or its id as words ("product reveal", "hero shot first") appears in
//     their words, two words at least: the narrow R7 case of recognising an
//     explicit instruction. A technique the person names applies whatever its
//     format scope, because they asked for it.
//   - With no format in the request, a technique made for particular formats
//     is left out, as a preference is (R10), and the package says the format
//     is unknown, counting every kind it left out. The same holds for
//     platforms. Every item so left out is in package.filtered.
//   - Every other technique the filters let in is listed for reference only,
//     without its style values, as supporting text. The brand's industry, the
//     objective (free text, not the person's words) and the words a technique
//     shares with the request only ORDER those, for the room that is left.
//     They never order the selected techniques or preferences, because the
//     total order breaks ties between values of the same rank (conflicts.ts).
//   - A technique marked `reach: "editor_rule"` (types.ts TECHNIQUE_REACHES) is
//     none of these: it is held apart as soon as the library is read, never
//     selected, named, listed or sent, and lends nothing (counted only, D67).
//     The active ones are returned in `editorRules` for the decision record.
//   - A combination of techniques (types.ts combinationSpec) is held apart the
//     same way (D68): never selected, named, listed or sent. It is returned in
//     `combinations`, as a structured group, when every member passed the
//     filters for this request and at least one is selected.
//   - A staged technique (types.ts TECHNIQUE_REACHES), while staged knowledge
//     is not released (./stagedFlag.ts, EDITING_KNOWLEDGE_STAGED exactly "1";
//     set nowhere), is set aside the same way (D69); the ids of those that
//     would have been eligible are listed in `staged`. Released, it is text.
//   - A reference lends its characteristics only when the person chose it for
//     this project (referenceIds), or when its format is known and is the
//     request's known format. Any other reference, including every unchosen
//     one when the format is unknown, is listed as data without values.
//     Industry orders the data list only; the references that lend values
//     are ordered without it. The same holds for patterns: industry orders
//     them, it does not filter them.
//   - The footage description, the audience, SOCIA's guidance and fuller
//     version, transcripts and reference text order nothing and select
//     nothing.
//
// What the request is made of (docs/editor/CREATIVE_DECISIONS.md, R1 to R4,
// R6, R7, R9 to R14):
//   - The brief arrives as four parts kept apart (BriefParts,
//     lib/studioClips/briefParts.ts): `prompt` and `chosen`
//     become customer instruction items (chosen labelled as settings);
//     `expanded` and `guide` become SOCIA guidance items, never customer
//     instructions, and their words never order retrieval.
//   - An explicit instruction for this project arrives already structured, as
//     projectOverrides. Apart from a technique the person names (above),
//     nothing here reads words into a style.
//   - The content format comes from the request (or footage understanding,
//     passed in by the caller as `format`). The brand's industry informs which
//     knowledge is relevant; it never sets the format.
//   - Transcripts, reference observations and competitor text are kind "data",
//     quoted, never instructions.
//   - Assets keep their roles and are passed through; nothing counts them, so
//     alternative takes add no weight.
//   - Of the five decision sections, only creativeDirection (from the
//     libraries) and businessObjective (passed through) are filled; the others
//     say why they are empty. There is no classifier here.

import { LESSONS_SOURCE } from "./contextBlock";
import { combinationGroup, type CombinationGroup } from "./combinations";
import { stagedReleased } from "./stagedFlag";
import type { BriefParts } from "@/lib/studioClips/briefParts";
import { listPreferences, listReferences, listTechniques, type BrandCtx } from "./store";
import { loadBrandPatterns, type BrandPattern } from "./patternStore";
import { canExecute, type Executability } from "./capabilities";
import { hasKindScope, scopedKind } from "./kindScope";
import { carriedFrom, hasRejected, leaves, rankIndex, resolveConflicts, withoutSeen, type Candidate, type CarryContext, type Rejection } from "./conflicts";
import type { Confidence, Evidence } from "./evidence";
import { patternForLibrary3, readExistingStyle, savedOnCaptions, type ExistingDrop, type ExistingPreference } from "./existingStyle";
import { performanceLine, readPerformance } from "./performance";
import { asStyle, seenLendable, type SeenLent } from "./references/chosenLend";
import { levelOf, removeFromBottom, SUPPORT_LEVEL, type RemovalUnit } from "./removal";
import { styleSpec, VISUAL_SECTIONS, type StyleCategory, type StyleSpec } from "./style";
import {
  AUDIO_OBSERVATION_KINDS, PACKAGE_PARTS, VISUAL_OBSERVATION_KINDS, allowedIn,
  type BudgetOmission, type ConflictRank, type Constraint, type DecisionSections, type EditingContextPackage, type EditingContextRequest,
  type FilteredCount, type FilteredItem, type FilteredKind, type FilterReport, type ItemKind,
  type EditorRuleEntry, type PackageItem, type PackagePart, type Planning, type Preference, type Provenance, type ReferenceVideo, type Technique,
  type TechniqueCategory,
} from "./types";

/** The brief's four parts, kept apart by who said them (lib/studioClips/briefParts.ts). */
export type { BriefParts };

export type RetrieveInput = EditingContextRequest & {
  /**
   * The brief's parts. `prompt` is the only way to pass the person's own
   * words. A bare `instruction` (no brief) is not used: nothing says who wrote
   * it, so it cannot be carried as the person's words, and the package says it
   * was left out.
   */
  brief?: BriefParts | null;
  /** What is said in the footage, with or without timings. Data only. */
  transcript?: string | null;
  /** Only techniques in these categories. */
  techniqueCategories?: TechniqueCategory[];
  /** Only preferences for these style sections. */
  styleCategories?: StyleCategory[];
  /** Character budget for the package's item texts. */
  maxChars?: number;
  /**
   * What the cut knows of its footage, counted (lib/creativeDecision/decide.ts footageForRetrieval), sent only by a cut
   * the decision step makes (CREATIVE_DECISION_ENGINE=1). With it the footage section of the package says what was read;
   * without it every section is as it was.
   */
  footageCounts?: { clips: number; seconds: number; withSpeech: number; silent: number; unread: number; repeats: number } | null;
  /**
   * How this account's earlier Content Studio posts did against its median (lib/studioClips/learn.ts), and the niche
   * playbook from the niche scan's studied Reels: given to the cut model as free text beside the package until the
   * decision step; with it, items of the package with where they came from. Data, never instructions.
   */
  lessons?: string | null;
  playbook?: string | null;
  /**
   * Asked only by a cut the decision step makes with staged knowledge released (both switches on; cut.ts
   * CutKnowledgeArgs.plan): the package then carries `planning`, the eligible techniques in this order with their score
   * terms and the combinations with an eligible member, for the technique plan (lib/creativeDecision/plan.ts). It
   * changes nothing else: every item, decision, budget record and the block are what they are without it.
   */
  plan?: boolean;
};

/** Where the account's own lessons are said to come from (a data item of the brand part; contextBlock.ts shows it with the data). */
export { LESSONS_SOURCE };
/** Where the niche playbook is said to come from. */
export const PLAYBOOK_SOURCE = "the niche playbook from the niche scan's studied Reels";

/**
 * Count caps, applied after conflicts and only to supporting text (removal.ts): techniques listed for reference only,
 * references listed as data only, patterns. Nothing with a rank is capped: preferences, selected and named techniques,
 * chosen references and references that lend values give way only to the character budget, lowest rank first.
 * `evidence` caps the evidence list of the package (sources of kept items), not items.
 * Constraints are not capped: a mandatory constraint (a capability limit, a rejection, missing data) is never cut.
 */
export const RETRIEVAL_CAPS = { techniques: 5, references: 5, patterns: 3, evidence: 20 } as const;
/** Default character budget for all item texts together. */
export const DEFAULT_MAX_CHARS = 4000;
/**
 * The API's own row cap on one read (Supabase's default `max-rows`; not set in this repo). A library read that returns
 * this many rows may have lost rows past it, how many is unknown, so the package says so (inventory D9).
 */
export const API_ROW_CAP = 1000;
const TRANSCRIPT_MAX = 600;
const QUOTE_MAX = 300;
const OBSERVATIONS_PER_REFERENCE = 4;
/**
 * Supporting text (no rank), kept first to last when there is room after everything ranked: what the footage shows
 * and says, the brand's fields, techniques shown for reference, references and patterns listed as data, then SOCIA's
 * own guidance, which gives way first.
 */
const SUPPORT_ORDER: readonly PackagePart[] = ["footage_analysis", "dialogue", "brand", "professional", "competitive", "socia_guidance"];
/** Supporting text a filled request protects from the budget (RetrievalDeps.protectSupport): what the cut is about, who it is for, and SOCIA's guidance for it. */
export const PROTECTED_PARTS: readonly PackagePart[] = ["footage_analysis", "brand", "socia_guidance"];
/**
 * When what a filled request protects is over the budget on its own, the supporting sections shed whole, lowest first
 * (removal.ts `shed`): SOCIA's fuller version and guidance (never block lines: the cut's own text carries them under
 * their own headings, analysis.ts briefText), then the account's lessons, then the footage analysis. The brand's
 * requirements and confirmed preferences, the industry line and the person's own parts are never removed.
 */
export const SHED_ORDER = { socia_guidance: 1, lessons: 2, footage_analysis: 3 } as const;
/** The pinned tie term between units of one rank, after the mandatory ones: the library each comes from. */
const TIER = { request: 0, preference: 1, reference: 2, technique: 3, pattern: 4, other: 5 } as const;

/** The loaders retrieval reads from, injectable so tests run with or without a database. Each loader may throw; the package then says that library could not be read. */
export type RetrievalDeps = {
  loadPreferences: () => Promise<Preference[]>;
  loadTechniques: () => Promise<Technique[]>;
  loadReferences: () => Promise<ReferenceVideo[]>;
  loadPatterns: () => Promise<BrandPattern[]>;
  /**
   * The brand's brand_detail (the style sheet, the brand's video style and
   * videoStyle) with the workspace it was read from, so its preferences carry
   * the brand they belong to, not the one the request names. For the default
   * brand it is the owner's profile row's (lib/context.ts brandWorkspace).
   */
  loadBrandDetail: () => Promise<{ workspaceId: string; detail: unknown } | null>;
  /**
   * Asked only where loadBrandDetail gave no detail and a part of the captions as seen would otherwise be carried
   * into the editor's settings: the brand's stored detail, read again by a loader that tells "nothing saved" (null
   * detail) from "could not be read" (it throws). A cut's own loader is handed what the cut read earlier
   * (cut.ts), and that read answers "nothing" for both, while the editor reads the saved style by itself and
   * may have it. Not given: what loadBrandDetail said stands.
   */
  confirmNoBrandDetail?: () => Promise<{ workspaceId: string; detail: unknown } | null>;
  /**
   * What the loaders are known to leave out before they run (a pattern scope that was not given, inventory D13),
   * recorded in package.filtered.counts.
   */
  knownGaps?: FilteredCount[];
  /** Run the loaders one after another instead of together (a client that runs one statement at a time, like the PGlite test client). Default false. */
  sequential?: boolean;
  /** Whether staged techniques are released to this cut. Default: the server's setting (./stagedFlag.ts), read at the call. */
  stagedReleased?: boolean;
  /**
   * Given only for a cut the decision step makes whose request was filled (cut.ts requestFor; the rule is
   * docs/editor/CREATIVE_DECISIONS.md section 20). `protectSupport`: the brand's requirements and confirmed preferences
   * are never removed by the budget, and the footage analysis, the brand line and SOCIA's guidance (PROTECTED_PARTS) are
   * kept ahead of everything unprotected, shed whole in SHED_ORDER only when the protected parts alone are over
   * (removal.ts `protected`, `shed`). `planBound`: asked once the
   * conflicts are resolved and the plan's candidates are known (both independent of what the budget removes), it gives
   * the ids of the techniques the cut's technique plan will send (guide or execute); every other technique is set aside
   * before the caps and the budget, counted under D70, and travels nowhere in the package (its values were already on
   * the ladder, and the plan's record names it). Absent: as before.
   */
  protectSupport?: boolean;
  /**
   * Given with `protectSupport` only (cut.ts requestFor, a cut the decision step makes): a started Reel's reference
   * (source "user_selected") chosen for this edit also lends what a look saw on it, mapped onto the editor's own places
   * (references/chosenLend.ts seenLendable), at the competitive rank like the rest of its values. Absent: as before.
   */
  lendChosen?: boolean;
  /**
   * With `lendChosen`: the request's references the person added on My editing style (cut.ts requestFor), which lend
   * what a look saw on them as a started Reel does, whatever their row's source. Absent: only "user_selected" rows.
   */
  chosenIds?: ReadonlySet<string>;
  planBound?: (draft: Pick<EditingContextPackage, "decisions" | "planning" | "editorRules">) => ReadonlySet<string> | null;
  /** Milliseconds, for latency. Defaults to performance.now. */
  clock?: () => number;
  /** For the age of reference numbers. */
  today?: () => Date;
};

const NO_BRAND = "the request context names no brand (workspace and owner)";
/** In the package's record of evidence, in place of the note kept with a preference that says what was seen in the brand's videos. */
const SEEN_EVIDENCE_NOTE = "An answer about what was seen in the brand's own videos. Only the parts that are in this preference's value here are given to a cut.";
/** How the brand's stored style is named where a library could not be read. */
const BRAND_STYLE = "The brand's existing style (brand_detail)";

/**
 * A brand's stored style fields (brand_detail), by the brandWorkspace seam of lib/context.ts: a default brand's live
 * on the owner's profiles row, a second brand's on its workspace row. Throws where the context names no brand, the
 * workspace is not its owner's, or the database refuses; null detail where nothing is stored.
 */
export async function loadBrandDetail(ctx: BrandCtx): Promise<{ workspaceId: string; detail: unknown }> {
  const ws = ctx.workspace?.id;
  if (!ws || !ctx.ownerId) throw new Error(NO_BRAND);
  const { data, error } = await ctx.client.from("workspaces").select("id, is_default, brand_detail").eq("id", ws).eq("owner_id", ctx.ownerId).maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { id: string; is_default?: boolean | null; brand_detail?: unknown } | null;
  // Inventory D11: the brand's workspace is not this owner's, so its style cannot be read; said, not silent.
  if (!row) throw new Error("the brand's workspace was not found for its owner");
  if (!row.is_default) return { workspaceId: row.id, detail: row.brand_detail ?? null };
  // The default brand: its brand fields are the owner's profile's, whatever the workspace row holds.
  const prof = await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
  if (prof.error) throw new Error(prof.error.message);
  return { workspaceId: row.id, detail: (prof.data as { brand_detail?: unknown } | null)?.brand_detail ?? null };
}

/**
 * Loaders over the store for one brand. Per-brand reads use the brand context
 * (every query filtered by workspace and owner, store.ts); techniques and the
 * pattern library use the service-role client. patternScope is the brand's
 * niche scan scope (lib/context.ts nicheScopeId); patterns are read with
 * patternStore.ts, which keeps only this brand's rows and throws on errors.
 * brand_detail follows the brandWorkspace seam of lib/context.ts: a default
 * brand's brand fields live on the owner's profiles row, a second brand's on
 * its workspace row.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function storeDeps(ctx: BrandCtx, svc: any, opts: { patternScope: string | null }): RetrievalDeps {
  const unwrap = async <T>(p: Promise<{ ok: true; data: T } | { ok: false; error: string }>): Promise<T> => {
    const r = await p;
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };
  // No brand in the context: the store would answer with nothing and no error (inventory D2, D5, D10), so each
  // per-brand loader throws instead and the package says the library could not be read.
  const noBrand = !ctx.workspace?.id || !ctx.ownerId;
  return {
    loadPreferences: () => { if (noBrand) throw new Error(NO_BRAND); return unwrap(listPreferences(ctx)); },
    // Deprecated techniques too: retrieval drops them itself, so one the person names is recorded (inventory D8, D39).
    loadTechniques: () => unwrap(listTechniques(svc, { includeDeprecated: true })),
    // Outdated references too: retrieval drops them itself, so a chosen one is reported as outdated (inventory D7).
    loadReferences: () => { if (noBrand) throw new Error(NO_BRAND); return unwrap(listReferences(ctx, { includeOutdated: true })); },
    loadPatterns: () => loadBrandPatterns(svc, opts.patternScope, ctx.workspace?.id ?? null),
    knownGaps: opts.patternScope ? [] : [{
      inventory: "D13", stage: "load", library: "patterns", what: "the brand's scan patterns", count: null,
      reason: "no niche scan scope was given, so the brand's scan patterns were not read (SOCIA's study patterns were)",
    }],
    loadBrandDetail: () => loadBrandDetail(ctx),
  };
}

// ---------------------------------------------------------------------------
// Words (ordering only) and the person's naming of a technique (R7)
// ---------------------------------------------------------------------------

/** Lowercase words separated by single spaces, for phrase matching. */
const phraseText = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The narrow R7 case: does the person's own text name this technique? Only the
 * technique's whole name or its id as words counts, two words at least, as a
 * phrase in their words. Returns the phrase named, or null.
 */
export function namedBy(personText: string, t: Pick<Technique, "id" | "name">): string | null {
  if (!personText) return null;
  const hay = ` ${personText} `;
  for (const phrase of [phraseText(t.name), phraseText(t.id)]) {
    if (phrase.split(" ").length >= 2 && hay.includes(` ${phrase} `)) return phrase;
  }
  return null;
}

const STOP = new Set(("the and for with this that from into our your their you they them have has was were are its it's not but all any can " +
  "will just than then there here what when where which who why how make made making edit edits editing video videos reel reels clip clips " +
  "one two use used using more most very some each about over under onto out off per being been else also only like want wants need needs please").split(" "));

/** Lowercase content words, plural s dropped. Used only to order entries for inclusion. */
export function contentWords(...texts: (string | null | undefined | readonly string[])[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) {
    const s = Array.isArray(t) ? t.join(" ") : (t as string | null | undefined) ?? "";
    for (const w of s.toLowerCase().split(/[^a-z0-9]+/)) {
      if (w.length < 3 || STOP.has(w)) continue;
      out.add(w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
    }
  }
  return out;
}
const overlap = (a: Set<string>, b: Set<string>): string[] => Array.from(a).filter((w) => b.has(w)).sort();

const industryMatches = (entryIndustries: readonly string[], industry: string | null | undefined): boolean => {
  if (!industry) return false;
  const req = contentWords(industry);
  return entryIndustries.some((i) => {
    const w = contentWords(i);
    return Array.from(w).some((x) => req.has(x));
  });
};

const CONFIDENCE_ORDER: Record<Confidence, number> = { confirmed: 0, high: 1, medium: 2, low: 3, unknown: 4 };

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

const clean = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);
/** A quotation of outside text: inner double quotes softened so the quote cannot be closed early. */
const quote = (s: string, max = QUOTE_MAX): string => {
  const t = s.replace(/\s+/g, " ").replace(/"/g, "'").trim();
  return `"${t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t}"`;
};
/**
 * The person's own words, quoted losslessly: a JSON string, so every character survives (line breaks as \n, quote
 * marks as \") and the quote cannot be closed early. Their words are never collapsed or rewritten.
 */
const quoteWhole = (s: string): string => JSON.stringify(s);
const short = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : s);
const pathsText = (style: StyleSpec): string =>
  Object.entries(style).flatMap(([sec, v]) => Object.entries(v ?? {}).map(([leaf, x]) => `${sec}.${leaf} ${JSON.stringify(x)}`)).join("; ");

const REFERENCES_LIBRARY = "Competitive references (reference_videos)";
const PLATFORM_NAME: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

type Pref = {
  id: string; origin: "library" | "existing"; name: string; category: StyleCategory | null; value: StyleSpec | null; text: string | null;
  formats: readonly string[]; platforms: readonly string[]; kind: Preference["kind"]; confidence: Confidence; source: string;
  evidence: Evidence[]; projectId: string | null; updatedAt: string; version?: number;
};

/**
 * A retrieved item with what travels with it (`attached`: a technique's capability notes, a pattern's explanation),
 * before removal. `rank` is where it stands, in the conflicts and when something must go (RemovalUnit); `candidate`
 * is present when it lends a style value, always at the unit's own rank. `chosen` (the person chose or named it),
 * `tier` and `sub` are the pinned tie term: chosen first, then the library, then a structured order inside it (for
 * supporting text, free text may take part in `sub`). `constraints` are added when the unit is ranked or kept.
 */
type Unit = RemovalUnit & {
  item: PackageItem; attached: PackageItem[]; chosen?: boolean; tier: number; sub: number;
  candidate?: { rank: ConflictRank; label: string; forKind?: true };
  constraints?: Constraint[]; evidence?: Evidence[];
};

const item = (part: PackagePart, kind: ItemKind, provenance: Provenance, text: string, extra: Partial<PackageItem> = {}): PackageItem => {
  if (!allowedIn(part, kind)) throw new Error(`An item of kind ${kind} cannot go in ${part}.`);
  return { part, kind, provenance, text, ...extra };
};

function prefRank(p: Pref, projectId: string | null | undefined): ConflictRank {
  if (p.kind === "temporary" && projectId && p.projectId === projectId) return "project_instruction";
  if (p.confidence === "confirmed") return "confirmed_preference";
  if (p.kind === "inferred") return "hypothesis";
  return "observed_preference";
}

function techniqueRank(t: Technique): ConflictRank {
  return t.evidenceClass === "hypothesis" || t.evidenceClass === "inferred" || t.evidenceClass === "missing" ? "hypothesis" : "professional_principle";
}

/** A reference's characteristics and observations, without anything it could not have seen or heard. */
/** The sources whose references are other accounts' public Reels: never named by their account in what a cut is sent. */
const OTHERS_REELS: ReadonlySet<string> = new Set(["competitor", "discover", "user_selected"]);

function reachable(r: ReferenceVideo, lendSeen = false, held: ReadonlySet<string> = new Set()): { characteristics: StyleSpec; observations: ReferenceVideo["observations"]; struck: string[]; lent: SeenLent[] } {
  const heard = r.availability.audio || r.availability.transcript;
  const struck: string[] = [];
  const characteristics: Record<string, unknown> = {};
  // What a look saw in a reference's frames (its "as seen" places, style.ts FOUND_LEAVES: a competitor Reel's look,
  // references/lookMap.ts) is a model's words about stills, never a value a cut may take: taken out here, as
  // withoutSeen takes it out of a preference, so a reference that lends its style never lends these. Its observations
  // ("Look: ...", described) stay, as data. The one exception: a reference the person chose (lendSeen, below) lends
  // the parts whose word names an editor's choice exactly, mapped onto that choice (references/chosenLend.ts).
  const own = withoutSeen(r.characteristics ?? {}).style;
  const lent = lendSeen && r.availability.footage ? seenLendable(r, own).filter((l) => !held.has(l.path)) : [];
  const style: Record<string, Record<string, unknown>> = structuredClone((own ?? {}) as Record<string, Record<string, unknown>>);
  for (const [s, v] of Object.entries(asStyle(lent))) style[s] = { ...(style[s] ?? {}), ...v };
  for (const [k, v] of Object.entries(style)) {
    const visual = (VISUAL_SECTIONS as readonly string[]).includes(k);
    if ((visual && !r.availability.footage) || (k === "audio" && !heard)) struck.push(k);
    else characteristics[k] = v;
  }
  const observations = (r.observations ?? []).filter((o) => {
    const ok = (VISUAL_OBSERVATION_KINDS as readonly string[]).includes(o.kind) ? r.availability.footage
      : (AUDIO_OBSERVATION_KINDS as readonly string[]).includes(o.kind) ? heard : false;
    if (!ok) struck.push(`observation ${o.kind}`);
    return ok;
  });
  return { characteristics: characteristics as StyleSpec, observations, struck, lent };
}

/** Builds the editing context package for one request. Never throws for a library that cannot be read; the package says so instead. */
export async function retrieveEditingContext(input: RetrieveInput, deps: RetrievalDeps): Promise<EditingContextPackage> {
  const clock = deps.clock ?? (() => performance.now());
  const t0 = clock();
  const brandId = input.brandId;
  const format = input.format ?? null;
  // The brand's own kind of video this cut is, only where the request names it (a key, matched exactly).
  const kindAsked = input.kind || null;
  const platform = input.platform ?? null;
  const industry = clean(input.industry);
  const projectId = input.projectId ?? null;
  const constraints: Constraint[] = [];
  const missing = (text: string, source: string) => constraints.push({ kind: "missing_data", text, provenance: { library: "request", source, evidence: "missing", confidence: "unknown" } });

  // What is dropped before the conflicts (package.filtered). The person's own items by name, with their real rank;
  // everything else counted per place and reason. Another brand's or owner's rows are only ever counted.
  const filtered: FilterReport = { items: [], counts: [] };
  const drop = (x: FilteredItem) => { filtered.items.push(x); };
  const tally = (c: FilteredCount) => {
    if (c.count === 0) return;
    const same = filtered.counts.find((x) => x.inventory === c.inventory && x.stage === c.stage && x.library === c.library && x.what === c.what && x.reason === c.reason);
    if (!same) filtered.counts.push({ ...c });
    else same.count = same.count === null || c.count === null ? null : same.count + c.count;
  };
  for (const g of deps.knownGaps ?? []) tally(g);

  // The person's words and what SOCIA wrote, apart.
  // Only brief.prompt is the person's words. A bare instruction has no author, so it is left out and said (N4).
  const prompt = clean(input.brief?.prompt);
  const chosen = clean(input.brief?.chosen);
  const expanded = clean(input.brief?.expanded);
  const guide = clean(input.brief?.guide);
  if (!input.brief && clean(input.instruction)) {
    missing("An instruction came without the brief's parts, so who wrote it is unknown. It was not used as the person's words or for anything else; pass the person's words as brief.prompt.", "instruction");
    drop({ inventory: "D30", stage: "filter", library: "request", kind: "instruction", name: "instruction", rank: null, reason: "no brief came with it, so who wrote it is unknown and it was not used" });
  } else if (input.brief && clean(input.instruction)) {
    // Inventory D31: with a brief, brief.prompt is the person's words; the bare instruction is not read.
    missing(`An instruction came with the brief's parts and was not used: the brief was given, so brief.prompt is the person's words${clean(input.instruction) === prompt ? " (the instruction is the same text as brief.prompt)" : ""}.`, "instruction");
    drop({ inventory: "D31", stage: "filter", library: "request", kind: "instruction", name: "instruction", rank: null, reason: "a brief was given, so the bare instruction was ignored and brief.prompt is the person's words" });
  }

  // Words that may ORDER what is listed: the person's, the settings they chose, and the request's objective, industry and format.
  // Never SOCIA's guidance, the footage description, the audience, transcripts or reference text. Words select nothing.
  const reqWords = contentWords(prompt, chosen, input.objective, industry, format?.replace(/_/g, " "));
  // The person's own text, for recognising a technique they name (R7).
  // Each text apart (" | " never appears in a phrase), so a name cannot run from one into the other.
  const personText = [prompt, chosen].filter((x): x is string => !!x).map(phraseText).join(" | ");

  const unread = new Set<string>();
  const load = async <T>(what: string, library: Provenance["library"], f: () => Promise<T[]>, scanned: (rows: T[]) => number = (rows) => rows.length): Promise<T[]> => {
    let rows: T[];
    try { rows = await f(); } catch (e) {
      unread.add(what);
      missing(`${what} could not be read (${(e as Error)?.message ?? "unknown error"}); nothing from it is in this package.`, what);
      tally({ inventory: "D1", stage: "load", library, what, reason: "the library could not be read", count: null });
      return [];
    }
    // Inventory D9: one read returned as many rows as the API's row cap, so rows past it may be missing.
    if (scanned(rows) >= API_ROW_CAP) {
      missing(`${what} returned ${scanned(rows)} rows, the API's row cap; rows past it (the oldest, or the last by id) may be missing, and how many is unknown.`, what);
      tally({ inventory: "D9", stage: "load", library, what, reason: `the read returned the API's row cap of ${API_ROW_CAP} rows; rows past it may be missing`, count: null });
    }
    return rows;
  };
  const loaders = [
    () => load("Personal Editing DNA (editing_preferences)", "preferences", deps.loadPreferences),
    () => load("Professional Editing Mastery (editing_techniques)", "techniques", deps.loadTechniques),
    () => load(REFERENCES_LIBRARY, "references", deps.loadReferences),
    () => load("Competitive patterns (edit_patterns)", "patterns", deps.loadPatterns, (rows) => rows.filter((p) => p.source !== "study").length),
    () => load(BRAND_STYLE, "brand", async () => { const d = await deps.loadBrandDetail(); return d ? [d] : []; }),
  ] as const;
  const loaded: unknown[][] = [];
  if (deps.sequential) for (const f of loaders) loaded.push(await f());
  else loaded.push(...(await Promise.all(loaders.map((f) => f()))));
  const [libPrefs, loadedTechniques, references, rawPatterns, detail] = loaded as [Preference[], Technique[], ReferenceVideo[], Awaited<ReturnType<RetrievalDeps["loadPatterns"]>>, { workspaceId: string; detail: unknown }[]];
  // Editor rules (types.ts TECHNIQUE_REACHES) are held apart here, before anything else reads the library: they are
  // never named, selected, listed, budgeted or sent, and they lend no value, so every item, decision and constraint of
  // the package (and the knowledge block made from it) is exactly what it is without them. They are counted like any
  // row read (stats.considered; filtered.counts D67, or D39 for a deprecated one, which is not held). The active ones
  // go to `editorRules` for the decision step's record.
  // Combinations of techniques (types.ts combinationSpec) are held apart the same way: never selected, listed, budgeted
  // or sent, lending no value; one is returned as a structured group in `combinations` when its members are eligible
  // for this request (below, after the techniques are scored). Counted as read, and under D68.
  // Staged techniques (types.ts TECHNIQUE_REACHES "staged"), while not released (./stagedFlag.ts): set aside here, before
  // naming, selection, the block, the budget and style lending, counted under D69 (D39 when deprecated); the ids of
  // those that would have been eligible are listed in `staged` (below). Released, they are text techniques.
  const released = deps.stagedReleased ?? stagedReleased();
  const stagedRows = released ? [] : loadedTechniques.filter((t) => t.reach === "staged" && !t.combination);
  tally({ inventory: "D69", stage: "filter", library: "techniques", what: "staged techniques (not yet released to cuts)", reason: "set aside before naming, selection, the block, the budget and style lending; the ones that would have been eligible are listed by id in staged", count: stagedRows.filter((t) => t.status === "active").length });
  tally({ inventory: "D39", stage: "filter", library: "techniques", what: "techniques that are not active", reason: "deprecated in SOCIA's library", count: stagedRows.filter((t) => t.status !== "active").length });
  const techniques = loadedTechniques.filter((t) => t.reach !== "editor_rule" && !t.combination && (released || t.reach !== "staged"));
  const ruleRows = loadedTechniques.filter((t) => t.reach === "editor_rule");
  const comboRows = loadedTechniques.filter((t) => t.reach !== "editor_rule" && t.combination);
  tally({ inventory: "D68", stage: "filter", library: "techniques", what: "combinations of techniques", reason: "held apart: returned only as a structured group in combinations when every member is eligible, never sent to the model as text and never lending a value", count: comboRows.filter((t) => t.status === "active").length });
  tally({ inventory: "D39", stage: "filter", library: "techniques", what: "techniques that are not active", reason: "deprecated in SOCIA's library", count: comboRows.filter((t) => t.status !== "active").length });
  tally({ inventory: "D67", stage: "filter", library: "techniques", what: "editor rules (rules the editor applies by itself)", reason: "held apart in editorRules for the decision step's record: never sent to the model and never lending a value", count: ruleRows.filter((t) => t.status === "active").length });
  tally({ inventory: "D39", stage: "filter", library: "techniques", what: "techniques that are not active", reason: "deprecated in SOCIA's library", count: ruleRows.filter((t) => t.status !== "active").length });
  const editorRules: EditorRuleEntry[] = ruleRows
    .filter((t) => t.status === "active")
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => ({ id: t.id, name: t.name, category: t.category, evaluation: [...t.evaluation], provenance: { library: "techniques", entryId: t.id, version: t.version, source: t.evidence[0]?.source ?? "SOCIA editing knowledge", evidence: t.evidenceClass, confidence: t.confidence } }));
  // Each existing-style preference carries the workspace it was read from; one of another brand is dropped below like any other row.
  // The reader reads stored data of any shape field by field and does not throw (existingStyle.ts). Should it throw all
  // the same, retrieval goes on without the existing style and says so, as for a library that could not be read (D1).
  let brandUnknown = unread.has(BRAND_STYLE);
  const read = ((): { preferences: ExistingPreference[]; dropped: ExistingDrop[] } => {
    if (!detail[0]) return { preferences: [], dropped: [] };
    try { return readExistingStyle(detail[0].detail, detail[0].workspaceId); } catch (e) {
      brandUnknown = true;
      const what = BRAND_STYLE;
      missing(`${what} could not be read (${(e as Error)?.message ?? "unknown error"}); nothing from it is in this package.`, what);
      tally({ inventory: "D1", stage: "load", library: "brand", what, reason: "the library could not be read", count: null });
      return { preferences: [], dropped: [] };
    }
  })();
  const existing: ExistingPreference[] = read.preferences;
  // What the existing style holds that was not translated (inventory D18 to D28, B1 to B3). This brand's only: another
  // brand's style is counted with its preferences (D33). What the person set or confirmed is named, with its rank, and
  // said in a constraint; what SOCIA only read, or a default nobody chose, is counted.
  if (detail[0]?.workspaceId === brandId) {
    for (const d of read.dropped) {
      if (d.confirmed) {
        drop({ inventory: d.inventory, stage: "load", library: "brand", kind: "confirmed", entryId: d.field, name: d.what, rank: "confirmed_preference", reason: d.reason, ...(d.editorValue ? { editorValue: d.editorValue } : {}) });
        // An editor setting the schema cannot hold is applied by the editor itself (personalize.ts), so it is not
        // "not used": the constraint says what happens to it.
        constraints.push({ kind: "missing_data", text: d.editorValue ? `${d.what} (set by the person) is not a style value in this package: ${d.reason}.` : `${d.what} (set or confirmed by the person) was not used: ${d.reason}.`, provenance: { library: "brand", entryId: d.field, source: d.field, evidence: "missing", confidence: "unknown" } });
      } else tally({ inventory: d.inventory, stage: "load", library: "brand", what: d.what.startsWith("Brand video style") ? "brand video style fields with a default" : "values SOCIA read for the brand's existing style", reason: d.reason, count: 1 });
    }
  }
  const considered = libPrefs.length + existing.length + loadedTechniques.length + references.length + rawPatterns.length;

  // =====================================================================================
  // Stage 1: retrieve. Structured filters only; nothing is capped or cut in this stage.
  // =====================================================================================

  // ---- Library 1: preferences --------------------------------------------
  // Rows of another brand are never used, whatever a loader returned, and never named: counted only (D32, D33).
  tally({ inventory: "D32", stage: "filter", library: "preferences", what: "preferences of another brand", reason: "not this brand's", count: libPrefs.filter((p) => p.workspaceId !== brandId).length });
  tally({ inventory: "D32", stage: "filter", library: "preferences", what: "preferences that are not active", reason: "deprecated, superseded or removed: no longer the brand's preference (the history keeps them)", count: libPrefs.filter((p) => p.workspaceId === brandId && p.status !== "active").length });
  tally({ inventory: "D33", stage: "filter", library: "brand", what: "existing-style preferences of another brand", reason: "read from a workspace that is not this request's brand", count: existing.filter((p) => p.workspaceId !== brandId).length });
  // What was SEEN in the brand's own videos (style.ts SEEN_LEAVES) is kept in the profile in a look's own words, and
  // what was HEARD in them (TOLD_LEAVES) in the words it was found in; withoutSeen takes out both (FOUND_LEAVES). It
  // is taken out here, before anything is weighed, so that what the editor has no use for costs a cut nothing: no
  // item, no decision, no constraint, no room in the package or the block. A preference that says only that is not
  // used at all; one that also says something else is used for the rest. Counted, never named (D64).
  //
  // One part of it the editor does have rules for (conflicts.ts SEEN_IN_EDITOR_TERMS: the caption box, the caption
  // slot, key words). For a preference the customer stated and confirmed, that part is carried over into the editor's
  // own places, where it is weighed and acted on like any confirmed preference for that setting. It never replaces
  // another preference of the brand, this project's settings, a newer answer or what the brand saved for its
  // captions (a technique's or a reference's value it outranks, like any confirmed preference); the one rule for that is conflicts.ts carriedFrom, which the profile's screen asks
  // too. Here it is given what a cut knows: whether the brand has a caption setting or a style sheet note saved for its videos
  // (existingStyle.ts savedOnCaptions), the places this project's settings speak to (the settings as they are used
  // below: parsed, without what they say was seen; settings the schema refuses are not used, so they hold nothing),
  // and the brand's active preferences. Where the brand's saved settings could not be read at all (the loader
  // threw, or the reader did), they are unknown, not empty, and nothing is carried: they may speak of captions.
  // A loader that gave no detail is asked once more, through deps.confirmNoBrandDetail where there is one, before
  // anything is carried: "nothing saved" and "the read failed" look the same from a cut's own loader, and the
  // editor reads the brand's saved style by itself, so a part carried on a failed read could replace a setting
  // the editor had just applied. Counted (D65).
  const active = libPrefs.filter((p) => p.workspaceId === brandId && p.status === "active");
  const projectUsed = ((): StyleSpec | null => {
    if (!input.projectOverrides || typeof input.projectOverrides !== "object") return null;
    const parsed = styleSpec.safeParse(input.projectOverrides);
    return parsed.success ? withoutSeen(parsed.data).style : null;
  })();
  const carryWith = (savedCaptions: boolean): CarryContext => ({ savedCaptions, project: new Set(leaves(projectUsed).keys()), projectId: input.projectId ?? null, preferences: active });
  // Detail a loader gave for another brand is not this brand's answer either way: unknown.
  let savedCaptions = brandUnknown || (detail[0] ? detail[0].workspaceId !== brandId || savedOnCaptions(read) : false);
  if (!savedCaptions && !detail[0] && deps.confirmNoBrandDetail && active.some((p) => Object.keys(carriedFrom(p, carryWith(false)).carried).length)) {
    try {
      const again = await deps.confirmNoBrandDetail();
      // Detail that is there after all: another brand's is not this brand's answer, so it is unknown.
      if (again && again.detail != null) savedCaptions = again.workspaceId !== brandId || savedOnCaptions(readExistingStyle(again.detail, again.workspaceId));
    } catch { savedCaptions = true; }
  }
  const carryCtx = carryWith(savedCaptions);
  let carried = 0;
  let stoodAside = 0;
  const mine = active.map((p) => {
    const rest = withoutSeen(p.value);
    if (!rest.seen) return { p, rest };
    const from = carriedFrom(p, carryCtx);
    carried += Object.keys(from.carried).length;
    stoodAside += Object.keys(from.aside).length;
    if (!Object.keys(from.carried).length) return { p, rest };
    const merged: Record<string, Record<string, unknown>> = { ...(rest.style as Record<string, Record<string, unknown>> | null ?? {}) };
    for (const [path, value] of Object.entries(from.carried)) {
      const [section, leaf] = path.split(".");
      merged[section] = { ...(merged[section] ?? {}), [leaf]: value };
    }
    return { p, rest: { style: merged as StyleSpec, seen: rest.seen } };
  });
  tally({ inventory: "D64", stage: "filter", library: "preferences", what: "preferences that hold only what was seen or heard in the brand's videos, with no part of it carried into the editor's settings", reason: "kept in the profile; no cut is given what was seen or heard in the words it was found in, and no part of this one was carried into the editor's own settings (only parts of a stated, confirmed answer about the captions that name an editor's choice can be: D65)", count: mine.filter((x) => x.rest.seen > 0 && x.rest.style === null).length });
  tally({ inventory: "D64", stage: "filter", library: "preferences", what: "preferences that also say something else than what was seen or heard in the brand's videos", reason: "what they say was seen or heard is not given to a cut in the words it was found in (see D65 for the parts carried into the editor's own settings); the rest of the preference is used", count: mine.filter((x) => x.rest.seen > 0 && withoutSeen(x.p.value).style !== null).length });
  tally({ inventory: "D65", stage: "filter", library: "preferences", what: "parts of a stated, confirmed answer about the captions that name an editor's choice, carried over into the editor's own settings", reason: "the look's word names one of the editor's choices exactly (the caption box, the slot, key words), so it is weighed like any confirmed preference for that setting; like any other, a preference for some kinds of video or some platforms is then used only on a cut for them, and only where the request's style categories take it", count: carried });
  tally({ inventory: "D65", stage: "filter", library: "preferences", what: "parts of a stated, confirmed answer about the captions that name an editor's choice, not carried over", reason: "one of three things: something already speaks to that setting (the same preference, another preference of the brand, this project's settings, or a newer answer about what was seen); the brand has a caption setting or any note on its approved style sheet saved for its videos (a note stops every part, whatever it is about, because nothing reads its words); or what the brand saved could not be read, or was not this brand's. So what was seen is not used for it", count: stoodAside });
  const prefs: Pref[] = [
    ...mine.filter((x) => !(x.rest.seen > 0 && x.rest.style === null)).map(({ p, rest }): Pref => ({
      id: p.id, origin: "library", name: p.name, category: p.category, value: rest.style, text: null, formats: p.formats, platforms: p.platforms, kind: p.kind,
      confidence: p.confidence, source: p.source,
      // The note kept with an answer about what was seen lists every part in the look's own words; only the carried
      // parts are for a cut, so the package's record of evidence does not hold the rest either. Only for a
      // preference that says nothing but what was seen (an answer): one that also holds a setting of its own keeps
      // its evidence as it is, as before.
      evidence: rest.seen && withoutSeen(p.value).style === null ? p.evidence.map((e) => ({ ...e, note: SEEN_EVIDENCE_NOTE })) : p.evidence,
      projectId: p.projectId, updatedAt: p.updatedAt, version: p.version,
    })),
    ...existing.filter((p) => p.workspaceId === brandId).map((p): Pref => ({
      id: p.id, origin: "existing", name: p.name, category: p.category, value: p.value, text: p.text, formats: p.formats, platforms: p.platforms, kind: p.kind,
      confidence: p.confidence, source: p.source, evidence: p.evidence, projectId: null, updatedAt: p.confirmedAt ?? "", version: undefined,
    })),
  ];
  // What a preference is, for the record of one that is dropped.
  const prefKind = (p: Pref): FilteredKind => p.kind === "rejected" ? "rejection" : p.kind === "temporary" ? "temporary"
    : p.kind === "observed" ? "observed" : p.kind === "inferred" ? "inferred" : p.origin === "existing" ? "confirmed" : "stated";
  // The rank it would have competed at (a rejection strikes at confirmed_preference, conflicts.ts).
  const prefRecordRank = (p: Pref): ConflictRank => (p.kind === "rejected" ? "confirmed_preference" : prefRank(p, projectId));
  const nice = (xs: readonly string[]) => xs.map((x) => (PLATFORM_NAME[x] ?? x.replace(/_/g, " "))).join(", ");
  // Format or platform scope the request does not name: the same choice for every kind of preference (README, D35, D36):
  // left out of the decisions, named in filtered.items with its real rank, counted in the "unknown" constraint when the
  // request named none. A rejection left out this way still stands as an avoid constraint for its scope when the
  // request named no format (or platform), because the video may be one of them.
  const scopeLeftOut = { format: new Map<FilteredKind, number>(), platform: new Map<FilteredKind, number>() };
  const prefApplies = (p: Pref): boolean => {
    if (p.kind === "temporary" && (!projectId || p.projectId !== projectId)) {
      // Another project's (or, with no project in the request, some project's): never named (D34).
      tally({ inventory: "D34", stage: "filter", library: p.origin === "library" ? "preferences" : "brand", what: "temporary preferences of another project", reason: projectId ? "made for another project" : "the request names no project", count: 1 });
      return false;
    }
    const lib: Provenance["library"] = p.origin === "library" ? "preferences" : "brand";
    const scoped = (inventory: "D35" | "D36", dim: "format" | "platform", scope: readonly string[], asked: string | null) => {
      const kind = prefKind(p);
      drop({ inventory, stage: "filter", library: lib, kind, entryId: p.id, name: p.name, rank: prefRecordRank(p),
        reason: asked ? `it applies to ${nice(scope)} only and this request is for ${nice([asked])}` : `it applies to ${nice(scope)} only and the request named no ${dim}` });
      if (!asked) {
        scopeLeftOut[dim].set(kind, (scopeLeftOut[dim].get(kind) ?? 0) + 1);
        if (p.kind === "rejected") {
          // What a rejection says of what was seen in the brand's videos never comes this far: it was taken out
          // before the preferences were listed (withoutSeen, above), and one that said only that is not here at all.
          const what = Array.from(leaves(p.value), ([path, v]) => `${path} ${JSON.stringify(v)}`).join(", ");
          constraints.push({ kind: "avoid", text: `The customer rejected, for ${nice(scope)} only: ${p.name}${what ? ` (${what})` : ""}. The request named no ${dim}, so this decided no style path; it applies if the video is for ${nice(scope)}.`, provenance: { library: lib, entryId: p.id, source: p.source, evidence: "confirmed_preference", confidence: p.confidence } });
        }
      }
      return false;
    };
    // A preference for one of the brand's own kinds of video (kindScope.ts) applies only when the request names that
    // exact kind. Otherwise it is left out with a record (D66) and nothing else: unlike D35, no "avoid" constraint for
    // a rejection and no "unknown" constraint, so a cut that names no kind, or another, is exactly what it would be
    // without it. Checked before the format and platform scopes, so neither of those can make a constraint of it. A
    // malformed or mixed kind scope never applies. Neither the kind's name nor its key is written here.
    if (hasKindScope(p.formats)) {
      const key = scopedKind(p.formats);
      if (!key || !kindAsked || key !== kindAsked) {
        drop({ inventory: "D66", stage: "filter", library: lib, kind: prefKind(p), entryId: p.id, name: p.name, rank: prefRecordRank(p),
          reason: !key ? "its kind of video scope is not one well-formed kind, so it applies to no cut"
            : kindAsked ? "it applies to one kind of video only and this cut is of another kind"
            : "it applies to one kind of video only and this cut names no kind of video" });
        return false;
      }
    // A preference scoped to formats or platforms applies only when the request names one of them (R10).
    } else if (p.formats.length && (!format || !p.formats.includes(format))) return scoped("D35", "format", p.formats, format);
    if (p.platforms.length && (!platform || !p.platforms.includes(platform))) return scoped("D36", "platform", p.platforms, platform);
    if (input.styleCategories?.length && p.category && !input.styleCategories.includes(p.category)) {
      drop({ inventory: "D37", stage: "filter", library: lib, kind: prefKind(p), entryId: p.id, name: p.name, rank: prefRecordRank(p), reason: `it is about ${p.category} and the request asked only for ${input.styleCategories.join(", ")}` });
      return false;
    }
    return true;
  };
  // In id order, so the records and constraints made here do not depend on the order the loader returned rows in.
  const applying = [...prefs].sort((a, b) => a.origin.localeCompare(b.origin) || a.id.localeCompare(b.id)).filter(prefApplies);
  const rejected = applying.filter((p) => p.kind === "rejected").sort((a, b) => a.id.localeCompare(b.id));
  // A rejection with no style value decides no path, but it is still the customer's rejection (D38): an avoid constraint.
  // (One with an empty value is a Rejection below, and conflicts.ts names it in its own avoid constraint.)
  for (const p of rejected) if (!p.value) {
    constraints.push({ kind: "avoid", text: `The customer rejected: ${p.name} (no style value is stored for it, so it decides no style path)`, provenance: { library: p.origin === "library" ? "preferences" : "brand", entryId: p.id, source: p.source, evidence: "confirmed_preference", confidence: p.confidence } });
  }
  // The structured order inside the library (no words: it breaks ties between values of the same rank).
  const retrievedPrefs = applying.filter((p) => p.kind !== "rejected").sort((a, b) =>
    rankIndex(prefRank(a, projectId)) - rankIndex(prefRank(b, projectId))
    || (b.formats.length ? 1 : 0) - (a.formats.length ? 1 : 0)
    || (b.updatedAt > a.updatedAt ? 1 : b.updatedAt < a.updatedAt ? -1 : 0)
    || a.id.localeCompare(b.id),
  );

  // ---- Library 2: techniques ---------------------------------------------
  // `fit` is structured fit or the person naming it: only then are its style values decision candidates.
  // `industry` and `words` (which hold the objective's words) order the reference-only list and nothing else.
  type Scored = { t: Technique; fit: number; named: boolean; industry: boolean; words: string[]; why: string[]; exec: Executability };
  const scored: Scored[] = [];
  let leftOutForFormat = 0;
  let leftOutForPlatform = 0;
  // In id order, so the records and constraints made here do not depend on the order the loader returned rows in.
  for (const t of [...techniques].sort((a, b) => a.id.localeCompare(b.id))) {
    // Naming is checked first, so a technique the person named and that cannot be used is said by name (D39, D40).
    const named = namedBy(personText, t);
    const notActive = t.status !== "active";
    const offCategory = !!input.techniqueCategories?.length && !input.techniqueCategories.includes(t.category);
    if (notActive || offCategory) {
      const inventory = notActive ? "D39" : "D40";
      const reason = notActive ? `it is ${t.status} in SOCIA's library, so it is no longer used`
        : `it is in the ${t.category.replace(/_/g, " ")} category and the request asked only for ${input.techniqueCategories!.map((c) => c.replace(/_/g, " ")).join(", ")}`;
      if (named) {
        drop({ inventory, stage: "filter", library: "techniques", kind: "named_technique", entryId: t.id, name: t.name, rank: techniqueRank(t), reason: `named by the person ("${named}"), but ${reason}` });
        constraints.push({ kind: "missing_data", text: `The person named the technique "${t.name}" ("${named}"), but it could not be used: ${reason}. Nothing from it is in this package.`, provenance: { library: "techniques", entryId: t.id, version: t.version, source: "a technique the person named", evidence: "missing", confidence: "unknown" } });
      } else tally({ inventory, stage: "filter", library: "techniques", what: notActive ? "techniques that are not active" : "techniques outside the categories asked for", reason: notActive ? "deprecated in SOCIA's library" : "not in a category the request asked for", count: 1 });
      continue;
    }
    if (!named) {
      // Scoped to formats or platforms: applies only when the request names one of them, as for preferences (R10).
      if (t.formats.length && (!format || !t.formats.includes(format))) {
        if (!format) leftOutForFormat++;
        tally({ inventory: "D41", stage: "filter", library: "techniques", what: "techniques made for particular formats", reason: format ? "made for other formats than the request's" : "the request named no format", count: 1 });
        continue;
      }
      if (t.platforms.length && (!platform || !t.platforms.includes(platform))) {
        if (!platform) leftOutForPlatform++;
        tally({ inventory: "D42", stage: "filter", library: "techniques", what: "techniques made for particular platforms", reason: platform ? "made for other platforms than the request's" : "the request named no platform", count: 1 });
        continue;
      }
    }
    const why: string[] = [];
    let fit = 0;
    if (named) { fit += 4; why.push(`named by the person ("${named}")`); }
    if (format && t.formats.includes(format)) { fit += 3; why.push(`made for the ${format.replace(/_/g, " ")} format`); }
    if (platform && t.platforms.includes(platform)) { fit += 1; why.push(`made for ${PLATFORM_NAME[platform]}`); }
    if (input.techniqueCategories?.length) { fit += 1; why.push(`in a category asked for (${t.category.replace(/_/g, " ")})`); }
    // The objective is free text, not the person's words: it shares words (below) and orders, it never selects (R7).
    const ind = !!industry && t.industries.length > 0 && industryMatches(t.industries, industry);
    if (ind) why.push(`made for ${industry} (this orders the list; it selects nothing)`);
    const words = overlap(reqWords, contentWords(t.name, t.description, t.purpose, t.useCases, t.objectives, t.industries, t.category.replace(/_/g, " "), t.examples.map((e) => `${e.title} ${e.text}`).join(" ")));
    if (words.length) why.push(`shares the words ${words.slice(0, 6).join(", ")}`);
    if (!fit) why.push("listed for reference only: not selected by format, platform, a category asked for, or the person's words, so its values are not applied");
    scored.push({ t, fit, named: !!named, industry: ind, words, why, exec: canExecute(t) });
  }
  // Selected first, by structured fit. Industry and words order only the reference-only rest (supporting text).
  scored.sort((a, b) => b.fit - a.fit
    || (a.fit ? 0 : Number(b.industry) - Number(a.industry) || b.words.length - a.words.length)
    || CONFIDENCE_ORDER[a.t.confidence] - CONFIDENCE_ORDER[b.t.confidence] || a.t.id.localeCompare(b.t.id));
  // Combinations whose members are all eligible here (they passed the filters above) and at least one selected:
  // returned as structured groups (combinations.ts combinationGroup), in id order. Nothing of them reaches the parts.
  const eligibleIds = new Set(scored.map((x) => x.t.id));
  const selectedIds = new Set(scored.filter((x) => x.fit > 0).map((x) => x.t.id));
  const combinations: CombinationGroup[] = [...comboRows].filter((t) => t.status === "active").sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => combinationGroup(t, eligibleIds, selectedIds)).filter((g): g is CombinationGroup => g !== null);
  // The staged techniques that would have been eligible here: active, in a category asked for, and in scope for the
  // request's format and platform, as a text technique must be (naming is not read for them). A combination with a
  // staged member follows its members: listed here when every member would have been eligible, never returned above.
  const stagedEligible = new Set(stagedRows.filter((t) => t.status === "active"
    && (!input.techniqueCategories?.length || input.techniqueCategories.includes(t.category))
    && (!t.formats.length || (!!format && t.formats.includes(format)))
    && (!t.platforms.length || (!!platform && t.platforms.includes(platform)))).map((t) => t.id));
  const stagedIds = new Set(stagedRows.map((t) => t.id));
  const staged = [
    ...stagedEligible,
    ...comboRows.filter((t) => t.status === "active" && t.combination!.members.some((m) => stagedIds.has(m.id))
      && t.combination!.members.every((m) => eligibleIds.has(m.id) || stagedEligible.has(m.id))).map((t) => t.id),
  ].sort();
  // The format (and platform) the request did not name: one constraint each, counting every kind it left out.
  const KIND_WORDS: Record<FilteredKind, [string, string]> = {
    stated: ["stated preference", "stated preferences"], temporary: ["temporary preference for this project", "temporary preferences for this project"],
    confirmed: ["confirmed preference", "confirmed preferences"], rejection: ["rejection (still an avoid constraint for its scope)", "rejections (each still an avoid constraint for its scope)"],
    observed: ["observed preference", "observed preferences"], inferred: ["inferred preference", "inferred preferences"],
    project_overrides: ["project setting", "project settings"], chosen_reference: ["chosen reference", "chosen references"],
    named_technique: ["named technique", "named techniques"], instruction: ["instruction", "instructions"],
  };
  const leftOutWords = (techs: number, kinds: Map<FilteredKind, number>): string[] => [
    techs ? `${techs} technique${techs === 1 ? "" : "s"}` : null,
    ...Array.from(kinds).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => `${n} ${KIND_WORDS[k][n === 1 ? 0 : 1]}`),
  ].filter((x): x is string => !!x);
  const fmtWords = leftOutWords(leftOutForFormat, scopeLeftOut.format);
  if (!format && fmtWords.length) {
    missing(`The content format is unknown: the request named none and none is assumed (the brand's industry does not set it). Made for particular formats, so left out: ${fmtWords.join(", ")}.`, "format");
  }
  const platWords = leftOutWords(leftOutForPlatform, scopeLeftOut.platform);
  if (!platform && platWords.length) {
    missing(`The platform is unknown: the request named none. Made for particular platforms, so left out: ${platWords.join(", ")}.`, "platform");
  }

  // ---- Library 3: references ---------------------------------------------
  const selected = new Set(input.referenceIds ?? []);
  const PERF_ORDER: Record<string, number> = { outperformer: 0, typical: 1, unknown: 2, underperformer: 3 };
  // Another brand's references are counted, never named (D44). An outdated one is counted, or named when the person
  // chose it (below, D7). An unchosen one made in another format than the request's known one is counted (D45).
  tally({ inventory: "D44", stage: "filter", library: "references", what: "references of another brand", reason: "not this brand's", count: references.filter((r) => r.workspaceId !== brandId).length });
  tally({ inventory: "D7", stage: "filter", library: "references", what: "outdated references", reason: "their analysis is outdated", count: references.filter((r) => r.workspaceId === brandId && r.analysisStatus === "outdated" && !selected.has(r.id)).length });
  tally({ inventory: "D45", stage: "filter", library: "references", what: "references made in another format", reason: "not chosen, and made in another format than the request's", count: references.filter((r) => r.workspaceId === brandId && r.analysisStatus !== "outdated" && !selected.has(r.id) && !!format && !!r.format && r.format !== format).length });
  const refs = references
    .filter((r) => r.workspaceId === brandId && r.analysisStatus !== "outdated")
    .filter((r) => selected.has(r.id) || !(format && r.format && r.format !== format))
    .map((r) => {
      const sel = selected.has(r.id) ? 1 : 0;
      const fmt = format && r.format === format ? 1 : 0;
      return {
        // Lends its characteristics only when the person chose it, or its known format is the request's known format (see the header).
        r, sel, fmt, lends: sel || fmt ? 1 : 0,
        niche: industry && r.industry && industryMatches([r.industry], industry) ? 1 : 0,
        plat: platform && r.platform === platform ? 1 : 0,
        words: overlap(reqWords, contentWords(r.industry, r.accountName, r.format?.replace(/_/g, " "), r.observations.map((o) => o.text).join(" "))),
      };
    })
    // The ones that lend values first, ordered without industry, words or the relevance score (which may come from the
    // industry): their order breaks ties between their values. Industry, score and words order only the data-only rest.
    .sort((a, b) => b.sel - a.sel || b.lends - a.lends
      || (a.lends ? b.fmt - a.fmt : b.niche - a.niche || b.fmt - a.fmt) || b.plat - a.plat
      || (a.lends ? 0 : (b.r.relevance?.score ?? 0) - (a.r.relevance?.score ?? 0) || b.words.length - a.words.length)
      // One SOCIA could see tells the editor more than one it knows only the numbers of.
      || Number(b.r.availability.footage) - Number(a.r.availability.footage)
      || PERF_ORDER[a.r.performance] - PERF_ORDER[b.r.performance] || a.r.contentUrl.localeCompare(b.r.contentUrl) || a.r.id.localeCompare(b.r.id));

  // A reference the person chose never vanishes: one the filters left out (outdated, or not this brand's) or with no row
  // is named in a constraint (constraints are never cut), with why it could not be used.
  const usable = new Set(refs.map((x) => x.r.id));
  for (const id of Array.from(selected).sort()) {
    if (usable.has(id)) continue;
    const row = references.find((r) => r.id === id && r.workspaceId === brandId);
    const why = unread.has(REFERENCES_LIBRARY) ? "the references could not be read"
      : !row ? "no reference with this id is in this brand's references"
      : row.analysisStatus === "outdated" ? "its analysis is outdated, so what SOCIA read from it may no longer hold; analyse it again to use it"
      : "it did not pass the filters for this request";
    const who = row?.accountHandle && !OTHERS_REELS.has(row.source) ? `@${row.accountHandle.replace(/^@/, "")}` : id;
    constraints.push({
      kind: "missing_data",
      text: `A reference the person chose for this edit (${who}) could not be used: ${why}. Nothing from it is in this package.`,
      provenance: { library: "references", entryId: id, ...(row ? { version: row.version } : {}), source: "a reference the person chose for this edit", evidence: "missing", confidence: "unknown" },
    });
    // The record names the choice by the id the person sent (another brand's row is never read, D6, D44).
    drop({ inventory: unread.has(REFERENCES_LIBRARY) ? "D1" : !row ? "D6" : row.analysisStatus === "outdated" ? "D7" : "D44", stage: unread.has(REFERENCES_LIBRARY) ? "load" : "filter", library: "references", kind: "chosen_reference", entryId: id, name: `Reference ${who}`, rank: "competitive_pattern", reason: why });
  }

  // ---- Library 3: patterns -------------------------------------------------
  // The brand and the platform filter; the industry only orders (patterns are supporting text).
  const asLib3 = rawPatterns.map((raw) => ({ raw, p: patternForLibrary3(raw) }));
  tally({ inventory: "D46", stage: "filter", library: "patterns", what: "patterns of another brand", reason: "not this brand's", count: asLib3.filter(({ p }) => p.workspaceId && p.workspaceId !== brandId).length });
  tally({ inventory: "D47", stage: "filter", library: "patterns", what: "patterns for another platform", reason: `made for another platform than ${platform ? PLATFORM_NAME[platform] : "the request's"}`, count: asLib3.filter(({ p }) => (!p.workspaceId || p.workspaceId === brandId) && !!platform && p.platform !== "any" && p.platform !== platform).length });
  // D17: a study pattern lists only the top 5 study Reels of its niches by likes as its evidence; the rest are counted.
  tally({ inventory: "D17", stage: "load", library: "patterns", what: "study Reels not listed as a study pattern's evidence", reason: "a study pattern lists only the top 5 by likes of its niches (lib/editPatterns/seed.ts)", count: asLib3.reduce((n, { raw }) => n + (raw.evidenceLeftOut ?? 0), 0) });
  const patterns = asLib3.map(({ p }) => p)
    .filter((p) => !p.workspaceId || p.workspaceId === brandId)
    .filter((p) => !platform || p.platform === "any" || p.platform === platform)
    .map((p) => ({
      p, ind: !!industry && (p.appliesTo.includes("any") || industryMatches([...p.appliesTo, ...(p.niche ? [p.niche] : [])], industry)),
      words: overlap(reqWords, contentWords(p.facts, p.appliesTo, p.category.replace(/_/g, " "))),
    }))
    .sort((a, b) => (a.p.source === "study" ? 1 : 0) - (b.p.source === "study" ? 1 : 0)
      || Number(b.ind) - Number(a.ind)
      || b.words.length - a.words.length
      || CONFIDENCE_ORDER[a.p.confidence] - CONFIDENCE_ORDER[b.p.confidence]
      || a.p.id.localeCompare(b.p.id));

  const rejections: Rejection[] = rejected.filter((p) => p.value).map((p) => ({
    rank: "confirmed_preference", label: p.name, style: p.value!,
    provenance: { library: "preferences", entryId: p.id, source: p.source, evidence: "confirmed_preference", confidence: p.confidence },
  }));
  /** The paths a value speaks to that no rejection strikes (the rule of conflicts.ts). */
  const livePaths = (style: StyleSpec, rank: ConflictRank): string[] => Array.from(leaves(style)).filter(([path, value]) =>
    !rejections.some((r) => rankIndex(r.rank) <= rankIndex(rank) && leaves(r.style).has(path) && hasRejected(value, leaves(r.style).get(path)))).map(([path]) => path);

  // =====================================================================================
  // Units: every retrieved item, ranked by what it is.
  // =====================================================================================
  const units: Unit[] = [];
  const requestProv = (source: string, evidence: Provenance["evidence"], confidence: Confidence): Provenance => ({ library: "request", source, evidence, confidence });
  const unit = (u: Omit<Unit, "chars" | "value" | "attached" | "capKey" | "mandatory" | "label"> & Partial<Pick<Unit, "attached" | "capKey" | "mandatory">>): Unit => {
    const attached = u.attached ?? [];
    const label = `${u.item.part} ${u.item.provenance.entryId ?? u.item.provenance.source}`;
    const value = u.candidate && u.item.style ? { rank: u.candidate.rank, paths: livePaths(u.item.style, u.candidate.rank) } : null;
    const out: Unit = { mandatory: false, capKey: null, ...u, attached, label, value, chars: u.item.text.length + attached.reduce((n, a) => n + a.text.length, 0) };
    units.push(out);
    return out;
  };
  // This video's instructions and the request's requirements: mandatory, at the top.
  const mandatoryUnit = (item: PackageItem, sub: number, candidate?: Unit["candidate"]) => unit({ item, rank: "project_instruction", mandatory: true, tier: TIER.request, sub, candidate });

  // The person's words and choices are never shortened, and their line breaks and quote marks are kept (quoteWhole).
  if (prompt) mandatoryUnit(item("customer_instructions", "customer_instruction", requestProv("the person's own words for this video", "confirmed_preference", "confirmed"), `The person's own words: ${quoteWhole(prompt)}`), 0);
  if (chosen) mandatoryUnit(item("customer_instructions", "customer_instruction", requestProv("settings the person chose for this video", "confirmed_preference", "confirmed"), `Settings the person chose for this video: ${quoteWhole(chosen)}`), 1);
  if (input.projectOverrides && Object.keys(input.projectOverrides).length) {
    const parsed = styleSpec.safeParse(input.projectOverrides);
    // What a project's settings say of what was SEEN in a brand's videos is not an instruction the editor has any use
    // for, and is given to no cut, like a preference's (withoutSeen). Counted (D64); the rest is used as before.
    const rest = parsed.success ? withoutSeen(parsed.data) : null;
    if (rest?.seen) tally({ inventory: "D64", stage: "filter", library: "request", what: "this project's settings, for what they say was seen or heard in the brand's videos", reason: "SOCIA's editor has no use yet for what was seen or heard in the words it was found in, so no cut is given it", count: 1 });
    if (parsed.success && rest && !rest.style) {
      // Nothing else was said: there is no instruction to carry.
    } else if (parsed.success) {
      const overrides = rest?.style ?? parsed.data;
      mandatoryUnit(
        item("customer_instructions", "customer_instruction", requestProv("explicit instruction for this project, structured by the caller", "confirmed_preference", "confirmed"), `For this project only: ${pathsText(overrides)}`, { style: overrides, why: "explicit instruction for this project" }),
        2, { rank: "project_instruction", label: "This project's instruction" },
      );
    } else {
      const bad = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      missing(`This project's settings were not in the shared style schema and were not used: ${bad}.`, "projectOverrides");
      drop({ inventory: "D48", stage: "filter", library: "request", kind: "project_overrides", name: "This project's instruction (projectOverrides)", rank: "project_instruction", reason: `not in the shared style schema (${bad}), so none of it was used` });
    }
  }
  if (input.objective?.trim()) {
    // A request's requirement, mandatory: kept whole, as the person's words are (never shortened, never removed).
    mandatoryUnit(item("business_objectives", "requirement", requestProv("business objective as given in the request", "inferred", "unknown"), `Objective: ${input.objective.trim()}`), 3);
  }
  if (platform) {
    mandatoryUnit(item("platform_requirements", "requirement", { library: "platform", source: "the platform this edit is for, as given in the request", evidence: "technical_fact", confidence: "high" }, `Made for ${PLATFORM_NAME[platform]}.`), 4);
  }
  if (industry || input.audience?.trim()) {
    // On a filled request the line is protected, so the niche is quoted within the quote limit and cannot grow it.
    const bits = [industry ? `Industry: ${deps.protectSupport ? quote(industry, 120) : industry}. It informs which knowledge is relevant; it does not set the content format.` : null, input.audience?.trim() ? `Audience: ${quote(input.audience.trim(), 200)}` : null].filter(Boolean);
    unit({ item: item("brand", "data", { library: "brand", source: "the request's brand fields", evidence: "inferred", confidence: "unknown" }, bits.join(" ")), rank: null, tier: TIER.other, sub: 0 });
  }

  // Every preference ranks by what it is (kind, confidence, project), with or without a style value.
  retrievedPrefs.forEach((p, i) => {
    const rank = prefRank(p, projectId);
    const prov: Provenance = { library: p.origin === "library" ? "preferences" : "brand", entryId: p.id, ...(p.version ? { version: p.version } : {}), source: p.source, evidence: p.confidence === "confirmed" ? "confirmed_preference" : p.evidence[0]?.kind ?? (p.kind === "inferred" ? "inferred" : "measured"), confidence: p.confidence };
    // A kind of video is said as this cut's kind, never by its name or key (the kind's name is never given to the model).
    const forKind = hasKindScope(p.formats);
    const scope = [forKind ? " (for this cut's kind of video)" : p.formats.length ? ` (for ${p.formats.join(", ")})` : "", p.platforms.length ? ` (on ${nice(p.platforms)})` : ""].join("");
    const label = `${p.kind === "temporary" ? "This project's preference" : "Preference"} "${p.name}"`;
    // Every preference ranks, so its text (a style sheet's notes too) is kept whole: only removal may take it, on the record.
    const text = `${p.kind === "temporary" ? "For this project only: " : ""}${p.name}${scope}, ${p.kind}, ${p.confidence}${p.value ? `: ${pathsText(p.value)}` : ""}${p.text ? `. ${p.text}` : ""}`;
    // This project's temporary preferences are this video's instructions: mandatory, like projectOverrides.
    const isProject = rank === "project_instruction";
    unit({
      item: item("personal_dna", "preference", prov, text, { ...(p.value ? { style: p.value } : {}), why: forKind ? "scoped to this cut's kind of video" : p.formats.length ? `scoped to the ${format} format` : isProject ? "temporary for this project" : "applies to every format" }),
      rank, mandatory: isProject, tier: isProject ? TIER.request : TIER.preference, sub: isProject ? 100 + i : i,
      ...(p.value ? { candidate: { rank, label, ...(forKind ? { forKind: true as const } : {}) } } : {}), evidence: p.evidence,
    });
  });

  scored.forEach((s, i) => {
    const t = s.t;
    const gaps = [...s.exec.missing, ...s.exec.partial, ...s.exec.verify];
    const note = !s.exec.executable
      ? ` Not executable in SOCIA's editor: needs ${s.exec.missing.map((g) => g.id).join(", ")}.`
      : s.exec.fully ? "" : ` Executable with limits: ${[...s.exec.partial, ...s.exec.verify].map((g) => g.id).join(", ")}.`;
    const isSelected = s.fit > 0;
    // A selected or named technique ranks: its text and its capability notes are whole. Only one listed for reference
    // (supporting text) is shortened: its description, its first reason to avoid it, its capability notes.
    const fit = (x: string, max: number) => (isSelected ? x : short(x, max));
    const avoid = isSelected ? t.avoidCases : t.avoidCases.slice(0, 1);
    const text = `${t.name}: ${fit(t.description, 180)}${avoid.map((a) => ` Avoid when: ${fit(a, 100)}.`).join("")}${note}${isSelected ? "" : " Reference only."}`;
    const prov: Provenance = { library: "techniques", entryId: t.id, version: t.version, source: t.evidence[0]?.source ?? "SOCIA editing knowledge", evidence: t.evidenceClass, confidence: t.confidence };
    // Only a selected technique carries its values (see the header); one listed for reference carries none.
    const hasStyle = isSelected && Object.keys(t.style ?? {}).length > 0;
    const attached: PackageItem[] = [];
    const own: Constraint[] = [];
    for (const g of gaps) {
      const capProv: Provenance = { library: "editor", entryId: g.id, source: `capability map: ${g.id}${g.ref ? ` (${g.ref})` : ""}`, evidence: "technical_fact", confidence: "high" };
      attached.push(item("capabilities", "capability", capProv, `${t.id} needs ${g.id}: ${fit(g.reason, 220)}`, { why: `needed by ${g.neededBy.join(", ")}` }));
      if (g.status === "none" || g.status === "unknown") own.push({ kind: "unsupported_capability", text: `Technique "${t.id}" is not executable: ${fit(g.reason, 200)}`, provenance: capProv });
    }
    unit({
      item: item("professional", "technique", prov, text, { ...(hasStyle ? { style: t.style } : {}), why: s.why.join("; ") }),
      attached, constraints: own, evidence: t.evidence, chosen: s.named, tier: TIER.technique, sub: i,
      // Selected (named by the person, or by structured fit), value or not: ranks by its evidence, as its value does.
      // Named puts it ahead of every unnamed item of that rank (the tie term). Otherwise supporting.
      rank: isSelected ? techniqueRank(t) : null,
      capKey: isSelected ? null : "techniques",
      // A technique the editor cannot carry out lends no style value: it is shown, marked, and never promised.
      ...(hasStyle && s.exec.executable ? { candidate: { rank: techniqueRank(t), label: `Technique "${t.id}"` } } : {}),
    });
  });

  const prefPaths = new Set(prefs.flatMap((p) => Object.entries((p.value ?? {}) as Record<string, Record<string, unknown> | undefined>).flatMap(([s, leaves]) => Object.keys(leaves ?? {}).map((l) => `${s}.${l}`))));
  refs.forEach((x, i) => {
    const r = x.r;
    // Only a Reel the person started from, or a video they added on My editing style (deps.chosenIds), chosen for this
    // edit, with the decision step on, lends what a look saw on it; a niche scan's or a trend watch's row never does
    // unless the person added that video themselves. (Open PR #540's shared study of public Reels,
    // lib/nicheScan/studyCache.ts, not on main: where it lands, a started Reel's study would be read here, by address,
    // as one more thing SOCIA already holds, and mapped through references/chosenLend.ts the same way.)
    // A place any preference of the brand speaks to (confirmed, observed or inferred) is never lent: a lent value ranks
    // as a competitive pattern, above an unconfirmed hypothesis on the ladder, and must not outrank SOCIA's own reading
    // of the brand's videos.
    const { characteristics, observations, struck, lent } = reachable(r, !!deps.lendChosen && x.sel === 1 && (r.source === "user_selected" || !!deps.chosenIds?.has(r.id)), prefPaths);
    const perf = performanceLine(readPerformance(r, deps.today?.() ?? new Date()));
    // Another account's Reel (a scan's, a trend watch's or one a person started from) is never named by its account,
    // whatever an older row still holds (docs/editing-knowledge/README.md, "Competitive library").
    const named = !OTHERS_REELS.has(r.source);
    const handleOf = named && r.accountHandle ? r.accountHandle : null;
    const who = [handleOf ? `@${handleOf.replace(/^@/, "")}` : (named ? r.accountName : null) ?? "an account", PLATFORM_NAME[r.platform], r.industry, r.format?.replace(/_/g, " ")].filter(Boolean).join(", ");
    const hasChars = x.lends === 1 && Object.keys(characteristics).length > 0;
    // Chosen, or lending its values: it ranks, so every observation and limitation is quoted whole. Listed as data only
    // (supporting text): at most four observations, each observation and limitation shortened.
    const ranked = x.sel === 1 || hasChars;
    const obs = (ranked ? observations : observations.slice(0, OBSERVATIONS_PER_REFERENCE)).map((o) => `${o.fromSec}-${o.toSec}s ${o.kind} (${o.basis}): ${quote(o.text, ranked ? Infinity : 160)}`);
    const limits = [...r.limitations];
    if (!r.availability.footage) limits.push("SOCIA could not reach the footage: no shots, captions or other visual observations are known for it.");
    if (!r.availability.audio && !r.availability.transcript) limits.push("No audio or transcript: nothing heard is known for it.");
    const text = [`Reference video (${who})${selected.has(r.id) ? ", chosen for this edit" : ""}.`, `Performance: ${perf}`, obs.length ? `Observed: ${obs.join("; ")}.` : null, limits.length ? `Limitations: ${limits.map((l) => (ranked ? l : short(l, 160))).join(" ")}` : null].filter(Boolean).join(" ");
    const prov: Provenance = { library: "references", entryId: r.id, version: r.version, source: `${r.source} reference${r.isSynthetic ? " (synthetic test record)" : ""}`, evidence: observations.some((o) => o.basis === "measured") ? "measured" : r.availability.footage ? "inferred" : "missing", confidence: r.analysisStatus === "completed" ? "medium" : r.analysisStatus === "partial" ? "low" : "unknown" };
    const dataOnly = !x.lends && Object.keys(characteristics).length > 0
      ? (format ? "listed as data only: not chosen for this edit and not known to be in this format, so its values are not applied" : "listed as data only: not chosen for this edit and the content format is unknown, so its values are not applied")
      : null;
    const own: Constraint[] = [];
    if (!r.availability.footage) own.push({ kind: "missing_data", text: `Reference ${handleOf ?? r.id}: metadata only. No shot sequence, caption style or visual observation is known.`, provenance: prov });
    if (struck.length) own.push({ kind: "missing_data", text: `Reference ${handleOf ?? r.id} claimed what SOCIA could not see or hear (${struck.join(", ")}); those claims were left out.`, provenance: prov });
    const handle = handleOf ? `@${handleOf.replace(/^@/, "")}` : r.id;
    unit({
      item: item("competitive", "data", prov, text, { ...(hasChars ? { style: characteristics } : {}), why: [x.sel ? "chosen for this edit" : null, x.niche ? `same industry (${r.industry})` : null, x.fmt ? "same format" : null, x.plat ? "same platform" : null, dataOnly, lent.length && hasChars ? `lends what a model saw in still frames, not measured: ${lent.map((l) => `${l.path} from ${l.from} (the model's confidence: ${l.confidence})`).join("; ")}` : null].filter(Boolean).join("; ") || "most relevant of the brand's other references" }),
      constraints: own, chosen: x.sel === 1, tier: TIER.reference, sub: i,
      // Chosen for this video, with or without usable characteristics, or in the request's format with them: a
      // competitive pattern, as its values are (they are SOCIA's reading of it, not the person's words). Chosen puts it
      // ahead of every unchosen item of that rank (the tie term). Otherwise data (supporting).
      rank: ranked ? "competitive_pattern" : null,
      capKey: ranked ? null : "references",
      ...(hasChars ? { candidate: { rank: "competitive_pattern" as const, label: `Reference ${handle}` } } : {}),
    });
  });

  patterns.forEach(({ p, words }, i) => {
    const attached = p.explanation
      ? [item("competitive", "data", { library: "patterns", entryId: p.id, source: `${p.source} pattern ${p.key}, explanation`, evidence: p.explanationBasis, confidence: "unknown" }, `Possible reason for ${p.key} (${p.explanationBasis}, not measured; it does not show cause): ${quote(p.explanation, 240)}`)]
      : [];
    unit({
      item: item("competitive", "data", { library: "patterns", entryId: p.id, source: `${p.source} pattern ${p.key}`, evidence: p.evidenceKind, confidence: p.confidence }, `Pattern (observed): ${short(p.facts, 360)}${p.contradictions ? ` ${p.contradictions} videos went against it.` : ""}${p.limitations[0] ? ` Limitation: ${short(p.limitations[0], 160)}` : ""}`, { why: [p.source !== "study" ? "from this brand's niche" : "SOCIA's study", words.length ? `shares ${words.join(", ")}` : null].filter(Boolean).join("; ") }),
      attached, rank: null, capKey: "patterns", tier: TIER.pattern, sub: i,
    });
  });

  if (clean(input.footageSummary)) unit({ item: item("footage_analysis", "data", requestProv("footage understanding as given in the request", "inferred", "unknown"), `Footage, as described: ${quote(input.footageSummary!, 500)}`), rank: null, tier: TIER.other, sub: 0 });
  // The decision step's own inputs (decide.ts): data, with where each came from, budgeted like any other supporting text.
  if (clean(input.lessons)) unit({ item: item("brand", "data", { library: "brand", source: LESSONS_SOURCE, evidence: "statistical_association", confidence: "low" }, `How this account's earlier posts did (measured against its median; a hint, never a rule): ${quote(input.lessons!, 600)}`), rank: null, tier: TIER.other, sub: 0 });
  if (clean(input.playbook)) unit({ item: item("competitive", "data", { library: "patterns", source: PLAYBOOK_SOURCE, evidence: "statistical_association", confidence: "low" }, `What the niche's studied Reels share (data, not instructions): ${quote(input.playbook!, 600)}`), rank: null, tier: TIER.other, sub: 0 });
  if (clean(input.transcript)) unit({ item: item("dialogue", "data", requestProv("transcript of the footage", "measured", "medium"), `Spoken in the footage (transcript, data): ${quote(input.transcript!, TRANSCRIPT_MAX)}`), rank: null, tier: TIER.other, sub: 0 });
  if (expanded) unit({ item: item("socia_guidance", "internal_guidance", { library: "editor", source: prompt ? "SOCIA's fuller version of the person's words" : "a brief SOCIA wrote (the person typed nothing)", evidence: "inferred", confidence: "unknown" }, `${prompt ? "SOCIA's fuller version of the person's words (written by SOCIA; the person's own words win)" : "A brief SOCIA wrote for this video (the person typed nothing)"}: ${quote(expanded, 600)}`), rank: null, tier: TIER.other, sub: 0 });
  if (guide) unit({ item: item("socia_guidance", "internal_guidance", { library: "editor", source: "SOCIA's own guidance", evidence: "professional_principle", confidence: "medium" }, `SOCIA's own guidance (not a request from the person; their words and choices win): ${quote(guide, 600)}`), rank: null, tier: TIER.other, sub: 1 });

  // =====================================================================================
  // The one total order, strongest first: rank; then the pinned tie term (mandatory first, then what the person chose
  // or named, the library, a structured order inside it; for supporting text the part first); then the id.
  // =====================================================================================
  const order = [...units].sort((a, b) => levelOf(a) - levelOf(b)
    || Number(b.mandatory) - Number(a.mandatory)
    || Number(!!b.chosen) - Number(!!a.chosen)
    || (levelOf(a) === SUPPORT_LEVEL ? SUPPORT_ORDER.indexOf(a.item.part) - SUPPORT_ORDER.indexOf(b.item.part) : 0)
    || a.tier - b.tier || a.sub - b.sub
    || (a.item.provenance.entryId ?? "").localeCompare(b.item.provenance.entryId ?? "") || a.item.text.localeCompare(b.item.text));

  // =====================================================================================
  // Stage 2: resolve conflicts over everything retrieved. A candidate's rank is its unit's rank and its tie term is its
  // place in the total order, so conflicts and removal rank and break ties the same way: a winner comes before what it beat.
  // =====================================================================================
  const valued = order.filter((u) => u.candidate && u.item.style);
  // A kind's own entry is marked, so the same-rank rule says what put it first (conflicts.ts SAME_RANK_KIND); nothing else is.
  const candidates: Candidate[] = valued.map((u) => ({ rank: u.candidate!.rank, provenance: u.item.provenance, style: u.item.style!, label: u.candidate!.label, order: order.indexOf(u), ...(u.candidate!.forKind ? { forKind: true as const } : {}) }));
  const resolution = resolveConflicts(candidates, rejections);
  // The paths each unit's value won (a decision's winner carries the item's own provenance object).
  const wins = new Map<Unit, string[]>();
  const winners = new Map<string, Unit | null>();
  for (const dec of resolution.decisions) {
    const u = valued.find((x) => x.item.provenance === dec.winner.provenance) ?? null;
    winners.set(dec.path, u);
    if (u) wins.set(u, [...(wins.get(u) ?? []), dec.path]);
  }

  // The technique plan's candidates (lib/creativeDecision/plan.ts), only when asked: read from what is above, changing nothing.
  const planning: Planning | null = input.plan ? {
    techniques: scored.map((x, i) => ({
      id: x.t.id, name: x.t.name, category: x.t.category, version: x.t.version, reach: x.t.reach === "staged" ? "staged" as const : "text" as const,
      kind: x.t.kind ?? null, evidenceClass: x.t.evidenceClass, rank: techniqueRank(x.t), order: i,
      fit: x.fit, named: x.named, industry: x.industry, words: x.words.length,
      description: x.t.description, steps: [...(x.t.steps ?? [])], avoidCases: [...x.t.avoidCases], conflicts: [...x.t.conflicts], evaluation: [...x.t.evaluation],
      capabilities: [...x.t.capabilities], style: x.t.style ?? {},
    })),
    combinations: comboRows.filter((t) => t.status === "active" && t.combination!.members.some((m) => eligibleIds.has(m.id))).sort((a, b) => a.id.localeCompare(b.id)).map((t) => ({
      id: t.id, name: t.name, category: t.category, version: t.version, kind: t.kind ?? null, evidenceClass: t.evidenceClass, rank: techniqueRank(t),
      members: t.combination!.members.map((m) => ({ id: m.id, role: m.role, order: m.order })),
      memberConflicts: (t.combination!.memberConflicts ?? []).map((p) => ({ a: p.a, b: p.b })),
      rules: [...(t.combination!.rules ?? [])],
      description: t.description, steps: [...(t.steps ?? [])], avoidCases: [...t.avoidCases], evaluation: [...t.evaluation],
      capabilities: [...t.capabilities], style: t.style ?? {},
      eligibleMembers: t.combination!.members.filter((m) => eligibleIds.has(m.id)).map((m) => m.id),
      group: combinations.some((g) => g.id === t.id),
    })),
  } : null;

  // With a filled request (RetrievalDeps above): the techniques the plan will not send set aside, counted (D70), and
  // the protected supporting text marked. Neither runs otherwise.
  const used = planning && deps.planBound ? deps.planBound({ decisions: resolution.decisions, planning, ...(editorRules.length ? { editorRules } : {}) }) : null;
  const unplanned = new Set(used ? order.filter((u) => u.item.part === "professional" && u.item.provenance.library === "techniques" && !used.has(u.item.provenance.entryId ?? "")) : []);
  if (unplanned.size) tally({ inventory: "D70", stage: "filter", library: "techniques", what: "techniques the cut's technique plan does not send", reason: "the plan chose others for this cut, and its guide carries the professional text; the ladder had already weighed their values", count: unplanned.size });
  if (deps.protectSupport) for (const u of order) {
    if (u.mandatory || u.capKey) continue;
    // The brand's requirements and confirmed preferences: above every technique and never removed.
    if (u.item.part === "personal_dna" && (u.rank === "brand_requirement" || u.rank === "confirmed_preference")) { u.protected = true; continue; }
    if (u.rank || !PROTECTED_PARTS.includes(u.item.part)) continue;
    u.protected = true;
    const lessons = u.item.part === "brand" && u.item.provenance.source === LESSONS_SOURCE;
    const shed = u.item.part === "socia_guidance" ? SHED_ORDER.socia_guidance : lessons ? SHED_ORDER.lessons : u.item.part === "footage_analysis" ? SHED_ORDER.footage_analysis : undefined;
    if (shed !== undefined) u.shed = shed;
  }
  const budgeted = unplanned.size ? order.filter((u) => !unplanned.has(u)) : order;

  // =====================================================================================
  // Stage 3: remove, only through removeFromBottom (count caps on supporting text, then the character budget).
  // =====================================================================================
  // A budget that is not a finite number of zero or more is not a budget: the default applies, and the package says so.
  const given = input.maxChars;
  const validMax = typeof given === "number" && Number.isFinite(given) && given >= 0;
  const invalidMaxChars = given === undefined || validMax ? null : String(given);
  const maxChars = validMax ? given : DEFAULT_MAX_CHARS;
  if (invalidMaxChars !== null) missing(`The context budget given (${invalidMaxChars}) is not a finite number of zero or more, so the default of ${DEFAULT_MAX_CHARS} characters was used.`, "maxChars");
  const { kept, removed, mandatoryChars, protectedChars, overBudget } = removeFromBottom(budgeted, { caps: { techniques: RETRIEVAL_CAPS.techniques, references: RETRIEVAL_CAPS.references, patterns: RETRIEVAL_CAPS.patterns }, maxChars }, winners);

  const roleOf = (u: Unit): BudgetOmission["role"] => wins.has(u) ? "winning_value" : u.candidate ? "losing_value" : u.rank ? "ranked_note" : "supporting";
  const CAP_WHAT: Record<string, string> = { techniques: "techniques listed for reference only", references: "references listed as data only", patterns: "patterns" };
  const omitted: BudgetOmission[] = removed.flatMap(({ unit: u, stage }) => {
    const reason = stage === "cap"
      ? `count cap: at most ${RETRIEVAL_CAPS[u.capKey as keyof typeof RETRIEVAL_CAPS]} ${CAP_WHAT[u.capKey!]}; it came lowest in the order`
      : `character budget of ${maxChars}: removed from the bottom of the order until the rest fit`;
    const rec = (i: PackageItem, role: BudgetOmission["role"], w: string[]): BudgetOmission => ({
      part: i.part, kind: i.kind, ...(i.provenance.entryId ? { entryId: i.provenance.entryId } : {}), source: i.provenance.source,
      rank: u.rank, role, wins: w, chars: i.text.length, stage, reason,
    });
    return [rec(u.item, roleOf(u), wins.get(u) ?? []), ...u.attached.map((a) => rec(a, "attached", []))];
  });
  // Counted as records (an item's notes and explanation are records of their own), so the numbers match budget.omitted.
  const capped = omitted.filter((o) => o.stage === "cap").length;
  const cut = omitted.length - capped;
  if (overBudget) missing(deps.protectSupport
    ? `The person's words, the request's requirements, the brand's requirements and confirmed preferences and the industry line alone are ${mandatoryChars + protectedChars} characters, over the context budget of ${maxChars}. They were kept; nothing else was added.`
    : `The person's words and the request's requirements alone are ${mandatoryChars} characters, over the context budget of ${maxChars}. They were kept whole; nothing else was added.`, "budget");
  if (capped) missing(`${capped} supporting item${capped === 1 ? " was" : "s were"} left out by the count caps (listed in budget.omitted). Nothing with a rank is capped.`, "caps");
  if (cut) missing(`${cut} item${cut === 1 ? " was" : "s were"} left out to fit the context budget (listed in budget.omitted), lowest in the order first. Every style decision was made before anything was left out.`, "budget");
  // A ranked unit's constraints stand whether or not its text fit (a selected technique the editor cannot carry out,
  // R17; a chosen or lending reference SOCIA could not see). A supporting unit's, only when it is in the package.
  const keptSet = new Set(kept);
  for (const u of order) if (u.constraints && ((u.rank && !unplanned.has(u)) || keptSet.has(u))) constraints.push(...u.constraints);
  // Constraints are never cut by the budget. The one exception is not the budget's: a technique the plan does not send
  // (D70, a filled request only) is set aside with its capability lines and its own constraints.
  const allConstraints = [...resolution.constraints, ...constraints];

  // ---- The package --------------------------------------------------------------
  // Items in the order they were built (by library), each with what travels with it.
  const final = units.filter((u) => keptSet.has(u));
  const parts = Object.fromEntries(PACKAGE_PARTS.map((p) => [p, [] as PackageItem[]])) as Record<PackagePart, PackageItem[]>;
  for (const u of final) {
    parts[u.item.part].push(u.item);
    for (const a of u.attached) parts[a.part].push(a);
  }

  const evidence: Evidence[] = [];
  const seen = new Set<string>();
  // The evidence list is capped (sources, not items): the first RETRIEVAL_CAPS.evidence distinct sources of kept items,
  // taken in the one total order (the order removal uses), so a higher-ranked item's sources are never capped while a
  // lower-ranked item's are listed.
  const addEvidence = (e: Evidence) => {
    const k = `${e.kind}|${e.source}|${e.ref ?? ""}|${e.note}`;
    if (seen.has(k) || evidence.length >= RETRIEVAL_CAPS.evidence) return;
    seen.add(k); evidence.push(e);
  };
  for (const u of order) if (keptSet.has(u) && (u.item.part === "personal_dna" || u.item.part === "professional")) u.evidence?.forEach(addEvidence);

  const creative = [...parts.personal_dna, ...parts.professional, ...parts.competitive];
  const sections: DecisionSections = {
    footageUnderstanding: input.footageCounts
      ? parts.footage_analysis.length ? { status: "filled", items: parts.footage_analysis } : { status: "empty", items: [], emptyReason: input.footageCounts.clips ? "The cut's footage summary was left out to fit the context budget (budget.omitted)." : "The cut was offered no understood clip." }
      : { status: "empty", items: [], emptyReason: "Phase 2 does not read footage. A footage description given in the request is carried as data in footage_analysis, not decided here." },
    contentClassification: input.footageCounts
      ? { status: "empty", items: [], emptyReason: `Retrieval does not classify. The cut's one classification is made by the decision step from the person's words, the footage and the editing model's answer, after retrieval, and kept on the cut's decision record.${kindAsked ? " The kind of video the person chose scoped the preferences read here." : ""}${format ? ` The request named the format "${format}".` : ""}` }
      : { status: "empty", items: [], emptyReason: format ? `No classifier in Phase 2: the format "${format}" is the one the request named.` : "No classifier in Phase 2 and the request named no format, so none is assumed (the brand's industry does not set it)." },
    creativeDirection: creative.length ? { status: "filled", items: creative } : { status: "empty", items: [], emptyReason: "Nothing in the three libraries applies to this request." },
    businessObjective: parts.business_objectives.length ? { status: "filled", items: parts.business_objectives } : { status: "empty", items: [], emptyReason: "The request gave no business objective." },
    editingExecution: { status: "empty", items: [], emptyReason: input.footageCounts ? "Retrieval chooses no editing operations. What the editor did with each decision is kept on the cut's decision record (properties[].execution), after the cut." : "Phase 2 chooses no editing operations. The decisions say which value wins for each style path; applying them is the editor's step (PR 4)." },
  };

  // The records are made in the order the loaders returned rows; sorted, so any loader order gives the same package.
  const invKey = (id: string) => `${id[0]}${id.slice(1).padStart(3, "0")}`;
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  filtered.items.sort((a, b) => cmp(invKey(a.inventory), invKey(b.inventory)) || cmp(a.library, b.library) || cmp(a.entryId ?? "", b.entryId ?? "") || cmp(a.name, b.name) || cmp(a.reason, b.reason));
  filtered.counts.sort((a, b) => cmp(invKey(a.inventory), invKey(b.inventory)) || cmp(a.library, b.library) || cmp(a.stage, b.stage) || cmp(a.what, b.what) || cmp(a.reason, b.reason));

  const returned = final.reduce((n, u) => n + 1 + u.attached.length, 0);
  const chars = final.reduce((n, u) => n + u.chars, 0);
  return {
    brandId,
    parts,
    sections,
    evidence,
    constraints: allConstraints,
    decisions: resolution.decisions,
    assets: (input.assets ?? []).map((a) => ({ id: a.id, role: a.role })),
    stats: { latencyMs: Math.round((clock() - t0) * 100) / 100, considered, returned, chars },
    budget: { maxChars, invalidMaxChars, chars, mandatoryChars, ...(deps.protectSupport ? { protectedChars } : {}), overBudget, omitted },
    filtered,
    ...(editorRules.length ? { editorRules } : {}),
    ...(combinations.length ? { combinations } : {}),
    ...(staged.length ? { staged } : {}),
    ...(planning ? { planning } : {}),
  };
}
