// A brand's text patterns from the rows as they stand (Phase 3, part 14e).
// Server only. Read by ./seenFindingsLoad.ts, for the My editing style screen
// and for an answer to what was seen.
//
// The brand's videos are read as that brand's (lib/editingDna/store.ts). What
// was seen in each is read from the store of what was seen
// (lib/videoObservations/store.ts) under the key a study writes it under: the
// customer and the file's fingerprint. So only what was seen in THIS
// customer's files is ever read here, whatever any other customer's rows
// hold, and a public post's row (keyed by its short code) is not read at all.
// Nothing is stored: the counts are those of the videos now in the profile
// and the looks now on record.

import type { createServiceClient } from "@/lib/supabase/service";
import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { fileKey } from "@/lib/videoObservations/keys";
import { readObservations } from "@/lib/videoObservations/store";
import { TYPOGRAPHY_VERSION, type Typography } from "@/lib/videoObservations/typography";
import { wasRead } from "./evidence";
import { listVideos } from "./store";
import { textPatternsOf, type TextPatterns } from "./textPatterns";
import { OWN_ORIGINS, type DnaVideo } from "./types";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/**
 * The keys what was seen is asked for under, each with its file's fingerprint. Every key is built from the brand's
 * owner and a file one of this brand's own rows holds, so nothing that was seen for another customer, or under a
 * public post's key, can be asked for. Only the brand's own rows that were read: no other row is counted
 * (./patterns.ts measuredVideos) or decides what a result says (a reference, or a row never read, was not "taken
 * out"), and a study reads a sample, so the number of keys follows the videos studied and not every post on record.
 */
export function lookKeys(ownerId: string, rows: Pick<DnaVideo, "origin" | "fingerprint" | "analysisStatus">[]): Map<string, string> {
  const byKey = new Map<string, string>();
  for (const v of rows) {
    if (!OWN_ORIGINS.includes(v.origin) || !wasRead(v)) continue;
    const k = fileKey(ownerId, v.fingerprint);
    if (k && v.fingerprint) byKey.set(k, v.fingerprint);
  }
  return byKey;
}

/**
 * What was seen of the text on screen in the brand's own files, by each file's fingerprint: the read, apart from the
 * count, so one reading can be counted for the brand as a whole and for each kind of video (./seenFindingsLoad.ts).
 * One read of the store of what was seen (asked in parts of READ_MANY_AT_ONCE keys). `svc`: the service-role client,
 * for that store, which no browser session can read. `rows`: the brand's own video rows, already read.
 */
export async function brandTypography(ctx: Pick<BrandCtx, "ownerId">, svc: Svc, rows: DnaVideo[]): Promise<StoreResult<Map<string, Typography>>> {
  const byKey = lookKeys(ctx.ownerId, rows);
  const seen = await readObservations(svc, Array.from(byKey.keys()), "typography", TYPOGRAPHY_VERSION);
  if (!seen.ok) return { ok: false, code: "db", error: `SOCIA couldn't read what was seen in the brand's videos: ${seen.error}` };
  const byFile = new Map<string, Typography>();
  // What is on a row is handed on as it is: ./textPatterns.ts passes over anything that is not in the shape a look keeps.
  for (const [key, row] of seen.data) { const fp = byKey.get(key); if (fp) byFile.set(fp, row.observations as Typography); }
  return { ok: true, data: byFile };
}

/**
 * What the text on screen in the brand's own videos has in common (./textPatterns.ts). `svc`: the service-role
 * client, for the store of what was seen, which no browser session can read. `rows`: the brand's video rows where
 * the caller has read them already; they are read here otherwise.
 */
export async function brandTextPatterns(ctx: BrandCtx, svc: Svc, rows?: DnaVideo[]): Promise<StoreResult<TextPatterns>> {
  const all: StoreResult<DnaVideo[]> = rows ? { ok: true, data: rows } : await listVideos(ctx);
  if (!all.ok) return all;
  const byFile = await brandTypography(ctx, svc, all.data);
  if (!byFile.ok) return byFile;
  return { ok: true, data: textPatternsOf(all.data, byFile.data) };
}
