// What happens on a cut to each part of a brand's editing profile (brief
// sections 12 and 23, acceptance test 27): "Where the editing engine supports
// these operations, use the learned preferences during editing. Where it does
// not, store the knowledge and mark the capability as unsupported." Pure.
//
// Nothing here decides anything. It reads what the one decision system
// already does and says it for one style path at a time:
//   - lib/editingKnowledge/personalize.ts RULE_PATHS: the paths a rule sets on
//     a cut from a confirmed preference;
//   - lib/editingKnowledge/conflicts.ts blockedPath: the paths the editor
//     cannot do, where nothing wins;
//   - lib/editingKnowledge/capabilities.ts: the capability map those two read.
// A mark from supportOfPath is about the path, not about one value: a rule
// can still skip a value the editor has no setting for (a font that is not
// one of the editor's), and says so on the cut. Nor is it about who holds the
// value: a rule sets a cut only from what the customer stated or confirmed
// (personalize.ts APPLIED_RANKS, confidence "confirmed"). supportFor is the
// mark for one holder: a preference of one standing, or a measured pattern.
//
// The four levels, kept apart because they are not the same thing (Noah's
// brief, section 23: "Do not treat adding a brand description to a model
// prompt as completed personalization"):
//   set_by_rule   a rule sets an editor field from it
//   editor_only   the editor has the operation, in whole or in part, and no
//                 rule sets it: none exists for the path, or (supportFor) the
//                 holder is not one a rule sets a cut from. For the measures
//                 of pace the operation is cutting itself, and the mark says
//                 nothing in the editor aims at a number
//   unsupported   the editor does not have the operation; it is stored and
//                 nothing applies it
//   not_recorded  the capability map names no operation for it, so SOCIA
//                 cannot say the editor does it

import type { z } from "zod";
import { CAPABILITIES, isCapabilityId, type CapabilityId, type CapabilityStatus } from "@/lib/editingKnowledge/capabilities";
import { SEEN_IN_EDITOR_TERMS, blockedPath, leaves, seenInEditorTerms, type StoodAside } from "@/lib/editingKnowledge/conflicts";
import { INSIDE_SUPPORTED_PART, RULE_PATHS, RULE_PATHS_READ_WITH, RULE_SETS_ONLY } from "@/lib/editingKnowledge/personalize";
import { STYLE_CAPABILITY, styleSpec, type StyleSpec } from "@/lib/editingKnowledge/style";

export const SUPPORT_LEVELS = ["set_by_rule", "editor_only", "unsupported", "not_recorded"] as const;
export type SupportLevel = (typeof SUPPORT_LEVELS)[number];

export type SupportMark = {
  /** "typography.headline" */
  path: string;
  level: SupportLevel;
  /** The capability the mark was read from; null when the map names none for the path, and for a place whose parts are carried into several other places' rules (conflicts.ts SEEN_IN_EDITOR_TERMS), where no one capability stands for it. */
  capability: CapabilityId | null;
  status: CapabilityStatus | null;
  /** What happens to this part of a profile on a cut, in words. */
  says: string;
  /**
   * For a mark at level set_by_rule, how the rule uses the path, so a screen need not read `says`:
   *   whole  the rule sets the editor's field from everything the value says (where the editor has a setting
   *          that matches the value);
   *   part   the rule sets only the part named, whatever the value: because the editor does only that part
   *          (personalize.ts INSIDE_SUPPORTED_PART), or because the rule leaves the rest of the value out
   *          (RULE_SETS_ONLY: a caption box's colour, a caption's exact position);
   *   with   the path is read only as part of another path's rule and sets nothing by itself.
   * Absent at every other level.
   */
  rule?: { kind: "whole" } | { kind: "part"; part: string } | { kind: "with"; path: string };
};

/** The capability the measures of pace are filed under: cutting itself, which has no number to aim at. */
const AIMLESS: CapabilityId = "cut_trim_reorder";
const NO_RULE = "No rule sets it from a preference. It can reach the editing model as knowledge, which is not the same as setting it.";
const limitsOf = (id: CapabilityId): string => (CAPABILITIES[id] as { limits?: string }).limits ?? "";
/** A record's own entry only: a path named like something every object has ("constructor") is not an entry. */
const own = <T>(record: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined);

/** The mark for one style path ("section.leaf"). Pure. */
export function supportOfPath(path: string): SupportMark {
  // A place for what was seen that the editor acts on in part (conflicts.ts SEEN_IN_EDITOR_TERMS): the parts a look's
  // word names exactly are carried over into the editor's own places when a cut's knowledge is put together, and
  // the rules for those places set them. No one capability stands for it, so none is named.
  const carried = own(SEEN_IN_EDITOR_TERMS, path);
  if (carried) return { path, level: "set_by_rule", capability: null, status: null, says: `A rule sets part of this on a cut from a confirmed preference: ${carried.only}.`, rule: { kind: "part", part: carried.only } };
  return markOfPath(path);
}

/** The mark of a path from the rules, the resolver and the capability map alone. */
function markOfPath(path: string): SupportMark {
  const ruleCap = own(RULE_PATHS, path);
  if (ruleCap) {
    const status = CAPABILITIES[ruleCap].status;
    const part = INSIDE_SUPPORTED_PART[ruleCap] ?? own(RULE_SETS_ONLY, path);
    if (status === "full" && !own(RULE_SETS_ONLY, path)) return { path, level: "set_by_rule", capability: ruleCap, status, says: "A rule sets this on a cut from a confirmed preference.", rule: { kind: "whole" } };
    if (part) return { path, level: "set_by_rule", capability: ruleCap, status, says: `A rule sets part of this on a cut from a confirmed preference: ${part}.`, rule: { kind: "part", part } };
    // personalize.ts does not run a rule whose capability is not full, outside the parts it names.
    return { path, level: "editor_only", capability: ruleCap, status, says: `A rule exists for this, but it is not run: the editor's support is ${status === "partial" ? "partial" : "not checked"}. ${limitsOf(ruleCap)}`.trim() };
  }
  const withPath = own(RULE_PATHS_READ_WITH, path);
  if (withPath) {
    const cap = RULE_PATHS[withPath];
    return { path, level: "set_by_rule", capability: cap, status: CAPABILITIES[cap].status, says: `Read only as part of the rule for ${withPath}; it sets nothing by itself.`, rule: { kind: "with", path: withPath } };
  }
  const id = own(STYLE_CAPABILITY, path);
  if (!id || !isCapabilityId(id)) {
    return { path, level: "not_recorded", capability: null, status: null, says: `The capability map names no editor operation for this, so SOCIA cannot say the editor does it. ${NO_RULE}` };
  }
  const c = CAPABILITIES[id];
  if (blockedPath(path)) return { path, level: "unsupported", capability: id, status: c.status, says: `SOCIA's editor cannot do this. It would need: ${c.what} It is kept in the profile and nothing applies it.` };
  // The editor cuts, and nothing in it aims at a number: a pace is the result of a cut, not a setting. Saying "the
  // editor can do this" of a number of cuts a minute would be the profile storing it passed off as the editor doing it.
  if (id === AIMLESS) return { path, level: "editor_only", capability: id, status: c.status, says: `The editor has the operation this comes from (${c.what}) and nothing in it aims at a number for this. ${NO_RULE}` };
  const can = c.status === "full" ? `The editor can do this: ${c.what}`
    : c.status === "partial" ? `The editor does part of this: ${c.what} ${limitsOf(id)}`.trim()
    : `The editor has code for this that has not been checked: ${c.what} ${limitsOf(id)}`.trim();
  return { path, level: "editor_only", capability: id, status: c.status, says: `${can} ${NO_RULE}` };
}

/**
 * Who holds a value: a preference by its standing (what the customer stated; one project's instruction; what the
 * customer rejected; what SOCIA observed or inferred), or a pattern SOCIA measured, which is no preference at all.
 */
export type Holder = "stated" | "this_project_only" | "rejected" | "observed" | "inferred" | "pattern";

const ONLY_FROM_STATED = "A rule sets this on a cut only from a preference the customer stated or confirmed.";
const NOT_SET_FROM: Record<Exclude<Holder, "stated" | "this_project_only">, string> = {
  observed: "This one is what SOCIA observed and the customer has not confirmed, so no rule sets it. It can reach the editing model as knowledge, which is not the same as setting it.",
  inferred: "This one is what SOCIA inferred and the customer has not confirmed, so no rule sets it. It can reach the editing model as knowledge, which is not the same as setting it.",
  rejected: "This one is a rejection, so nothing is set from it. On a cut it applies to, the editing model is told to avoid it, and a source of the same or lower priority that says the same thing is not used.",
  pattern: "This is a pattern SOCIA measured, not a preference, so no rule sets it and it reaches no cut.",
};
export const ONE_PROJECT_ONLY = "This one is an instruction for one project, so it is set on that project's cuts only.";
/** The same limit, at a path no rule sets. */
export const ONE_PROJECT_READ = "This one is an instruction for one project, so it is read for that project's cuts only.";

/** The settings a cut would not carry a part of what was seen into, each with why (conflicts.ts carriedFrom). */
export type Aside = Readonly<Record<string, StoodAside>>;

/**
 * The mark for one style path as one holder holds it. Pure. Where the path has a rule: a rule runs from what the
 * customer stated or confirmed, for the brand or for one project, and from nothing else, so a value held any other
 * way is never marked as set by rule. One project's instruction says, at every path, that it is that project's only.
 * Otherwise the mark is the path's own. One path is the exception to all of this: what was seen of the captions
 * (below), where only a stated value any of which would be carried is marked as set by rule.
 */
export function supportFor(path: string, holder: Holder, value?: StyleSpec | null, aside?: Aside): SupportMark {
  // What was seen is carried into the editor's settings only from what the customer stated and confirmed
  // (lib/editingKnowledge/retrieve.ts). Held any other way (rejected, noticed by SOCIA, one project's) it reaches no
  // cut at all, in any form, so its mark is the place's own: the editor cannot do it. The same where the value is
  // given and nothing of it would be carried: none of its words names a choice the editor has (`value`: the whole
  // style it is part of), or every setting it names is one a cut would not carry it into (`aside`: those settings,
  // each with why, as the cut's own rule gives them: conflicts.ts carriedFrom). Saying "partly" of it would promise
  // a change that cannot come.
  const carried = own(SEEN_IN_EDITOR_TERMS, path);
  const nothingToCarry = Boolean(carried) && value != null && !Object.keys(seenInEditorTerms(value)).some((leaf) => carried!.leaves.includes(leaf) && !(aside && Object.hasOwn(aside, leaf)));
  const m = carried && (holder !== "stated" || nothingToCarry) ? markOfPath(path) : supportOfPath(path);
  if (holder === "stated") return m;
  if (holder === "this_project_only") return { ...m, says: `${m.says} ${m.level === "set_by_rule" ? ONE_PROJECT_ONLY : ONE_PROJECT_READ}` };
  if (m.level !== "set_by_rule") return m;
  return { path: m.path, level: "editor_only", capability: m.capability, status: m.status, says: `${ONLY_FROM_STATED} ${NOT_SET_FROM[holder]}` };
}

/** One mark for each path a style speaks to, in path order. With a holder, the marks are that holder's. Pure. */
export function supportOf(style: StyleSpec | null | undefined, holder: Holder = "stated", aside?: Aside): SupportMark[] {
  return Array.from(leaves(style).keys()).sort().map((path) => supportFor(path, holder, style, aside));
}

/** How many of the marks are at each level. Pure. */
export function supportCounts(marks: readonly SupportMark[]): Record<SupportLevel, number> {
  const out = { set_by_rule: 0, editor_only: 0, unsupported: 0, not_recorded: 0 };
  for (const m of marks) out[m.level] += 1;
  return out;
}

/** Every path the shared style schema has ("section.leaf"), in the schema's order. Pure. */
export function schemaPaths(): string[] {
  return Object.entries(styleSpec.shape).flatMap(([section, optional]) =>
    Object.keys((optional as z.ZodOptional<z.ZodObject>).unwrap().shape).map((leaf) => `${section}.${leaf}`));
}

/** The mark of every path the schema has: how much of what a profile can hold the editor acts on today. Pure. */
export function schemaSupport(): SupportMark[] {
  return schemaPaths().map(supportOfPath);
}
