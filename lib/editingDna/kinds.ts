// Which of a brand's own kinds of video each counted video is in (Phase 3,
// Personal Editing DNA, slice "kinds"). Pure: nothing is read or stored here and
// nothing is classified.
//
// One grouping for every count by kind: the measured patterns
// (./kindPatterns.ts patternsByKind) and the findings from what a look saw
// (./seenKindFindings.ts seenByKind) both ask this, so a video is in the same
// kind for both. The rule is written out in ./kindPatterns.ts, where it was
// first built:
//   - the videos are the measured patterns' own (./patterns.ts measuredVideos):
//     each file once, read, none taken out; a video is in at most one kind;
//   - a file stored under several posts takes the kind the customer set on any
//     of its posts before one SOCIA suggested, and among those the post stored
//     first; only the brand's own posts are looked at;
//   - names that differ only in capitals, spacing or the way an accent is
//     written are one kind (lib/editingKnowledge/kindScope.ts kindKey), shown
//     under the customer's spelling where they named any video of it, else
//     SOCIA's, the post stored first among those;
//   - a kind exists only where a row names it. A name on nobody's word
//     (formatBasis "unknown") is not a kind.

import { kindKey, kindName } from "@/lib/editingKnowledge/kindScope";
import { measuredVideos } from "./patterns";
import { OWN_ORIGINS, type DnaVideo } from "./types";

type Row = Parameters<typeof measuredVideos>[0][number] & Pick<DnaVideo, "format" | "formatBasis">;

/** The kind one counted video is in: its key, the kind's shown name, and whether the customer put this video there. */
export type VideoKind = { key: string; name: string; customer: boolean };

export type KindsOf = {
  /** For each counted video (./patterns.ts measuredVideos, by its id), its kind. A video with no kind is not here. */
  of: Map<string, VideoKind>;
  /** Each kind that holds at least one counted video: its key and the name it is shown under. */
  shown: Map<string, string>;
  /** Counted videos with no kind: they count in the brand as a whole only. */
  unkinded: number;
};

type Named = { name: string; customer: boolean; createdAt: string; id: string };
/** Stored first; the id settles a tie. */
const first = <T extends { createdAt: string; id: string }>(a: T, b: T): T => (a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.id < b.id) ? a : b);
/** The customer's word before SOCIA's suggestion, then the one stored first. */
const better = (a: Named, b: Named): Named => (a.customer !== b.customer ? (a.customer ? a : b) : first(a, b));

/** The kind of each counted video, and the name each kind is shown under. Pure; never throws; the same in any row order. */
export function kindsOf(rows: Row[]): KindsOf {
  const videos = measuredVideos(rows);
  // The kind each of the brand's own posts names, and for each file the one that stands for it.
  const named = (r: Row): Named | null => {
    const name = r.format ? kindName(r.format) : "";
    return name && r.formatBasis !== "unknown" ? { name, customer: r.formatBasis === "customer", createdAt: r.createdAt, id: r.id } : null;
  };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ofFile = new Map<string, Named>();
  for (const r of rows) {
    if (!OWN_ORIGINS.includes(r.origin) || !r.fingerprint) continue;
    const k = named(r);
    if (k) ofFile.set(r.fingerprint, ofFile.has(r.fingerprint) ? better(ofFile.get(r.fingerprint)!, k) : k);
  }
  const of = new Map<string, VideoKind>();
  const names = new Map<string, Named>();
  let unkinded = 0;
  for (const v of videos) {
    const row = byId.get(v.id);
    const k = row ? (row.fingerprint ? ofFile.get(row.fingerprint) ?? null : named(row)) : null;
    if (!k) { unkinded += 1; continue; }
    const key = kindKey(k.name);
    of.set(v.id, { key, name: "", customer: k.customer });
    names.set(key, names.has(key) ? better(names.get(key)!, k) : k);
  }
  const shown = new Map(Array.from(names.entries()).map(([key, n]) => [key, n.name] as const));
  for (const [id, k] of of) of.set(id, { ...k, name: shown.get(k.key)! });
  return { of, shown, unkinded };
}
