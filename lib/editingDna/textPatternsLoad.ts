// A brand's text patterns from the rows as they stand (Phase 3, part 14e).
// Server only. Nothing calls this yet: no route, no screen.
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
import { listVideos } from "./store";
import { textPatternsOf, type TextPatterns } from "./textPatterns";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/**
 * What the text on screen in the brand's own videos has in common (./textPatterns.ts). `svc`: the service-role
 * client, for the store of what was seen, which no browser session can read.
 */
export async function brandTextPatterns(ctx: BrandCtx, svc: Svc): Promise<StoreResult<TextPatterns>> {
  const all = await listVideos(ctx);
  if (!all.ok) return all;
  // The key is built from the row's own customer, which is the brand's owner; a row that is somehow another's is not asked about.
  const byKey = new Map<string, string>();
  for (const v of all.data) {
    if (v.userId !== ctx.ownerId) continue;
    const k = fileKey(v.userId, v.fingerprint);
    if (k && v.fingerprint) byKey.set(k, v.fingerprint);
  }
  const seen = await readObservations(svc, Array.from(byKey.keys()), "typography", TYPOGRAPHY_VERSION);
  if (!seen.ok) return { ok: false, code: "db", error: `SOCIA couldn't read what was seen in the brand's videos: ${seen.error}` };
  const byFile = new Map<string, Typography>();
  for (const [key, row] of seen.data) { const fp = byKey.get(key); if (fp) byFile.set(fp, row.observations as Typography); }
  return { ok: true, data: textPatternsOf(all.data, byFile) };
}
