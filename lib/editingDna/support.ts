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
// A mark is about the path, not about one value: a rule can still skip a
// value the editor has no setting for (a font that is not one of the
// editor's), and says so on the cut.
//
// The four levels, kept apart because they are not the same thing (Noah's
// brief, section 23: "Do not treat adding a brand description to a model
// prompt as completed personalization"):
//   set_by_rule   a rule sets an editor field from it
//   editor_only   the editor has the operation, in whole or in part, and no
//                 rule sets it from a preference
//   unsupported   the editor does not have the operation; it is stored and
//                 nothing applies it
//   not_recorded  the capability map names no operation for it, so SOCIA
//                 cannot say the editor does it

import type { z } from "zod";
import { CAPABILITIES, isCapabilityId, type CapabilityId, type CapabilityStatus } from "@/lib/editingKnowledge/capabilities";
import { blockedPath, leaves } from "@/lib/editingKnowledge/conflicts";
import { INSIDE_SUPPORTED_PART, RULE_PATHS, RULE_PATHS_READ_WITH } from "@/lib/editingKnowledge/personalize";
import { STYLE_CAPABILITY, styleSpec, type StyleSpec } from "@/lib/editingKnowledge/style";

export const SUPPORT_LEVELS = ["set_by_rule", "editor_only", "unsupported", "not_recorded"] as const;
export type SupportLevel = (typeof SUPPORT_LEVELS)[number];

export type SupportMark = {
  /** "typography.headline" */
  path: string;
  level: SupportLevel;
  /** The capability the mark was read from; null when the map names none for the path. */
  capability: CapabilityId | null;
  status: CapabilityStatus | null;
  /** What happens to this part of a profile on a cut, in words. */
  says: string;
};

const NO_RULE = "No rule sets it from a preference. It can reach the editing model as knowledge, which is not the same as setting it.";
const limitsOf = (id: CapabilityId): string => (CAPABILITIES[id] as { limits?: string }).limits ?? "";
/** A record's own entry only: a path named like something every object has ("constructor") is not an entry. */
const own = <T>(record: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(record, key) ? record[key] : undefined);

/** The mark for one style path ("section.leaf"). Pure. */
export function supportOfPath(path: string): SupportMark {
  const ruleCap = own(RULE_PATHS, path);
  if (ruleCap) {
    const status = CAPABILITIES[ruleCap].status;
    const part = INSIDE_SUPPORTED_PART[ruleCap];
    if (status === "full") return { path, level: "set_by_rule", capability: ruleCap, status, says: "A rule sets this on a cut from a confirmed preference." };
    if (part) return { path, level: "set_by_rule", capability: ruleCap, status, says: `A rule sets part of this on a cut from a confirmed preference: ${part}.` };
    // personalize.ts does not run a rule whose capability is not full, outside the parts it names.
    return { path, level: "editor_only", capability: ruleCap, status, says: `A rule exists for this, but it is not run: the editor's support is ${status === "partial" ? "partial" : "not checked"}. ${limitsOf(ruleCap)}`.trim() };
  }
  const withPath = own(RULE_PATHS_READ_WITH, path);
  if (withPath) {
    const cap = RULE_PATHS[withPath];
    return { path, level: "set_by_rule", capability: cap, status: CAPABILITIES[cap].status, says: `Read only as part of the rule for ${withPath}; it sets nothing by itself.` };
  }
  const id = own(STYLE_CAPABILITY, path);
  if (!id || !isCapabilityId(id)) {
    return { path, level: "not_recorded", capability: null, status: null, says: `The capability map names no editor operation for this, so SOCIA cannot say the editor does it. ${NO_RULE}` };
  }
  const c = CAPABILITIES[id];
  if (blockedPath(path)) return { path, level: "unsupported", capability: id, status: c.status, says: `SOCIA's editor cannot do this. It would need: ${c.what} It is kept in the profile and nothing applies it.` };
  const can = c.status === "full" ? `The editor can do this: ${c.what}`
    : c.status === "partial" ? `The editor does part of this: ${c.what} ${limitsOf(id)}`.trim()
    : `The editor has code for this that has not been checked: ${c.what} ${limitsOf(id)}`.trim();
  return { path, level: "editor_only", capability: id, status: c.status, says: `${can} ${NO_RULE}` };
}

/** One mark for each path a style speaks to, in path order. Pure. */
export function supportOf(style: StyleSpec | null | undefined): SupportMark[] {
  return Array.from(leaves(style).keys()).sort().map(supportOfPath);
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
