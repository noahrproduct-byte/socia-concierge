// The decision record: how one cut was decided (roadmap item 6a; docs/editor/CREATIVE_DECISIONS.md, "The decision
// record", is the one description of it). Pure types and a zod schema, no server code: the learning work joins
// records to post results by `properties[].path`, and the evaluation work asserts on records in tests, so both import
// this file and nothing that reads server settings (./boundary.test.ts walks its imports).
//
// A record holds structure, never words: what was read is counted, never quoted; nothing of a transcript, of the
// person's instruction or of a reference's breakdown is in it. The values it holds are the shared style schema's
// (lib/editingKnowledge/style.ts) and the editor's own field values, with the key words of a cut replaced by their
// count (the words are the cut's `emphasis`).
//
// Versioned: `version` is 1. readDecision (./record.ts) reads a record of an unknown version as null, never a guess.

import { z } from "zod";
import { confidence, evidenceKind } from "@/lib/editingKnowledge/evidence";
import type { ConflictRank, Provenance } from "@/lib/editingKnowledge/types";

export const DECISION_VERSION = 1 as const;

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
 * cut did not read it (editing knowledge off, say); `unknown`: the record cannot say. `count` is null unless the input
 * was read, so an input that was not read is never shown as zero. `unit`: what was counted, `items` of the editing
 * context package, `parts` of the brief, or `clips` understood.
 */
export const INPUT_STATUSES = ["present", "absent", "not_read", "unknown"] as const;
export const INPUT_UNITS = ["items", "parts", "clips"] as const;
const inputRead = z.object({
  status: z.enum(INPUT_STATUSES),
  count: z.number().int().min(0).nullable(),
  unit: z.enum(INPUT_UNITS).nullable(),
}).refine((r) => (r.status === "present" ? (r.count ?? 0) > 0 : r.status === "absent" ? r.count === 0 : r.count === null), "present has a count above 0, absent has 0, not_read and unknown have none");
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
  library: z.enum(PROVENANCE_LIBRARIES),
  entryId: z.string().max(200).optional(),
  version: z.number().int().min(0).optional(),
  /** SOCIA's own words for the origin ("a reference the person chose for this edit"), never the person's. */
  source: z.string().max(300),
  evidence: evidenceKind,
  confidence,
});

/** JSON only, so a record is stored and read back unchanged. */
const json: z.ZodType<unknown> = z.unknown().refine((v) => {
  try { return v === undefined || JSON.stringify(JSON.parse(JSON.stringify(v))) === JSON.stringify(v); } catch { return false; }
}, "A value in a decision record is plain JSON");

/** A source that spoke to a property, with its rank on the ladder and the value it said. */
const ranked = z.object({ rank, provenance: provenanceSchema, value: json });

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
 * (or not this value); `not_applied`: the editor could have and did not (no value it can use, a look the person chose
 * for this cut was kept, nothing to apply it to); `elsewhere`: acted on in another step of the cut (the length, held
 * where the cut is shaped); `omitted`: left out of what the model read by the knowledge block's size limit, and not
 * applied; `not_recorded`: the record cannot say.
 */
export const EXECUTIONS = ["applied", "guidance", "unsupported", "not_applied", "elsewhere", "omitted", "not_recorded"] as const;
export type Execution = (typeof EXECUTIONS)[number];

/** SOCIA's own sentences about a decision (the skip reasons of lib/editingKnowledge/personalize.ts), bounded. */
const note = z.string().max(600);

export const propertyDecisionSchema = z.object({
  /** A path in the shared style schema ("captions.placement"), or a named execution property ("captions.edge"). */
  path: z.string().min(1).max(120),
  /** `style`: a path of the style schema; `execution`: a step of the editor with no path there. */
  kind: z.enum(["style", "execution"]),
  /** The value chosen: a style value, `{ avoid: <value> }` where a rejection decided it, null where nothing could win. */
  value: json,
  /** The winning source; absent on an execution step that had no decision on the ladder. */
  source: ranked.omit({ value: true }).optional(),
  /** The ladder's rule that decided it, in SOCIA's fixed words (lib/editingKnowledge/conflicts.ts RANK_RULE). */
  rule: z.string().max(600).optional(),
  /** Every source that said something else, with why it lost. */
  losers: z.array(ranked.extend({ lost: z.enum(LOST_BECAUSE) })).max(50),
  execution: z.enum(EXECUTIONS),
  /** Where `applied`: the editor field set, what it held before and after, and whether that differed. */
  applied: z.object({ field: z.string().max(120), from: json, to: json, changed: z.boolean(), capability: z.string().max(80).optional() }).optional(),
  notes: z.array(note).max(10),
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
export const READERS = ["pick_style", "model_genre", "decision_step", "person"] as const;
export type Reader = (typeof READERS)[number];

/** What a classification is a value of: the editing style (EditStyleId), the house genre, a content format (style.ts FORMATS). */
export const CLASSIFICATION_SCHEMES = ["edit_style", "house_genre", "content_format"] as const;

const classification = z.object({
  scheme: z.enum(CLASSIFICATION_SCHEMES),
  value: z.string().min(1).max(80),
  by: z.enum(READERS),
  /** For `pick_style`: what the choice rested on (profiles.ts StyleBasis). */
  basis: z.enum(["asked", "footage", "niche", "default"]).optional(),
});
export type Classification = z.infer<typeof classification>;

/** A creative direction as ids only (lib/studioClips/editDirection.ts: `{ pace: "fast", captions: "bold" }`), and who chose it. */
const direction = z.object({
  /** A named direction (a creative style id), when there is one. */
  id: z.string().min(1).max(80).optional(),
  settings: z.record(z.string().max(40), z.string().max(40)).optional(),
  by: z.enum(READERS),
});

/** What was asked for that the editor cannot do, recorded and not promised. */
export const UNSUPPORTED_REASONS = ["editor_cannot", "scope", "no_field"] as const;
const unsupportedAsk = z.object({
  /** The style path asked for; null where only the capability is known. */
  path: z.string().max(120).nullable(),
  /** The capability id the editor lacks (lib/editingKnowledge/capabilities.ts). */
  capability: z.string().max(80).nullable(),
  reason: z.enum(UNSUPPORTED_REASONS),
  /** Who asked for it, by rank; empty where the record cannot say. */
  by: z.array(ranked.omit({ value: true })).max(20),
});

/** Cost facts for the cut, filled by a later step (roadmap 8c). Absent: not measured, never zero. */
const cost = z.object({
  modelCalls: z.number().int().min(0).optional(),
  tokensIn: z.number().int().min(0).optional(),
  tokensOut: z.number().int().min(0).optional(),
  ms: z.number().min(0).optional(),
});

// ---------------------------------------------------------------------------
// The record
// ---------------------------------------------------------------------------

export const cutDecisionSchema = z.object({
  version: z.literal(DECISION_VERSION),
  /**
   * `separate_readers`: a cut made by today's code, where no one step decides; the record says what each reader did
   * and is partial where they say nothing. `decision_step`: made by the decision step of Phase 6.
   */
  madeBy: z.enum(["separate_readers", "decision_step"]),
  /** Every input, read or not. */
  inputs: z.object(Object.fromEntries(DECISION_INPUTS.map((k) => [k, inputRead])) as Record<DecisionInput, typeof inputRead>),
  /** The classification that governs the cut, and its reader; null where none was made or recorded. */
  classification: classification.nullable(),
  /** Other readers' classifications of the same cut, kept where they disagree or agree (section 7, R5). */
  otherClassifications: z.array(classification).max(5),
  direction: direction.nullable(),
  properties: z.array(propertyDecisionSchema).max(200),
  unsupported: z.array(unsupportedAsk).max(50),
  cost: cost,
});

export type CutDecision = z.infer<typeof cutDecisionSchema>;
export type CutDecisionInputs = CutDecision["inputs"];
export type UnsupportedAsk = z.infer<typeof unsupportedAsk>;
export type DecisionCost = z.infer<typeof cost>;
export type Direction = z.infer<typeof direction>;
