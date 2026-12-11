// What a look saw in a brand's own videos, for the brand as a whole and for
// each of its own kinds of video (Phase 3, Personal Editing DNA, slice
// "kinds"). Pure: nothing is read or stored here and no model is called.
//
// The same counting as the brand's own findings, over a kind's own videos,
// with the same honesty as the measured patterns by kind (./kindPatterns.ts):
//   - `all` is exactly the brand's findings as they are counted without kinds
//     (./seenFindings.ts seenFindingsFrom over ./textPatterns.ts textPatternsOf
//     and ./visualPatterns.ts visualPatternsOf). Nothing about kinds changes it.
//   - A kind is one the rows name (./kinds.ts kindsOf), never one worked out
//     here. Its videos are the looked-at videos of the brand (the same choice
//     as the brand's: ./textPatterns.ts lookedVideos, ./visualPatterns.ts
//     lookedVisualVideos) that kindsOf puts in it; each video is in at most
//     one kind. They are counted by the very same functions
//     (textPatternsFrom, visualPatternsFrom, seenFindingsFrom), unchanged.
//   - Where none of a kind's videos was looked at for the text, or for the
//     picture, that counter is not run: its "none of the brand's videos" note
//     would be wrong for a kind.
//   - On whose word: how many of the kind's looked-at videos the customer put
//     there and how many SOCIA's read grouped there. Where the looked-at videos
//     are all of the kind's counted videos, the note is the kind's own
//     (./kindPatterns.ts whoseWord, the same sentence its measures carry);
//     where they are fewer, a note about the looked-at ones, so no count of
//     "the videos of this kind" is ever a count of only some of them.
//   - A kind with no finding of its own says, in one sentence, that the brand
//     as a whole is what there is for it.
//   - A part of a kind's finding is said to differ from the brand as a whole
//     only where both have a usual value for it and the two disagree: two
//     words that are not the same word, or two colours farther apart than
//     ./countRule.ts COLOR_NEAR on red, green or blue (the counting's own
//     nearness). That is the only comparison made.
//   - The counting modules' own notes are given for a kind where the brand's
//     notes do not already say them (what the counts rest on is said once).
// Nothing here reaches a cut; an answer for a kind is made in ./decisions.ts.

import { COLOR_NEAR, isHex } from "./countRule";
import { kindsOf } from "./kinds";
import { whoseWord } from "./kindPatterns";
import { seenFindingsFrom, type SeenFinding, type SeenFindings } from "./seenFindings";
import type { ToldPatterns } from "./toldPatterns";
import { lookedVideos, textPatternsFrom, textPatternsOf, type TextPatterns } from "./textPatterns";
import type { Typography } from "@/lib/videoObservations/typography";
import { lookedVisualVideos, visualPatternsFrom, visualPatternsOf, type VisualPatterns, type VisualSeenByFile } from "./visualPatterns";

type Row = Parameters<typeof textPatternsOf>[0][number] & Parameters<typeof visualPatternsOf>[0][number] & Parameters<typeof kindsOf>[0][number];

/** A kind's finding: the brand's kind of finding, counted over the kind's own videos, and where it differs from the brand as a whole. */
export type SeenKindFinding = SeenFinding & {
  /** The parts (property keys) where both this kind and the brand as a whole have a usual value and the two disagree. */
  differs: string[];
};

export type SeenKind = {
  /** The name the kind is shown under (./kinds.ts). */
  kind: string;
  /** Its key: what a preference for this kind is scoped to. */
  key: string;
  /** Of the kind's videos that were looked at: how many the customer put in this kind, and how many SOCIA's read grouped there. */
  byCustomer: number;
  bySocia: number;
  /** On whose word ALL the kind's counted videos are in it (./kindPatterns.ts whoseWord); null where the customer put every one there. */
  whose: string | null;
  /** The kind's own videos that count and were looked at, for the text on screen and for the picture. */
  looked: { text: number; visual: number };
  findings: SeenKindFinding[];
  /** On whose word, that the brand as a whole is what there is where nothing of its own was found, and the counting's own notes the brand's do not already say. */
  notes: string[];
};

export type SeenByKind = { all: SeenFindings; kinds: SeenKind[] };

export const SEEN_KIND_NOTES = {
  tooFew: "Too few videos of this kind were looked at to say what they have in common. The brand as a whole is what there is for it.",
  /** Where fewer than all the kind's videos were looked at: on whose word the looked-at ones are in it. */
  suggested: "Every video of this kind that was looked at was put there by SOCIA's read, not by you. The grouping is a suggestion.",
  mixed: (mine: number, all: number) => `${mine} of the ${all} videos of this kind that were looked at ${mine === 1 ? "was" : "were"} put there by you; SOCIA's read grouped the ${all - mine === 1 ? "other" : "others"}, as a suggestion.`,
} as const;
/** On whose word the looked-at videos are in a kind, where they are fewer than all its videos; null where the customer put every one there. */
const lookedWhose = (byCustomer: number, all: number): string | null => (all <= 0 ? null : byCustomer === 0 ? SEEN_KIND_NOTES.suggested : byCustomer < all ? SEEN_KIND_NOTES.mixed(byCustomer, all) : null);

const EMPTY_TEXT: TextPatterns = { looked: 0, withText: 0, roles: [], patterns: [], notes: [] };
const EMPTY_VISUAL: VisualPatterns = { looked: 0, kinds: [], patterns: [], notes: [] };

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Two usual values that disagree: colours farther apart than the counting's nearness on some channel, any other word not the same. */
export function disagree(a: string, b: string): boolean {
  if (isHex(a) && isHex(b)) { const [x, y] = [rgb(a), rgb(b)]; return x.some((v, i) => Math.abs(v - y[i]) > COLOR_NEAR); }
  return a.toLowerCase() !== b.toLowerCase();
}

function differsFrom(f: SeenFinding, whole: SeenFinding | undefined): string[] {
  if (!whole) return [];
  return f.parts.filter((p) => {
    if (!p.usual || p.value == null) return false;
    const w = whole.parts.find((x) => x.property === p.property);
    return Boolean(w?.usual && w.value != null && disagree(p.value, w.value));
  }).map((p) => p.property);
}

/**
 * The brand's findings from what a look saw, and each kind's, from the rows as they stand and what was seen in each
 * file (by fingerprint; the caller reads it once, for this customer's own files). Pure; never throws; the same in
 * any row order. `told`: what was heard in the brand's videos, counted (./toldPatterns.ts); it is the brand's only
 * (`all`): nothing heard is counted by kind of video in this step.
 */
export function seenByKind(rows: Row[], text: ReadonlyMap<string, Typography>, visual: VisualSeenByFile, told?: ToldPatterns): SeenByKind {
  const all = seenFindingsFrom(textPatternsOf(rows, text), visualPatternsOf(rows, visual), told);
  const grouped = kindsOf(rows);
  if (!grouped.shown.size) return { all, kinds: [] };
  const textAll = lookedVideos(rows, text);
  const visualAll = lookedVisualVideos(rows, visual);
  const keys = Array.from(grouped.shown.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const kinds = keys.map((key): SeenKind => {
    const mine = (id: string) => grouped.of.get(id)?.key === key;
    const t = textAll.filter((v) => mine(v.id));
    const v = visualAll.filter((x) => mine(x.id));
    const found = seenFindingsFrom(t.length ? textPatternsFrom(t) : EMPTY_TEXT, v.length ? visualPatternsFrom(v) : EMPTY_VISUAL);
    const ids = new Set([...t.map((x) => x.id), ...v.map((x) => x.id)]);
    const byCustomer = Array.from(ids).filter((id) => grouped.of.get(id)?.customer).length;
    // The kind as a whole, and the looked-at videos where they are fewer.
    const inKind = Array.from(grouped.of.values()).filter((x) => x.key === key);
    const whole = whoseWord(inKind.filter((x) => x.customer).length, inKind.length);
    const whose = ids.size === inKind.length ? whole : lookedWhose(byCustomer, ids.size);
    const notes = [
      ...(whose ? [whose] : []),
      ...(found.findings.length ? [] : [SEEN_KIND_NOTES.tooFew]),
      ...found.notes.filter((n) => !all.notes.includes(n)),
    ];
    return {
      kind: grouped.shown.get(key)!, key, byCustomer, bySocia: ids.size - byCustomer, whose: whole, looked: found.looked,
      findings: found.findings.map((f) => ({ ...f, differs: differsFrom(f, all.findings.find((w) => w.path === f.path)) })),
      notes,
    };
  });
  return { all, kinds };
}
