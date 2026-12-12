// Combinations of techniques, checked across the library (added 2026-12-07). Pure.
//
// A combination is a technique entry with a `combination` (types.ts combinationSpec): named members, each with the
// role it plays and the order it comes in. A hook's `combinesWith` names the techniques a hook works with; a
// combination says how a particular group of them works together. docs/editing-knowledge/README.md "Combinations of
// techniques" is the one description. This file holds the rules a single entry cannot check by itself, because they
// need the rest of the library:
//   - every member of a combination is a technique in the library, and none is itself a combination;
//   - no two members conflict (either lists the other in `conflicts`) unless the combination names the pair in
//     `memberConflicts`, with why it holds them together all the same;
//   - every hook partner is a technique in the library, and a partner that is itself a hook lists the first one back
//     (a partner that is not a hook, such as a shot-selection technique, has no `combinesWith` to list it in), unless
//     the link may stay one-sided (oneSidedAllowed: a staged entry naming a text entry or an editor rule);
//   - every rule a combination names (`rules`: an editor rule or a held-back entry it relies on, not a member) exists: an
//     editor rule in the library, or, where the caller gives the held-back ids (the seed's test does), one of those;
//   - and which combinations a request can use: retrieve.ts returns one as a structured group only when every member
//     is eligible for the request and at least one is selected (combinationGroup).

import { partnerId, type CombinationSpec, type HookSpec, type TechniqueCategory } from "./types";

/** What the checks read of a technique, as written in the seed (input) or as stored (output). */
type Entry = { id: string; reach?: string | null; conflicts?: readonly string[] | null; hook?: Pick<HookSpec, "combinesWith"> | null; combination?: { members: CombinationSpec["members"]; memberConflicts?: CombinationSpec["memberConflicts"]; rules?: CombinationSpec["rules"] } | null };

/**
 * The member rules for one combination, against the entries its members name (the library, or the rows a write read):
 * each member exists and is not a combination, and no two conflict unless `memberConflicts` says why. Empty when it
 * keeps them, or when `t` is not a combination. The store applies it on every write of a combination (store.ts).
 *
 * A rule it names (`rules`) is checked against the library where the library holds it (it must be an editor rule
 * there). One the library does not hold is a held-back entry or a mistake: with `heldBack` given (the seed's own
 * test passes seed/heldBack.ts's ids) it must be one of those; without it (the store, which holds no held-back entry
 * and cannot read the seed's list) it is not judged here.
 */
export function combinationMemberIssues(t: Entry, library: ReadonlyMap<string, Entry>, heldBack?: ReadonlySet<string>): string[] {
  const c = t.combination;
  if (!c) return [];
  const out: string[] = [];
  const conflict = (a: Entry, b: Entry) => (a.conflicts ?? []).includes(b.id) || (b.conflicts ?? []).includes(a.id);
  const members = c.members.map((m) => library.get(m.id));
  c.members.forEach((m, i) => {
    if (!members[i]) out.push(`${t.id}: member ${m.id} is not in the library.`);
    else if (members[i]!.combination) out.push(`${t.id}: member ${m.id} is itself a combination.`);
  });
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
    const a = members[i], b = members[j];
    if (!a || !b || !conflict(a, b)) continue;
    const named = (c.memberConflicts ?? []).some((p) => (p.a === a.id && p.b === b.id) || (p.a === b.id && p.b === a.id));
    if (!named) out.push(`${t.id}: members ${a.id} and ${b.id} conflict, and the combination does not say why it holds them together.`);
  }
  for (const r of c.rules ?? []) {
    const row = library.get(r);
    if (row) { if (row.reach !== "editor_rule") out.push(`${t.id}: rule ${r} is in the library but is not an editor rule.`); }
    else if (heldBack && !heldBack.has(r)) out.push(`${t.id}: rule ${r} is neither an editor rule in the library nor held back.`);
  }
  return out;
}

/**
 * A link that may stay one-sided (2026-12-07, the Phase 4 integration step): a staged entry, or a combination, may name
 * an entry sent as text or an editor rule without that entry naming it back. Adding the reverse link would change a
 * text entry (its seed version, which the knowledge block prints), so the reverse links are added to the text entries
 * when staged knowledge is released, in the consolidated testing stage. Between two entries of the same reach, and
 * between text entries, links stay mutual.
 */
export function oneSidedAllowed(from: { reach?: string | null; combination?: unknown }, to: { reach?: string | null; combination?: unknown }): boolean {
  const fromStaged = from.reach === "staged" || Boolean(from.combination);
  const toReleased = !to.combination && (to.reach == null || to.reach === "text" || to.reach === "editor_rule");
  return fromStaged && toReleased;
}

/** Every rule above that the library breaks, in words; empty when it keeps them all. `heldBack`: see combinationMemberIssues. */
export function combinationIssues(techniques: readonly Entry[], heldBack?: ReadonlySet<string>): string[] {
  const byId = new Map(techniques.map((t) => [t.id, t]));
  const out: string[] = [];
  for (const t of techniques) {
    out.push(...combinationMemberIssues(t, byId, heldBack));
    for (const p of t.hook?.combinesWith ?? []) {
      const id = partnerId(p);
      const other = byId.get(id);
      if (!other) { out.push(`${t.id}: hook partner ${id} is not in the library.`); continue; }
      if (other.hook && !oneSidedAllowed(t, other) && !(other.hook.combinesWith ?? []).some((q) => partnerId(q) === t.id)) out.push(`${t.id}: hook partner ${id} is a hook and does not list ${t.id} back.`);
    }
  }
  return out;
}

/**
 * A combination as retrieval returns it: its members in order, each said selected or only eligible. `rules` (the
 * editor rules and held-back entries it names, never members) only where the combination names any, so a group of one
 * that names none is the object it was.
 */
export type CombinationGroup = {
  id: string;
  name: string;
  category: TechniqueCategory;
  members: { id: string; role: string; order: number; selected: boolean }[];
  effectiveWhen: string[];
  provenance: { library: "techniques"; entryId: string; version: number; source: string };
  rules?: string[];
};

/**
 * The group for one combination, or null: every member must be eligible for this request (it passed retrieval's
 * filters: active, in scope, not an editor rule), and at least one selected (its values may apply).
 */
export function combinationGroup(
  t: { id: string; name: string; category: TechniqueCategory; version: number; evidence: { source: string }[]; combination?: CombinationSpec | null },
  eligible: ReadonlySet<string>, selected: ReadonlySet<string>,
): CombinationGroup | null {
  const c = t.combination;
  if (!c || !c.members.every((m) => eligible.has(m.id)) || !c.members.some((m) => selected.has(m.id))) return null;
  const members = [...c.members].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).map((m) => ({ id: m.id, role: m.role, order: m.order, selected: selected.has(m.id) }));
  return { id: t.id, name: t.name, category: t.category, members, effectiveWhen: [...c.effectiveWhen], provenance: { library: "techniques", entryId: t.id, version: t.version, source: t.evidence[0]?.source ?? "SOCIA editing knowledge" }, ...(c.rules?.length ? { rules: [...c.rules] } : {}) };
}
