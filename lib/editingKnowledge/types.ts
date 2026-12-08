// The shapes of the three editing knowledge libraries and of the editing
// context package that retrieval (PR 3) builds and the AI editor (PR 4) reads.
// The zod schemas validate every write before it reaches the database
// (lib/editingKnowledge/store.ts); the database checks the same rules again
// (supabase/editing-knowledge.sql). Pure.
//
//   Library 1  Personal Editing DNA          editing_preferences   per brand, private
//   Library 2  Professional Editing Mastery  editing_techniques    shared, curated
//   Library 3  Competitive Editing Intel.    reference_videos      per brand, private
//                                            edit_patterns         per brand (extended)
//
// Brand key: brandId = the workspace id. Every brand has a workspace
// (lib/workspaces.ts ensureDefaultWorkspace), default or not.

import { z } from "zod";
import { MIN_SAMPLE } from "@/lib/postResults";
import type { EditPattern, PatternEvidence } from "@/lib/editPatterns/types";
import { FORMATS, HOOK_KINDS, PLATFORMS, STYLE_CATEGORIES, styleSpec, type ContentFormat, type Platform, type StyleCategory, type StyleSpec } from "./style";
import { confidence, evidence, evidenceKind, type Confidence, type Evidence, type EvidenceKind } from "./evidence";
import { KIND_PREFIX, kindOfScope } from "./kindScope";
import { SUPPORT_LEVELS, supportClaimIssue, type SupportLevel } from "./capabilities";
import type { CombinationGroup } from "./combinations";

const text = (max: number) => z.string().trim().min(1).max(max);
const iso = z.string().datetime({ offset: true });
const words = (max = 40, each = 200) => z.array(text(each)).max(max);

// ---------------------------------------------------------------------------
// Library 1: Personal Editing DNA
// ---------------------------------------------------------------------------

/** Brief section 4. Only explicit, temporary and rejected preferences are the customer's own words. */
export const PREFERENCE_KINDS = {
  explicit: "The customer directly requested or confirmed it.",
  observed: "SOCIA saw it recur in the brand's existing content.",
  inferred: "SOCIA thinks the customer may prefer it, without enough confirmation.",
  temporary: "Applies to one project only.",
  rejected: "A technique or style the customer explicitly dislikes.",
} as const;
export type PreferenceKind = keyof typeof PREFERENCE_KINDS;
export const STATED_KINDS: readonly PreferenceKind[] = ["explicit", "temporary", "rejected"];
export const PREFERENCE_STATUSES = ["active", "superseded", "deprecated", "removed"] as const;
export type PreferenceStatus = (typeof PREFERENCE_STATUSES)[number];
/** What a history row says happened. */
export const CHANGE_KINDS = ["create", "update", "deprecate", "correct", "remove", "override"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
/** The changes a caller names on an update; create, deprecate and remove have their own calls. */
export const UPDATE_CHANGES = ["update", "correct", "override"] as const;

/**
 * A preference's scope by kind of video: the fixed content formats (style.ts FORMATS), or exactly one entry
 * `kind:<key>` for a brand's own kind of video (kindScope.ts), never both and never two kinds. The database checks
 * the same (supabase/editing-dna-kinds.sql; before it runs, the database refuses every kind entry). The store
 * refuses to WRITE one while ./kindsFlag.ts kindsOn() is off (it is set nowhere), so nothing can write one yet.
 */
export type ScopeEntry = ContentFormat | `kind:${string}`;
const scopeEntry = z.custom<ScopeEntry>((f) => typeof f === "string" && ((FORMATS as readonly string[]).includes(f) || kindOfScope(f) !== null), {
  message: `Each entry is one of the content formats, or a kind of video written ${KIND_PREFIX}<key> with a key of 1 to 160 characters as kindKey writes it.`,
});
const preferenceFormats = z.array(scopeEntry).max(FORMATS.length).superRefine((fs, ctx) => {
  const kinds = fs.filter((f) => f.startsWith(KIND_PREFIX)).length;
  if (kinds > 1) ctx.addIssue({ code: "custom", message: "A preference is for at most one kind of video." });
  if (kinds && kinds !== fs.length) ctx.addIssue({ code: "custom", message: "A preference for a kind of video names no content format beside it." });
});

export const preferenceInput = z.object({
  category: z.enum(STYLE_CATEGORIES as [StyleCategory, ...StyleCategory[]]),
  name: text(120),
  /** A StyleSpec fragment holding only this preference's category. */
  value: styleSpec,
  /** Fixed content formats, or one kind of video (preferenceFormats). Empty: every kind of video. */
  formats: preferenceFormats.default([]),
  platforms: z.array(z.enum(PLATFORMS)).max(PLATFORMS.length).default([]),
  kind: z.enum(Object.keys(PREFERENCE_KINDS) as [PreferenceKind, ...PreferenceKind[]]),
  /** Where it came from, in words: "customer instruction in the editor, 2026-11-29". */
  source: text(200),
  confidence,
  evidence: z.array(evidence).max(20).default([]),
  observations: z.number().int().min(0).default(0),
  projectId: z.string().uuid().nullable().default(null),
  confirmedAt: iso.nullable().default(null),
  isSynthetic: z.boolean().default(false),
}).strict().superRefine((p, ctx) => {
  const keys = Object.keys(p.value);
  if (keys.length !== 1 || keys[0] !== p.category) ctx.addIssue({ code: "custom", path: ["value"], message: `The value must describe ${p.category} only.` });
  const stated = STATED_KINDS.includes(p.kind);
  if (stated !== (p.confidence === "confirmed")) {
    ctx.addIssue({ code: "custom", path: ["confidence"], message: stated ? "A preference the customer stated is confirmed." : "Only a preference the customer stated can be confirmed." });
  }
  if ((p.kind === "temporary") !== (p.projectId != null)) ctx.addIssue({ code: "custom", path: ["projectId"], message: "A temporary preference names its project; no other kind does." });
});
export type PreferenceInput = z.input<typeof preferenceInput>;

export type Preference = z.output<typeof preferenceInput> & {
  id: string;
  /** The workspace owner (lib/context.ts ownerId). */
  userId: string;
  /** The brand. */
  workspaceId: string;
  status: PreferenceStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};

/** What an update may change. A reason is always given; it goes into the history. */
export const preferencePatch = z.object({
  name: text(120).optional(),
  value: styleSpec.optional(),
  formats: preferenceFormats.optional(),
  platforms: z.array(z.enum(PLATFORMS)).max(PLATFORMS.length).optional(),
  kind: z.enum(Object.keys(PREFERENCE_KINDS) as [PreferenceKind, ...PreferenceKind[]]).optional(),
  source: text(200).optional(),
  confidence: confidence.optional(),
  evidence: z.array(evidence).max(20).optional(),
  observations: z.number().int().min(0).optional(),
  confirmedAt: iso.nullable().optional(),
}).strict();
export type PreferencePatch = z.input<typeof preferencePatch>;

// ---------------------------------------------------------------------------
// Library 2: Professional Editing Mastery
// ---------------------------------------------------------------------------

/** Brief section 5's knowledge categories. */
export const TECHNIQUE_CATEGORIES = [
  "fundamentals", "media_management", "timeline", "cutting", "shot_selection", "composition", "typography", "captions",
  "audio_editing", "music", "beat_sync", "sound_design", "transitions", "animation", "cinematography", "color_grading",
  "visual_hooks", "spoken_hooks", "text_hooks", "audio_hooks", "storytelling", "retention", "attention", "emotion",
  "formats", "social_editing", "platform", "conversion", "reference_analysis", "quality_control",
] as const;
export type TechniqueCategory = (typeof TECHNIQUE_CATEGORIES)[number];

/** A technique id: a lowercase slug. */
const techniqueId = z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/);
/** When a hook (or one part of it) lands, seconds from the start. */
const hookTiming = z.object({ atSec: z.number().min(0).max(60).optional(), withinSec: z.number().min(0).max(60).optional() }).strict();
/** The parts a hook is made of, each of which may have its own timing and which a partner may supply. */
export const HOOK_PARTS = ["footage", "spoken", "text", "sound", "camera"] as const;
export type HookPart = (typeof HOOK_PARTS)[number];
/**
 * One technique a hook works with: its id alone (as every entry before 2026-12-07 wrote it), or its id with the part
 * of the hook it supplies (`role`) and where it comes in the opening (`order`, 1 first; equal orders land together).
 */
export const hookPartner = z.union([
  techniqueId,
  z.object({ id: techniqueId, role: z.enum(HOOK_PARTS).optional(), order: z.number().int().min(1).max(10).optional() }).strict(),
]);
export type HookPartner = z.infer<typeof hookPartner>;
/** The id of a hook partner, in either form. */
export const partnerId = (p: HookPartner): string => (typeof p === "string" ? p : p.id);

/**
 * A hook as more than a sentence (brief section 7). Parts are optional; combinesWith names other techniques it works
 * with. Added 2026-12-07, all optional so every stored hook stays valid: `kind` (the hook's own kind, one of
 * style.ts HOOK_KINDS), `partTiming` (when each part lands, where they differ from `timing`), and partners that carry
 * a role and an order. A combination of several techniques with its own when and why is a technique with a
 * `combination` (below); docs/editing-knowledge/README.md "Combinations of techniques" is the one description.
 */
export const hookSpec = z.object({
  kind: z.enum(HOOK_KINDS).optional(),
  openingFootage: text(300).optional(),
  spoken: text(300).optional(),
  text: text(300).optional(),
  camera: text(300).optional(),
  sound: text(300).optional(),
  /** When it lands, seconds from the start. */
  timing: hookTiming.optional(),
  /** When each part lands, where it differs from `timing`. */
  partTiming: z.object({ footage: hookTiming.optional(), spoken: hookTiming.optional(), text: hookTiming.optional(), sound: hookTiming.optional(), camera: hookTiming.optional() }).strict().optional(),
  contrast: text(300).optional(),
  expectation: text(300).optional(),
  payoff: text(300).optional(),
  combinesWith: z.array(hookPartner).max(10).optional(),
}).strict();
export type HookSpec = z.infer<typeof hookSpec>;

/**
 * How a technique reaches a cut. `text` (the default, and what an absent `reach` means): retrieval may select it, list
 * it for reference and send it in the knowledge block, and a selected one lends its style values. `editor_rule`: a
 * rule SOCIA's editor already applies by itself (the house style, the pacing rules, the editing styles, the speech
 * edit, the cut check). Retrieval holds it apart, in the package's `editorRules` (retrieve.ts): never selected, never
 * listed for reference, never in the knowledge block or its budget, never lending a value. The decision step records
 * which of them applied to a cut and how the finished cut reads against each (lib/creativeDecision/editorRules.ts).
 * `staged` (added 2026-12-07): a sourced technique in the library and the seed that is not yet released to cuts. While
 * the setting EDITING_KNOWLEDGE_STAGED is not exactly "1" (./stagedFlag.ts; set nowhere), retrieval sets it aside before
 * naming, selection, the block, the budget and style lending, and lists the ids of those that would have been eligible
 * in the package's `staged`; with it "1", a staged technique is a `text` one in every respect.
 */
export const TECHNIQUE_REACHES = ["text", "editor_rule", "staged"] as const;
export type TechniqueReach = (typeof TECHNIQUE_REACHES)[number];

/**
 * What kind of knowledge a technique is (added 2026-12-07 for the research format, optional): a `technical_requirement`
 * (the platform or the editor demands it), an `established_principle` (professional practice, a guide not a law), a
 * `creative_preference` (a taste, situational), a `platform_recommendation` (a platform's own guidance), a `hypothesis`
 * (untested). Separate from `evidenceClass`, which says what the support for it is.
 */
export const KNOWLEDGE_KINDS = ["technical_requirement", "established_principle", "creative_preference", "platform_recommendation", "hypothesis"] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];
/** How far SOCIA's editor can carry a technique out (capabilities.ts SUPPORT_LEVELS, deriveSupport). */
export { SUPPORT_LEVELS, type SupportLevel };
/** How an evaluation line can be decided: from the cut's data, from its frames or sound, or only by a person's taste. */
export const EVALUATION_BASES = ["software", "audiovisual", "human"] as const;
export type EvaluationBasis = (typeof EVALUATION_BASES)[number];

/**
 * A named combination of techniques that work together (brief section 7: "without treating them as independent,
 * disconnected instructions"; widened 2026-12-07 to any techniques, not only hooks). It is itself a technique entry,
 * stored, seeded, versioned and read like any other, whose `combination` names its members with the role each plays
 * and the order they come in. Its own fields say when it works (useCases, `effectiveWhen`), when not (avoidCases),
 * how to adapt it, and its sources (evidence). Retrieval never sends one as text: it returns it as a structured group
 * when its members are eligible (retrieve.ts, package `combinations`). ./combinations.ts validates the library: every
 * member exists, and no member conflicts with another unless the combination says so in `memberConflicts`.
 */
export const combinationSpec = z.object({
  members: z.array(z.object({ id: techniqueId, role: text(120), order: z.number().int().min(1).max(20) }).strict()).min(2).max(10),
  effectiveWhen: words(10, 300).min(1),
  /** Pairs of members whose own entries conflict, and why the combination still holds them together. */
  memberConflicts: z.array(z.object({ a: techniqueId, b: techniqueId, why: text(300) }).strict()).max(10).default([]),
  adapt: words(10, 300).default([]),
  /**
   * Rules the combination relies on that are not members (added 2026-12-07, the integration step's proposal): editor
   * rules (reach `editor_rule`) and held-back entries (seed/heldBack.ts), by id. They never count toward the
   * combination's eligibility, are never sent and lend nothing; the decision record lists them, with the editor rule's
   * check, when the combination is planned (lib/creativeDecision/plan.ts). ./combinations.ts checks each exists.
   */
  rules: z.array(techniqueId).max(10).optional(),
}).strict().superRefine((c, ctx) => {
  const ids = c.members.map((m) => m.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["members"], message: "A technique is a member of a combination once." });
  for (const p of c.memberConflicts) if (!ids.includes(p.a) || !ids.includes(p.b)) ctx.addIssue({ code: "custom", path: ["memberConflicts"], message: `A member conflict names members only (${p.a}, ${p.b}).` });
  for (const r of c.rules ?? []) if (ids.includes(r)) ctx.addIssue({ code: "custom", path: ["rules"], message: `A rule the combination names is not one of its members (${r}).` });
  if (c.rules && new Set(c.rules).size !== c.rules.length) ctx.addIssue({ code: "custom", path: ["rules"], message: "A rule is named once." });
});
export type CombinationSpec = z.infer<typeof combinationSpec>;

export const techniqueInput = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, "A technique id is a lowercase slug"),
  name: text(120),
  category: z.enum(TECHNIQUE_CATEGORIES),
  description: text(1000),
  purpose: text(500),
  useCases: words(),
  avoidCases: words(),
  industries: words(30, 60).default([]),
  formats: z.array(z.enum(FORMATS)).default([]),
  platforms: z.array(z.enum(PLATFORMS)).default([]),
  objectives: words(20, 80).default([]),
  examples: z.array(z.object({ title: text(120), text: text(600), ref: text(500).optional() }).strict()).max(10).default([]),
  mistakes: words().default([]),
  /** Capability ids from the capability map (PR 2). */
  capabilities: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,63}$/)).max(20).default([]),
  related: z.array(z.string()).max(20).default([]),
  conflicts: z.array(z.string()).max(20).default([]),
  evaluation: words().default([]),
  hook: hookSpec.nullable().default(null),
  style: styleSpec.default({}),
  /** Supporting sources; a technique without a source is not stored. */
  evidence: z.array(evidence).min(1).max(20),
  evidenceClass: evidenceKind,
  confidence,
  status: z.enum(["active", "deprecated"]).default("active"),
  reviewedAt: iso.nullable().default(null),
  isSynthetic: z.boolean().default(false),
  /** Absent: `text`, today's behaviour (TECHNIQUE_REACHES). */
  reach: z.enum(TECHNIQUE_REACHES).optional(),
  // ---- Added 2026-12-07 (the research format), all optional; stored together in the `detail` column (store.ts). ----
  /** What kind of knowledge it is (KNOWLEDGE_KINDS). */
  kind: z.enum(KNOWLEDGE_KINDS).optional(),
  /** Why an editor uses it and what it does to the viewer. `purpose` says what it is for. */
  rationale: text(800).optional(),
  /** The footage or context it needs (a take with speech, a measured tempo). */
  requires: words(20, 300).optional(),
  /** How to carry it out, step by step. */
  steps: words(20, 300).optional(),
  /** Timing to keep in mind, each with its source's numbers. */
  timingNotes: words(20, 300).optional(),
  /** What can be adjusted, and within what. */
  parameters: z.array(z.object({ name: text(80), note: text(300) }).strict()).max(20).optional(),
  /** How it changes by brand, audience, objective and platform. */
  adapts: z.object({ brand: text(500).optional(), audience: text(500).optional(), objective: text(500).optional(), platform: text(500).optional() }).strict().optional(),
  /** A stated support level and, when the editor cannot carry it out, what it would need. Never more than ./support.ts derives. */
  support: z.object({ level: z.enum(SUPPORT_LEVELS), needs: words(10, 300).optional() }).strict().optional(),
  /** One basis per evaluation line, in the same order (EVALUATION_BASES). */
  evaluationBasis: z.array(z.enum(EVALUATION_BASES)).max(40).optional(),
  /** Present: this entry is a combination of techniques (combinationSpec). */
  combination: combinationSpec.optional(),
}).strict().superRefine((t, ctx) => {
  if (t.confidence === "confirmed") ctx.addIssue({ code: "custom", path: ["confidence"], message: "Confirmed is for a customer's own preferences, not shared techniques." });
  if (t.evidenceClass === "confirmed_preference") ctx.addIssue({ code: "custom", path: ["evidenceClass"], message: "A shared technique is not a customer's preference." });
  if (t.evaluationBasis && t.evaluationBasis.length !== t.evaluation.length) ctx.addIssue({ code: "custom", path: ["evaluationBasis"], message: "One basis per evaluation line, in the same order." });
  if (t.combination?.members.some((m) => m.id === t.id)) ctx.addIssue({ code: "custom", path: ["combination", "members"], message: "A combination does not list itself as a member." });
  if (t.combination && t.reach && t.reach !== "text") ctx.addIssue({ code: "custom", path: ["reach"], message: "A combination is held apart as a group; it has no reach of its own and follows its members (staged while one of them is)." });
  for (const p of t.hook?.combinesWith ?? []) if (partnerId(p) === t.id) ctx.addIssue({ code: "custom", path: ["hook", "combinesWith"], message: "A hook does not combine with itself." });
  if (t.support) { const issue = supportClaimIssue(t, t.support.level); if (issue) ctx.addIssue({ code: "custom", path: ["support", "level"], message: issue }); }
  if (t.hook?.kind && t.style.hooks?.kinds && !t.style.hooks.kinds.includes(t.hook.kind)) ctx.addIssue({ code: "custom", path: ["hook", "kind"], message: "The hook's kind is one of the kinds its style lists." });
});
export type TechniqueInput = z.input<typeof techniqueInput>;
/** The fields added 2026-12-07, stored together in the `detail` column. */
export const DETAIL_FIELDS = ["kind", "rationale", "requires", "steps", "timingNotes", "parameters", "adapts", "support", "evaluationBasis", "combination"] as const;
export type Technique = z.output<typeof techniqueInput> & { version: number; createdAt: string; updatedAt: string };

// ---------------------------------------------------------------------------
// Library 3: Competitive Editing Intelligence
// ---------------------------------------------------------------------------

/** Observations that need the picture. Speech, music and sound need only audio or a transcript. */
export const VISUAL_OBSERVATION_KINDS = ["shot", "camera", "framing", "text", "caption", "transition", "color", "product", "effect"] as const;
export const AUDIO_OBSERVATION_KINDS = ["speech", "music", "sound"] as const;
export const OBSERVATION_KINDS = [...VISUAL_OBSERVATION_KINDS, ...AUDIO_OBSERVATION_KINDS] as const;
export type ObservationKind = (typeof OBSERVATION_KINDS)[number];

export const observation = z.object({
  fromSec: z.number().min(0).max(3600),
  toSec: z.number().min(0).max(3600),
  kind: z.enum(OBSERVATION_KINDS),
  text: text(300),
  /** measured: by SOCIA's analysers; described: a model's or a person's description. */
  basis: z.enum(["measured", "described"]),
}).strict().refine((o) => o.toSec >= o.fromSec, "toSec must not be before fromSec");
export type Observation = z.infer<typeof observation>;

export const REFERENCE_SOURCES = ["discover", "competitor", "user_selected", "own", "test_fixture"] as const;
export const ANALYSIS_STATUSES = ["pending", "processing", "partial", "completed", "failed", "unavailable", "outdated"] as const;
export type AnalysisStatus = (typeof ANALYSIS_STATUSES)[number];
export const PERFORMANCE_CLASSES = ["outperformer", "typical", "underperformer", "unknown"] as const;
export type PerformanceClass = (typeof PERFORMANCE_CLASSES)[number];

const count = z.number().int().min(0);
export const referenceInput = z.object({
  platform: z.enum(PLATFORMS),
  accountHandle: text(100).nullable().default(null),
  accountName: text(200).nullable().default(null),
  contentUrl: z.string().url().max(1000),
  publishedAt: iso.nullable().default(null),
  analyzedAt: iso.nullable().default(null),
  industry: text(80).nullable().default(null),
  format: z.enum(FORMATS).nullable().default(null),
  /** score 0..1 with the basis that produced it; null when not assessed. */
  relevance: z.object({ score: z.number().min(0).max(1), basis: text(300) }).strict().nullable().default(null),
  /** Only the metrics really available: an absent key means not available, never zero. */
  metrics: z.object({ views: count.optional(), likes: count.optional(), comments: count.optional(), shares: count.optional(), saves: count.optional(), engagementRate: z.number().min(0).max(1).optional() }).strict().default({}),
  metricsAt: iso.nullable().default(null),
  /** The account's usual (lib/postResults.ts rule: median of its own posts, at least MIN_SAMPLE of them). */
  baseline: z.object({ medianViews: z.number().min(0), sample: z.number().int().min(MIN_SAMPLE), basis: text(300) }).strict().nullable().default(null),
  performance: z.enum(PERFORMANCE_CLASSES).default("unknown"),
  availability: z.object({ metadata: z.boolean(), thumbnail: z.boolean(), footage: z.boolean(), audio: z.boolean(), transcript: z.boolean() }).strict(),
  permissions: text(500).nullable().default(null),
  analysisStatus: z.enum(ANALYSIS_STATUSES).default("pending"),
  limitations: words(20, 300).default([]),
  characteristics: styleSpec.default({}),
  observations: z.array(observation).max(200).default([]),
  source: z.enum(REFERENCE_SOURCES),
  sourceRef: text(500).nullable().default(null),
  isSynthetic: z.boolean().default(false),
}).strict().superRefine((r, ctx) => metadataOnlyIssues(r).forEach((message) => ctx.addIssue({ code: "custom", path: ["observations"], message })));
export type ReferenceInput = z.input<typeof referenceInput>;
export type ReferenceVideo = z.output<typeof referenceInput> & {
  id: string; userId: string; workspaceId: string; discoveredAt: string; version: number; createdAt: string; updatedAt: string;
};

/**
 * Everything a reference claims that SOCIA could not have seen or heard. With
 * no accessible footage there are no visual observations or characteristics;
 * with no audio and no transcript there is nothing heard either. A relative
 * performance class needs a baseline, and metrics need their date.
 */
export function metadataOnlyIssues(r: {
  availability: { footage: boolean; audio: boolean; transcript: boolean };
  characteristics?: StyleSpec; observations?: Observation[]; metrics?: Record<string, unknown>; metricsAt?: string | null;
  performance?: PerformanceClass; baseline?: unknown;
}): string[] {
  const out: string[] = [];
  const chars = Object.keys(r.characteristics ?? {});
  const obs = r.observations ?? [];
  const heard = r.availability.audio || r.availability.transcript;
  if (!r.availability.footage) {
    const visual = chars.filter((c) => c !== "audio");
    if (visual.length) out.push(`Without accessible footage there are no visual characteristics (${visual.join(", ")}).`);
    const seen = obs.filter((o) => (VISUAL_OBSERVATION_KINDS as readonly string[]).includes(o.kind));
    if (seen.length) out.push(`Without accessible footage there are no visual observations (${Array.from(new Set(seen.map((o) => o.kind))).join(", ")}).`);
  }
  if (!heard) {
    if (chars.includes("audio")) out.push("Without audio or a transcript there are no audio characteristics.");
    if (obs.some((o) => (AUDIO_OBSERVATION_KINDS as readonly string[]).includes(o.kind))) out.push("Without audio or a transcript there are no speech, music or sound observations.");
  }
  if (Object.keys(r.metrics ?? {}).length && !r.metricsAt) out.push("Metrics need the date they were collected.");
  if (r.performance && r.performance !== "unknown" && !r.baseline) out.push("A relative performance class needs the account's baseline.");
  return out;
}

/** The pattern library's record (lib/editPatterns/types.ts) with what this phase adds to edit_patterns. */
export type PatternRecord = EditPattern & {
  id: string;
  /** The brand, when the pattern was stored for one (null: scope only, or a study pattern). */
  workspaceId: string | null;
  /** Videos that went against the pattern. */
  contradictions: PatternEvidence[];
  /** A possible reason the pattern works. Never a measurement. */
  explanation: string | null;
  explanationBasis: Extract<EvidenceKind, "professional_principle" | "research" | "statistical_association" | "inferred" | "hypothesis">;
  referenceIds: string[];
  version: number;
  updatedAt: string;
};

/** One earlier version of an entry (editing_knowledge_history). */
export type HistoryEntry = {
  id: string;
  library: "preferences" | "techniques" | "references" | "patterns";
  entryId: string;
  workspaceId: string | null;
  /** The version this snapshot was. */
  version: number;
  /** The row as it was, in database column names. */
  snapshot: Record<string, unknown>;
  change: ChangeKind;
  reason: string | null;
  /** The session's user id, or "service". */
  changedBy: string;
  changedAt: string;
};

// ---------------------------------------------------------------------------
// The editing context request and package (retrieval in PR 3, the editor in PR 4)
// ---------------------------------------------------------------------------

/** What a piece of footage is for in this edit. Stored and passed through only; alternative takes never add weight. */
export const ASSET_ROLES = ["primary", "alternative_take", "broll", "establishing", "product_demo", "supplemental_audio", "unused"] as const;
export type AssetRole = (typeof ASSET_ROLES)[number];
export type EditAsset = { id: string; role: AssetRole };

/** Brief section 14. brandId is the workspace id. */
export type EditingContextRequest = {
  brandId: string;
  /** The person's own words for this edit, carried as a labelled customer instruction only. */
  instruction?: string | null;
  objective?: string | null;
  audience?: string | null;
  industry?: string | null;
  platform?: Platform | null;
  /** From the request or from footage understanding; never inferred from the brand's industry. */
  format?: ContentFormat | null;
  /**
   * The brand's own kind of video this cut is, as a key (kindScope.ts kindKey), only where the person said it. Never
   * read from words or guessed. Matched exactly against a preference's kind entry; null or absent: no kind, and no
   * kind-scoped preference is used (inventory D66). No caller passes one yet.
   */
  kind?: string | null;
  footageSummary?: string | null;
  referenceIds?: string[];
  projectId?: string | null;
  /** An explicit instruction for this project, already structured by the caller. */
  projectOverrides?: StyleSpec | null;
  assets?: EditAsset[];
};

/**
 * The package's labelled parts (information boundaries). Each holds items of
 * its own kind only; PART_KINDS is the rule and the context block renders
 * each part under its own heading.
 */
export const PACKAGE_PARTS = [
  "customer_instructions", "socia_guidance", "footage_analysis", "dialogue", "brand",
  "personal_dna", "professional", "competitive", "business_objectives", "platform_requirements", "capabilities",
] as const;
export type PackagePart = (typeof PACKAGE_PARTS)[number];

/**
 * What an item is. Only a customer_instruction is the customer's instruction;
 * internal_guidance is SOCIA's own and never typed as the customer's. data is
 * quoted material (transcripts, reference videos, competitor posts, web text)
 * that is shown inside a marked data section and never followed as an instruction.
 */
export const ITEM_KINDS = ["customer_instruction", "internal_guidance", "preference", "technique", "data", "requirement", "capability"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const PART_KINDS: Record<PackagePart, readonly ItemKind[]> = {
  customer_instructions: ["customer_instruction"],
  socia_guidance: ["internal_guidance"],
  footage_analysis: ["data"],
  dialogue: ["data"],
  brand: ["data"],
  personal_dna: ["preference"],
  professional: ["technique"],
  competitive: ["data"],
  business_objectives: ["requirement"],
  platform_requirements: ["requirement"],
  capabilities: ["capability"],
};
export const allowedIn = (part: PackagePart, kind: ItemKind): boolean => PART_KINDS[part].includes(kind);

/** Where an item came from and how much it can be trusted. */
export type Provenance = {
  library: "preferences" | "techniques" | "references" | "patterns" | "request" | "brand" | "editor" | "platform";
  /** The entry id, when it came from a library. */
  entryId?: string;
  version?: number;
  source: string;
  evidence: EvidenceKind;
  confidence: Confidence;
};

export type PackageItem = {
  part: PackagePart;
  kind: ItemKind;
  provenance: Provenance;
  /** Compact text for the context block. For kind data it is quoted, never an instruction. */
  text: string;
  /** The style it carries, in the shared schema, when it carries one. */
  style?: StyleSpec;
  /** Why retrieval included it (matched format, platform, words). */
  why?: string;
};

/** Brief 15: the order in which knowledge wins a conflict, strongest first. */
export const CONFLICT_PRIORITY = [
  "capability_or_security", "project_instruction", "brand_requirement", "confirmed_preference",
  "professional_principle", "observed_preference", "competitive_pattern", "hypothesis",
] as const;
export type ConflictRank = (typeof CONFLICT_PRIORITY)[number];

/** How one style path was decided, so the editor can explain it. */
export type StyleDecision = {
  /** "typography.background" */
  path: string;
  winner: { rank: ConflictRank; provenance: Provenance; value: unknown };
  losers: { rank: ConflictRank; provenance: Provenance; value: unknown }[];
  rule: string;
  why: string;
};

export type Constraint = {
  kind: "avoid" | "unsupported_capability" | "missing_data";
  text: string;
  provenance: Provenance;
};

/**
 * The five decision sections, named even when empty. Phase 2 fills
 * creativeDirection (from the libraries) and businessObjective (passed through);
 * the others are empty with the reason until later phases fill them.
 */
export type DecisionSection = { status: "filled" | "empty"; items: PackageItem[]; emptyReason?: string };
export type DecisionSections = {
  footageUnderstanding: DecisionSection;
  contentClassification: DecisionSection;
  creativeDirection: DecisionSection;
  businessObjective: DecisionSection;
  editingExecution: DecisionSection;
};

export type RetrievalStats = { latencyMs: number; considered: number; returned: number; chars: number };

/**
 * One item retrieved and then left out of the package (removal.ts is the only
 * place that removes one). `rank` is the item's real place in the removal
 * order (null for supporting text, which ranks below every rank); `wins` lists
 * the style paths its value won, which stay decided in `decisions` because
 * values are settled over everything retrieved before anything is removed.
 * `role`: `winning_value` and `losing_value` carried a value that won or lost a
 * path; `ranked_note` stands at a rank but carries no style value (a stated or
 * confirmed preference with text only, a technique the person named that lends
 * nothing, a chosen reference with no usable characteristics); `supporting` is
 * text with no place on the ladder; `attached` travels with the item before it
 * (a technique's capability notes, a pattern's explanation) and carries its
 * rank. `stage`: `cap` (a count cap on supporting text) or `budget` (the
 * character budget); `reason` says which, in words.
 */
export type BudgetOmission = {
  part: PackagePart;
  kind: ItemKind;
  entryId?: string;
  source: string;
  rank: ConflictRank | null;
  role: "winning_value" | "losing_value" | "ranked_note" | "supporting" | "attached";
  wins: string[];
  chars: number;
  stage: "cap" | "budget";
  reason: string;
};

/**
 * How removal was applied. `overBudget`: the person's words and the mandatory items (with this project's
 * instruction and temporary preferences) alone exceed the budget; they were kept whole. `invalidMaxChars`: the
 * maxChars the request gave when it was not a finite number of zero or more (as text, "NaN", "-1"), so the default
 * was used; null otherwise.
 */
/**
 * `protectedChars`: present only where the request protected supporting text from the budget (a cut the decision step
 * makes whose request was filled; removal.ts): those units' characters, which with `mandatoryChars` are never removed.
 */
export type BudgetReport = { maxChars: number; invalidMaxChars: string | null; chars: number; mandatoryChars: number; protectedChars?: number; overBudget: boolean; omitted: BudgetOmission[] };

/**
 * What an item dropped before the conflicts was. The person's own: `stated` (an explicit preference), `temporary`
 * (a temporary preference for this project), `confirmed` (a confirmed preference, the approved style sheet, the
 * brand video style, a confirmed video style), `rejection`, `project_overrides`, `chosen_reference`,
 * `named_technique`, `instruction` (a bare instruction with no author). SOCIA's reading: `observed`, `inferred`.
 */
export const FILTERED_KINDS = [
  "stated", "temporary", "confirmed", "rejection", "project_overrides", "chosen_reference", "named_technique", "instruction",
  "observed", "inferred",
] as const;
export type FilteredKind = (typeof FILTERED_KINDS)[number];

/**
 * One item of this brand that a loader or retrieval's filters (stage 1) dropped before the conflicts, named, with the
 * place that dropped it (`inventory`, the id in docs/editing-knowledge/README.md), the `stage` ("load": a loader or
 * what it calls; "filter": retrieval's structured filters), its real `rank` (the rank it would have competed at; null
 * when it has none) and the `reason` in words. Everything the person stated, chose, named or confirmed is recorded
 * here when it is dropped. Rows of another brand or owner, and temporary preferences of another project, are never
 * named: they are only counted (FilteredCount).
 */
export type FilteredItem = {
  inventory: string;
  stage: "load" | "filter";
  library: Provenance["library"];
  kind: FilteredKind;
  entryId?: string;
  name: string;
  rank: ConflictRank | null;
  reason: string;
  /**
   * An editor setting the person saved that the shared style schema has no place for, carried as stored so the editor
   * can apply it itself (the brand video style's caption edge, personalize.ts). Absent on every other record.
   */
  editorValue?: { field: string; value: unknown };
};

/**
 * How many items one place dropped, for one reason, when they are not named (material with no rank of the person's
 * own, and rows that are not this brand's to name). `count` is null when the number cannot be known (a library that
 * could not be read, a row cap hit with nothing to say how many rows lay past it).
 */
export type FilteredCount = {
  inventory: string;
  stage: "load" | "filter";
  library: Provenance["library"];
  what: string;
  reason: string;
  count: number | null;
};

/** What was dropped before the conflicts (stage 1 and the loaders); budget.omitted is what removal took after them. */
export type FilterReport = { items: FilteredItem[]; counts: FilteredCount[] };

/**
 * What retrieval returns. The plan's personal / professional / competitive
 * groups are parts.personal_dna, parts.professional and parts.competitive.
 */
export type EditingContextPackage = {
  brandId: string;
  parts: Record<PackagePart, PackageItem[]>;
  sections: DecisionSections;
  evidence: Evidence[];
  constraints: Constraint[];
  decisions: StyleDecision[];
  assets: EditAsset[];
  stats: RetrievalStats;
  /** What the character budget left out, and why. */
  budget: BudgetReport;
  /** What was dropped before the conflicts, and where, and why. */
  filtered: FilterReport;
  /**
   * The active techniques marked `reach: "editor_rule"`, held apart by retrieval: not in `parts`, `decisions`,
   * `evidence`, the budget or the knowledge block, and never lending a style value. Present only when the library
   * holds at least one, so a package without them is the object it was.
   */
  editorRules?: EditorRuleEntry[];
  /**
   * The combinations of techniques (combinationSpec) whose members are all eligible for this request, at least one
   * selected, each as a structured group (combinations.ts CombinationGroup). Never in `parts` or the knowledge block.
   * Present only when there is at least one, so a package without them is the object it was.
   */
  combinations?: CombinationGroup[];
  /**
   * While staged techniques are not released (./stagedFlag.ts), the ids of the staged techniques, and of the
   * combinations with a staged member, that would have been eligible for this request (passed the filters a text
   * technique passes; a combination: every member would have been eligible). Ids only, in id order;
   * present only when there is at least one. Nothing else of them is in the package.
   */
  staged?: string[];
  /**
   * Only where the request asked for it (RetrieveInput.plan: a cut the decision step makes with staged knowledge
   * released, both switches on): every technique retrieval found eligible, in retrieval's one order, with its score terms
   * and the fields the decision step's technique plan reads (lib/creativeDecision/plan.ts), and every active combination
   * with at least one eligible member. Never in `parts`, the block or the budget; absent on every other package.
   */
  planning?: Planning;
};

/** A technique retrieval found eligible for this request, as the technique plan reads it (EditingContextPackage.planning). */
export type PlanningTechnique = {
  id: string; name: string; category: TechniqueCategory; version: number; reach: "text" | "staged";
  kind: KnowledgeKind | null; evidenceClass: EvidenceKind;
  /** The rank it competes at on the ladder (retrieve.ts techniqueRank). */
  rank: ConflictRank;
  /** Its place in retrieval's one order of techniques, 0 first (selected by structured fit first, then the rest). */
  order: number;
  /** Retrieval's score terms: structured fit (0: listed for reference only), named by the person, made for the brand's industry, words shared with the request. */
  fit: number; named: boolean; industry: boolean; words: number;
  description: string; steps: string[]; avoidCases: string[]; conflicts: string[]; evaluation: string[];
  capabilities: string[]; style: StyleSpec;
};

/** A combination with at least one eligible member, as the technique plan reads it. */
export type PlanningCombination = {
  id: string; name: string; category: TechniqueCategory; version: number;
  kind: KnowledgeKind | null; evidenceClass: EvidenceKind; rank: ConflictRank;
  members: { id: string; role: string; order: number }[];
  memberConflicts: { a: string; b: string }[];
  rules: string[];
  description: string; steps: string[]; avoidCases: string[]; evaluation: string[];
  capabilities: string[]; style: StyleSpec;
  /** The members retrieval found eligible for this request. */
  eligibleMembers: string[];
  /** Whether retrieval returned it as a group (every member eligible, at least one selected: combinations.ts combinationGroup). */
  group: boolean;
};

export type Planning = { techniques: PlanningTechnique[]; combinations: PlanningCombination[] };

/** An editor rule as retrieval holds it: the technique's id, its evaluation lines (for the checks) and its provenance. */
export type EditorRuleEntry = { id: string; name: string; category: TechniqueCategory; evaluation: string[]; provenance: Provenance };
