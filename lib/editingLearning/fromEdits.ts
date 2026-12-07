// Proposals from a person's own edits (roadmap 7b): the changes a person keeps making by hand to the cuts SOCIA made,
// counted across a brand's cuts, and a repeated one offered back as a proposal. Pure. No model is called, nothing is
// stored, and nothing here changes a preference or a cut: a proposal is only shown, and becomes a preference only when
// the customer confirms it (./decide.ts, through the same rules as every other answer on My editing style).
//
// What is counted is what lib/editingDna/feedbackStore.ts records today, one row for each thing a person changed by
// hand on one making of one cut (from what, to what), read with listFeedback (net rows only: a thing put back where
// it started is not a change).
//
// THE RULE (EDIT_RULE below; held in ./fromEdits.test.ts):
//   1. Only the cuts SOCIA made count (cut_by "socia"): a change to the person's own edit is not a change to what
//      SOCIA made. A cut is one cut (its id) however many times SOCIA made it again or it was saved, read in its
//      latest state: the rows of the latest making it was changed by hand in (a later making nobody changed has
//      no rows, so it is not what is read).
//   2. The cuts a thing could have been changed on are the cuts SOCIA made that the person changed something on by
//      hand (a recorded hand edit of any kind), and that have the thing: a recorded change of it, or the cut as stored
//      now has it (the font of a cut with a style set, a highlight colour where one is set). A cut whose stored
//      version cannot be read cannot be checked: where one falls among the cuts that would be counted, nothing is
//      proposed for that thing (`notProposed`, "unchecked"), so no sentence counts a cut it could not check.
//   3. For each thing, the last EDIT_RULE.window (10) such cuts, newest first by the person's latest change on each.
//      Every cut counts once, however many saves changed it and however recent it is: the newest cuts weigh no more
//      than the old.
//   4. "The same change" is the thing set to the same value (./editValues.ts sameChangeKey). It is proposed when it
//      was made on at least EDIT_RULE.minCuts (3) of those cuts AND on at least 3 in 5 of them (EDIT_RULE.share).
//   5. Only a value the shared style schema has a place for is proposed (./editValues.ts styleValueOf). A repeated
//      change with no such value is counted and not proposed (`notProposed`).
//   6. A proposal the customer dismissed is not offered again for the same value (`dismissed`, by its key).
// The sentence says the counts and what was counted (./words.ts proposalSays): "You changed where the captions sit to
// the top in 4 of the last 5 cuts you changed by hand", and where a newer cut changed by hand was left out for not
// having the thing (`everyCut` false), "... cuts you changed by hand that had a style set".

import type { FeedbackRow } from "@/lib/editingDna/feedbackStore";
import { FEEDBACK_KINDS, FEEDBACK_THINGS, type FeedbackKind, type FeedbackValue } from "@/lib/editingDna/feedback";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";
import type { Edl } from "@/lib/studioClips/types";
import { editValueWords, sameChangeKey, styleValueOf } from "./editValues";

export const EDIT_RULE = {
  /** The fewest cuts the same change must be made on. */
  minCuts: 3,
  /** The least share of the counted cuts it must be made on: atLeast in every `of`. */
  share: { atLeast: 3, of: 5 },
  /** How many of a thing's latest cuts are counted. */
  window: 10,
} as const;

/** One cut SOCIA made that the person changed something on by hand, as the rule reads it. */
export type EditedCut = {
  key: string; buildId: string;
  /** Its latest making: only its rows are read. */
  cutRound: number;
  /** The time of the person's latest recorded change on its latest making. */
  at: string;
  /** The rows of its latest making, by thing. */
  rows: Map<FeedbackKind, FeedbackRow>;
};

/** The proposal's key: the thing and its value. A dismissal is kept by it. */
export const proposalKey = (kind: FeedbackKind, value: FeedbackValue): string => `${kind}:${sameChangeKey(kind, value)}`;

export type EditProposal = {
  key: string;
  kind: FeedbackKind;
  /** The style path the thing speaks to. */
  path: string;
  /** What the thing is, in words. */
  thing: string;
  /** The value the person set, as the editor holds it, and as the editor names it. */
  to: FeedbackValue; toWords: string;
  /** How many of the counted cuts the change was made on, and how many were counted. */
  cuts: number; of: number;
  /**
   * True where the counted cuts are simply the last `of` cuts changed by hand (none newer was left out for not having
   * the thing): the sentence then says "of the last `of` cuts you changed by hand". False: it says which cuts.
   */
  everyCut: boolean;
  /** What SOCIA had made on those cuts, each value with how many cuts it was on; null words where the cut had none. */
  from: { words: string | null; cuts: number }[];
  /** The style value it would set, and its category. */
  value: StyleSpec; category: StyleCategory;
  /** The cuts it rests on. */
  buildIds: string[];
};

export type NotProposed = { kind: FeedbackKind; key: string; cuts: number; of: number; why: "no_style_value" | "dismissed" | "unchecked" };

export type EditCounts = {
  /** Cuts SOCIA made that the person changed something on by hand. */
  editedCuts: number;
  /** The rows read, of cuts SOCIA made, and of the person's own edits (not counted). */
  rows: number; ownEditRows: number;
};

export type EditProposals = { proposals: EditProposal[]; notProposed: NotProposed[]; counts: EditCounts };

/** Whether a change on `cuts` of `of` counted cuts meets the rule. */
export const meetsRule = (cuts: number, of: number): boolean => cuts >= EDIT_RULE.minCuts && of > 0 && cuts * EDIT_RULE.share.of >= of * EDIT_RULE.share.atLeast;

/** The cuts SOCIA made that were changed by hand, one for each cut in its latest making, newest first, from a brand's rows. */
export function editedCuts(rows: readonly FeedbackRow[]): EditedCut[] {
  const cuts = new Map<string, EditedCut>();
  for (const r of rows) {
    if (r.cutBy !== "socia" || !(FEEDBACK_KINDS as readonly string[]).includes(r.kind)) continue;
    const c = cuts.get(r.buildId);
    // A later making replaces what was read of an earlier one; an earlier making's rows are not read.
    if (!c || r.cutRound > c.cutRound) { cuts.set(r.buildId, { key: r.buildId, buildId: r.buildId, cutRound: r.cutRound, at: r.lastAt, rows: new Map([[r.kind, r]]) }); continue; }
    if (r.cutRound < c.cutRound) continue;
    if (r.lastAt > c.at) c.at = r.lastAt;
    c.rows.set(r.kind, r);
  }
  return Array.from(cuts.values()).sort((a, b) => (a.at === b.at ? a.key.localeCompare(b.key) : a.at < b.at ? 1 : -1));
}

/**
 * Whether a cut has the thing, so it could have been changed on it (rule 2): yes, no, or null where it cannot be
 * checked (no recorded change of it, and the cut as stored, by its id, is absent or cannot be read).
 */
export function couldChange(cut: EditedCut, kind: FeedbackKind, stored: ReadonlyMap<string, Edl | null>): boolean | null {
  if (cut.rows.has(kind)) return true;
  const edl = stored.get(cut.buildId);
  if (!edl || !Array.isArray(edl.segments)) return null;
  try { return FEEDBACK_THINGS[kind].read(edl) !== null; } catch { return null; }
}

/** The cuts counted for a thing (rules 2 and 3), whether they are simply the last ones changed by hand, and whether a cut that could not be checked stood among them. */
function countedFor(cuts: readonly EditedCut[], kind: FeedbackKind, stored: ReadonlyMap<string, Edl | null>): { counted: EditedCut[]; everyCut: boolean; unchecked: boolean } {
  const counted: EditedCut[] = [];
  let skipped = false;
  for (const c of cuts) {
    if (counted.length >= EDIT_RULE.window) break;
    const can = couldChange(c, kind, stored);
    if (can === null) return { counted, everyCut: false, unchecked: true };
    if (can) counted.push(c);
    else skipped = true;
  }
  return { counted, everyCut: !skipped, unchecked: false };
}

/** The proposals a brand's own edits support now, by the rule in the header. Pure; never throws on rows it can read. */
export function proposalsFromEdits(rows: readonly FeedbackRow[], stored: ReadonlyMap<string, Edl | null>, dismissed: ReadonlySet<string> = new Set()): EditProposals {
  const cuts = editedCuts(rows);
  const counts: EditCounts = { editedCuts: cuts.length, rows: rows.filter((r) => r.cutBy === "socia").length, ownEditRows: rows.filter((r) => r.cutBy !== "socia").length };
  const proposals: EditProposal[] = [];
  const notProposed: NotProposed[] = [];
  for (const kind of FEEDBACK_KINDS) {
    const path = FEEDBACK_THINGS[kind].path;
    if (!path) continue;
    const { counted, everyCut, unchecked } = countedFor(cuts, kind, stored);
    const of = counted.length;
    const byValue = new Map<string, { to: FeedbackValue; rows: FeedbackRow[] }>();
    for (const c of counted) {
      const r = c.rows.get(kind);
      if (!r) continue;
      const k = sameChangeKey(kind, r.to);
      const g = byValue.get(k) ?? { to: r.to, rows: [] };
      g.rows.push(r);
      byValue.set(k, g);
    }
    for (const g of byValue.values()) {
      const n = g.rows.length;
      if (!meetsRule(n, of)) continue;
      const key = proposalKey(kind, g.to);
      if (unchecked) { notProposed.push({ kind, key, cuts: n, of, why: "unchecked" }); continue; }
      if (dismissed.has(key)) { notProposed.push({ kind, key, cuts: n, of, why: "dismissed" }); continue; }
      const value = styleValueOf(kind, g.to);
      const toWords = editValueWords(kind, g.to);
      if (!value || !toWords) { notProposed.push({ kind, key, cuts: n, of, why: "no_style_value" }); continue; }
      const from = new Map<string | null, number>();
      for (const r of g.rows) { const w = editValueWords(kind, r.from); from.set(w, (from.get(w) ?? 0) + 1); }
      proposals.push({
        key, kind, path, thing: thingWords(kind), to: g.to, toWords, cuts: n, of, everyCut,
        from: Array.from(from.entries()).map(([words, n]) => ({ words, cuts: n })).sort((a, b) => b.cuts - a.cuts || String(a.words).localeCompare(String(b.words))),
        value, category: Object.keys(value)[0] as StyleCategory, buildIds: g.rows.map((r) => r.buildId),
      });
    }
  }
  proposals.sort((a, b) => b.cuts / b.of - a.cuts / a.of || b.cuts - a.cuts || a.key.localeCompare(b.key));
  return { proposals, notProposed, counts };
}

const thingWords = (kind: FeedbackKind): string => FEEDBACK_THINGS[kind].what;
