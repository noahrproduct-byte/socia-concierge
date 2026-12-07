// What was heard in a brand's own videos and how they are told, counted across
// them from the rows as they stand (heard step 2b; ./toldPatterns.ts). Server
// only. Read beside the findings from what a look saw (./seenFindingsLoad.ts),
// whose findings it is appended to for the brand as a whole.
//
// The same reading as the text on screen and the picture (./textPatternsLoad.ts,
// ./visualPatternsLoad.ts): the brand's videos are read as that brand's
// (lib/editingDna/store.ts), and what is on record for each file is read from the
// store of what is known about a video (lib/videoObservations/store.ts) under the
// key it is written under: the customer and the file's fingerprint (lookKeys), at
// each kind's current version. So only what is on record for THIS customer's
// files is ever read here, whatever any other customer's rows hold. A transcript
// or a reading is never kept under a public post's key (lib/videoObservations/
// keys.ts mayHold), and none is asked for under one. Nothing is stored.

import type { createServiceClient } from "@/lib/supabase/service";
import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { readObservations, type ObservationRow } from "@/lib/videoObservations/store";
import { STORY_VERSION } from "@/lib/videoObservations/story";
import { TRANSCRIPT_VERSION } from "@/lib/videoObservations/transcript";
import { TYPOGRAPHY_VERSION } from "@/lib/videoObservations/typography";
import { COMPOSITION_VERSION } from "@/lib/videoObservations/visual";
import type { ObservationKind } from "@/lib/videoObservations/keys";
import { listVideos } from "./store";
import { lookKeys } from "./textPatternsLoad";
import { toldPatternsOf, type ToldByFile, type ToldPatterns } from "./toldPatterns";
import type { DnaVideo } from "./types";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/** The kinds read, each at the version of its shape that is counted. */
export const TOLD_READS: readonly { kind: ObservationKind; version: number }[] = [
  { kind: "transcript", version: TRANSCRIPT_VERSION },
  { kind: "storytelling", version: STORY_VERSION },
  { kind: "typography", version: TYPOGRAPHY_VERSION },
  { kind: "composition", version: COMPOSITION_VERSION },
];

/**
 * What was heard in the brand's own videos and how they are told (./toldPatterns.ts). `svc`: the service-role client,
 * for the store, which no browser session can read. `rows`: the brand's video rows where the caller has read them
 * already; they are read here otherwise.
 */
export async function brandToldPatterns(ctx: BrandCtx, svc: Svc, rows?: DnaVideo[]): Promise<StoreResult<ToldPatterns>> {
  const all: StoreResult<DnaVideo[]> = rows ? { ok: true, data: rows } : await listVideos(ctx);
  if (!all.ok) return all;
  // The keys are the brand's own read files under this customer's own key (./textPatternsLoad.ts lookKeys).
  const byKey = lookKeys(ctx.ownerId, all.data);
  const keys = Array.from(byKey.keys());
  const got = new Map<ObservationKind, Map<string, ObservationRow>>();
  for (const { kind, version } of TOLD_READS) {
    const r = await readObservations(svc, keys, kind, version);
    if (!r.ok) return { ok: false, code: "db", error: `SOCIA couldn't read what is on record for the brand's videos: ${r.error}` };
    got.set(kind, r.data);
  }
  // What is on a row is handed on as it is: ./toldPatterns.ts passes over anything that is not in the shape kept.
  const by: ToldByFile = { transcript: new Map(), storytelling: new Map(), typography: new Map(), composition: new Map() };
  const byFile = <T>(kind: ObservationKind, into: Map<string, T>, of: (row: ObservationRow) => T) => {
    for (const [key, row] of got.get(kind)!) { const fp = byKey.get(key); if (fp) into.set(fp, of(row)); }
  };
  byFile("transcript", by.transcript as Map<string, unknown>, (r) => r.observations);
  byFile("storytelling", by.storytelling as Map<string, unknown>, (r) => r.observations);
  // The frames a look was given are the row's own record of what was looked at, and when.
  byFile("typography", by.typography as Map<string, { observations: unknown; frames: unknown }>, (r) => ({ observations: r.observations, frames: r.frames }));
  byFile("composition", by.composition as Map<string, unknown>, (r) => r.observations);
  return { ok: true, data: toldPatternsOf(all.data, by) };
}
