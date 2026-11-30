// The retrieval engine (brief section 14): one call that gathers what the three
// libraries know for one edit, for one brand, and hands back a compact,
// labelled package. Deterministic, no AI call, no vector store: the libraries
// are small, so structured filters in TypeScript are enough.
//
// How an entry gets in:
//   1. Structured filters decide what CAN apply: the brand (workspace id) on
//      every per-brand row, status, the content format, the platform, the
//      categories asked for, for temporary preferences the project, and for
//      patterns (which carry no style value) the industry.
//   2. What is left is ordered and cut at hard caps (RETRIEVAL_CAPS). Values
//      come from the entries themselves, and conflicts between them are
//      resolved by conflicts.ts over everything the caps kept.
//   3. Only then is the character budget applied, lowest priority first:
//      supporting text, then values that lost, then values that won and
//      preferences the person stated with no value, lower ranks before higher.
//      This project's instruction and temporary preferences are never cut.
//      It never changes a decision. What it leaves out is
//      listed in package.budget.omitted with its rank and the reason.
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
//     is unknown. The same holds for platforms.
//   - The brand's industry, the objective (free text, not the person's words)
//     and the words a technique shares with the person's words only ORDER
//     what is listed for reference, after the selected ones. A technique
//     listed for those reasons alone is shown for reference, without its
//     style values, and never reaches the decisions. They never order the
//     selected techniques or preferences among themselves either, because
//     that order breaks ties between values of the same rank (conflicts.ts).
//   - A reference lends its characteristics only when the person chose it for
//     this project (referenceIds), or when its format is known and is the
//     request's known format. Any other reference, including every unchosen
//     one when the format is unknown, is listed as data without values.
//     Industry orders the data list only; the references that lend values
//     are ordered without it.
//   - The footage description, the audience, SOCIA's guidance and fuller
//     version, transcripts and reference text order nothing and select
//     nothing.
//
// What the request is made of (docs/editor/CREATIVE_DECISIONS.md, R1 to R4,
// R6, R7, R9 to R14):
//   - The brief arrives as four parts kept apart (BriefParts, structurally the
//     same as lib/studioClips/briefParts.ts on PR #441): `prompt` and `chosen`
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

import { listPreferences, listReferences, listTechniques, type BrandCtx } from "./store";
import { loadBrandPatterns, type BrandPattern } from "./patternStore";
import { canExecute, type Executability } from "./capabilities";
import { rankIndex, resolveConflicts, type Candidate, type Rejection } from "./conflicts";
import type { Confidence, Evidence } from "./evidence";
import { existingStylePreferences, patternForLibrary3, type ExistingPreference, type Library3Pattern } from "./existingStyle";
import { performanceLine, readPerformance } from "./performance";
import { styleSpec, VISUAL_SECTIONS, type StyleCategory, type StyleSpec } from "./style";
import {
  AUDIO_OBSERVATION_KINDS, CONFLICT_PRIORITY, PACKAGE_PARTS, VISUAL_OBSERVATION_KINDS, allowedIn,
  type BudgetOmission, type ConflictRank, type Constraint, type DecisionSections, type EditingContextPackage, type EditingContextRequest, type ItemKind,
  type PackageItem, type PackagePart, type Preference, type Provenance, type ReferenceVideo, type Technique,
  type TechniqueCategory,
} from "./types";

/**
 * The brief's four parts, kept apart by who said them. Structurally identical to
 * BriefParts in lib/studioClips/briefParts.ts (PR #441, not merged); defined
 * here so this package does not depend on an unmerged branch.
 */
export type BriefParts = { prompt: string | null; expanded?: string | null; chosen?: string | null; guide?: string | null };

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
};

/** Hard caps on what one package holds (plan, "Retrieval and conflicts"). */
// Constraints are not capped: a mandatory constraint (a capability limit, a rejection, missing data) is never cut.
export const RETRIEVAL_CAPS = { preferences: 8, techniques: 5, references: 5, patterns: 3, evidence: 20 } as const;
/** Default character budget for all item texts together. */
export const DEFAULT_MAX_CHARS = 4000;
const TRANSCRIPT_MAX = 600;
const QUOTE_MAX = 300;
const OBSERVATIONS_PER_REFERENCE = 4;
/**
 * Supporting text (no value in the decisions), kept first to last when there is room after every value: what the
 * footage shows and says, the brand's fields, preferences and techniques shown for reference, references and
 * patterns listed as data, then SOCIA's own guidance, which gives way first.
 */
const SUPPORT_ORDER: readonly PackagePart[] = ["footage_analysis", "dialogue", "brand", "personal_dna", "professional", "competitive", "socia_guidance"];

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
  /** Run the loaders one after another instead of together (a client that runs one statement at a time, like the PGlite test client). Default false. */
  sequential?: boolean;
  /** Milliseconds, for latency. Defaults to performance.now. */
  clock?: () => number;
  /** For the age of reference numbers. */
  today?: () => Date;
};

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
  return {
    loadPreferences: () => unwrap(listPreferences(ctx)),
    loadTechniques: () => unwrap(listTechniques(svc)),
    loadReferences: () => unwrap(listReferences(ctx)),
    loadPatterns: () => loadBrandPatterns(svc, opts.patternScope, ctx.workspace?.id ?? null),
    loadBrandDetail: async () => {
      const ws = ctx.workspace?.id;
      if (!ws || !ctx.ownerId) return null;
      const { data, error } = await ctx.client.from("workspaces").select("id, is_default, brand_detail").eq("id", ws).eq("owner_id", ctx.ownerId).maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as { id: string; is_default?: boolean | null; brand_detail?: unknown } | null;
      if (!row) return null;
      if (!row.is_default) return { workspaceId: row.id, detail: row.brand_detail ?? null };
      // The default brand: its brand fields are the owner's profile's, whatever the workspace row holds.
      const prof = await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
      if (prof.error) throw new Error(prof.error.message);
      return { workspaceId: row.id, detail: (prof.data as { brand_detail?: unknown } | null)?.brand_detail ?? null };
    },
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
const short = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : s);
const pathsText = (style: StyleSpec): string =>
  Object.entries(style).flatMap(([sec, v]) => Object.entries(v ?? {}).map(([leaf, x]) => `${sec}.${leaf} ${JSON.stringify(x)}`)).join("; ");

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
 * An item before the budget. `of` ties a capability note or a constraint to the technique it belongs to. `note`
 * places an item that carries no style value but stands on the ladder (a confirmed or explicit preference with
 * text only) at its own rank, so the budget keeps it ahead of everything ranked below it.
 */
type Draft = {
  item: PackageItem; mandatory?: boolean; style?: { rank: ConflictRank; label: string; order: number }; note?: { rank: ConflictRank; order: number };
  of?: string; constraint?: Constraint;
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
function reachable(r: ReferenceVideo): { characteristics: StyleSpec; observations: ReferenceVideo["observations"]; struck: string[] } {
  const heard = r.availability.audio || r.availability.transcript;
  const struck: string[] = [];
  const characteristics: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r.characteristics ?? {})) {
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
  return { characteristics: characteristics as StyleSpec, observations, struck };
}

/** Builds the editing context package for one request. Never throws for a library that cannot be read; the package says so instead. */
export async function retrieveEditingContext(input: RetrieveInput, deps: RetrievalDeps): Promise<EditingContextPackage> {
  const clock = deps.clock ?? (() => performance.now());
  const t0 = clock();
  const brandId = input.brandId;
  const format = input.format ?? null;
  const platform = input.platform ?? null;
  const industry = clean(input.industry);
  const projectId = input.projectId ?? null;
  const constraints: Constraint[] = [];
  const missing = (text: string, source: string) => constraints.push({ kind: "missing_data", text, provenance: { library: "request", source, evidence: "missing", confidence: "unknown" } });

  // The person's words and what SOCIA wrote, apart.
  // Only brief.prompt is the person's words. A bare instruction has no author, so it is left out and said (N4).
  const prompt = clean(input.brief?.prompt);
  const chosen = clean(input.brief?.chosen);
  const expanded = clean(input.brief?.expanded);
  const guide = clean(input.brief?.guide);
  if (!input.brief && clean(input.instruction)) {
    missing("An instruction came without the brief's parts, so who wrote it is unknown. It was not used as the person's words or for anything else; pass the person's words as brief.prompt.", "instruction");
  }

  // Words that may ORDER what is listed: the person's, the settings they chose, and the request's objective, industry and format.
  // Never SOCIA's guidance, the footage description, the audience, transcripts or reference text. Words select nothing.
  const reqWords = contentWords(prompt, chosen, input.objective, industry, format?.replace(/_/g, " "));
  // The person's own text, for recognising a technique they name (R7).
  // Each text apart (" | " never appears in a phrase), so a name cannot run from one into the other.
  const personText = [prompt, chosen].filter((x): x is string => !!x).map(phraseText).join(" | ");

  const load = async <T>(what: string, f: () => Promise<T[]>): Promise<T[]> => {
    try { return await f(); } catch (e) {
      missing(`${what} could not be read (${(e as Error)?.message ?? "unknown error"}); nothing from it is in this package.`, what);
      return [];
    }
  };
  const loaders = [
    () => load("Personal Editing DNA (editing_preferences)", deps.loadPreferences),
    () => load("Professional Editing Mastery (editing_techniques)", deps.loadTechniques),
    () => load("Competitive references (reference_videos)", deps.loadReferences),
    () => load("Competitive patterns (edit_patterns)", deps.loadPatterns),
    () => load("The brand's existing style (brand_detail)", async () => { const d = await deps.loadBrandDetail(); return d ? [d] : []; }),
  ] as const;
  const loaded: unknown[][] = [];
  if (deps.sequential) for (const f of loaders) loaded.push(await f());
  else loaded.push(...(await Promise.all(loaders.map((f) => f()))));
  const [libPrefs, techniques, references, rawPatterns, detail] = loaded as [Preference[], Technique[], ReferenceVideo[], Awaited<ReturnType<RetrievalDeps["loadPatterns"]>>, { workspaceId: string; detail: unknown }[]];
  // Each existing-style preference carries the workspace it was read from; one of another brand is dropped below like any other row.
  const existing: ExistingPreference[] = detail[0] ? existingStylePreferences(detail[0].detail, detail[0].workspaceId) : [];
  const considered = libPrefs.length + existing.length + techniques.length + references.length + rawPatterns.length;

  // ---- Library 1: preferences --------------------------------------------
  const prefs: Pref[] = [
    // Rows of another brand are never used, whatever a loader returned.
    ...libPrefs.filter((p) => p.workspaceId === brandId && p.status === "active").map((p): Pref => ({
      id: p.id, origin: "library", name: p.name, category: p.category, value: p.value, text: null, formats: p.formats, platforms: p.platforms, kind: p.kind,
      confidence: p.confidence, source: p.source, evidence: p.evidence, projectId: p.projectId, updatedAt: p.updatedAt, version: p.version,
    })),
    ...existing.filter((p) => p.workspaceId === brandId).map((p): Pref => ({
      id: p.id, origin: "existing", name: p.name, category: p.category, value: p.value, text: p.text, formats: p.formats, platforms: p.platforms, kind: p.kind,
      confidence: p.confidence, source: p.source, evidence: p.evidence, projectId: null, updatedAt: p.confirmedAt ?? "", version: undefined,
    })),
  ];
  const prefApplies = (p: Pref): boolean => {
    if (p.kind === "temporary" && (!projectId || p.projectId !== projectId)) return false;
    // A preference scoped to formats or platforms applies only when the request names one of them (R10).
    if (p.formats.length && (!format || !p.formats.includes(format))) return false;
    if (p.platforms.length && (!platform || !p.platforms.includes(platform))) return false;
    if (input.styleCategories?.length && p.category && !input.styleCategories.includes(p.category)) return false;
    return true;
  };
  const applying = prefs.filter(prefApplies);
  const rejected = applying.filter((p) => p.kind === "rejected").sort((a, b) => a.id.localeCompare(b.id));
  // No words in this order: it breaks ties between values of the same rank, and words (the industry's among them) decide no style.
  const keptPrefs = applying.filter((p) => p.kind !== "rejected").sort((a, b) =>
    rankIndex(prefRank(a, projectId)) - rankIndex(prefRank(b, projectId))
    || (b.formats.length ? 1 : 0) - (a.formats.length ? 1 : 0)
    || (b.updatedAt > a.updatedAt ? 1 : b.updatedAt < a.updatedAt ? -1 : 0)
    || a.id.localeCompare(b.id),
  ).slice(0, RETRIEVAL_CAPS.preferences);

  // ---- Library 2: techniques ---------------------------------------------
  // `fit` is structured fit or the person naming it: only then are its style values decision candidates.
  // `industry` and `words` (which hold the objective's words) order the reference-only list and nothing else.
  type Scored = { t: Technique; fit: number; industry: boolean; words: string[]; why: string[]; exec: Executability };
  const scored: Scored[] = [];
  let leftOutForFormat = 0;
  for (const t of techniques) {
    if (t.status !== "active") continue;
    if (input.techniqueCategories?.length && !input.techniqueCategories.includes(t.category)) continue;
    const named = namedBy(personText, t);
    if (!named) {
      // Scoped to formats or platforms: applies only when the request names one of them, as for preferences (R10).
      if (t.formats.length && (!format || !t.formats.includes(format))) { if (!format) leftOutForFormat++; continue; }
      if (t.platforms.length && (!platform || !t.platforms.includes(platform))) continue;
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
    // Neither selected nor related by industry or words: not relevant to this request.
    if (!fit && !ind && !words.length) continue;
    if (!fit) why.push("listed for reference only: not selected by format, platform, a category asked for, or the person's words, so its values are not applied");
    scored.push({ t, fit, industry: ind, words, why, exec: canExecute(t) });
  }
  // Selected first. Among the selected, industry and words play no part: their order breaks ties between values of one rank.
  // They order only the reference-only rest.
  scored.sort((a, b) => b.fit - a.fit
    || (a.fit ? 0 : Number(b.industry) - Number(a.industry) || b.words.length - a.words.length)
    || CONFIDENCE_ORDER[a.t.confidence] - CONFIDENCE_ORDER[b.t.confidence] || a.t.id.localeCompare(b.t.id));
  const keptTechniques = scored.slice(0, RETRIEVAL_CAPS.techniques);
  if (!format && leftOutForFormat) {
    missing(`The content format is unknown: the request named none and none is assumed (the brand's industry does not set it). ${leftOutForFormat} technique${leftOutForFormat === 1 ? "" : "s"} made for particular formats ${leftOutForFormat === 1 ? "was" : "were"} left out.`, "format");
  }

  // ---- Library 3: references ---------------------------------------------
  const selected = new Set(input.referenceIds ?? []);
  const PERF_ORDER: Record<string, number> = { outperformer: 0, typical: 1, unknown: 2, underperformer: 3 };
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
      || PERF_ORDER[a.r.performance] - PERF_ORDER[b.r.performance] || a.r.contentUrl.localeCompare(b.r.contentUrl) || a.r.id.localeCompare(b.r.id))
    .slice(0, RETRIEVAL_CAPS.references);

  // ---- Library 3: patterns -------------------------------------------------
  const patterns: Library3Pattern[] = rawPatterns.map(patternForLibrary3)
    .filter((p) => !p.workspaceId || p.workspaceId === brandId)
    .filter((p) => !platform || p.platform === "any" || p.platform === platform)
    .filter((p) => !industry || p.appliesTo.includes("any") || industryMatches([...p.appliesTo, ...(p.niche ? [p.niche] : [])], industry));
  const patWords = new Map(patterns.map((p) => [p.id, overlap(reqWords, contentWords(p.facts, p.appliesTo, p.category.replace(/_/g, " ")))]));
  const keptPatterns = patterns.sort((a, b) =>
    (a.source === "study" ? 1 : 0) - (b.source === "study" ? 1 : 0)
    || patWords.get(b.id)!.length - patWords.get(a.id)!.length
    || CONFIDENCE_ORDER[a.confidence] - CONFIDENCE_ORDER[b.confidence]
    || a.id.localeCompare(b.id),
  ).slice(0, RETRIEVAL_CAPS.patterns);

  // ---- Items, in the order they are kept within the budget ----------------
  const drafts: Draft[] = [];
  const requestProv = (source: string, evidence: Provenance["evidence"], confidence: Confidence): Provenance => ({ library: "request", source, evidence, confidence });

  // The person's words and choices are never shortened. They are mandatory, so when they are long the budget drops other parts first.
  if (prompt) drafts.push({ mandatory: true, item: item("customer_instructions", "customer_instruction", requestProv("the person's own words for this video", "confirmed_preference", "confirmed"), `The person's own words: ${quote(prompt, Infinity)}`) });
  if (chosen) drafts.push({ mandatory: true, item: item("customer_instructions", "customer_instruction", requestProv("settings the person chose for this video", "confirmed_preference", "confirmed"), `Settings the person chose for this video: ${quote(chosen, Infinity)}`) });
  let overrides: StyleSpec | null = null;
  if (input.projectOverrides && Object.keys(input.projectOverrides).length) {
    const parsed = styleSpec.safeParse(input.projectOverrides);
    if (parsed.success) {
      overrides = parsed.data;
      drafts.push({
        mandatory: true, style: { rank: "project_instruction", label: "This project's instruction", order: 0 },
        item: item("customer_instructions", "customer_instruction", requestProv("explicit instruction for this project, structured by the caller", "confirmed_preference", "confirmed"), `For this project only: ${pathsText(overrides)}`, { style: overrides, why: "explicit instruction for this project" }),
      });
    } else missing(`This project's settings were not in the shared style schema and were not used: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}.`, "projectOverrides");
  }
  if (input.objective?.trim()) {
    drafts.push({ mandatory: true, item: item("business_objectives", "requirement", requestProv("business objective as given in the request", "inferred", "unknown"), `Objective: ${short(input.objective.trim(), 300)}`) });
  }
  if (platform) {
    drafts.push({ mandatory: true, item: item("platform_requirements", "requirement", { library: "platform", source: "the platform this edit is for, as given in the request", evidence: "technical_fact", confidence: "high" }, `Made for ${PLATFORM_NAME[platform]}.`) });
  }
  if (industry || input.audience?.trim()) {
    const bits = [industry ? `Industry: ${industry}. It informs which knowledge is relevant; it does not set the content format.` : null, input.audience?.trim() ? `Audience: ${quote(input.audience.trim(), 200)}` : null].filter(Boolean);
    drafts.push({ item: item("brand", "data", { library: "brand", source: "the request's brand fields", evidence: "inferred", confidence: "unknown" }, bits.join(" ")) });
  }

  keptPrefs.forEach((p, i) => {
    const rank = prefRank(p, projectId);
    const prov: Provenance = { library: p.origin === "library" ? "preferences" : "brand", entryId: p.id, ...(p.version ? { version: p.version } : {}), source: p.source, evidence: p.confidence === "confirmed" ? "confirmed_preference" : p.evidence[0]?.kind ?? (p.kind === "inferred" ? "inferred" : "measured"), confidence: p.confidence };
    const scope = p.formats.length ? ` (for ${p.formats.join(", ")})` : "";
    const label = `${p.kind === "temporary" ? "This project's preference" : "Preference"} "${p.name}"`;
    const text = `${p.kind === "temporary" ? "For this project only: " : ""}${p.name}${scope}, ${p.kind}, ${p.confidence}${p.value ? `: ${pathsText(p.value)}` : ""}${p.text ? `. ${short(p.text, 300)}` : ""}`;
    // This project's temporary preferences are kept whole and always, like projectOverrides (rank project_instruction).
    // A preference the person stated or confirmed that carries no style value still stands at its own rank: it is
    // ranked text, not supporting text, decided by what it is (kind, confidence, project), never by its name or words.
    const ranked = !p.value && (p.kind === "explicit" || p.kind === "temporary" || p.confidence === "confirmed");
    drafts.push({
      ...(rank === "project_instruction" ? { mandatory: true } : {}),
      ...(p.value ? { style: { rank, label, order: i } } : ranked ? { note: { rank, order: i } } : {}),
      item: item("personal_dna", "preference", prov, text, { ...(p.value ? { style: p.value } : {}), why: p.formats.length ? `scoped to the ${format} format` : rank === "project_instruction" ? "temporary for this project" : "applies to every format" }),
    });
  });

  const capabilityDrafts: Draft[] = [];
  keptTechniques.forEach((s, i) => {
    const t = s.t;
    const gaps = [...s.exec.missing, ...s.exec.partial, ...s.exec.verify];
    const note = !s.exec.executable
      ? ` Not executable in SOCIA's editor: needs ${s.exec.missing.map((g) => g.id).join(", ")}.`
      : s.exec.fully ? "" : ` Executable with limits: ${[...s.exec.partial, ...s.exec.verify].map((g) => g.id).join(", ")}.`;
    const selected = s.fit > 0;
    const text = `${t.name}: ${short(t.description, 180)}${t.avoidCases[0] ? ` Avoid when: ${short(t.avoidCases[0], 100)}.` : ""}${note}${selected ? "" : " Reference only."}`;
    const prov: Provenance = { library: "techniques", entryId: t.id, version: t.version, source: t.evidence[0]?.source ?? "SOCIA editing knowledge", evidence: t.evidenceClass, confidence: t.confidence };
    // Only a selected technique carries its values (see the header); one listed for reference carries none.
    const hasStyle = selected && Object.keys(t.style ?? {}).length > 0;
    drafts.push({
      // A technique the editor cannot carry out lends no style value: it is shown, marked, and never promised.
      ...(hasStyle && s.exec.executable ? { style: { rank: techniqueRank(t), label: `Technique "${t.id}"`, order: i } } : {}),
      item: item("professional", "technique", prov, text, { ...(hasStyle ? { style: t.style } : {}), why: s.why.join("; ") }),
    });
    for (const g of gaps) {
      const capProv: Provenance = { library: "editor", entryId: g.id, source: `capability map: ${g.id}${g.ref ? ` (${g.ref})` : ""}`, evidence: "technical_fact", confidence: "high" };
      capabilityDrafts.push({
        of: t.id,
        item: item("capabilities", "capability", capProv, `${t.id} needs ${g.id}: ${short(g.reason, 220)}`, { why: `needed by ${g.neededBy.join(", ")}` }),
        ...(g.status === "none" || g.status === "unknown" ? { constraint: { kind: "unsupported_capability" as const, text: `Technique "${t.id}" is not executable: ${short(g.reason, 200)}`, provenance: capProv } } : {}),
      });
    }
  });
  drafts.push(...capabilityDrafts);

  refs.forEach((x, i) => {
    const r = x.r;
    const { characteristics, observations, struck } = reachable(r);
    const perf = performanceLine(readPerformance(r, deps.today?.() ?? new Date()));
    const who = [r.accountHandle ? `@${r.accountHandle.replace(/^@/, "")}` : r.accountName ?? "an account", PLATFORM_NAME[r.platform], r.industry, r.format?.replace(/_/g, " ")].filter(Boolean).join(", ");
    const obs = observations.slice(0, OBSERVATIONS_PER_REFERENCE).map((o) => `${o.fromSec}-${o.toSec}s ${o.kind} (${o.basis}): ${quote(o.text, 160)}`);
    const limits = [...r.limitations];
    if (!r.availability.footage) limits.push("SOCIA could not reach the footage: no shots, captions or other visual observations are known for it.");
    if (!r.availability.audio && !r.availability.transcript) limits.push("No audio or transcript: nothing heard is known for it.");
    const text = [`Reference video (${who})${selected.has(r.id) ? ", chosen for this edit" : ""}.`, `Performance: ${perf}`, obs.length ? `Observed: ${obs.join("; ")}.` : null, limits.length ? `Limitations: ${limits.map((l) => short(l, 160)).join(" ")}` : null].filter(Boolean).join(" ");
    const prov: Provenance = { library: "references", entryId: r.id, version: r.version, source: `${r.source} reference${r.isSynthetic ? " (synthetic test record)" : ""}`, evidence: observations.some((o) => o.basis === "measured") ? "measured" : r.availability.footage ? "inferred" : "missing", confidence: r.analysisStatus === "completed" ? "medium" : r.analysisStatus === "partial" ? "low" : "unknown" };
    const hasChars = x.lends === 1 && Object.keys(characteristics).length > 0;
    const dataOnly = !x.lends && Object.keys(characteristics).length > 0
      ? (format ? "listed as data only: not chosen for this edit and not known to be in this format, so its values are not applied" : "listed as data only: not chosen for this edit and the content format is unknown, so its values are not applied")
      : null;
    drafts.push({
      ...(hasChars ? { style: { rank: "competitive_pattern" as const, label: `Reference ${r.accountHandle ? `@${r.accountHandle.replace(/^@/, "")}` : r.id}`, order: i } } : {}),
      item: item("competitive", "data", prov, text, { ...(hasChars ? { style: characteristics } : {}), why: [x.sel ? "chosen for this edit" : null, x.niche ? `same industry (${r.industry})` : null, x.fmt ? "same format" : null, x.plat ? "same platform" : null, dataOnly].filter(Boolean).join("; ") || "most relevant of the brand's other references" }),
    });
    if (!r.availability.footage) constraints.push({ kind: "missing_data", text: `Reference ${r.accountHandle ?? r.id}: metadata only. No shot sequence, caption style or visual observation is known.`, provenance: prov });
    if (struck.length) constraints.push({ kind: "missing_data", text: `Reference ${r.accountHandle ?? r.id} claimed what SOCIA could not see or hear (${struck.join(", ")}); those claims were left out.`, provenance: prov });
  });

  for (const p of keptPatterns) {
    drafts.push({ item: item("competitive", "data", { library: "patterns", entryId: p.id, source: `${p.source} pattern ${p.key}`, evidence: p.evidenceKind, confidence: p.confidence }, `Pattern (observed): ${short(p.facts, 360)}${p.contradictions ? ` ${p.contradictions} videos went against it.` : ""}${p.limitations[0] ? ` Limitation: ${short(p.limitations[0], 160)}` : ""}`, { why: [p.source !== "study" ? "from this brand's niche" : "SOCIA's study", patWords.get(p.id)!.length ? `shares ${patWords.get(p.id)!.join(", ")}` : null].filter(Boolean).join("; ") }) });
    if (p.explanation) {
      drafts.push({ item: item("competitive", "data", { library: "patterns", entryId: p.id, source: `${p.source} pattern ${p.key}, explanation`, evidence: p.explanationBasis, confidence: "unknown" }, `Possible reason for ${p.key} (${p.explanationBasis}, not measured; it does not show cause): ${quote(p.explanation, 240)}`) });
    }
  }

  if (clean(input.footageSummary)) drafts.push({ item: item("footage_analysis", "data", requestProv("footage understanding as given in the request", "inferred", "unknown"), `Footage, as described: ${quote(input.footageSummary!, 500)}`) });
  if (clean(input.transcript)) drafts.push({ item: item("dialogue", "data", requestProv("transcript of the footage", "measured", "medium"), `Spoken in the footage (transcript, data): ${quote(input.transcript!, TRANSCRIPT_MAX)}`) });
  if (expanded) drafts.push({ item: item("socia_guidance", "internal_guidance", { library: "editor", source: prompt ? "SOCIA's fuller version of the person's words" : "a brief SOCIA wrote (the person typed nothing)", evidence: "inferred", confidence: "unknown" }, `${prompt ? "SOCIA's fuller version of the person's words (written by SOCIA; the person's own words win)" : "A brief SOCIA wrote for this video (the person typed nothing)"}: ${quote(expanded, 600)}`) });
  if (guide) drafts.push({ item: item("socia_guidance", "internal_guidance", { library: "editor", source: "SOCIA's own guidance", evidence: "professional_principle", confidence: "medium" }, `SOCIA's own guidance (not a request from the person; their words and choices win): ${quote(guide, 600)}`) });

  // ---- Values first: conflicts are resolved over everything retrieved, before anything is cut for size. ----
  // The caps above order by structured fields and rank only, so which value wins never depends on free-text words,
  // and the winner of each path is fixed here: the budget below removes text, it never changes a decision.
  const valued = drafts.filter((d) => d.style && d.item.style);
  const candidates: Candidate[] = valued.map((d) => ({ rank: d.style!.rank, provenance: d.item.provenance, style: d.item.style!, label: d.style!.label, order: d.style!.order }));
  const rejections: Rejection[] = rejected.filter((p) => p.value).map((p) => ({
    rank: "confirmed_preference", label: p.name, style: p.value!,
    provenance: { library: "preferences", entryId: p.id, source: p.source, evidence: "confirmed_preference", confidence: p.confidence },
  }));
  const resolution = resolveConflicts(candidates, rejections);
  // The paths each item's value won (a decision's winner carries the item's own provenance object).
  const wins = new Map<Draft, string[]>();
  for (const dec of resolution.decisions) {
    const d = valued.find((x) => x.item.provenance === dec.winner.provenance);
    if (d) wins.set(d, [...(wins.get(d) ?? []), dec.path]);
  }

  // ---- The budget, lowest priority out first --------------------------------------
  // Always kept, whole: the person's words and settings, this project's instruction and temporary preferences, the
  // objective and the platform (if they alone are over the budget they stay whole and the package says so). Then,
  // each whole or not at all:
  //   1. items whose value won a path, and ranked notes (a stated or confirmed preference with no value), higher rank first;
  //   2. items whose value lost (or only agreed), higher rank first;
  //   3. supporting text with no value in the decisions, in SUPPORT_ORDER.
  // Groups 1 and 2 are kept strictly in order: once one does not fit, nothing after it is kept, so a lower-ranked
  // item never stays while a higher-ranked one goes. Supporting text fills what room is left only when every ranked
  // item fits. Ties break as conflicts break them (below), and supporting text by part and entry id, never by words. A technique and its capability notes are kept or left out together.
  // A budget that is not a finite number of zero or more is not a budget: the default applies.
  const maxChars = typeof input.maxChars === "number" && Number.isFinite(input.maxChars) && input.maxChars >= 0 ? input.maxChars : DEFAULT_MAX_CHARS;
  const notesOf = (d: Draft): Draft[] => d.item.part === "professional" ? drafts.filter((x) => x.of === d.item.provenance.entryId) : [];
  const cost = (d: Draft): number => d.item.text.length + notesOf(d).reduce((n, x) => n + x.item.text.length, 0);
  const mandatory = drafts.filter((d) => d.mandatory);
  const mandatoryChars = mandatory.reduce((n, d) => n + d.item.text.length, 0);
  const overBudget = mandatoryChars > maxChars;
  const units = drafts.filter((d) => !d.mandatory && !d.of);
  const ladder = (d: Draft) => d.style ?? d.note;
  const rankOf = (d: Draft): number => { const l = ladder(d); return l ? rankIndex(l.rank) : CONFLICT_PRIORITY.length; };
  const byId = (a: Draft, b: Draft): number => (a.item.provenance.entryId ?? "").localeCompare(b.item.provenance.entryId ?? "") || a.item.text.localeCompare(b.item.text);
  // The same order conflicts.ts decides by (rank, then the caller's order, then the order the candidates were made),
  // so an item whose value beat another's on any path is never left out while the other stays.
  const byRank = (a: Draft, b: Draft): number => rankOf(a) - rankOf(b) || ladder(a)!.order - ladder(b)!.order || drafts.indexOf(a) - drafts.indexOf(b);
  // A ranked note decides nothing and nothing beat it, so it stands with the winners at its own rank.
  const winning = units.filter((d) => wins.has(d) || d.note).sort(byRank);
  const losing = units.filter((d) => d.style && !wins.has(d)).sort(byRank);
  const supporting = units.filter((d) => !d.style && !d.note).sort((a, b) => SUPPORT_ORDER.indexOf(a.item.part) - SUPPORT_ORDER.indexOf(b.item.part) || byId(a, b));
  const take = new Set<Draft>(mandatory);
  let used = mandatoryChars;
  let full = overBudget;
  const keep = (d: Draft) => { used += cost(d); take.add(d); for (const n of notesOf(d)) take.add(n); };
  for (const d of [...winning, ...losing]) {
    if (full || used + cost(d) > maxChars) { full = true; break; }
    keep(d);
  }
  if (!full) for (const d of supporting) if (used + cost(d) <= maxChars) keep(d);
  const final = drafts.filter((d) => take.has(d));
  const omitted: BudgetOmission[] = [...winning, ...losing, ...supporting].filter((d) => !take.has(d)).flatMap((d) => [d, ...notesOf(d)]).map((d) => ({
    part: d.item.part, kind: d.item.kind, ...(d.item.provenance.entryId ? { entryId: d.item.provenance.entryId } : {}), source: d.item.provenance.source,
    rank: ladder(d)?.rank ?? null, role: wins.has(d) ? "winning_value" : d.style ? "losing_value" : d.note ? "ranked_note" : "supporting", wins: wins.get(d) ?? [],
    chars: d.item.text.length, reason: "budget",
  }));
  if (overBudget) missing(`The person's words and the request's requirements alone are ${mandatoryChars} characters, over the context budget of ${maxChars}. They were kept whole; nothing else was added.`, "budget");
  if (omitted.length) missing(`${omitted.length} item${omitted.length === 1 ? " was" : "s were"} left out to fit the context budget (listed in budget.omitted). Every style decision was made before anything was left out.`, "budget");
  // A technique retrieved that the editor cannot carry out is a constraint (R17), whether or not its text fit.
  for (const d of drafts) if (d.constraint) constraints.push(d.constraint);
  // Constraints are mandatory: none is cut.
  const allConstraints = [...resolution.constraints, ...constraints];

  // ---- The package --------------------------------------------------------------
  const parts = Object.fromEntries(PACKAGE_PARTS.map((p) => [p, [] as PackageItem[]])) as Record<PackagePart, PackageItem[]>;
  for (const d of final) parts[d.item.part].push(d.item);

  const evidence: Evidence[] = [];
  const seen = new Set<string>();
  const addEvidence = (e: Evidence) => {
    const k = `${e.kind}|${e.source}|${e.ref ?? ""}|${e.note}`;
    if (seen.has(k) || evidence.length >= RETRIEVAL_CAPS.evidence) return;
    seen.add(k); evidence.push(e);
  };
  for (const p of keptPrefs) if (parts.personal_dna.some((i) => i.provenance.entryId === p.id)) p.evidence.forEach(addEvidence);
  for (const s of keptTechniques) if (parts.professional.some((i) => i.provenance.entryId === s.t.id)) s.t.evidence.forEach(addEvidence);

  const creative = [...parts.personal_dna, ...parts.professional, ...parts.competitive];
  const sections: DecisionSections = {
    footageUnderstanding: { status: "empty", items: [], emptyReason: "Phase 2 does not read footage. A footage description given in the request is carried as data in footage_analysis, not decided here." },
    contentClassification: { status: "empty", items: [], emptyReason: format ? `No classifier in Phase 2: the format "${format}" is the one the request named.` : "No classifier in Phase 2 and the request named no format, so none is assumed (the brand's industry does not set it)." },
    creativeDirection: creative.length ? { status: "filled", items: creative } : { status: "empty", items: [], emptyReason: "Nothing in the three libraries applies to this request." },
    businessObjective: parts.business_objectives.length ? { status: "filled", items: parts.business_objectives } : { status: "empty", items: [], emptyReason: "The request gave no business objective." },
    editingExecution: { status: "empty", items: [], emptyReason: "Phase 2 chooses no editing operations. The decisions say which value wins for each style path; applying them is the editor's step (PR 4)." },
  };

  const returned = final.length;
  const chars = final.reduce((n, d) => n + d.item.text.length, 0);
  return {
    brandId,
    parts,
    sections,
    evidence,
    constraints: allConstraints,
    decisions: resolution.decisions,
    assets: (input.assets ?? []).map((a) => ({ id: a.id, role: a.role })),
    stats: { latencyMs: Math.round((clock() - t0) * 100) / 100, considered, returned, chars },
    budget: { maxChars, chars, mandatoryChars, overBudget, omitted },
  };
}
