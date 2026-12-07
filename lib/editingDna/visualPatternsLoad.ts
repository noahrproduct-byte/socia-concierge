// A brand's composition, editing technique and colour patterns from the rows as
// they stand (Phase 3, workstream B, item B1). Server only. Read by
// ./seenFindingsLoad.ts, for the My editing style screen and for an answer to
// what was seen.
//
// The same reading as the text on screen (./textPatternsLoad.ts): the brand's
// videos are read as that brand's (lib/editingDna/store.ts), and what was seen
// in each is read from the store of what was seen
// (lib/videoObservations/store.ts) under the key a look writes it under: the
// customer and the file's fingerprint, at each kind's current version. So only
// what was seen in THIS customer's files is ever read here, whatever any other
// customer's rows hold, and a public post's row (keyed by its short code) is not
// read at all. Nothing is stored.

import type { createServiceClient } from "@/lib/supabase/service";
import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { readObservations } from "@/lib/videoObservations/store";
import { COLOR_VERSION, COMPOSITION_VERSION, TECHNIQUES_VERSION } from "@/lib/videoObservations/visual";
import { listVideos } from "./store";
import { lookKeys } from "./textPatternsLoad";
import type { DnaVideo } from "./types";
import { VISUAL_KINDS, visualPatternsOf, type VisualKind, type VisualPatterns, type VisualSeenByFile } from "./visualPatterns";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

const VERSIONS: Record<VisualKind, number> = { composition: COMPOSITION_VERSION, techniques: TECHNIQUES_VERSION, color: COLOR_VERSION };

/**
 * What the composition, editing techniques and colour of the brand's own videos have in common
 * (./visualPatterns.ts). `svc`: the service-role client, for the store of what was seen, which no browser session
 * can read.
 */
export async function brandVisualPatterns(ctx: BrandCtx, svc: Svc, rows?: DnaVideo[]): Promise<StoreResult<VisualPatterns>> {
  const all: StoreResult<DnaVideo[]> = rows ? { ok: true, data: rows } : await listVideos(ctx);
  if (!all.ok) return all;
  // The keys are the brand's own read files under this customer's own key (./textPatternsLoad.ts lookKeys).
  const byKey = lookKeys(ctx.ownerId, all.data);
  const keys = Array.from(byKey.keys());
  const seen: VisualSeenByFile = { composition: new Map(), techniques: new Map(), color: new Map() };
  for (const kind of VISUAL_KINDS) {
    const got = await readObservations(svc, keys, kind, VERSIONS[kind]);
    if (!got.ok) return { ok: false, code: "db", error: `SOCIA couldn't read what was seen in the brand's videos: ${got.error}` };
    const into = seen[kind] as Map<string, unknown>;
    // What is on a row is handed on as it is: ./visualPatterns.ts passes over anything that is not in the shape a look keeps.
    for (const [key, row] of got.data) { const fp = byKey.get(key); if (fp) into.set(fp, row.observations); }
  }
  return { ok: true, data: visualPatternsOf(all.data, seen) };
}
