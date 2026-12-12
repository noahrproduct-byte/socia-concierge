// Proposals from the references a person chose (Phase 5, 5b/17): where LEND_MIN_REFERENCES (3) or more of a brand's
// chosen references agree on a value SOCIA already holds for them (what a look saw, mapped onto the editor's own
// places by lib/editingKnowledge/references/chosenLend.ts), that value is offered back as a proposal. Pure. No model
// is called, nothing is stored, and nothing here changes a preference: a proposal is only shown, and becomes a
// preference only when the customer confirms it on My editing style, as every proposal from edits does (./fromEdits.ts).
// A value an active preference of the brand already holds at that place is not proposed; one the customer dismissed
// is not offered again (by its key).

import { LEND_MIN_REFERENCES } from "@/lib/editingKnowledge/patternStore";
import { asStyle, seenLendable } from "@/lib/editingKnowledge/references/chosenLend";
import { withoutSeen } from "@/lib/editingKnowledge/conflicts";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";
import type { ReferenceVideo } from "@/lib/editingKnowledge/types";

export type ReferenceProposal = {
  key: string;
  path: string;
  value: StyleSpec;
  category: StyleCategory;
  /** How many of the chosen references hold this value, of how many were read. */
  references: number; of: number;
  referenceIds: string[];
  /** The lowest confidence a look gave among them: a model's reading of still frames, never measured. */
  confidence: string;
};

type Chosen = Pick<ReferenceVideo, "id" | "characteristics" | "observations"> & { availability: { footage: boolean } };
const ORDER: Record<string, number> = { low: 0, medium: 1, high: 2 };

export const referenceProposalKey = (path: string, value: unknown): string => `reference:${path}:${JSON.stringify(value)}`;

export function proposalsFromReferences(chosen: readonly Chosen[], preferences: readonly { value: StyleSpec | null }[], dismissed: ReadonlySet<string> = new Set()): ReferenceProposal[] {
  const held = new Set<string>();
  for (const p of preferences) for (const [s, v] of Object.entries(p.value ?? {})) for (const l of Object.keys(v ?? {})) held.add(`${s}.${l}`);
  const by = new Map<string, { path: string; value: unknown; ids: string[]; confidence: string }>();
  const read = chosen.filter((r) => r.availability.footage);
  for (const r of read) {
    for (const l of seenLendable(r, withoutSeen(r.characteristics ?? {}).style)) {
      const key = referenceProposalKey(l.path, l.value);
      const had = by.get(key) ?? { path: l.path, value: l.value, ids: [], confidence: l.confidence };
      if (!had.ids.includes(r.id)) had.ids.push(r.id);
      if (ORDER[l.confidence] < ORDER[had.confidence]) had.confidence = l.confidence;
      by.set(key, had);
    }
  }
  return Array.from(by.entries())
    .filter(([key, x]) => x.ids.length >= LEND_MIN_REFERENCES && !held.has(x.path) && !dismissed.has(key))
    .map(([key, x]) => ({ key, path: x.path, value: asStyle([{ path: x.path, value: x.value, from: "", confidence: x.confidence }]) as StyleSpec, category: x.path.split(".")[0] as StyleCategory, references: x.ids.length, of: read.length, referenceIds: [...x.ids].sort(), confidence: x.confidence }))
    .sort((a, b) => b.references - a.references || a.key.localeCompare(b.key));
}
