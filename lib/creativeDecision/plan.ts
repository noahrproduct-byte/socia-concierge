// The cut's technique plan, and the compact guide made from it (roadmap 6b with Phase 4; docs/editor/CREATIVE_DECISIONS.md
// section 19, "The technique plan and the guide", is the one description). Pure.
//
// Professional knowledge reached a cut only through the knowledge block's 2,000 characters (contextBlock.ts), where a
// request for one category could find seven eligible techniques and keep one. The plan chooses, for THIS cut, the few
// professional techniques worth acting on, from what retrieval already found and ranked, and says what becomes of each:
//   - `execute`: the editor sets its style value by its own rule (lib/editingKnowledge/personalize.ts), at the
//     technique's rank, only where nothing of the brand's or the person's spoke to that setting;
//   - `guide`: the cut's model is given a one-line directive for it, in a labelled section of SOCIA's guidance;
//   - `record_only`: not sent and not claimed (the editor cannot do it, or there is no directive), kept on the record
//     with what the editor lacks.
// Everything eligible that is not chosen is listed with why.
//
// What it reads, and nothing else: the package retrieval made for the cut (its `planning` candidates, asked for only with
// both switches on, and its `decisions`, the conflict ladder's result over every source: the person's instruction, the
// brand's preferences and rejections, techniques, references), the cut's classification as ids (the style a rule decided
// before the model's answer, the request's content format), the footage counted (whether anything is said in it), whether
// an objective was given, and whether the person chose this cut's look. No words are read: the objective and the
// person's words act only through retrieval's own order (R7: free text orders, it never selects). No model is called.
//
// The order and the choice, in this order:
//   1. Retrieval's one order of techniques (retrieve.ts: structured fit first, then the brand's industry, the words
//      shared with the request, confidence, id). A combination stands at its first member's place, ahead of that
//      member. A technique retrieval scored nothing for (`no_score`) is not planned.
//   2. Eligibility: a technique whose category needs speech (SPEECH_CATEGORIES) on footage with none is not eligible; a
//      combination is taken whole or not at all: every member eligible and retrieval returned it as a group
//      (combinations.ts combinationGroup), else `missing_member` or `not_eligible`.
//   3. Conflicts, by the one ladder (lib/editingKnowledge/conflicts.ts, never a second): a technique every one of whose
//      style values lost on the ladder (to the person's instruction, a confirmed preference, a rejection, or a source
//      before it) is `lost_conflict`. Two techniques that name each other in `conflicts` are settled by the same two
//      terms the ladder uses: the stronger rank (rankIndex), then the earlier place in retrieval's order (the
//      deterministic tie-break, the same total order resolveConflicts breaks ties by). A combination competes at its own
//      rank, with its members' conflicts; its own `memberConflicts` hold inside it. Only items that would be sent
//      (`execute`, `guide`) conflict: an item kept on the record only is never sent, so it displaces nothing.
//   4. Caps (PLAN_LIMITS), in that order: at most one combination, three techniques besides it, two a category; items
//      kept on the record only have their own cap. A combination's members do not count toward the technique caps.
//   5. The guide: one line an item in plan order, cut whole from the bottom where it would pass PLAN_LIMITS.guideChars
//      (`over_guide_size`; an `execute` item whose line does not fit is not executed either).
//
// A preference or the person's instruction always outranks a technique: the ladder decided every style path before the
// plan (a technique that lost there is never executed on that path, and one that lost every path is not planned), the
// editor sets a technique's value only where no preference, brand setting or instruction spoke to that path at all, and
// the guide says the person's words and the brand's confirmed choices win over every line in it.

import { CAPABILITIES, deriveSupport, type CapabilityId, type SupportLevel } from "@/lib/editingKnowledge/capabilities";
import { decidedByRejection, rankIndex } from "@/lib/editingKnowledge/conflicts";
import { INSIDE_SUPPORTED_PART, LENGTH_PATH, RULE_PATHS, type PersonalizeChange } from "@/lib/editingKnowledge/personalize";
import type { ConflictRank, EditingContextPackage, EditorRuleEntry, KnowledgeKind, PlanningCombination, PlanningTechnique, StyleDecision, TechniqueCategory } from "@/lib/editingKnowledge/types";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { Edl } from "@/lib/studioClips/types";
import { checked } from "./editorRules";
import { LIMITS, PLAN_REASONS, type PlanItemRecord, type PlanRecord } from "./types";

/**
 * The plan's size, in one place. Chosen to keep what the model reads compact and the plan reviewable: one combination
 * (several members already) and three techniques besides it, at most two of one category, so a request for one
 * category can still be given more than one of its techniques while a broad request is not crowded by one kind; three
 * more kept on the record only, so the record shows what the editor could not do without starving the guide. The
 * guide's hard cap is 1,200 characters, 60% of the knowledge block's 2,000, so the two together stay under the 4,000
 * the package's budget allows. A directive is whole steps up to 150 characters (one step cut at a word only where it
 * alone is longer), an avoid line 90, a member's role 60.
 */
export const PLAN_LIMITS = { combinations: 1, techniques: 3, perCategory: 2, recordOnly: 3, guideChars: 1200, directiveChars: 150, avoidChars: 90, roleChars: 60 } as const;

/**
 * Categories that need someone speaking in the footage: a spoken hook, and captions (SOCIA's captions are made from the
 * transcript; a cut with no speech has none, validateEdl). On footage measured with no speech, and none unread, they are
 * not eligible. A structured fact of the footage against a structured field of the technique; no words are read.
 */
export const SPEECH_CATEGORIES: readonly TechniqueCategory[] = ["spoken_hooks", "captions"];

export const GUIDE_HEADING = "# SOCIA's professional guidance for this cut (Professional Editing Mastery; SOCIA's, not the person's request)";
export const GUIDE_INTRO = "Not the person's request. Their own words and choices, and the brand's confirmed choices above, win over every line here. Each line says what kind of knowledge it is: a hypothesis is untested, never a rule. Use a line only where it fits this footage.";

/** How a line names the kind of knowledge it is. A creative preference is a professional's taste, never this brand's. */
export const KIND_WORDS: Record<KnowledgeKind, string> = {
  technical_requirement: "technical requirement",
  established_principle: "established principle",
  creative_preference: "creative preference: a professional's taste, not this brand's",
  platform_recommendation: "platform recommendation",
  hypothesis: "hypothesis, untested",
};

export type PlanInput = {
  pkg: Pick<EditingContextPackage, "decisions" | "planning" | "editorRules">;
  /** The style a rule decided before the model's answer (decide.ts styleBeforeCut; null: not yet), and the request's content format. Ids. */
  classification: { style: string | null; format: string | null };
  /** The footage counted (decide.ts footageForRetrieval); null where not known. */
  footage: { clips: number; withSpeech: number; unread: number } | null;
  /** Whether the request gave an objective (its words are never read here). */
  objective?: boolean;
  /** The person chose this cut's look: the brand's and SOCIA's values are not applied over it, so nothing is executed. */
  lookKept?: boolean;
};

type Unit =
  | { type: "technique"; id: string; order: number; rank: ConflictRank; category: TechniqueCategory; t: PlanningTechnique }
  | { type: "combination"; id: string; order: number; rank: ConflictRank; category: TechniqueCategory; c: PlanningCombination; members: PlanningTechnique[] };

type Unchosen = PlanRecord["unchosen"][number];

/** A planned item, with what the guide and the checks need (none of it stored as words). */
export type PlannedItem = {
  unit: Unit; fate: "execute" | "guide" | "record_only"; support: SupportLevel; knowledge: KnowledgeKind; missing: string[];
  lostPaths: number; executePaths: string[]; members: { t: PlanningTechnique; order: number; role: string; fate: "execute" | "guide" | "record_only"; support: SupportLevel; executePaths: string[] }[];
  rules: { id: string; held: boolean; rule: EditorRuleEntry | null }[];
};

export type TechniquePlan = {
  items: PlannedItem[];
  unchosen: Unchosen[];
  /** The guide for the cut's model, or null where nothing is to be sent. */
  guide: string | null;
  /** The technique ids whose values the editor may set (personalizeEdl's `techniques`), with the paths. */
  execute: Map<string, string[]>;
  record: PlanRecord;
};

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** Whole words, at most `max` characters, with an ellipsis where cut. */
const bounded = (s: string, max: number): string => {
  const t = oneLine(s);
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t;
};
const firstSentence = (s: string) => oneLine(s).split(/(?<=[.!?])\s/)[0] ?? "";

/** The kind of knowledge a technique is, never above its evidence: a hypothesis by kind or by evidence is a hypothesis. */
export function knowledgeOf(t: { kind: KnowledgeKind | null; evidenceClass: string; rank: ConflictRank }): KnowledgeKind {
  if (t.kind === "hypothesis" || t.rank === "hypothesis") return "hypothesis";
  return t.kind ?? "established_principle";
}

/** A statement ended with a full stop where it has no end of its own. */
const ended = (s: string) => (!s || /[.!?…]$/.test(s) ? s : `${s}.`);

/**
 * One directive line: its steps where it has them, as many whole steps as fit PLAN_LIMITS.directiveChars (the first cut
 * at a word only where it alone is longer), else the first sentence of its description; "" where neither.
 */
export function directiveOf(t: { steps: readonly string[]; description: string }): string {
  const steps = t.steps.map(oneLine).filter(Boolean);
  if (!steps.length) return ended(bounded(firstSentence(t.description), PLAN_LIMITS.directiveChars));
  let text = "";
  for (const step of steps) {
    const next = text ? `${text}; ${step}` : step;
    if (next.length > PLAN_LIMITS.directiveChars) break;
    text = next;
  }
  return ended(text || bounded(steps[0], PLAN_LIMITS.directiveChars));
}

/** The paths of a decision every source of which is SOCIA's own (no preference, brand setting, instruction or rejection). */
const onlySocia = (d: StyleDecision): boolean => !decidedByRejection(d)
  && [d.winner, ...d.losers].every((s) => s.provenance.library !== "preferences" && s.provenance.library !== "brand" && s.provenance.library !== "request");

/** Whether the editor's own rule for this path sets it, with a capability it has in full (or the supported part of one). */
const ruleSets = (path: string): boolean => {
  if (path === LENGTH_PATH) return false;
  const cap = RULE_PATHS[path] as CapabilityId | undefined;
  return !!cap && (CAPABILITIES[cap].status === "full" || !!INSIDE_SUPPORTED_PART[cap]);
};

/** The technique plan for one cut. Null where the package carries no candidates (the plan was not asked for). Never reads words. */
export function planTechniques(input: PlanInput): TechniquePlan | null {
  const P = input.pkg.planning;
  if (!P) return null;
  const decisions = input.pkg.decisions;
  const speechless = !!input.footage && input.footage.clips > 0 && input.footage.withSpeech === 0 && input.footage.unread === 0;

  // The ladder's result: the paths each technique spoke to, won, and lost (not to the editor's capability: that is support, not a conflict).
  const spoke = new Map<string, Set<string>>();
  const won = new Map<string, string[]>();
  const lostTo = new Map<string, { path: string; d: StyleDecision }[]>();
  const add = <T>(m: Map<string, T[]>, k: string, v: T) => m.set(k, [...(m.get(k) ?? []), v]);
  for (const d of decisions) {
    const w = d.winner.provenance;
    if (w.library === "techniques" && w.entryId && !decidedByRejection(d)) { add(won, w.entryId, d.path); spoke.set(w.entryId, new Set([...(spoke.get(w.entryId) ?? []), d.path])); }
    for (const l of d.losers) {
      if (l.provenance.library !== "techniques" || !l.provenance.entryId) continue;
      spoke.set(l.provenance.entryId, new Set([...(spoke.get(l.provenance.entryId) ?? []), d.path]));
      if (d.winner.rank !== "capability_or_security") add(lostTo, l.provenance.entryId, { path: d.path, d });
    }
  }
  /** Lost every path it spoke to, or null. */
  const lostAll = (id: string): { path: string; d: StyleDecision } | null => {
    const paths = spoke.get(id);
    const lost = lostTo.get(id) ?? [];
    return paths && paths.size && lost.length && new Set(lost.map((x) => x.path)).size === paths.size ? lost[0] : null;
  };
  const lostRecord = (u: Unit, x: { d: StyleDecision }): Unchosen => {
    const w = x.d.winner;
    const byTechnique = w.provenance.library === "techniques" && w.provenance.entryId && !decidedByRejection(x.d);
    return { id: u.id, type: u.type, reason: "lost_conflict", ...(byTechnique ? { to: w.provenance.entryId } : {}), library: w.provenance.library, rank: w.rank };
  };

  const byId = new Map(P.techniques.map((t) => [t.id, t]));
  const unchosen: Unchosen[] = [];
  const units: Unit[] = [];
  for (const t of P.techniques) units.push({ type: "technique", id: t.id, order: t.order, rank: t.rank, category: t.category, t });
  for (const c of P.combinations) {
    const members = c.members.map((m) => byId.get(m.id)).filter((t): t is PlanningTechnique => !!t);
    const order = members.length ? Math.min(...members.map((m) => m.order)) : Number.MAX_SAFE_INTEGER;
    units.push({ type: "combination", id: c.id, order, rank: c.rank, category: c.category, c, members });
  }
  // Retrieval's order; a combination ahead of its first member at the same place; then the id.
  units.sort((a, b) => a.order - b.order || (a.type === b.type ? 0 : a.type === "combination" ? -1 : 1) || a.id.localeCompare(b.id));

  const notEligibleTechnique = (t: PlanningTechnique): Unchosen | null => {
    if (speechless && SPEECH_CATEGORIES.includes(t.category)) return { id: t.id, type: "technique", reason: "not_eligible", why: "no_speech" };
    return null;
  };

  const fateOfTechnique = (t: PlanningTechnique): { fate: PlannedItem["fate"]; support: SupportLevel; missing: string[]; executePaths: string[] } => {
    const { level, exec } = deriveSupport(t);
    const missing = [...exec.missing, ...exec.partial, ...exec.verify].map((g) => g.id).slice(0, 10);
    if (level === "not_supported" || !directiveOf(t)) return { fate: "record_only", support: level, missing, executePaths: [] };
    const executePaths = (level === "fully_executable" || level === "partially_executable") && !input.lookKept && knowledgeOf(t) !== "hypothesis"
      ? (won.get(t.id) ?? []).filter((p) => ruleSets(p) && onlySocia(decisions.find((d) => d.path === p)!)).sort()
      : [];
    return { fate: executePaths.length ? "execute" : "guide", support: level, missing, executePaths };
  };

  const chosen: PlannedItem[] = [];
  const sent = (x: PlannedItem) => x.fate !== "record_only";
  const ids = (u: Unit): PlanningTechnique[] => (u.type === "technique" ? [u.t] : u.members);
  const conflicts = (a: Unit, b: Unit): boolean => ids(a).some((x) => ids(b).some((y) => x.id !== y.id && (x.conflicts.includes(y.id) || y.conflicts.includes(x.id))));
  const absorbed = new Set<string>();

  for (const u of units) {
    if (u.type === "technique" && absorbed.has(u.id)) continue;
    let item: PlannedItem;
    if (u.type === "technique") {
      const t = u.t;
      const ne = notEligibleTechnique(t);
      if (ne) { unchosen.push(ne); continue; }
      if (!t.fit && !t.named && !t.industry && !t.words) { unchosen.push({ id: t.id, type: "technique", reason: "no_score" }); continue; }
      const lost = lostAll(t.id);
      if (lost) { unchosen.push(lostRecord(u, lost)); continue; }
      const f = fateOfTechnique(t);
      item = { unit: u, ...f, knowledge: knowledgeOf(t), lostPaths: new Set((lostTo.get(t.id) ?? []).map((x) => x.path)).size, members: [], rules: [] };
    } else {
      const c = u.c;
      const missingMembers = c.members.filter((m) => !c.eligibleMembers.includes(m.id) || !byId.has(m.id)).map((m) => m.id);
      if (missingMembers.length) { unchosen.push({ id: c.id, type: "combination", reason: "missing_member", missing: missingMembers.slice(0, 10) }); continue; }
      if (!c.group) { unchosen.push({ id: c.id, type: "combination", reason: "not_eligible", why: "no_member_selected" }); continue; }
      // Whole or not at all: a member not eligible for this footage, or one that lost every value on the ladder, takes the combination with it.
      const memberNe = u.members.map(notEligibleTechnique).find(Boolean);
      if (memberNe) { unchosen.push({ id: c.id, type: "combination", reason: "missing_member", missing: [memberNe.id] }); continue; }
      const memberLost = u.members.map((m) => lostAll(m.id)).find(Boolean);
      if (memberLost) { unchosen.push(lostRecord(u, memberLost)); continue; }
      const own = deriveSupport(c);
      const memberFates = u.members.map((m) => ({ m, f: fateOfTechnique(m) }));
      const directive = directiveOf(c);
      const recordOnly = own.level === "not_supported" || !directive || memberFates.some((x) => x.f.fate === "record_only");
      const roleOf = (id: string) => c.members.find((x) => x.id === id)!;
      const members = memberFates.map(({ m, f }) => ({
        t: m, order: roleOf(m.id).order, role: roleOf(m.id).role,
        // A combination kept on the record only sends none of its members; one that is sent, each member as itself.
        fate: (recordOnly ? "record_only" : f.fate === "execute" ? "execute" : "guide") as "execute" | "guide" | "record_only", support: f.support, executePaths: recordOnly ? [] : f.executePaths,
      })).sort((a, b) => a.order - b.order || a.t.id.localeCompare(b.t.id));
      const gaps = [...own.exec.missing, ...own.exec.partial, ...own.exec.verify].map((g) => g.id);
      const memberGaps = memberFates.filter((x) => x.f.fate === "record_only").map((x) => x.m.id);
      const known = new Set(input.pkg.editorRules?.map((r) => r.id) ?? []);
      item = {
        unit: u, fate: recordOnly ? "record_only" : "guide", support: own.level, knowledge: knowledgeOf(c), missing: [...gaps, ...memberGaps].slice(0, 10),
        lostPaths: 0, executePaths: [], members,
        rules: c.rules.slice(0, LIMITS.planRules).map((id) => ({ id, held: !known.has(id), rule: input.pkg.editorRules?.find((r) => r.id === id) ?? null })),
      };
    }

    // Conflicts, only among what would be sent.
    if (sent(item)) {
      const against = chosen.filter((x) => sent(x) && conflicts(u, x.unit));
      const stronger = against.find((x) => rankIndex(x.unit.rank) <= rankIndex(u.rank));
      if (stronger) { unchosen.push({ id: u.id, type: u.type, reason: "lost_conflict", to: stronger.unit.id, library: "techniques", rank: stronger.unit.rank }); continue; }
      for (const x of against) {
        chosen.splice(chosen.indexOf(x), 1);
        unchosen.push({ id: x.unit.id, type: x.unit.type, reason: "lost_conflict", to: u.id, library: "techniques", rank: u.rank });
      }
    }

    // Caps.
    const count = (f: (x: PlannedItem) => boolean) => chosen.filter(f).length;
    if (!sent(item)) {
      if (count((x) => !sent(x)) >= PLAN_LIMITS.recordOnly) { unchosen.push({ id: u.id, type: u.type, reason: "over_cap" }); continue; }
    } else if (u.type === "combination") {
      if (count((x) => sent(x) && x.unit.type === "combination") >= PLAN_LIMITS.combinations) { unchosen.push({ id: u.id, type: u.type, reason: "over_cap" }); continue; }
    } else {
      if (count((x) => sent(x) && x.unit.type === "technique" && x.unit.category === u.category) >= PLAN_LIMITS.perCategory) { unchosen.push({ id: u.id, type: u.type, reason: "over_category_cap" }); continue; }
      if (count((x) => sent(x) && x.unit.type === "technique") >= PLAN_LIMITS.techniques) { unchosen.push({ id: u.id, type: u.type, reason: "over_cap" }); continue; }
    }
    chosen.push(item);
    // A chosen combination's members are planned inside it, not again on their own.
    if (u.type === "combination" && sent(item)) for (const m of u.members) absorbed.add(m.id);
  }

  // The guide, in plan order; a line that would pass the cap is left out whole, with its item.
  const lines: string[] = [];
  let size = GUIDE_HEADING.length + 1 + GUIDE_INTRO.length;
  const items: PlannedItem[] = [];
  for (const x of chosen) {
    if (!sent(x)) { items.push(x); continue; }
    const line = guideLine(x);
    if (size + 1 + line.length > PLAN_LIMITS.guideChars) { unchosen.push({ id: x.unit.id, type: x.unit.type, reason: "over_guide_size" }); continue; }
    size += 1 + line.length;
    lines.push(line);
    items.push(x);
  }
  const guide = lines.length ? [GUIDE_HEADING, GUIDE_INTRO, ...lines].join("\n") : null;

  const execute = new Map<string, string[]>();
  for (const x of items) {
    if (x.fate === "execute") execute.set(x.unit.id, x.executePaths);
    for (const m of x.members) if (m.fate === "execute" && m.executePaths.length) execute.set(m.t.id, m.executePaths);
  }
  // Every item is planned in retrieval's order; unchosen listed in it too.
  const orderOf = new Map(units.map((u) => [`${u.type}:${u.id}`, u.order]));
  unchosen.sort((a, b) => (orderOf.get(`${a.type}:${a.id}`) ?? 0) - (orderOf.get(`${b.type}:${b.id}`) ?? 0) || a.id.localeCompare(b.id));
  const record = planRecord(input, items, unchosen, guide, lines.length, P.techniques.length, P.combinations.length, speechless);
  return { items, unchosen, guide, execute, record };
}

/** One guide line: the id, its kind of knowledge (and that the editor sets its supported value, for `execute`), the directive, when to avoid it, and a combination's members' roles in order. */
export function guideLine(x: PlannedItem): string {
  const u = x.unit;
  const what = KIND_WORDS[x.knowledge];
  if (u.type === "technique") {
    const avoid = u.t.avoidCases[0] ? ` Avoid when: ${ended(bounded(u.t.avoidCases[0], PLAN_LIMITS.avoidChars))}` : "";
    const sets = x.fate === "execute" ? "; the editor sets its supported setting after you" : "";
    return `- ${u.id} (${what}${sets}): ${directiveOf(u.t)}${avoid}`;
  }
  const roles = x.members.map((m) => `${m.order} ${m.t.id}: ${bounded(m.role, PLAN_LIMITS.roleChars)}`).join("; ");
  const avoid = u.c.avoidCases[0] ? ` Avoid when: ${ended(bounded(u.c.avoidCases[0], PLAN_LIMITS.avoidChars))}` : "";
  return `- Combination ${u.id} (${what}), taken whole: ${directiveOf(u.c)} In order: ${roles}.${avoid}`;
}

function planRecord(input: PlanInput, items: PlannedItem[], unchosen: Unchosen[], guide: string | null, guideItems: number, eligible: number, combinations: number, speechless: boolean): PlanRecord {
  const byReason: Record<string, number> = {};
  for (const u of unchosen) byReason[u.reason] = (byReason[u.reason] ?? 0) + 1;
  for (const r of Object.keys(byReason)) if (!(PLAN_REASONS as readonly string[]).includes(r)) delete byReason[r];
  const speech = !input.footage ? null : speechless ? false : input.footage.withSpeech > 0 ? true : null;
  const word = (s: string | null) => (s && /^[a-z][a-z0-9_]{0,39}$/.test(s) ? s : null);
  return {
    for: { style: word(input.classification.style), format: word(input.classification.format), speech, objective: Boolean(input.objective) },
    items: items.slice(0, LIMITS.planItems).map((x, i): PlanItemRecord => {
      const u = x.unit;
      const src = u.type === "technique" ? u.t : u.c;
      return {
        id: u.id, version: src.version, type: u.type, reach: u.type === "technique" ? u.t.reach : (u.members.some((m) => m.reach === "staged") ? "staged" : "text"),
        category: u.category, rank: u.rank, knowledge: x.knowledge, support: x.support, fate: x.fate, position: i + 1, order: u.order,
        ...(x.missing.length && x.support !== "fully_executable" ? { missing: x.missing.filter((m) => /^[a-z][a-z0-9_]{0,39}$/.test(m)).slice(0, 10) } : {}),
        ...(x.lostPaths ? { lostPaths: x.lostPaths } : {}),
        ...(x.fate === "execute" ? { executePaths: x.executePaths.length } : {}),
        ...(x.members.length ? { members: x.members.slice(0, LIMITS.planMembers).map((m) => ({ id: m.t.id, version: m.t.version, order: m.order, support: m.support, fate: m.fate })) } : {}),
        ...(x.rules.length ? { rules: x.rules.map((r) => ({ id: r.id, held: r.held })) } : {}),
      };
    }),
    unchosen: unchosen.slice(0, LIMITS.planUnchosen),
    counts: { eligible, combinations, unchosen: unchosen.length, byReason },
    guide: guide ? { chars: guide.length, items: guideItems } : null,
    checked: false,
  };
}

/**
 * The plan's record once the cut is finished: each planned technique (and a combination, its members and the editor
 * rules it names) checked against the finished cut with checkTechnique, in the editor rules' words (./editorRules.ts
 * checked), and for an `execute` item how many of its paths the editor changed (personalizeEdl's changes, by the
 * technique's id). A held-back rule is not in the library, so nothing checks it. Pure; the caller guards it, so a check
 * that throws costs the cut nothing (the record keeps the plan without its checks).
 */
export function planAfterCut(plan: TechniquePlan, cut: { edl: Edl; clips: ClipForEdl[]; changes: readonly PersonalizeChange[] }): PlanRecord {
  const applied = (id: string) => cut.changes.filter((c) => c.provenance.library === "techniques" && c.provenance.entryId === id).length;
  const check = (t: { id: string; evaluation: readonly string[] }) => checked(t, cut.edl, cut.clips);
  const items = plan.record.items.map((r, i) => {
    const x = plan.items[i];
    const src = x.unit.type === "technique" ? x.unit.t : x.unit.c;
    return {
      ...r,
      check: check(src),
      ...(r.fate === "execute" ? { applied: applied(r.id) } : {}),
      ...(r.members ? { members: r.members.map((m) => { const t = x.members.find((y) => y.t.id === m.id)!.t; return { ...m, check: check(t), ...(m.fate === "execute" ? { applied: applied(m.id) } : {}) }; }) } : {}),
      ...(r.rules ? { rules: r.rules.map((rr) => { const rule = x.rules.find((y) => y.id === rr.id)?.rule; return { ...rr, ...(rule ? { check: check(rule) } : {}) }; }) } : {}),
    };
  });
  return { ...plan.record, items, checked: true };
}
