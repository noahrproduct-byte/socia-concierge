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
//      SOCIA made. A cut is one making of one cut (the cut and its round).
//   2. The cuts a thing could have been changed on are the cuts SOCIA made that the person changed something on by
//      hand (a recorded hand edit of any kind), and that have the thing: a recorded change of it, or the cut as stored
//      now has it (the font of a cut with a style of its own, a caption position on a cut with captions). A cut whose
//      stored version cannot be read counts as one it could have been changed on, which can only make a proposal
//      rarer. A cut nobody changed anything on by hand is not counted: whether it was opened at all is not recorded.
//   3. For each thing, the last EDIT_RULE.window (10) such cuts, newest first by the person's latest change on each.
//      Every cut counts once, however many saves changed it and however recent it is: the newest cuts weigh no more
//      than the old.
//   4. "The same change" is the thing set to the same value (./editValues.ts sameChangeKey). It is proposed when it
//      was made on at least EDIT_RULE.minCuts (3) of those cuts AND on at least 3 in 5 of them (EDIT_RULE.share).
//   5. Only a value the shared style schema has a place for is proposed (./editValues.ts styleValueOf). A repeated
//      change with no such value is counted and not proposed (`notProposed`).
//   6. A proposal the customer dismissed is not offered again for the same value (`dismissed`, by its key).
// The sentence says the counts and the sample: "You changed where the captions sit to the top in 4 of the last 5
// cuts you changed by hand."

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
  key: string; buildId: string; cutRound: number;
  /** The time of the person's latest recorded change on it. */
  at: string;
  /** The rows of it, by thing. */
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
  /** What SOCIA had made on those cuts, each value with how many cuts it was on; null words where the cut had none. */
  from: { words: string | null; cuts: number }[];
  /** The style value it would set, and its category. */
  value: StyleSpec; category: StyleCategory;
  /** The cuts it rests on. */
  buildIds: string[];
};

export type NotProposed = { kind: FeedbackKind; key: string; cuts: number; of: number; why: "no_style_value" | "dismissed" };

export type EditCounts = {
  /** Cuts SOCIA made that the person changed something on by hand. */
  editedCuts: number;
  /** The rows read, of cuts SOCIA made, and of the person's own edits (not counted). */
  rows: number; ownEditRows: number;
};

export type EditProposals = { proposals: EditProposal[]; notProposed: NotProposed[]; counts: EditCounts };

/** Whether a change on `cuts` of `of` counted cuts meets the rule. */
export const meetsRule = (cuts: number, of: number): boolean => cuts >= EDIT_RULE.minCuts && of > 0 && cuts * EDIT_RULE.share.of >= of * EDIT_RULE.share.atLeast;

/** The cuts SOCIA made that were changed by hand, newest first, from a brand's rows. */
export function editedCuts(rows: readonly FeedbackRow[]): EditedCut[] {
  const cuts = new Map<string, EditedCut>();
  for (const r of rows) {
    if (r.cutBy !== "socia" || !(FEEDBACK_KINDS as readonly string[]).includes(r.kind)) continue;
    const key = `${r.buildId}#${r.cutRound}`;
    const c = cuts.get(key) ?? { key, buildId: r.buildId, cutRound: r.cutRound, at: r.lastAt, rows: new Map() };
    if (r.lastAt > c.at) c.at = r.lastAt;
    c.rows.set(r.kind, r);
    cuts.set(key, c);
  }
  return Array.from(cuts.values()).sort((a, b) => (a.at === b.at ? a.key.localeCompare(b.key) : a.at < b.at ? 1 : -1));
}

/**
 * Whether a cut has the thing, so it could have been changed on it (rule 2). `stored`: the cut as it is stored now, by
 * its id; absent or null where it could not be read, and then the cut counts.
 */
export function couldChange(cut: EditedCut, kind: FeedbackKind, stored: ReadonlyMap<string, Edl | null>): boolean {
  if (cut.rows.has(kind)) return true;
  const edl = stored.get(cut.buildId);
  if (!edl || !Array.isArray(edl.segments)) return true;
  try { return FEEDBACK_THINGS[kind].read(edl) !== null; } catch { return true; }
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
    const counted = cuts.filter((c) => couldChange(c, kind, stored)).slice(0, EDIT_RULE.window);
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
      if (dismissed.has(key)) { notProposed.push({ kind, key, cuts: n, of, why: "dismissed" }); continue; }
      const value = styleValueOf(kind, g.to);
      const toWords = editValueWords(kind, g.to);
      if (!value || !toWords) { notProposed.push({ kind, key, cuts: n, of, why: "no_style_value" }); continue; }
      const from = new Map<string | null, number>();
      for (const r of g.rows) { const w = editValueWords(kind, r.from); from.set(w, (from.get(w) ?? 0) + 1); }
      proposals.push({
        key, kind, path, thing: thingWords(kind), to: g.to, toWords, cuts: n, of,
        from: Array.from(from.entries()).map(([words, n]) => ({ words, cuts: n })).sort((a, b) => b.cuts - a.cuts || String(a.words).localeCompare(String(b.words))),
        value, category: Object.keys(value)[0] as StyleCategory, buildIds: g.rows.map((r) => r.buildId),
      });
    }
  }
  proposals.sort((a, b) => b.cuts / b.of - a.cuts / a.of || b.cuts - a.cuts || a.key.localeCompare(b.key));
  return { proposals, notProposed, counts };
}

const thingWords = (kind: FeedbackKind): string => FEEDBACK_THINGS[kind].what;
