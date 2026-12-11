// Builds and reads the decision record (./types.ts; docs/editor/CREATIVE_DECISIONS.md section 17). Pure.
//
// decisionRecordFrom builds the record a cut can carry today, from what today's code already has: the editing
// context package (lib/editingKnowledge/retrieve.ts), what the knowledge block left out (contextBlock.ts), what
// personalizeEdl did with the package, and which style reader ran. No decision step exists yet, so the record is
// partial and says so (`madeBy: "separate_readers"`, inputs and executions it cannot know as `unknown` or
// `not_recorded`). It reads the package's structure only: the text of an item (the person's words, a transcript, a
// reference's breakdown) is never read here, only counted. Style values are scrubbed against the style schema
// (scrubValue): free text never reaches the record.
//
// readDecision reads a stored record tolerantly: absent, too large, malformed or of an unknown version reads as null.
//
// It imports only types from the rest of lib/editingKnowledge, and the style schema (whose imports are clean): those
// other modules' imports reach server code, and the learning and evaluation work import this file
// (./boundary.test.ts). The few facts it needs of conflicts.ts and personalize.ts are read from their output, and
// ./record.test.ts checks each against the real functions and the real sentences.

import { styleSpec } from "@/lib/editingKnowledge/style";
import type { PersonalizeChange, PersonalizeSkip } from "@/lib/editingKnowledge/personalize";
import type { ConflictRank, EditingContextPackage, PackagePart, Provenance, StyleDecision } from "@/lib/editingKnowledge/types";
import {
  cutDecisionSchema, DECISION_VERSION, jsonChars, LIMITS, rankIndex, RECORD_MAX_CHARS, VALUE_MAX_CHARS,
  type Classification, type CutDecision, type DecisionCost, type DecisionInput, type Direction, type Execution, type InputRead, type LostBecause, type NotReadReason, type PropertyDecision, type UnsupportedAsk,
} from "./types";

/** The brief's parts, read for whether each is there; their words are never read. */
type BriefPresence = { prompt?: string | null; expanded?: string | null; chosen?: string | null; guide?: string | null } | null | undefined;
/** Where a line of the knowledge block came from (contextBlock.ts LineSource), for the lines it left out. */
type BlockOmitted = { from: { part?: string; entryId?: string; path?: string } };

export type DecisionRecordArgs = {
  /** The cut's brief (EdlBrief or BriefParts); null for a cut nobody asked for in words (a suggested post). */
  brief?: BriefPresence;
  /** The editing context package the cut read; null or absent where none was read. */
  pkg?: EditingContextPackage | null;
  /** Why no package was read, where `pkg` is null and that is known: knowledge off, retrieval timed out or failed. */
  knowledgeNotRead?: Exclude<NotReadReason, "unknown">;
  /** What the knowledge block left out for its size (cut.ts CutKnowledge.blockRecord, contextBlock.ts `omitted`). */
  block?: { omitted: readonly BlockOmitted[] } | null;
  /** What personalizeEdl did with the package; null where it did not run on this cut. */
  personalized?: { changes: PersonalizeChange[]; skipped: PersonalizeSkip[] } | null;
  /** Paths personalizeEdl reports it applied and the cut already had (no change). Today it reports none; absent: none. */
  unchanged?: readonly string[];
  /**
   * Whether the cut is a post SOCIA suggested (buildOpportunity: the brand's confirmed length is held where the cut is
   * shaped) or one made from a brief (buildFromBrief: never held to it; the model reads it as knowledge). Absent: read
   * from `brief` (null: suggested; a brief: from a brief; absent: not known, and the length's execution is not_recorded).
   */
  madeFrom?: "brief" | "suggested";
  /** The person chose this cut's look (a reference, a ready-made style), so the brand's preferences were not applied over it. */
  lookKept?: boolean;
  /** The editing style the cut was made in and what it rested on (profiles.ts StylePick); only its id and basis are read. */
  style?: { id: string; basis?: "asked" | "footage" | "niche" | "default" } | null;
  /** The editing model's house genre for the cut (Edl.genre). */
  genre?: string | null;
  /** The clips whose understanding the cut read. */
  footageClips?: number | null;
  /** Whether the brand context went to the model (AccountContext.brand); absent: not known. */
  brandRead?: boolean;
  direction?: Direction | null;
  cost?: DecisionCost;
};

// ---------------------------------------------------------------------------
// Free text: found from the style schema, never copied
// ---------------------------------------------------------------------------

/** What stands in for a string the schema lets hold free text: that there was one, and its length. */
export type TextMarker = { text: true; chars: number };
const marker = (s: string): TextMarker => ({ text: true, chars: s.length });
/** What stands in for a value too large to keep (over VALUE_MAX_CHARS once scrubbed). */
export type TooLarge = { tooLarge: true };

// The zod internals read here (`_zod.def`) are zod 4's; record.test.ts checks the walk finds every free-text leaf.
type Def = { type: string; innerType?: unknown; in?: unknown; shape?: Record<string, unknown>; element?: unknown; options?: unknown[]; entries?: Record<string, unknown>; values?: unknown[]; checks?: { _zod: { def: { check?: string; format?: string } } }[] };
type Schema = { _zod: { def: Def }; safeParse: (v: unknown) => { success: boolean } };
const defOf = (s: unknown): Def => (s as Schema)._zod.def;
const WRAPPERS = new Set(["optional", "nullable", "default", "prefault", "readonly", "catch", "nonoptional", "lazy"]);
function unwrap(s: unknown): unknown {
  for (let i = 0; i < 20 && s; i++) {
    const d = defOf(s);
    if (WRAPPERS.has(d.type)) s = d.innerType;
    else if (d.type === "pipe") s = d.in;
    else return s;
  }
  return s;
}
/** A string schema that holds no free text: an enum, a literal, or a string held to a pattern (a hex colour). */
function closedString(s: unknown): boolean {
  const d = defOf(s);
  if (d.type === "enum" || d.type === "literal") return true;
  return d.type === "string" && (d.checks ?? []).some((c) => c._zod.def.format === "regex" || c._zod.def.check === "regex");
}
/** Whether this string may be kept where `s` is its schema: closed, and the value is one the schema accepts. */
function keepString(s: unknown, v: string): boolean {
  if (!s) return false;
  const u = unwrap(s);
  const d = defOf(u);
  if (d.type === "union") return (d.options ?? []).some((o) => keepString(o, v));
  return closedString(u) && (u as Schema).safeParse(v).success;
}

const IDENT = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
/**
 * A style value with every string the schema lets hold free text replaced by a TextMarker, at any depth, lists
 * included. Enumerated words, numbers, booleans and hex colours are kept. Where the schema says nothing (no schema,
 * a key it does not name), every string is replaced and a key that is not a plain identifier is left out.
 */
function scrub(s: unknown, v: unknown, depth = 0): unknown {
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return keepString(s, v) ? v : marker(v);
  if (depth > 12) return null;
  const u = s ? unwrap(s) : null;
  const d = u ? defOf(u) : null;
  if (Array.isArray(v)) {
    const el = d?.type === "array" ? d.element : null;
    return v.slice(0, 50).map((x) => scrub(el, x, depth + 1));
  }
  if (typeof v === "object") {
    // A union of objects: the first option that accepts the value describes it, else none does.
    const obj = d?.type === "union" ? (d.options ?? []).map(unwrap).find((o) => defOf(o).type === "object" && (o as Schema).safeParse(v).success) : u;
    const shape = obj && defOf(obj).type === "object" ? defOf(obj).shape ?? null : null;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 50)) {
      if (x === undefined) continue;
      if (shape && Object.hasOwn(shape, k)) out[k] = scrub(shape[k], x, depth + 1);
      else if (IDENT.test(k)) out[k] = scrub(null, x, depth + 1);
    }
    return out;
  }
  return null;
}

/** The schema of a style path ("captions.placement"), or null for a path the schema does not have. */
function schemaAt(path: string): unknown {
  const [section, leaf, ...rest] = path.split(".");
  if (!section || !leaf || rest.length) return null;
  const sec = (styleSpec.shape as Record<string, unknown>)[section];
  if (!sec) return null;
  const obj = unwrap(sec);
  return defOf(obj).type === "object" ? defOf(obj).shape?.[leaf] ?? null : null;
}

const fit = (v: unknown): unknown => (jsonChars(v, VALUE_MAX_CHARS) <= VALUE_MAX_CHARS ? v : ({ tooLarge: true } satisfies TooLarge));

/** A decision's value at a style path, scrubbed, with `{ avoid: <value> }` scrubbed inside. */
export function scrubValue(path: string, v: unknown): unknown {
  const s = schemaAt(path);
  if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && "avoid" in v) return fit({ avoid: scrub(s, (v as { avoid: unknown }).avoid) });
  return fit(scrub(s, v));
}

/**
 * The editor's own field values (personalize.ts `from`, `to`): ids, slot words, hex colours, booleans, numbers. A
 * string that is not a short word of the editor's kind is replaced; a cut's key words are said in its footage, so
 * the record keeps how many there are (`{ keyWords: n }`), never the words.
 */
export function scrubEditorValue(field: string, v: unknown): unknown {
  const word = (x: string) => (/^[#A-Za-z0-9_-]{1,24}( [a-z]{1,12})?$/.test(x) ? x : marker(x));
  const walk = (x: unknown, depth: number): unknown => {
    if (x === null || typeof x === "boolean") return x;
    if (typeof x === "number") return Number.isFinite(x) ? x : null;
    if (typeof x === "string") return word(x);
    if (depth > 6) return null;
    if (Array.isArray(x)) return x.slice(0, 50).map((y) => walk(y, depth + 1));
    if (typeof x === "object") return Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([k, y]) => y !== undefined && IDENT.test(k)).slice(0, 50).map(([k, y]) => [k, k === "emphasis" && Array.isArray(y) ? { keyWords: y.length } : walk(y, depth + 1)]));
    return null;
  };
  if (Array.isArray(v) && /(^|, )emphasis($|,)/.test(field)) return { keyWords: v.length };
  return fit(walk(v ?? null, 0));
}

// ---------------------------------------------------------------------------
// Sources: SOCIA's own fixed words only
// ---------------------------------------------------------------------------

/** What stands in for a source in words that is not one of SOCIA's own fixed sources. */
export const SOURCE_NOT_KEPT = "source not kept";

/**
 * SOCIA's own fixed sources: retrieve.ts's for the request, the brand and the platform, existingStyle.ts's for the
 * brand's saved and read styles, personalize.ts's caption edge, and lib/editingDna/answers.ts DECISION_SOURCE (copied:
 * that module's imports reach server code; record.test.ts checks the copy).
 */
export const FIXED_SOURCES: ReadonlySet<string> = new Set([
  "Confirmed in My Editing Style", "Rejected in My Editing Style", "Added in My Editing Style", "Changed in My Editing Style",
  "the person's own words for this video", "settings the person chose for this video", "explicit instruction for this project, structured by the caller",
  "business objective as given in the request", "the platform this edit is for, as given in the request", "the request's brand fields",
  "footage understanding as given in the request", "transcript of the footage", "SOCIA's own guidance", "a technique the person named",
  "a reference the person chose for this edit", "SOCIA editing knowledge",
  "brand video style saved by the owner or an Admin", "brand video style saved by the owner or an Admin (caption edge)",
  "style sheet approved by the person", "video style confirmed by the person", "video style read from the account's own Reels, not confirmed",
  "ffmpeg scene cuts and lengths of the account's own Reels",
  // The decision step's own (lib/creativeDecision/decide.ts ASK_PROVENANCE).
  "the person's own words for this video, as the editing model read them",
]);
/** Sources SOCIA builds from ids and fixed words (retrieve.ts, conflicts.ts, existingStyle.ts). */
const FIXED_SOURCE_FORMS: readonly RegExp[] = [
  /^capability map: [a-z][a-z0-9_]{1,63}( \([\w./:,;[\] -]{1,200}\))?$/,
  /^(discover|competitor|user_selected|own|test_fixture) reference( \(synthetic test record\))?$/,
  /^(study|scan|results) pattern [\w.:-]{1,120}(, explanation)?$/,
  /^brand_detail\.[A-Za-z0-9_.]{1,120}( \((approved \d{4}-\d{2}-\d{2}|textBox, font|font, text|averages over the account's own Reels)\))?$/,
];
/** A source as stored: kept where it is one of SOCIA's own, else SOURCE_NOT_KEPT (a library entry is still found by its id). */
export function keptSource(source: string): string {
  return FIXED_SOURCES.has(source) || FIXED_SOURCE_FORMS.some((r) => r.test(source)) ? source : SOURCE_NOT_KEPT;
}

/** A provenance as stored: only the schema's fields, the source only where it is SOCIA's own. */
const prov = (p: Provenance): Provenance => ({ library: p.library, ...(p.entryId !== undefined ? { entryId: p.entryId.slice(0, 200) } : {}), ...(p.version !== undefined ? { version: p.version } : {}), source: keptSource(p.source), evidence: p.evidence, confidence: p.confidence });

// ---------------------------------------------------------------------------
// What was read
// ---------------------------------------------------------------------------

const has = (s: string | null | undefined) => Boolean(s?.trim());
const read = (count: number, unit: InputRead["unit"]): InputRead => ({ status: count > 0 ? "present" : "absent", count, unit });
const UNKNOWN: InputRead = { status: "unknown", count: null, unit: null };

/** Which package parts each input counts. */
const PARTS: Partial<Record<DecisionInput, PackagePart[]>> = {
  instruction: ["customer_instructions"],
  guidance: ["socia_guidance"],
  footage: ["footage_analysis", "dialogue"],
  brand: ["brand"],
  personal_dna: ["personal_dna"],
  professional: ["professional"],
  competitive: ["competitive"],
  objective: ["business_objectives"],
  platform: ["platform_requirements"],
  capabilities: ["capabilities"],
};

function inputsFrom(a: DecisionRecordArgs): CutDecision["inputs"] {
  const pkg = a.pkg ?? null;
  const NOT_READ: InputRead = { status: "not_read", count: null, unit: null, ...(a.knowledgeNotRead ? { notRead: a.knowledgeNotRead } : {}) };
  const count = (k: DecisionInput) => (PARTS[k] ?? []).reduce((n, p) => n + (pkg?.parts[p]?.length ?? 0), 0);
  const fromPkg = (k: DecisionInput): InputRead => (pkg ? read(count(k), "items") : NOT_READ);
  // The brief is read by every cut made from one, with or without the package; without a brief nothing was asked.
  const briefParts = (keys: ("prompt" | "expanded" | "chosen" | "guide")[]): InputRead => (a.brief === undefined ? UNKNOWN : read(keys.filter((k) => has(a.brief?.[k])).length, "parts"));
  return {
    instruction: pkg ? fromPkg("instruction") : briefParts(["prompt", "chosen"]),
    guidance: pkg ? fromPkg("guidance") : briefParts(["expanded", "guide"]),
    footage: typeof a.footageClips === "number" ? read(a.footageClips, "clips") : pkg ? fromPkg("footage") : UNKNOWN,
    brand: pkg ? fromPkg("brand") : a.brandRead === undefined ? UNKNOWN : a.brandRead ? { status: "present", count: 1, unit: "items" } : read(0, "items"),
    personal_dna: fromPkg("personal_dna"),
    professional: fromPkg("professional"),
    competitive: fromPkg("competitive"),
    objective: pkg ? fromPkg("objective") : UNKNOWN,
    platform: pkg ? fromPkg("platform") : UNKNOWN,
    capabilities: fromPkg("capabilities"),
  };
}

/**
 * The inputs with what the package's budget left out made plain (decide.ts decidedRecord, the decision step only): an
 * input the package read none of because every item of it was left out for length is `left_out` with how many, not
 * `absent`; one with some kept says how many more were left out (`leftOut`). Counted from budget.omitted's budget stage
 * (a count cap on supporting text is not length). Unchanged where nothing was left out for length.
 */
export function withLeftOut(inputs: CutDecision["inputs"], pkg: EditingContextPackage | null | undefined): CutDecision["inputs"] {
  const omitted = (pkg?.budget?.omitted ?? []).filter((o) => o.stage === "budget");
  if (!omitted.length) return inputs;
  const out = { ...inputs };
  for (const [k, parts] of Object.entries(PARTS) as [DecisionInput, PackagePart[]][]) {
    const n = omitted.filter((o) => parts.includes(o.part)).length;
    const r = out[k];
    if (!n || !r || (r.status !== "present" && r.status !== "absent") || r.unit !== "items") continue;
    out[k] = r.status === "absent" ? { status: "left_out", count: n, unit: "items" } : { ...r, leftOut: n };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ranks, losers, and what the editor did
// ---------------------------------------------------------------------------

// conflicts.ts writes each source in a decision's `why` as "<label> (<rank in words>)", with ", rejected by the
// customer" inside the brackets where a rejection struck it: the winner first, then every loser in `losers` order.
// These are its words for the ranks; a test checks each against resolveConflicts' own output.
export const RANK_WORDS: Record<ConflictRank, string> = {
  capability_or_security: "editor capability",
  project_instruction: "explicit instruction for this project",
  brand_requirement: "brand requirement",
  confirmed_preference: "confirmed preference",
  professional_principle: "professional principle",
  observed_preference: "observed preference",
  competitive_pattern: "competitive reference",
  hypothesis: "unconfirmed hypothesis",
};
const RANK_MARK = new RegExp(`\\((${Object.values(RANK_WORDS).join("|")})(, rejected by the customer)?\\)`, "g");

/** personalize.ts APPLIED_RANKS (copied: that module's imports reach server code; record.test.ts checks the copy). */
export const APPLIED_RANKS: readonly ConflictRank[] = ["project_instruction", "confirmed_preference"];

/** conflicts.ts decidedByRejection: every source had the rejected value, so the winner is `{ avoid }` under the rejection's rule. */
export function decidedByRejection(d: Pick<StyleDecision, "winner" | "rule">): boolean {
  const v = d.winner.value;
  return !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && "avoid" in v && d.rule.endsWith("The customer rejected this value.");
}

/**
 * Why each loser of a decision lost, in `losers` order, read from the ranks: a stronger source loses only to a
 * rejection (conflicts.ts: the first live candidate wins), a weaker one to the stronger winner. Only a loser at the
 * winner's own rank needs more: it lost by order unless a rejection struck it. Where the decision's sentence says no
 * source was rejected, that is certain; where it says one was, the sentence's marks are read for that loser alone and,
 * if they do not line up (a name with brackets in it), the answer is `unknown`, never a guess.
 */
export function lostBecause(d: StyleDecision): LostBecause[] {
  if (d.winner.rank === "capability_or_security") return d.losers.map(() => "editor_cannot");
  if (decidedByRejection(d)) return d.losers.map(() => "rejected");
  const w = rankIndex(d.winner.rank);
  const anyRejected = d.why.includes(", rejected by the customer)");
  let marks: RegExpMatchArray[] | null = null;
  const struck = (i: number): boolean | null => {
    marks ??= Array.from(d.why.matchAll(RANK_MARK));
    const lined = marks.length === d.losers.length + 1 && marks[0][1] === RANK_WORDS[d.winner.rank] && d.losers.every((l, k) => marks![k + 1][1] === RANK_WORDS[l.rank]);
    return lined ? Boolean(marks[i + 1][2]) : null;
  };
  return d.losers.map((l, i) => {
    const r = rankIndex(l.rank);
    if (r < w) return "rejected";
    if (r > w) return "lower_rank";
    if (!anyRejected) return "same_rank_order";
    const hit = struck(i);
    return hit === null ? "unknown" : hit ? "rejected" : "same_rank_order";
  });
}

/**
 * Every sentence personalizeEdl can skip a path with, and what it means for the decision. record.test.ts extracts
 * every skip sentence from personalize.ts and fails on one that matches no entry here, or more than one, so a new
 * sentence is sorted on purpose; at run time one that matches none is `not_recorded`, never a guess.
 */
export const SKIP_SENTENCES: readonly { pattern: RegExp; execution: Execution }[] = [
  { pattern: /^The cut has no style to change\.$/, execution: "not_applied" },
  { pattern: /^The editor cannot do this\.$/, execution: "unsupported" },
  { pattern: /^Not confirmed by the person; the model reads it as knowledge only\.$/, execution: "guidance" },
  { pattern: /^The customer rejected this, so nothing is set from it; the model is told to avoid it\.$/, execution: "guidance" },
  { pattern: /^Where it applies to a cut, its length is held to this where the cut is shaped/, execution: "elsewhere" },
  { pattern: /^No editor field is set for this by rule in Phase 2; the model reads it in the knowledge block\.$/, execution: "guidance" },
  { pattern: /^The editor supports .+ only .+\.$/, execution: "unsupported" },
  { pattern: /^The editor's text backgrounds are /, execution: "unsupported" },
  { pattern: /^No background kind given\.$/, execution: "not_applied" },
  { pattern: /^Not one of the editor's caption styles\.$/, execution: "unsupported" },
  { pattern: /^No slot given\.$/, execution: "not_applied" },
  { pattern: /^The font is not an exact match for one of the editor's fonts/, execution: "unsupported" },
  { pattern: /^Shadow on or off is not given\.$/, execution: "not_applied" },
  { pattern: /^The editor has no setting for a soft shadow behind a filled text box/, execution: "unsupported" },
  { pattern: /^No highlight given\.$/, execution: "not_applied" },
  { pattern: /^Stated to the model as the brand's preference/, execution: "guidance" },
  { pattern: /^Marking every word is what the caption style does/, execution: "not_applied" },
  { pattern: /^Nobody speaks in this cut/, execution: "not_applied" },
  { pattern: /^Not applied: the saved caption edge is not one of the editor's/, execution: "unsupported" },
  { pattern: /^Not applied: the caption style .+ draws its own edge/, execution: "not_applied" },
  { pattern: /^Not applied: the caption box is on/, execution: "not_applied" },
];

/**
 * What a skip of personalizeEdl means for the decision. The length (`elsewhere` in SKIP_SENTENCES) is held where the
 * cut is shaped only on a post SOCIA suggested; on a cut made from a brief it is never held, and the model reads it as
 * knowledge (`guidance`); where it is not known which the cut is, `not_recorded`.
 */
export function skipExecution(reason: string, winner: ConflictRank | null, madeFrom?: "brief" | "suggested"): Execution {
  if (winner === "capability_or_security") return "unsupported";
  const e = SKIP_SENTENCES.find((s) => s.pattern.test(reason))?.execution ?? "not_recorded";
  if (e !== "elsewhere") return e;
  return madeFrom === "suggested" ? "elsewhere" : madeFrom === "brief" ? "guidance" : "not_recorded";
}

/** Which kind of cut this is, from the argument or the brief. */
const madeFromOf = (a: DecisionRecordArgs): "brief" | "suggested" | undefined => a.madeFrom ?? (a.brief === null ? "suggested" : a.brief ? "brief" : undefined);

/** Whether the winning item of a path was left out of the package by its size (removal.ts). */
function omittedFromPackage(pkg: EditingContextPackage, d: StyleDecision): boolean {
  const w = d.winner.provenance;
  return (pkg.budget?.omitted ?? []).some((o) => o.wins.includes(d.path) && (o.entryId !== undefined ? o.entryId === w.entryId : o.source === w.source));
}

/**
 * Whether the knowledge block left out every line that carried this decision to the model: the winning entry's own
 * line and, where the decision had losers, its "decided" line. A winner with no entry id (the request's) has no line
 * of its own in the block; the person's words reach the model apart from it.
 */
function omittedFromBlock(block: DecisionRecordArgs["block"], d: StyleDecision): boolean {
  if (!block?.omitted.length) return false;
  const id = d.winner.provenance.entryId;
  const own = id !== undefined && block.omitted.some((o) => o.from.entryId === id && !o.from.path);
  const decided = !d.losers.length || block.omitted.some((o) => o.from.path === d.path);
  return own && decided;
}

/** Said of a path personalizeEdl reports it applied where the cut already had the value. */
export const UNCHANGED = "Applied by rule; the cut already had this value, so nothing changed.";
const LOOK_KEPT = "Not applied by rule: the person chose this cut's look, so it was kept; the model read this as knowledge.";

function propertiesFrom(a: DecisionRecordArgs): PropertyDecision[] {
  const pkg = a.pkg;
  if (!pkg) return [];
  const p = a.personalized ?? null;
  const unchanged = new Set(a.unchanged ?? []);
  const out: PropertyDecision[] = [];
  const decided = new Set<string>();
  for (const d of pkg.decisions) {
    decided.add(d.path);
    const lost = lostBecause(d);
    const change = p?.changes.find((c) => c.path === d.path);
    const skips = p?.skipped.filter((s) => s.path === d.path) ?? [];
    const confirmedApplied = APPLIED_RANKS.includes(d.winner.rank) && d.winner.provenance.confidence === "confirmed" && !decidedByRejection(d);
    let execution: Execution;
    let same = false;
    if (d.winner.rank === "capability_or_security") execution = "unsupported";
    else if (change) execution = "applied";
    else if (p && unchanged.has(d.path) && confirmedApplied) { execution = "applied"; same = true; }
    else if (p && skips.length) execution = skipExecution(skips[0].reason, d.winner.rank, madeFromOf(a));
    // personalizeEdl ran and said nothing of this path (it passes over typography.outline): what happened is not known.
    else if (p) execution = "not_recorded";
    // personalizeEdl did not run (the person's look was kept): the model read the decision in the knowledge block.
    else execution = "guidance";
    if (execution === "guidance" && (omittedFromPackage(pkg, d) || omittedFromBlock(a.block, d))) execution = "omitted";
    const notes = skips.map((s) => s.reason);
    if (same) notes.push(UNCHANGED);
    if (!p && a.lookKept && execution === "guidance") notes.push(LOOK_KEPT);
    out.push({
      path: d.path, kind: "style",
      value: scrubValue(d.path, d.winner.value),
      source: { rank: d.winner.rank, provenance: prov(d.winner.provenance) },
      rule: d.rule.slice(0, 600),
      losers: d.losers.slice(0, LIMITS.losers).map((l, i) => ({ rank: l.rank, provenance: prov(l.provenance), value: scrubValue(d.path, l.value), lost: lost[i] })),
      execution,
      ...(change ? { applied: { field: change.field, from: scrubEditorValue(change.field, change.from), to: scrubEditorValue(change.field, change.to), changed: true, capability: change.capability } } : {}),
      notes: notes.slice(0, LIMITS.notes).map((n) => n.slice(0, LIMITS.noteChars)),
    });
  }
  // Steps of the editor with no path on the ladder (the saved caption edge): what they did, by the rank they used.
  for (const c of p?.changes ?? []) {
    if (decided.has(c.path)) continue;
    out.push({ path: c.path, kind: "execution", value: scrubEditorValue(c.field, c.to), source: { rank: c.rank, provenance: prov(c.provenance) }, losers: [], execution: "applied", applied: { field: c.field, from: scrubEditorValue(c.field, c.from), to: scrubEditorValue(c.field, c.to), changed: true, capability: c.capability }, notes: [] });
    decided.add(c.path);
  }
  for (const s of p?.skipped ?? []) {
    if (decided.has(s.path)) continue;
    out.push({ path: s.path, kind: "execution", value: null, losers: [], execution: skipExecution(s.reason, null, madeFromOf(a)), notes: [s.reason.slice(0, LIMITS.noteChars)] });
    decided.add(s.path);
  }
  return out.slice(0, LIMITS.properties);
}

function unsupportedFrom(pkg: EditingContextPackage | null | undefined): UnsupportedAsk[] {
  if (!pkg) return [];
  const out: UnsupportedAsk[] = pkg.decisions.filter((d) => d.winner.rank === "capability_or_security").map((d) => ({
    path: d.path, capability: d.winner.provenance.entryId ?? null, reason: "editor_cannot" as const,
    by: d.losers.slice(0, LIMITS.askers).map((l) => ({ rank: l.rank, provenance: prov(l.provenance) })),
  }));
  const named = new Set(out.map((u) => u.capability));
  for (const c of pkg.constraints) {
    if (c.kind !== "unsupported_capability") continue;
    const cap = c.provenance.library === "editor" ? c.provenance.entryId ?? null : null;
    if (cap && named.has(cap)) continue;
    out.push({ path: null, capability: cap, reason: "editor_cannot", by: [] });
    if (cap) named.add(cap);
  }
  return out.slice(0, LIMITS.unsupported);
}

/** The record cut down to RECORD_MAX_CHARS where it is over: the losers first, then properties from the end. */
function within(r: CutDecision): CutDecision {
  const size = () => jsonChars(r, RECORD_MAX_CHARS);
  if (size() <= RECORD_MAX_CHARS) return r;
  r = { ...r, truncated: true, properties: r.properties.map((x) => ({ ...x, losers: x.losers.slice(0, 3) })) };
  while (r.properties.length && size() > RECORD_MAX_CHARS) r = { ...r, properties: r.properties.slice(0, Math.floor(r.properties.length * 0.75)) };
  return r;
}

/**
 * The record of a cut made by today's code. Every field it cannot know is said as unknown; nothing is invented. The
 * result is checked against the schema, so a record that would not read back is never returned. Never throws: a value
 * out of range is read tolerantly (types.ts), and a record that still does not parse is null (the cut is saved without
 * one; a record must never cost a customer their cut).
 */
export function decisionRecordFrom(a: DecisionRecordArgs): CutDecision | null {
  try {
    return parsedRecord(recordFrom(a));
  } catch {
    return null;
  }
}

/** A record through the schema and its size limit, or null; never throws. Shared with the decision step's record (decide.ts). */
export function parsedRecord(r: CutDecision): CutDecision | null {
  try {
    const p = cutDecisionSchema.safeParse(within(r));
    return p.success ? (p.data as CutDecision) : null;
  } catch {
    return null;
  }
}

function recordFrom(a: DecisionRecordArgs): CutDecision {
  const classification: Classification | null = a.style ? { scheme: "edit_style", value: a.style.id, by: "pick_style", ...(a.style.basis ? { basis: a.style.basis } : {}) } : null;
  const others: Classification[] = a.genre ? [{ scheme: "house_genre", value: a.genre, by: "model_genre" }] : [];
  const record: CutDecision = {
    version: DECISION_VERSION,
    madeBy: "separate_readers",
    inputs: inputsFrom(a),
    classification: classification ?? others[0] ?? null,
    otherClassifications: classification ? others : others.slice(1),
    direction: a.direction ?? null,
    properties: propertiesFrom(a),
    unsupported: unsupportedFrom(a.pkg),
    cost: { ...(a.cost ?? {}) },
  };
  return record;
}

/**
 * A stored record, or null: a cut with none (every cut before the record existed), one over RECORD_MAX_CHARS (measured
 * before parsing, and the measuring stops at the limit), a malformed one, or one of another version. Never throws.
 */
export function readDecision(raw: unknown): CutDecision | null {
  try {
    if (!raw || typeof raw !== "object" || (raw as { version?: unknown }).version !== DECISION_VERSION) return null;
    const n = jsonChars(raw, RECORD_MAX_CHARS);
    if (n < 0 || n > RECORD_MAX_CHARS) return null;
    const r = cutDecisionSchema.safeParse(raw);
    return r.success ? (r.data as CutDecision) : null;
  } catch {
    return null;
  }
}
