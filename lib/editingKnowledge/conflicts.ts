// Conflict resolution between the three libraries and the request (brief
// section 15; docs/editor/CREATIVE_DECISIONS.md R3, R8, R16, R17). Pure.
//
// Every source that carries a style value is a candidate with a rank on the
// ladder in types.ts (CONFLICT_PRIORITY), strongest first:
//   1 capability_or_security   the editor cannot do it: nothing may win
//   2 project_instruction      explicit for this project: projectOverrides and
//                              temporary preferences for this project
//   3 brand_requirement        mandatory brand rules (none exist yet in Phase 2)
//   4 confirmed_preference     the customer stated or approved it
//   5 professional_principle   Library 2
//   6 observed_preference      SOCIA saw it in the brand's own videos
//   7 competitive_pattern      reference videos that lend values (chosen for this
//                              edit, or in the request's format): Library 3.
//                              Patterns are not on the ladder: they lend no style
//                              value and are listed as data (supporting text,
//                              below every rank; retrieve.ts, README)
//   8 hypothesis               inferred preferences, techniques whose evidence is
//                              only a hypothesis, untested ideas
// Conflicts are resolved one style path at a time ("typography.background"),
// so a brand can keep its confirmed text look while this project's pace is
// faster. Each path records its winner, the losers that said something else,
// the rule that decided it and why, so the editor can explain the choice.
//
// A rejected preference is not a candidate: it becomes an "avoid" constraint,
// and any weaker candidate with the rejected value loses to it. A path whose
// editor capability is "none" (capabilities.ts) is decided by rule 1: nothing
// wins and the constraint says why.

import { CAPABILITIES, isCapabilityId } from "./capabilities";
import { hasKindScope } from "./kindScope";
import { STYLE_CAPABILITY, isFoundPath, type StyleSpec } from "./style";
import { CONFLICT_PRIORITY, type ConflictRank, type Constraint, type Provenance, type StyleDecision } from "./types";

export type Candidate = {
  rank: ConflictRank;
  provenance: Provenance;
  style: StyleSpec;
  /** A short name for the reason text: "TEST A slow cinematic pacing". */
  label: string;
  /** Within one rank, lower wins (the caller orders: more specific first, then newer). */
  order: number;
  /**
   * A preference for one of the brand's own kinds of video (kindScope.ts), on a cut that names that kind (retrieval
   * lets it in nowhere else). Only changes the words of the same-rank rule where it wins; absent on everything else.
   */
  forKind?: true;
};

export type Rejection = { provenance: Provenance; style: StyleSpec; label: string; rank: ConflictRank };

/** In words, why each rank wins over the ranks below it. */
export const RANK_RULE: Record<ConflictRank, string> = {
  capability_or_security: "Rule 1, security and feasibility: SOCIA's editor cannot do this, so it is not promised.",
  project_instruction: "Rule 2: an explicit instruction for this project comes before the brand's usual preferences, its requirements' defaults and all other knowledge.",
  brand_requirement: "Rule 3: a mandatory brand requirement comes before preferences and editing knowledge.",
  confirmed_preference: "Rule 4: a preference the customer stated or approved comes before professional principles, observations and competitors' patterns.",
  professional_principle: "Rule 5: a relevant professional principle comes before what SOCIA only observed, competitors' patterns and guesses.",
  observed_preference: "Rule 6: what SOCIA observed in the brand's own videos comes before competitors' patterns and guesses.",
  competitive_pattern: "Rule 7: a relevant competitive pattern comes before an unconfirmed hypothesis.",
  hypothesis: "Rule 8: an unconfirmed hypothesis is used only when nothing stronger speaks to it.",
};

const RANK_WORDS: Record<ConflictRank, string> = {
  capability_or_security: "editor capability",
  project_instruction: "explicit instruction for this project",
  brand_requirement: "brand requirement",
  confirmed_preference: "confirmed preference",
  professional_principle: "professional principle",
  observed_preference: "observed preference",
  competitive_pattern: "competitive reference",
  hypothesis: "unconfirmed hypothesis",
};

export const rankIndex = (r: ConflictRank): number => CONFLICT_PRIORITY.indexOf(r);

/** Every style leaf as "section.leaf" with its value. */
export function leaves(style: StyleSpec | null | undefined): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [section, v] of Object.entries(style ?? {})) {
    if (!v || typeof v !== "object") continue;
    for (const [leaf, value] of Object.entries(v)) if (value !== undefined) out.set(`${section}.${leaf}`, value);
  }
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Deep equality on JSON values. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
  }
  return false;
}

/** Whether a value has what was rejected: every key of a rejected object, every item of a rejected list. */
export function hasRejected(value: unknown, rejected: unknown): boolean {
  if (isObj(rejected)) return isObj(value) && Object.entries(rejected).every(([k, r]) => hasRejected(value[k], r));
  if (Array.isArray(rejected)) return Array.isArray(value) && rejected.every((r) => value.some((v) => same(v, r)));
  return same(value, rejected);
}

/** The capability a style path needs, when the editor has none of it. */
export function blockedPath(path: string): { id: string; what: string; ref: string } | null {
  const id = STYLE_CAPABILITY[path];
  if (!id || !isCapabilityId(id)) return null;
  const c = CAPABILITIES[id];
  return c.status === "none" ? { id, what: c.what, ref: c.ref } : null;
}

/**
 * What a rejection says, as the editing model is told to avoid it: each place with its value. A "no" to what was
 * SEEN in the brand's videos, or found in what was heard in them, is kept and reaches no cut (style.ts FOUND_LEAVES; of a wish, three parts of the
 * captions do, carriedFrom below): a customer who says it
 * is not their style is told that changes no video today, so it is never handed to the editing model as something
 * to avoid. Null: the rejection speaks only to such places, and no line is written for it. "" for a rejection with
 * no style value at all (its name alone is said).
 */
export function rejectedWords(style: StyleSpec | null | undefined): string | null {
  const all = Array.from(leaves(style));
  const said = all.filter(([p]) => !isFoundPath(p));
  if (all.length && !said.length) return null;
  return said.map(([p, v]) => `${p} ${JSON.stringify(v)}`).join(", ");
}

/**
 * A style without what it says at the places that hold what was SEEN in the brand's videos or found in what was heard
 * in them (style.ts FOUND_LEAVES: SEEN_LEAVES and TOLD_LEAVES),
 * and how many such places it spoke to. A cut has no use for a description in a look's words, so retrieval takes
 * these places out before anything is weighed (retrieve.ts): what a customer is told changes no video must cost a
 * cut nothing, not a line of the knowledge block and not a character of the package's room, or it would push other
 * knowledge out. (What the editor CAN act on is put back in the editor's own places by seenInEditorTerms, below.)
 * `style` is null where nothing else was said.
 */
export function withoutSeen(style: StyleSpec | null | undefined): { style: StyleSpec | null; seen: number } {
  if (!style || typeof style !== "object") return { style: style ?? null, seen: 0 };
  let seen = 0;
  const out: Record<string, Record<string, unknown>> = {};
  for (const [section, v] of Object.entries(style)) {
    if (!v || typeof v !== "object") continue;
    const kept = Object.entries(v).filter(([leaf, value]) => { const is = value !== undefined && isFoundPath(`${section}.${leaf}`); if (is) seen++; return !is; });
    if (kept.length) out[section] = Object.fromEntries(kept);
  }
  if (!seen) return { style, seen: 0 };
  return { style: Object.keys(out).length ? (out as StyleSpec) : null, seen };
}

/**
 * The one place for what was seen that the editor can act on in part, and what that part is (Phase 3, workstream D,
 * item D2). A look says of a brand's captions "no background", "at the top", "key words stand out by a colour"; three
 * of those are, word for word, choices SOCIA's editor already has a rule for. Only those are carried over, and only
 * where the look's word names the editor's choice exactly:
 *   background  none, box or pill    -> captions.background { kind }    (the rule sets the caption box on or off)
 *   position    top, middle, bottom  -> captions.placement { slot }     ("upper middle" and "lower middle" name no slot)
 *   highlight   none                 -> captions.highlight { mode: "none" }
 *               color                -> captions.highlight { mode: "selective", color } with the highlight's colour where one was kept
 * Nothing else of the look is carried over: its typeface, weight, size, case, colour, outline, shadow, spacing and
 * how many words are on screen have no rule in the editor, and a band, a box behind each line, or key words that
 * stand out by weight, size or a background are not choices the editor has. Those stay kept and reach no cut.
 */
export const SEEN_IN_EDITOR_TERMS: Readonly<Record<string, { leaves: readonly string[]; only: string }>> = {
  "captions.seen": {
    leaves: ["captions.background", "captions.placement", "captions.highlight"],
    only: "the caption box on or off (where no background, a box or a pill was seen), the top, middle or bottom of the frame (where that is where they were seen), and key words highlighted in a colour or not at all",
  },
};

/**
 * What a style says was seen, in the editor's own places, for the parts SEEN_IN_EDITOR_TERMS names. One style leaf
 * for each part that is carried over; {} where none is. Never a guess: a word with no exact choice gives nothing.
 */
export function seenInEditorTerms(style: StyleSpec | null | undefined): Record<string, unknown> {
  const seen = (style as { captions?: { seen?: Record<string, unknown> } } | null | undefined)?.captions?.seen;
  const out: Record<string, unknown> = {};
  if (!seen || typeof seen !== "object") return out;
  if (seen.background === "none" || seen.background === "box" || seen.background === "pill") out["captions.background"] = { kind: seen.background };
  if (seen.position === "top" || seen.position === "middle" || seen.position === "bottom") out["captions.placement"] = { slot: seen.position };
  if (seen.highlight === "none") out["captions.highlight"] = { mode: "none" };
  else if (seen.highlight === "color") out["captions.highlight"] = typeof seen.highlightColor === "string" && /^#[0-9a-f]{6}$/i.test(seen.highlightColor) ? { mode: "selective", color: seen.highlightColor.toLowerCase() } : { mode: "selective" };
  return out;
}

/**
 * A preference as the carry rule reads it. `formats`: its scope by content format or kind of video (types.ts); absent
 * is read as brand-wide.
 */
export type CarrySource = { id: string; kind: string; confidence: string; value: StyleSpec | null; updatedAt: string; projectId?: string | null; formats?: readonly string[] | null };
/** What decides, beyond the preference itself, whether a part of what was seen is carried into the editor's settings. */
export type CarryContext = {
  /** The brand's saved video settings say something about captions, or may: a caption setting, or any note on the style sheet (existingStyle.ts savedOnCaptions). */
  savedCaptions: boolean;
  /** The places this project's settings speak to: the settings as they are used, without what they say was seen. */
  project?: ReadonlySet<string>;
  /** The project the cut is for, where there is one. One project's preferences speak only on that project's cuts. */
  projectId?: string | null;
  /** The brand's active preferences; the one asked about may be among them. */
  preferences: readonly CarrySource[];
};
/**
 * Why a part is not carried: the brand has a caption setting or a style sheet note saved for its videos; the preference itself says
 * something at that setting; this project's settings do; another preference of the brand does; or a newer answer
 * about what was seen names the same setting.
 */
export type StoodAside = "saved_style" | "itself" | "project" | "another" | "newer";

/** Changed later, by the moment and not by how it is written ("Z" or "+00:00"); the id decides between two of one moment. */
const newerThan = (a: CarrySource, b: CarrySource) => {
  const [ta, tb] = [Date.parse(a.updatedAt), Date.parse(b.updatedAt)];
  const [x, y] = Number.isFinite(ta) && Number.isFinite(tb) ? [ta, tb] : [a.updatedAt, b.updatedAt];
  return x > y || (x === y && a.id > b.id);
};
/**
 * Stated and confirmed, and not for one kind of video only (kindScope.ts): a kind-scoped answer about what was seen
 * is never carried in this slice. (That it never stops a brand-wide carry, as another preference or as a newer
 * answer, is the `others` filter in carriedFrom.)
 */
const carries = (p: CarrySource) => p.kind === "explicit" && p.confidence === "confirmed" && !hasKindScope(p.formats);

/**
 * The parts of what one preference says was seen that a cut carries into the editor's own settings, and why each
 * other part it names is not. The ONE rule for it: a cut's knowledge (retrieve.ts) and the level a person is shown
 * (lib/editingDna/supportLevel.ts) both ask here, so the screen cannot promise what a cut does not do.
 *
 * Carried only from a preference the customer stated and confirmed, and never over another preference of the
 * brand, this project's settings, a newer answer or what the brand saved for its captions (a technique's or a
 * reference's value it outranks, like any confirmed preference):
 *   - nothing while the brand's saved video settings say anything about captions. Not all of those are style values
 *     (a "lower" position, a highlight colour, the caption edge are applied by the editor itself), and a carried box,
 *     slot or highlight would override or switch off what was saved. So where there is one, or a note on the style sheet (free words that may be about captions), they stand whole;
 *   - not into a place where the preference itself, this project's settings, or any other active preference of the
 *     brand (its own, one SOCIA noticed, a rejection, for any content format or platform) says something. One for
 *     one of the brand's own kinds of video only (kindScope.ts) does not count: no cut that names no kind reads it,
 *     and on its kind's cut it is weighed against the carried part by rank (at the same rank it comes first). One
 *     project's preference counts only on a cut for that project: no other cut reads it, so on any other cut there
 *     is nothing of it to compete with;
 *   - where two confirmed answers about what was seen name the same setting, only the one changed last is carried.
 * Pure.
 */
export function carriedFrom(p: CarrySource, ctx: CarryContext): { carried: Record<string, unknown>; aside: Record<string, StoodAside> } {
  const carried: Record<string, unknown> = {};
  const aside: Record<string, StoodAside> = {};
  if (!carries(p)) return { carried, aside };
  const own = leaves(withoutSeen(p.value).style);
  // A preference for one kind of video only is not in the way, as another preference or as a newer answer: it is
  // used only on a cut that names its kind, where it is weighed against this brand-wide part by rank (at the same
  // rank it comes first), and a cut that names no kind must be exactly what it would be without it (retrieve.ts,
  // inventory D66). Without this, a newer kind-scoped captions answer would stop the brand-wide carry on every cut.
  const others = ctx.preferences.filter((x) => x.id !== p.id && (x.projectId == null || x.projectId === (ctx.projectId ?? null)) && !hasKindScope(x.formats));
  for (const [leaf, value] of Object.entries(seenInEditorTerms(p.value))) {
    if (ctx.savedCaptions) aside[leaf] = "saved_style";
    else if (own.has(leaf)) aside[leaf] = "itself";
    else if (ctx.project?.has(leaf)) aside[leaf] = "project";
    else if (others.some((x) => leaves(withoutSeen(x.value).style).has(leaf))) aside[leaf] = "another";
    else if (others.some((x) => carries(x) && newerThan(x, p) && leaf in seenInEditorTerms(x.value))) aside[leaf] = "newer";
    else carried[leaf] = value;
  }
  return { carried, aside };
}

export const EDITOR_PROVENANCE = (id: string, ref: string): Provenance => ({ library: "editor", entryId: id, source: `capability map: ${id} (${ref})`, evidence: "technical_fact", confidence: "high" });

export type Resolution = {
  decisions: StyleDecision[];
  /** The winning value for each path that has one, as one style. */
  resolved: StyleSpec;
  constraints: Constraint[];
};

const setPath = (s: Record<string, Record<string, unknown>>, path: string, value: unknown) => {
  const [section, leaf] = path.split(".");
  (s[section] ??= {})[leaf] = value;
};

const REJECTED_RULE = "The customer rejected this value.";
/** Said after the rank's rule where another value of the same rank lost: the words every cut has had. */
export const SAME_RANK = " At the same priority the entry for this format comes first, then the newer one.";
/** The same, where a preference for this cut's kind of video won (only on a cut that names a kind). */
export const SAME_RANK_KIND = " At the same priority the entry for this cut's kind of video comes first, then the newer one.";
/**
 * Whether a path was decided by a rejection: every source that spoke to it had the value the customer rejected, so
 * the winner is the rejection itself and its value is `{ avoid: <what was rejected> }`, never a value to use. Pure.
 */
export function decidedByRejection(d: Pick<StyleDecision, "winner" | "rule">): boolean {
  const v = d.winner.value;
  return isObj(v) && Object.keys(v).length === 1 && "avoid" in v && d.rule.endsWith(REJECTED_RULE);
}

/**
 * Resolves every style path any candidate speaks to. Pure: the same inputs
 * always give the same decisions.
 */
export function resolveConflicts(candidates: Candidate[], rejections: Rejection[] = []): Resolution {
  const byPath = new Map<string, { c: Candidate; value: unknown }[]>();
  for (const c of candidates) for (const [path, value] of leaves(c.style)) byPath.set(path, [...(byPath.get(path) ?? []), { c, value }]);
  const rejectedAt = new Map<string, { r: Rejection; value: unknown }[]>();
  for (const r of rejections) for (const [path, value] of leaves(r.style)) rejectedAt.set(path, [...(rejectedAt.get(path) ?? []), { r, value }]);

  const decisions: StyleDecision[] = [];
  const constraints: Constraint[] = [];
  const resolved: Record<string, Record<string, unknown>> = {};

  for (const path of Array.from(byPath.keys()).sort()) {
    const list = byPath.get(path)!.slice().sort((a, b) => rankIndex(a.c.rank) - rankIndex(b.c.rank) || a.c.order - b.c.order);
    const loser = (x: { c: Candidate; value: unknown }) => ({ rank: x.c.rank, provenance: x.c.provenance, value: x.value });

    const blocked = blockedPath(path);
    if (blocked) {
      const prov = EDITOR_PROVENANCE(blocked.id, blocked.ref);
      decisions.push({
        path, winner: { rank: "capability_or_security", provenance: prov, value: null }, losers: list.map(loser), rule: RANK_RULE.capability_or_security,
        why: `${path} needs "${blocked.id}", which SOCIA's editor does not have (${blocked.what}). ${list.map((x) => x.c.label).join(", ")} cannot be carried out.`,
      });
      constraints.push({ kind: "unsupported_capability", text: `${path} cannot be set: the editor has no ${blocked.id} (${blocked.what})`, provenance: prov });
      continue;
    }

    // A rejection removes every weaker candidate that has the rejected value.
    const rej = rejectedAt.get(path) ?? [];
    const struck = new Map<Candidate, Rejection>();
    for (const x of list) {
      const hit = rej.find((r) => rankIndex(r.r.rank) <= rankIndex(x.c.rank) && hasRejected(x.value, r.value));
      if (hit) struck.set(x.c, hit.r);
    }
    const live = list.filter((x) => !struck.has(x.c));
    if (!live.length) {
      const r = rej.find((y) => list.some((x) => struck.get(x.c) === y.r))!;
      decisions.push({
        path, winner: { rank: r.r.rank, provenance: r.r.provenance, value: { avoid: r.value } }, losers: list.map(loser),
        rule: `${RANK_RULE[r.r.rank]} ${REJECTED_RULE}`,
        why: `The customer rejected ${JSON.stringify(r.value)} for ${path} (${r.r.label}), so ${list.map((x) => x.c.label).join(", ")} is not used.`,
      });
      continue;
    }
    const win = live[0];
    const differ = list.filter((x) => x !== win && (struck.has(x.c) || !same(x.value, win.value)));
    const agree = live.filter((x) => x !== win && same(x.value, win.value));
    setPath(resolved, path, win.value);
    const sameRank = differ.filter((x) => x.c.rank === win.c.rank && !struck.has(x.c));
    // The same-rank words name what put the winner first: a kind's own entry on its kind's cut (never by its name),
    // else the format. Every decision a kind's entry did not win keeps the words it always had.
    const rule = differ.length
      ? `${RANK_RULE[win.c.rank]}${sameRank.length ? (win.c.forKind ? SAME_RANK_KIND : SAME_RANK) : ""}`
      : `Only ${RANK_WORDS[win.c.rank]} speaks to this, so it stands.`;
    const why = [
      `${win.c.label} (${RANK_WORDS[win.c.rank]}) sets ${path} to ${JSON.stringify(win.value)}`,
      differ.length ? `over ${differ.map((x) => `${x.c.label} (${RANK_WORDS[x.c.rank]}${struck.has(x.c) ? ", rejected by the customer" : ""})`).join(", ")}` : null,
      agree.length ? `${agree.length} other source${agree.length === 1 ? " agrees" : "s agree"}` : null,
    ].filter(Boolean).join("; ");
    decisions.push({ path, winner: { rank: win.c.rank, provenance: win.c.provenance, value: win.value }, losers: differ.map(loser), rule, why: `${why}.` });
  }

  for (const r of rejections) {
    const what = rejectedWords(r.style);
    if (what === null) continue;
    constraints.push({ kind: "avoid", text: `The customer rejected: ${r.label}${what ? ` (${what})` : ""}`, provenance: r.provenance });
  }
  return { decisions, resolved: resolved as StyleSpec, constraints };
}
