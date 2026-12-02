// Which of a brand's stored videos count as evidence, each file once.
//
// Every post keeps its own row (lib/editingDna/store.ts): the same file can be
// reached as an Instagram post and as an upload, and both are stored with their
// own details. Nothing stored marks one as "the duplicate", so nothing stored
// can drift. Counting a file once is decided here, when the evidence is read,
// from the rows as they are. Pure.
//
// The rule, within a class (the brand's own videos, or the customer's
// references; a file may be both, and then counts once in each):
//   - Rows that hold the same file (the same content fingerprint) are one video.
//     The one that counts is the earliest stored, so the answer does not change
//     when a later copy arrives.
//   - If the customer excluded any row of that file, the file is out: they took
//     that video out of their profile, whichever post it came from.
//   - A row with no fingerprint is counted by itself. SOCIA has not had its
//     file, so it cannot know it is the same video as another.

import { isReference, type DnaVideo } from "./types";

type Row = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt">;

const fileKey = (v: Pick<Row, "origin" | "fingerprint">): string | null => (v.fingerprint ? `${isReference(v.origin) ? "ref" : "own"}:${v.fingerprint}` : null);
const earliest = <T extends Row>(a: T, b: T): T => (a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.id < b.id) ? a : b);

/** The rows that count, one per file, exclusions applied to the whole file. Input order is kept. */
export function countedOnce<T extends Row>(rows: T[]): T[] {
  const keep = new Map<string, T>();
  const out = new Set<string>();
  for (const r of rows) {
    const k = fileKey(r);
    if (!k) continue;
    if (r.excludedAt) out.add(k);
    const had = keep.get(k);
    keep.set(k, had ? earliest(had, r) : r);
  }
  return rows.filter((r) => {
    const k = fileKey(r);
    if (!k) return !r.excludedAt;
    return !out.has(k) && keep.get(k)!.id === r.id;
  });
}

/** A row SOCIA actually read, in full or in part. Queued, failed and never-reached rows are not. */
export const wasRead = (v: Pick<DnaVideo, "analysisStatus">): boolean => v.analysisStatus === "completed" || v.analysisStatus === "partial";

/**
 * The evidence SOCIA actually read: the counted rows (above) whose file was
 * read under any of its posts. A file the customer excluded under one post is
 * not here, however many other posts of it were read. This is what "there is
 * something in the profile" means (lib/editingDna/store.ts confirmProfile).
 */
export function countedRead<T extends Row & Pick<DnaVideo, "analysisStatus">>(rows: T[]): T[] {
  const read = new Set<string>();
  for (const r of rows) { const k = fileKey(r); if (k && wasRead(r)) read.add(k); }
  return countedOnce(rows).filter((r) => { const k = fileKey(r); return wasRead(r) || (k != null && read.has(k)); });
}

/** The ids of the other rows that hold the same file as `row`, in its class and in the other one. */
export function sameFile<T extends Row>(row: Pick<Row, "id" | "origin" | "fingerprint">, rows: T[]): { sameClass: string[]; otherClass: string[] } {
  if (!row.fingerprint) return { sameClass: [], otherClass: [] };
  const others = rows.filter((r) => r.id !== row.id && r.fingerprint === row.fingerprint);
  const mine = isReference(row.origin);
  return { sameClass: others.filter((r) => isReference(r.origin) === mine).map((r) => r.id), otherClass: others.filter((r) => isReference(r.origin) !== mine).map((r) => r.id) };
}
