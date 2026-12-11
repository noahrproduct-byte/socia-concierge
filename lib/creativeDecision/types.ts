// The decision record: how one cut was decided (roadmap item 6a; docs/editor/CREATIVE_DECISIONS.md section 17, "The
// decision record", is the one description of it). Pure types and a zod schema, no server code: the learning work
// joins records to post results by `properties[].path`, and the evaluation work asserts on records in tests, so both
// import this file and nothing that reads server settings (./boundary.test.ts walks its imports).
//
// A record holds structure, never words: what was read is counted, never quoted; a style value that the schema lets
// hold free text is replaced by a marker with its length (./record.ts scrubValue); a source in words is kept only when
// it is one of SOCIA's own fixed sources. Bounded: every value, every list and the whole record have a size limit, and
// readDecision measures a stored record before it parses it.
//
// Versioned: `version` is 1. readDecision (./record.ts) reads a record of an unknown version as null, never a guess.
// Inside version 1 the lists of words (executions, readers, reasons, units, statuses) are open: a word this code does
// not know reads as "unknown", so a later writer adding one does not make every reader drop the record.

import { z } from "zod";
import { confidence, evidenceKind } from "@/lib/editingKnowledge/evidence";
import type { ConflictRank, Provenance } from "@/lib/editingKnowledge/types";

export const DECISION_VERSION = 1 as const;

// ---------------------------------------------------------------------------
// Size
// ---------------------------------------------------------------------------

/** The most one value (`value`, a loser's `value`, `applied.from`, `applied.to`) may take, in characters of JSON. */
export const VALUE_MAX_CHARS = 2_000;
/** The most a whole record may take, in characters of JSON. readDecision refuses a larger one before parsing it. */
export const RECORD_MAX_CHARS = 200_000;
export const LIMITS = { properties: 200, losers: 50, notes: 10, noteChars: 600, unsupported: 50, askers: 20, otherClassifications: 5, settings: 20, editorRules: 60, planItems: 10, planUnchosen: 60, planMembers: 10, planRules: 10 } as const;

/**
 * The size of a value as JSON, near enough (strings and keys by length, every other node a few characters), walked
 * without serialising and stopped as soon as it passes `limit`: a 10 MB value costs no more than `limit` characters of
 * walking. Infinity: over the limit. -1: not plain JSON (a function, undefined in a list, a number that is not finite,
 * an object that is not plain).
 */
export function jsonChars(v: unknown, limit: number): number {
  let n = 0;
  const stack: unknown[] = [v];
  while (stack.length) {
    const x = stack.pop();
    if (x === null || typeof x === "boolean") n += 5;
    else if (typeof x === "number") { if (!Number.isFinite(x)) return -1; n += 8; }
    else if (typeof x === "string") n += x.length + 2;
    else if (Array.isArray(x)) {
      n += 2 + x.length;
      if (n > limit) return Infinity;
      for (let i = 0; i < x.length; i++) { if (x[i] === undefined || typeof x[i] === "function") return -1; stack.push(x[i]); }
    } else if (typeof x === "object") {
      const proto = Object.getPrototypeOf(x);
      if (proto !== Object.prototype && proto !== null) return -1;
      const keys = Object.keys(x as object);
      n += 2 + keys.length * 3;
      if (n > limit) return Infinity;
      for (const k of keys) { const y = (x as Record<string, unknown>)[k]; if (typeof y === "function") return -1; n += k.length; if (y !== undefined) stack.push(y); }
    } else if (x === undefined && v === undefined) n += 0;
    else return -1;
    if (n > limit) return Infinity;
  }
  return n;
}

/** Plain JSON of at most `max` characters. */
const json = (max = VALUE_MAX_CHARS): z.ZodType<unknown> => z.unknown().refine((v) => { const n = jsonChars(v, max); return n >= 0 && n <= max; }, `A value in a decision record is plain JSON of at most ${max} characters`);

/** A string, cut to `max` characters (never refused for its length). */
const cut = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.slice(0, max) : v), z.string().max(max));

/** A word from an open list: one this code does not know reads as "unknown". */
const open = <T extends readonly [string, ...string[]]>(words: T) => z.enum(words).catch("unknown" as T[number]);

// ---------------------------------------------------------------------------
// What was read
// ---------------------------------------------------------------------------

/**
 * The inputs a cut's decision can read. `instruction`: the person's own words and the settings they chose (never
 * SOCIA's); `guidance`: SOCIA's fuller version of the words and its own guidance; `footage`: what SOCIA understood of
 * the clips; `brand`: the brand context; `personal_dna`, `professional`, `competitive`: the three knowledge libraries;
 * `objective`: the business objective; `platform`: the platform the video is for; `capabilities`: what the editor can do.
 */
export const DECISION_INPUTS = ["instruction", "guidance", "footage", "brand", "personal_dna", "professional", "competitive", "objective", "platform", "capabilities"] as const;
export type DecisionInput = (typeof DECISION_INPUTS)[number];

/**
 * Whether an input was read. `present`: read, `count` of it; `absent`: read, there was none (count 0); `not_read`: the
 * cut did not read it; `unknown`: the record cannot say. `count` is null unless the input was read, so an input that
 * was not read is never shown as zero. `unit`: what was counted, `items` of the editing context package, `parts` of the
 * brief, or `clips` understood. `notRead`: why it was not read, where that is known: `off` (editing knowledge is off
 * for the brand), `timed_out` (retrieval took longer than the cut waits), `failed` (retrieval failed).
 * `left_out`: read, and every item of it left out of the package for length (`count` of them), so not "absent"; and
 * `leftOut`: how many of an input's items the package's budget left out where some were kept. Both are written only by
 * the decision step on a request whose inputs were filled (decide.ts decidedRecord, record.ts withLeftOut); every other
 * record keeps "absent" and has no `leftOut`, as before.
 */
export const INPUT_STATUSES = ["present", "absent", "not_read", "unknown", "left_out"] as const;
export const INPUT_UNITS = ["items", "parts", "clips", "unknown"] as const;
export const NOT_READ_REASONS = ["off", "timed_out", "failed", "unknown"] as const;
export type NotReadReason = (typeof NOT_READ_REASONS)[number];
const inputRead = z.object({
  status: open(INPUT_STATUSES),
  count: z.number().int().min(0).nullable().catch(null),
  unit: open(INPUT_UNITS).nullable(),
  notRead: open(NOT_READ_REASONS).optional(),
  leftOut: z.number().int().min(1).optional().catch(undefined),
}).transform((r) => {
  // A count that does not fit its status reads as unknown, never as a number it does not mean.
  const fits = r.status === "present" || r.status === "left_out" ? (r.count ?? 0) > 0 : r.status === "absent" ? r.count === 0 : r.count === null;
  return fits ? r : { status: "unknown" as const, count: null, unit: null };
});
export type InputRead = z.infer<typeof inputRead>;

// ---------------------------------------------------------------------------
// Sources, ranks and losers
// ---------------------------------------------------------------------------

/**
 * The rank ladder, strongest first: lib/editingKnowledge/types.ts CONFLICT_PRIORITY, named here rather than imported
 * because that module's imports reach server code (lib/postResults.ts). ./record.test.ts checks the two are equal.
 */
export const RANKS = [
  "capability_or_security", "project_instruction", "brand_requirement", "confirmed_preference",
  "professional_principle", "observed_preference", "competitive_pattern", "hypothesis",
] as const satisfies readonly ConflictRank[];
const _allRanks: ConflictRank extends (typeof RANKS)[number] ? true : never = true;
void _allRanks;
/** A rank's place on the ladder: lower is stronger. */
export const rankIndex = (r: ConflictRank): number => (RANKS as readonly string[]).indexOf(r);
const rank = z.enum(RANKS);

const PROVENANCE_LIBRARIES = ["preferences", "techniques", "references", "patterns", "request", "brand", "editor", "platform"] as const satisfies readonly Provenance["library"][];
// Every library Provenance names is in the list (a compile error here means the list is behind the type).
const _allLibraries: Provenance["library"] extends (typeof PROVENANCE_LIBRARIES)[number] ? true : never = true;
void _allLibraries;

/** lib/editingKnowledge/types.ts Provenance, as stored: where a value came from and how far it can be trusted. */
export const provenanceSchema = z.object({
  // Tolerant: a provenance is copied from library rows, so a word this code does not know reads as "unknown", a version
  // that is not a whole number is left out and a string over its length is cut. A record is never refused for one.
  library: z.enum([...PROVENANCE_LIBRARIES, "unknown"] as const).catch("unknown"),
  entryId: cut(200).optional().catch(undefined),
  version: z.number().int().min(0).optional().catch(undefined),
  /** One of SOCIA's own fixed sources, or SOURCE_NOT_KEPT (./record.ts keptSource); never words of the person's. */
  source: cut(300).catch("unknown"),
  evidence: z.union([evidenceKind, z.literal("unknown")]).catch("unknown"),
  confidence: confidence.catch("unknown"),
});

/** A source that spoke to a property, with its rank on the ladder and the value it said. */
const ranked = z.object({ rank, provenance: provenanceSchema, value: json() });

/**
 * Why a source lost. `editor_cannot`: rule 1, the editor has no such capability, so nothing won; `rejected`: the
 * customer rejected that value; `lower_rank`: a stronger rank won; `same_rank_order`: the same rank, and the winner
 * came first (the entry for this format or kind of video, then the newer one); `unknown`: the record cannot say.
 */
export const LOST_BECAUSE = ["editor_cannot", "rejected", "lower_rank", "same_rank_order", "unknown"] as const;
export type LostBecause = (typeof LOST_BECAUSE)[number];

// ---------------------------------------------------------------------------
// One decided property
// ---------------------------------------------------------------------------

/**
 * What became of a decision on the cut. `applied`: the editor set it (`changed` says whether the cut was different
 * before); `guidance`: given to the editing model only, as knowledge it reads; `unsupported`: the editor cannot do it
 * (or not this value); `not_applied`: the editor could have and did not (no value it can use, nothing to apply it to);
 * `elsewhere`: acted on in another step of the cut (the length, held where the cut is shaped); `omitted`: left out of
 * what the model read, by the package's or the knowledge block's size limit, and not applied; `not_recorded`: the
 * step that would have acted on it did not say what it did; `unknown`: a word this code does not know.
 */
export const EXECUTIONS = ["applied", "guidance", "unsupported", "not_applied", "elsewhere", "omitted", "not_recorded", "unknown"] as const;
export type Execution = (typeof EXECUTIONS)[number];

/** SOCIA's own sentences about a decision (the skip reasons of lib/editingKnowledge/personalize.ts), bounded. */
const note = z.string().max(LIMITS.noteChars);

export const propertyDecisionSchema = z.object({
  /** A path in the shared style schema ("captions.placement"), or a named execution property ("captions.edge"). */
  path: z.string().min(1).max(120),
  /** `style`: a path of the style schema; `execution`: a step of the editor with no path there. */
  kind: z.enum(["style", "execution"]),
  /** The value chosen: a style value, `{ avoid: <value> }` where a rejection decided it, null where nothing could win. */
  value: json(),
  /** The winning source; absent on an execution step that had no decision on the ladder. */
  source: ranked.omit({ value: true }).optional(),
  /** The ladder's rule that decided it, in SOCIA's fixed words (lib/editingKnowledge/conflicts.ts RANK_RULE). */
  rule: z.string().max(600).optional(),
  /** Every source that said something else, with why it lost. */
  losers: z.array(ranked.extend({ lost: open(LOST_BECAUSE) })).max(LIMITS.losers),
  execution: open(EXECUTIONS),
  /** Where `applied`: the editor field set, what it held before and after, and whether that differed. */
  applied: z.object({ field: cut(120), from: json(), to: json(), changed: z.boolean(), capability: cut(80).optional().catch(undefined) }).optional(),
  notes: z.array(note).max(LIMITS.notes),
});
export type PropertyDecision = z.infer<typeof propertyDecisionSchema>;

// ---------------------------------------------------------------------------
// Classification and direction
// ---------------------------------------------------------------------------

/**
 * Who read the footage or the request into a classification or a direction. Today two readers classify a cut
 * separately (section 7, R5): `pick_style` (lib/studioClips/profiles.ts, before the cut) and `model_genre` (the editing
 * model's genre, lib/studioClips/houseStyle.ts). `decision_step` is the one step of Phase 6; `person` a choice of theirs.
 */
export const READERS = ["pick_style", "model_genre", "decision_step", "person", "unknown"] as const;
export type Reader = (typeof READERS)[number];

/** What a classification is a value of: the editing style (EditStyleId), the house genre, a content format (style.ts FORMATS). */
export const CLASSIFICATION_SCHEMES = ["edit_style", "house_genre", "content_format", "unknown"] as const;

const classification = z.object({
  scheme: open(CLASSIFICATION_SCHEMES),
  value: z.string().min(1).max(80),
  by: open(READERS),
  /** For `pick_style`: what the choice rested on (profiles.ts StyleBasis). */
  basis: open(["asked", "footage", "niche", "default", "unknown"] as const).optional(),
});
export type Classification = z.infer<typeof classification>;

/** A creative direction as ids only (lib/studioClips/editDirection.ts: `{ pace: "fast", captions: "bold" }`), and who chose it. */
const direction = z.object({
  /** A named direction (a creative style id), when there is one. */
  id: z.string().min(1).max(80).optional(),
  settings: z.record(z.string().max(40), z.string().max(40)).refine((s) => Object.keys(s).length <= LIMITS.settings).optional(),
  by: open(READERS),
});

/** What was asked for that the editor cannot do, recorded and not promised. */
export const UNSUPPORTED_REASONS = ["editor_cannot", "scope", "no_field", "unknown"] as const;
const unsupportedAsk = z.object({
  /** The style path asked for; null where only the capability is known. */
  path: z.string().max(120).nullable(),
  /** The capability id the editor lacks (lib/editingKnowledge/capabilities.ts). */
  capability: cut(80).nullable().catch(null),
  reason: open(UNSUPPORTED_REASONS),
  /** Who asked for it, by rank; empty where the record cannot say. */
  by: z.array(ranked.omit({ value: true })).max(LIMITS.askers),
});

/** Cost facts for the cut, filled by a later step (roadmap 8c). Absent: not measured, never zero. */
const cost = z.object({
  modelCalls: z.number().int().min(0).optional(),
  tokensIn: z.number().int().min(0).optional(),
  tokensOut: z.number().int().min(0).optional(),
  ms: z.number().min(0).optional(),
});

// ---------------------------------------------------------------------------
// Editor rules
// ---------------------------------------------------------------------------

/**
 * Why an editor rule applied to the cut: to `every_cut`, or by the cut's house `genre`, its editing `style`, or there
 * being `speech` in it; `unknown` where the record has no scope for the rule (lib/creativeDecision/editorRules.ts).
 */
export const EDITOR_RULE_BY = ["every_cut", "genre", "style", "speech", "unknown"] as const;
/**
 * How the finished cut reads against the rule's evaluation lines (lib/editingKnowledge/techniqueChecks.ts
 * checkTechnique), in its words: `met` (at least one line measured and met, none not met), `not_met` (a line measured
 * and not met), `measured_not_judged` (a line was measured but no line could be judged), `not_checkable` (no line
 * could be measured on this cut). Never `met` without a measured line: one its line counts do not back reads as `unknown`.
 */
export const EDITOR_RULE_CHECKS = ["met", "not_met", "measured_not_judged", "not_checkable", "unknown"] as const;
const lineCount = z.number().int().min(0).max(50);
const word = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const editorRule = z.object({
  /** The technique in Library 2 (library "techniques", its id and version), as retrieval held it. */
  provenance: provenanceSchema,
  /** `yes`: the cut's classification says the editor applies it; `unknown`: the classification it needs is not known (speech not read yet). */
  applies: open(["yes", "unknown"] as const),
  by: open(EDITOR_RULE_BY),
  /** The classification it rested on, as ids: the cut's house genre, its editing style, whether it has speech. */
  on: z.object({ genre: word.optional().catch(undefined), style: word.optional().catch(undefined), speech: z.boolean().nullable().optional().catch(undefined) }),
  check: open(EDITOR_RULE_CHECKS),
  /** How many of its evaluation lines were met, not met, and not checkable on this cut. */
  lines: z.object({ met: lineCount, notMet: lineCount, notCheckable: lineCount }),
}).transform((r) => {
  // A check its own line counts do not back reads as unknown, never as met (the record is never refused for it).
  const fits = (r.check !== "met" || (r.lines.met > 0 && r.lines.notMet === 0)) && (r.check !== "not_met" || r.lines.notMet > 0);
  return fits ? r : { ...r, check: "unknown" as const };
});
export type EditorRuleRecord = z.infer<typeof editorRule>;

// ---------------------------------------------------------------------------
// The technique plan
// ---------------------------------------------------------------------------

/**
 * What became of a technique the plan chose (lib/creativeDecision/plan.ts). `execute`: the editor sets its supported
 * style value by rule, at the technique's own rank, where nothing of the brand's or the person's spoke to that setting;
 * `guide`: given to the cut's model in SOCIA's professional guidance, as a directive; `record_only`: not sent and not
 * claimed (the editor cannot carry it out, or no directive could be written), kept here with what it lacks.
 */
export const PLAN_FATES = ["execute", "guide", "record_only", "unknown"] as const;
/**
 * Why a technique or combination was not chosen. `lost_conflict`: it lost on the ladder (every style value it had lost
 * to a stronger or earlier source, or a technique it conflicts with ranks above it); `over_cap` / `over_category_cap`:
 * past the plan's caps; `not_eligible`: see `why`; `missing_member`: a combination one of whose members is not eligible;
 * `no_score`: retrieval scored it nothing for this request (not selected, not of the brand's industry, no word shared);
 * `over_guide_size`: its guide line did not fit the guide's size.
 */
export const PLAN_REASONS = ["lost_conflict", "over_cap", "over_category_cap", "not_eligible", "missing_member", "no_score", "over_guide_size", "unknown"] as const;
/** For `not_eligible`: the cut's footage has no speech and the technique's category needs it; or no member of the combination was selected by retrieval. */
export const PLAN_WHY = ["no_speech", "no_member_selected", "unknown"] as const;
/**
 * lib/editingKnowledge/types.ts KNOWLEDGE_KINDS and capabilities.ts SUPPORT_LEVELS, copied here because those modules'
 * imports reach server code (./boundary.test.ts); lib/creativeDecision/plan.test.ts checks the copies are equal.
 */
export const PLAN_KNOWLEDGE = ["technical_requirement", "established_principle", "creative_preference", "platform_recommendation", "hypothesis", "unknown"] as const;
export const PLAN_SUPPORT = ["fully_executable", "partially_executable", "guidance_only", "not_supported", "unknown"] as const;

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/);
const count = z.number().int().min(0).max(100_000);
/** A check of the finished cut against a technique's evaluation lines, in the editor rules' words (EDITOR_RULE_CHECKS). */
const planCheck = z.object({ check: open(EDITOR_RULE_CHECKS), lines: z.object({ met: lineCount, notMet: lineCount, notCheckable: lineCount }) }).transform((r) => {
  const fits = (r.check !== "met" || (r.lines.met > 0 && r.lines.notMet === 0)) && (r.check !== "not_met" || r.lines.notMet > 0);
  return fits ? r : { ...r, check: "unknown" as const };
});
/** Why a technique that could have been executed was given as guidance (lib/creativeDecision/plan.ts ExecuteBlocked). */
export const PLAN_BLOCKED = ["look_chosen", "person_spoke", "hypothesis", "model_field", "preference", "unknown"] as const;
/**
 * What became of an executed technique, read from the finished cut: paths it set that the cut still carries
 * (`applied`), paths the cut already had (`unchanged`), and each path not applied, with why: the editor skipped it, a
 * later step changed it, or personalisation did not run on this cut.
 */
const planExecution = z.object({ applied: count, unchanged: count, notApplied: z.array(open(["skipped_by_editor", "changed_after", "not_run", "unknown"] as const)).max(10) });
const planMember = z.object({
  id: slug, version: z.number().int().min(0).optional().catch(undefined),
  /** Its place in the combination (the role's order; the role's words stay in the library, found by the combination's id and version). */
  order: z.number().int().min(1).max(20),
  support: open(PLAN_SUPPORT), fate: open(PLAN_FATES),
  check: planCheck.optional(),
  blocked: open(PLAN_BLOCKED).optional(),
  execution: planExecution.optional(),
});
const planRule = z.object({
  id: slug,
  /** True: a held-back entry, not in the library, so nothing checks it on a cut. */
  held: z.boolean(),
  check: planCheck.optional(),
});
const planItem = z.object({
  id: slug, version: z.number().int().min(0).optional().catch(undefined),
  type: z.enum(["technique", "combination"]),
  reach: open(["text", "staged", "unknown"] as const),
  category: word.catch("unknown"),
  rank: z.enum(RANKS),
  knowledge: open(PLAN_KNOWLEDGE),
  support: open(PLAN_SUPPORT),
  fate: open(PLAN_FATES),
  /** Its place in the plan, 1 first. */
  position: z.number().int().min(1).max(LIMITS.planItems),
  /** Its place in retrieval's order of techniques (a combination: its first member's), 0 first. */
  order: count,
  /** For `record_only` or a technique the editor can do only in part: the capabilities it lacks, by id. */
  missing: z.array(word).max(10).optional(),
  /** Style paths it spoke to that a stronger or earlier source won (it is planned for what it still holds). */
  lostPaths: count.optional(),
  /** For `execute`: how many of its style paths the plan lets the editor set; after the cut, what became of them. */
  executePaths: count.optional(),
  execution: planExecution.optional(),
  /** Where it could have been executed and is given as guidance instead: why. */
  blocked: open(PLAN_BLOCKED).optional(),
  members: z.array(planMember).max(LIMITS.planMembers).optional(),
  rules: z.array(planRule).max(LIMITS.planRules).optional(),
  check: planCheck.optional(),
});
const planUnchosen = z.object({
  id: slug,
  type: z.enum(["technique", "combination"]),
  reason: open(PLAN_REASONS),
  why: open(PLAN_WHY).optional(),
  /** For `lost_conflict`: the technique or combination it lost to, when it lost to one; else the library of the source that won. */
  to: slug.optional().catch(undefined),
  library: open(["preferences", "brand", "request", "references", "patterns", "techniques", "editor", "platform", "unknown"] as const).optional(),
  rank: z.enum(RANKS).optional().catch(undefined),
  /** For `missing_member`: the members that are not eligible. */
  missing: z.array(slug).max(10).optional(),
});
const plan = z.object({
  /** What the plan was made for, as ids: the style decided before the answer (null: none yet), the request's format, whether the footage has speech (null: not known), whether an objective was given. */
  for: z.object({ style: word.nullable().catch(null), format: word.nullable().catch(null), speech: z.boolean().nullable(), objective: z.boolean() }),
  items: z.array(planItem).max(LIMITS.planItems),
  /** What was not chosen, at most LIMITS.planUnchosen, in retrieval's order; `counts` has them all. */
  unchosen: z.array(planUnchosen).max(LIMITS.planUnchosen),
  counts: z.object({ eligible: count, combinations: count, unchosen: count, byReason: z.record(word, count).refine((r) => Object.keys(r).length <= PLAN_REASONS.length) }),
  /** The guide sent to the model: its characters and items; null where nothing was sent. */
  guide: z.object({ chars: count, items: count }).nullable(),
  /** Whether the checks of the finished cut ran (false: the cut was saved without them). */
  checked: z.boolean(),
});
export type PlanRecord = z.infer<typeof plan>;
export type PlanItemRecord = z.infer<typeof planItem>;

// ---------------------------------------------------------------------------
// The retrieval request's honest inputs
// ---------------------------------------------------------------------------

/**
 * Where each field of a live cut's retrieval request came from (lib/editingKnowledge/cut.ts filledInputs; the source
 * table is docs/editor/CREATIVE_DECISIONS.md section 20). `none`: the field was not sent. Fixed words only.
 *   format       `kind`: the kind of video the person chose, named as a content format; `dna_confirmed`, `dna_dominant`:
 *                the brand's studied videos; `footage`: the format a strict majority of the cut's clips were read as by
 *                the clip analysis (cutInputs.ts footageFormat);
 *   platform,    `plan_post`, `opportunity`, `brief`: the destination the cut is made for, set by the person or the plan
 *   objective    (no cut path knows one today);
 *   references   `started_reel`: the brand's reference row for the Reel the person started "make a video like this" from;
 *                `my_style`: the brand's rows for the videos added on My editing style; both together, `started_reel_and_my_style`;
 *   categories   always `none`: no structural source exists (the technique plan's caps select).
 */
export const REQUEST_SOURCES = {
  format: ["kind", "dna_confirmed", "dna_dominant", "footage", "none"],
  platform: ["plan_post", "opportunity", "brief", "none"],
  objective: ["plan_post", "opportunity", "brief", "none"],
  references: ["started_reel", "my_style", "started_reel_and_my_style", "none"],
  categories: ["none"],
} as const;
export type RequestSources = { [K in keyof typeof REQUEST_SOURCES]: (typeof REQUEST_SOURCES)[K][number] };

/** The request's filled fields as ids and counts, each with its source; the objective's words are never kept. */
const requestRecord = z.object({
  format: z.object({ value: word.nullable().catch(null), from: open([...REQUEST_SOURCES.format, "unknown"] as const) }),
  platform: z.object({ value: word.nullable().catch(null), from: open([...REQUEST_SOURCES.platform, "unknown"] as const) }),
  objective: z.object({ given: z.boolean(), from: open([...REQUEST_SOURCES.objective, "unknown"] as const) }),
  references: z.object({ count, from: open([...REQUEST_SOURCES.references, "unknown"] as const) }),
  categories: z.object({ count, from: open([...REQUEST_SOURCES.categories, "unknown"] as const) }),
});
export type RequestRecord = z.infer<typeof requestRecord>;

// ---------------------------------------------------------------------------
// The record
// ---------------------------------------------------------------------------

export const cutDecisionSchema = z.object({
  version: z.literal(DECISION_VERSION),
  /**
   * `separate_readers`: a cut made by today's code, where no one step decides; the record says what each reader did
   * and is partial where they say nothing. `decision_step`: made by the decision step of Phase 6.
   */
  madeBy: open(["separate_readers", "decision_step", "unknown"] as const),
  /** Every input, read or not. */
  inputs: z.object(Object.fromEntries(DECISION_INPUTS.map((k) => [k, inputRead])) as Record<DecisionInput, typeof inputRead>),
  /** The classification that governs the cut, and its reader; null where none was made or recorded. */
  classification: classification.nullable(),
  /** Other readers' classifications of the same cut, kept where they disagree or agree (section 7, R5). */
  otherClassifications: z.array(classification).max(LIMITS.otherClassifications),
  direction: direction.nullable(),
  properties: z.array(propertyDecisionSchema).max(LIMITS.properties),
  unsupported: z.array(unsupportedAsk).max(LIMITS.unsupported),
  cost: cost,
  /**
   * The editor rules (Library 2 techniques marked reach "editor_rule") that applied to this cut by its classification,
   * each with the finished cut's check against it. A record of what the editor's own rules did: it changes no cut.
   * Written only by the decision step, and only where the package was read; absent on every other record.
   */
  editorRules: z.array(editorRule).max(LIMITS.editorRules).optional(),
  /**
   * The technique plan (lib/creativeDecision/plan.ts): which professional techniques were chosen for this cut, each
   * with its support level and fate, what was not chosen and why, and after the cut each planned technique's check.
   * Ids and counts only. Written only by the decision step with staged knowledge released (both switches on).
   */
  plan: plan.optional(),
  /**
   * The retrieval request's fields a live cut filled from what the server knows (lib/editingKnowledge/cut.ts
   * filledInputs), each with its source, so an evaluation can see why a technique was eligible. Written only by the
   * decision step, and only where at least one field was filled; absent on every other record.
   */
  request: requestRecord.optional(),
  /** Set where the record had to be cut down to fit RECORD_MAX_CHARS: losers or properties past the room are left out. */
  truncated: z.literal(true).optional(),
});

export type CutDecision = z.infer<typeof cutDecisionSchema>;
export type CutDecisionInputs = CutDecision["inputs"];
export type UnsupportedAsk = z.infer<typeof unsupportedAsk>;
export type DecisionCost = z.infer<typeof cost>;
export type Direction = z.infer<typeof direction>;
