// Builds and reads the decision record (./types.ts; docs/editor/CREATIVE_DECISIONS.md, "The decision record"). Pure.
//
// decisionRecordFrom builds the record a cut can carry today, from what today's code already has: the editing
// context package (lib/editingKnowledge/retrieve.ts), what personalizeEdl did with it, and which style reader ran.
// No decision step exists yet, so the record is partial and says so (`madeBy: "separate_readers"`, inputs and
// executions it cannot know as `unknown` or `not_recorded`). It reads the package's structure only: the text of an
// item (the person's words, a transcript, a reference's breakdown) is never read here, only counted.
//
// readDecision reads a stored record tolerantly: absent, malformed or of an unknown version reads as null.

//
// It imports types only from lib/editingKnowledge: those modules' imports reach server code, and the learning and
// evaluation work import this file (./boundary.test.ts). The few facts it needs of conflicts.ts and personalize.ts are
// read from their output, and ./record.test.ts checks each against the real functions.

import type { PersonalizeChange, PersonalizeSkip } from "@/lib/editingKnowledge/personalize";
import type { ConflictRank, EditingContextPackage, PackagePart, Provenance, StyleDecision } from "@/lib/editingKnowledge/types";
import { cutDecisionSchema, DECISION_VERSION, rankIndex, type Classification, type CutDecision, type DecisionCost, type DecisionInput, type Direction, type Execution, type InputRead, type LostBecause, type PropertyDecision, type UnsupportedAsk } from "./types";

/** The brief's parts, read for whether each is there; their words are never read. */
type BriefPresence = { prompt?: string | null; expanded?: string | null; chosen?: string | null; guide?: string | null } | null | undefined;

export type DecisionRecordArgs = {
  /** The cut's brief (EdlBrief or BriefParts); null for a cut nobody asked for in words (a suggested post). */
  brief?: BriefPresence;
  /** The editing context package the cut read; null or absent with editing knowledge off. */
  pkg?: EditingContextPackage | null;
  /** What personalizeEdl did with the package; null where it did not run on this cut. */
  personalized?: { changes: PersonalizeChange[]; skipped: PersonalizeSkip[] } | null;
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

const has = (s: string | null | undefined) => Boolean(s?.trim());
const read = (count: number, unit: InputRead["unit"]): InputRead => ({ status: count > 0 ? "present" : "absent", count, unit });
const NOT_READ: InputRead = { status: "not_read", count: null, unit: null };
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

// conflicts.ts writes each source in a decision's `why` as "<label> (<rank in words>)", with ", rejected by the
// customer" inside the brackets where a rejection struck it: the winner first, then every loser in `losers` order.
// These are its words for the ranks; a test checks them against resolveConflicts' own output.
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

/** conflicts.ts decidedByRejection: every source had the rejected value, so the winner is `{ avoid }` under the rejection's rule. */
export function decidedByRejection(d: Pick<StyleDecision, "winner" | "rule">): boolean {
  const v = d.winner.value;
  return !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && "avoid" in v && d.rule.endsWith("The customer rejected this value.");
}

/** Why each loser of a decision lost, in `losers` order. Reads the structure first; the words only for a rejection. */
export function lostBecause(d: StyleDecision): LostBecause[] {
  if (d.winner.rank === "capability_or_security") return d.losers.map(() => "editor_cannot");
  if (decidedByRejection(d)) return d.losers.map(() => "rejected");
  const marks = Array.from(d.why.matchAll(RANK_MARK));
  // The marks line up with the winner and the losers only where each names that source's rank; otherwise the words
  // cannot be trusted for this decision, and only what the ranks alone show is said.
  const lined = marks.length === d.losers.length + 1 && marks[0][1] === RANK_WORDS[d.winner.rank] && d.losers.every((l, i) => marks[i + 1][1] === RANK_WORDS[l.rank]);
  const w = rankIndex(d.winner.rank);
  return d.losers.map((l, i) => {
    const r = rankIndex(l.rank);
    // A stronger source loses only to a rejection (conflicts.ts: the first live candidate wins).
    if (r < w) return "rejected";
    if (!lined) return "unknown";
    if (marks[i + 1][2]) return "rejected";
    return r === w ? "same_rank_order" : "lower_rank";
  });
}

/** A provenance as stored: only the schema's fields. */
const prov = (p: Provenance): Provenance => ({ library: p.library, ...(p.entryId !== undefined ? { entryId: p.entryId } : {}), ...(p.version !== undefined ? { version: p.version } : {}), source: p.source, evidence: p.evidence, confidence: p.confidence });

/** A cut's key words are the cut's (Edl.emphasis), said in the transcript: the record keeps how many, never the words. */
function withoutWords(v: unknown, field: string): unknown {
  if (Array.isArray(v) && /(^|, )emphasis($|,)/.test(field)) return { keyWords: v.length };
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.emphasis)) return { ...o, emphasis: { keyWords: o.emphasis.length } };
  }
  return v === undefined ? null : JSON.parse(JSON.stringify(v));
}

// personalize.ts's sentences: what the model only reads (its knowledge-only skip, REJECTION_SETS_NOTHING,
// KEY_WORDS_STATED), the length held where the cut is shaped (LENGTH_HELD_ELSEWHERE), what the editor cannot do.
const MODEL_READS = /model (reads|is told)|^Stated to the model/;
const HELD_ELSEWHERE = /held to this where the cut is shaped/;
const EDITOR_CANNOT = /^The editor (supports|has no setting|cannot)|^The editor's text backgrounds|^Not one of the editor's/;

/** What a skip of personalizeEdl means for the decision. */
export function skipExecution(reason: string, winner: ConflictRank | null): Execution {
  if (winner === "capability_or_security") return "unsupported";
  if (HELD_ELSEWHERE.test(reason)) return "elsewhere";
  if (MODEL_READS.test(reason)) return "guidance";
  if (EDITOR_CANNOT.test(reason)) return "unsupported";
  return "not_applied";
}

/** Whether the winning item of a path was left out of the knowledge block by its size (removal.ts). */
function omittedWinner(pkg: EditingContextPackage, d: StyleDecision): boolean {
  const w = d.winner.provenance;
  return (pkg.budget?.omitted ?? []).some((o) => o.wins.includes(d.path) && (o.entryId !== undefined ? o.entryId === w.entryId : o.source === w.source));
}

/** A confirmed decision personalizeEdl ran over and neither changed nor skipped. */
export const UNCHANGED = "No change on the cut: it already had this, or the rule reads it with another setting (the outline with the text background).";

function propertiesFrom(a: DecisionRecordArgs): PropertyDecision[] {
  const pkg = a.pkg;
  if (!pkg) return [];
  const p = a.personalized ?? null;
  const out: PropertyDecision[] = [];
  const decided = new Set<string>();
  for (const d of pkg.decisions) {
    decided.add(d.path);
    const lost = lostBecause(d);
    const change = p?.changes.find((c) => c.path === d.path);
    const skips = p?.skipped.filter((s) => s.path === d.path) ?? [];
    let execution: Execution;
    if (d.winner.rank === "capability_or_security") execution = "unsupported";
    else if (change) execution = "applied";
    else if (p && skips.length) execution = skipExecution(skips[0].reason, d.winner.rank);
    // personalizeEdl ran and said nothing of a path it applies: it set the value the cut already had.
    else if (p && !decidedByRejection(d) && d.winner.provenance.confidence === "confirmed" && (d.winner.rank === "project_instruction" || d.winner.rank === "confirmed_preference")) execution = "applied";
    else if (omittedWinner(pkg, d)) execution = "omitted";
    else execution = "guidance";
    const notes = skips.map((s) => s.reason);
    if (execution === "applied" && !change) notes.push(UNCHANGED);
    if (!p && a.lookKept && execution === "guidance") notes.push("Not applied by rule: the person chose this cut's look, so it was kept; the model read this as knowledge.");
    out.push({
      path: d.path, kind: "style",
      value: withoutWords(d.winner.value, ""),
      source: { rank: d.winner.rank, provenance: prov(d.winner.provenance) },
      rule: d.rule,
      losers: d.losers.map((l, i) => ({ rank: l.rank, provenance: prov(l.provenance), value: withoutWords(l.value, ""), lost: lost[i] })),
      execution,
      ...(change ? { applied: { field: change.field, from: withoutWords(change.from, change.field), to: withoutWords(change.to, change.field), changed: true, capability: change.capability } } : {}),
      notes,
    });
  }
  // Steps of the editor with no path on the ladder (the saved caption edge): what they did, by the rank they used.
  for (const c of p?.changes ?? []) {
    if (decided.has(c.path)) continue;
    out.push({ path: c.path, kind: "execution", value: withoutWords(c.to, c.field), source: { rank: c.rank, provenance: prov(c.provenance) }, losers: [], execution: "applied", applied: { field: c.field, from: withoutWords(c.from, c.field), to: withoutWords(c.to, c.field), changed: true, capability: c.capability }, notes: [] });
    decided.add(c.path);
  }
  for (const s of p?.skipped ?? []) {
    if (decided.has(s.path)) continue;
    out.push({ path: s.path, kind: "execution", value: null, losers: [], execution: skipExecution(s.reason, null), notes: [s.reason] });
    decided.add(s.path);
  }
  return out;
}

function unsupportedFrom(pkg: EditingContextPackage | null | undefined): UnsupportedAsk[] {
  if (!pkg) return [];
  const out: UnsupportedAsk[] = pkg.decisions.filter((d) => d.winner.rank === "capability_or_security").map((d) => ({
    path: d.path, capability: d.winner.provenance.entryId ?? null, reason: "editor_cannot" as const,
    by: d.losers.map((l) => ({ rank: l.rank, provenance: prov(l.provenance) })),
  }));
  const named = new Set(out.map((u) => u.capability));
  for (const c of pkg.constraints) {
    if (c.kind !== "unsupported_capability") continue;
    const cap = c.provenance.library === "editor" ? c.provenance.entryId ?? null : null;
    if (cap && named.has(cap)) continue;
    out.push({ path: null, capability: cap, reason: "editor_cannot", by: [] });
    if (cap) named.add(cap);
  }
  return out;
}

/**
 * The record of a cut made by today's code. Every field it cannot know is said as unknown; nothing is invented. The
 * result is checked against the schema, so a record that would not read back is never returned.
 */
export function decisionRecordFrom(a: DecisionRecordArgs): CutDecision {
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
  return cutDecisionSchema.parse(record) as CutDecision;
}

/** A stored record, or null: a cut with none (every cut before the record existed), a malformed one, or one of another version. Never throws. */
export function readDecision(raw: unknown): CutDecision | null {
  if (!raw || typeof raw !== "object" || (raw as { version?: unknown }).version !== DECISION_VERSION) return null;
  const r = cutDecisionSchema.safeParse(raw);
  return r.success ? (r.data as CutDecision) : null;
}
