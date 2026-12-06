// A brand's findings from what was seen in its own videos, from the rows as
// they stand (Phase 3, workstream B item B3). Server only.
//
// It reads what the two counting loaders read and nothing else
// (./textPatternsLoad.ts, ./visualPatternsLoad.ts): the brand's own video rows,
// and what was seen in each file under this customer's own key. So the
// isolation is theirs: only what was seen in THIS customer's files is ever
// counted. Nothing is stored and no model is called: with no look on record,
// there are no findings.

import type { createServiceClient } from "@/lib/supabase/service";
import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { seenFindingsFrom, type SeenFindings } from "./seenFindings";
import { listVideos } from "./store";
import type { DnaVideo } from "./types";
import { brandTextPatterns } from "./textPatternsLoad";
import { brandVisualPatterns } from "./visualPatternsLoad";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/**
 * `svc`: the service-role client, for the store of what was seen, which no browser session can read. `rows`: the
 * brand's video rows where the caller has read them already. The rows are read once, here or by the caller.
 */
export async function brandSeenFindings(ctx: BrandCtx, svc: Svc, rows?: DnaVideo[]): Promise<StoreResult<SeenFindings>> {
  const all: StoreResult<DnaVideo[]> = rows ? { ok: true, data: rows } : await listVideos(ctx);
  if (!all.ok) return all;
  const [text, visual] = await Promise.all([brandTextPatterns(ctx, svc, all.data), brandVisualPatterns(ctx, svc, all.data)]);
  if (!text.ok) return text;
  if (!visual.ok) return visual;
  return { ok: true, data: seenFindingsFrom(text.data, visual.data) };
}

/**
 * The same for a screen: what was seen, or null where it could not be read. A failure is logged and the profile is
 * shown without it, so the page says nothing about what was seen rather than something that may be wrong. `ctx`: a
 * brand context whose client is the server's own reader (./routeGate.ts builds it so, after the gate).
 */
export async function seenFor(ctx: BrandCtx, rows?: DnaVideo[]): Promise<SeenFindings | null> {
  try {
    const seen = await brandSeenFindings(ctx, ctx.client as Svc, rows);
    if (seen.ok) return seen.data;
    console.error("[editing-dna] what was seen not loaded:", seen.error);
  } catch (e) {
    console.error("[editing-dna] what was seen not loaded:", e instanceof Error ? e.message : e);
  }
  return null;
}
