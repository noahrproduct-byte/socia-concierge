// A brand's findings from what was seen in its own videos, from the rows as
// they stand (Phase 3, workstream B item B3). Server only.
//
// It reads what the two counting loaders read and nothing else
// (./textPatternsLoad.ts, ./visualPatternsLoad.ts): the brand's own video rows,
// and what was seen in each file under this customer's own key. So the
// isolation is theirs: only what was seen in THIS customer's files is ever
// counted. Nothing is stored and no model is called: with no look on record,
// there are no findings.
//
// By kind of video (brandSeenByKind, ./seenKindFindings.ts): what was seen is
// read ONCE (one read for the text on screen, one for each of composition,
// techniques and colour: four in all, each asked in parts of 25 files), and
// both the brand's findings and each kind's are counted from that one reading.
// Counting by kind adds no read.
//
// What was heard in the brand's videos and how they are told (./toldPatternsLoad.ts brandToldPatterns, heard step
// 2b) is read beside it, from the same rows, and its four findings are appended to the brand's (never to a kind's).
// That is four more reads of the same store (the transcript, the reading of it, and again the text on screen and
// the composition, which it needs with the frames' times), with the same isolation: this customer's own files only.

import type { createServiceClient } from "@/lib/supabase/service";
import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { seenFindingsFrom, type SeenFindings } from "./seenFindings";
import { seenByKind, type SeenByKind } from "./seenKindFindings";
import { listVideos } from "./store";
import type { DnaVideo } from "./types";
import { brandTextPatterns, brandTypography } from "./textPatternsLoad";
import { brandToldPatterns } from "./toldPatternsLoad";
import { brandVisualPatterns, brandVisualSeen } from "./visualPatternsLoad";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/**
 * `svc`: the service-role client, for the store of what was seen, which no browser session can read. `rows`: the
 * brand's video rows where the caller has read them already. The rows are read once, here or by the caller.
 */
/**
 * Whether what was heard must be read for the answer to stand. "optional": a failed read of the transcripts and
 * readings is logged and the findings from what a look saw are given without the heard ones (the page; an answer to a
 * look's finding). Required (the default): the read's failure is the answer (an answer to a heard finding, which
 * cannot be worked out without them).
 */
export type HeardOpts = { heard?: "optional" };

export async function brandSeenFindings(ctx: BrandCtx, svc: Svc, rows?: DnaVideo[], opts: HeardOpts = {}): Promise<StoreResult<SeenFindings>> {
  const all: StoreResult<DnaVideo[]> = rows ? { ok: true, data: rows } : await listVideos(ctx);
  if (!all.ok) return all;
  const [text, visual, told] = await Promise.all([brandTextPatterns(ctx, svc, all.data), brandVisualPatterns(ctx, svc, all.data), brandToldPatterns(ctx, svc, all.data)]);
  if (!text.ok) return text;
  if (!visual.ok) return visual;
  if (!told.ok && opts.heard !== "optional") return told;
  if (!told.ok) console.error("[editing-dna] what was heard not loaded:", told.error);
  return { ok: true, data: seenFindingsFrom(text.data, visual.data, told.ok ? told.data : undefined) };
}

/**
 * The brand's findings and each of its own kinds of video's (./seenKindFindings.ts seenByKind), from one reading of
 * what was seen: the same reads brandSeenFindings makes, and no more. `all` is exactly brandSeenFindings's.
 */
export async function brandSeenByKind(ctx: BrandCtx, svc: Svc, rows?: DnaVideo[], opts: HeardOpts = {}): Promise<StoreResult<SeenByKind>> {
  const all: StoreResult<DnaVideo[]> = rows ? { ok: true, data: rows } : await listVideos(ctx);
  if (!all.ok) return all;
  const [text, visual, told] = await Promise.all([brandTypography(ctx, svc, all.data), brandVisualSeen(ctx, svc, all.data), brandToldPatterns(ctx, svc, all.data)]);
  if (!text.ok) return text;
  if (!visual.ok) return visual;
  if (!told.ok && opts.heard !== "optional") return told;
  if (!told.ok) console.error("[editing-dna] what was heard not loaded:", told.error);
  return { ok: true, data: seenByKind(all.data, text.data, visual.data, told.ok ? told.data : undefined) };
}

/**
 * The same for a screen: what was seen, for the brand and by kind, or null where it could not be read. A failure is
 * logged and the profile is shown without it, so the page says nothing about what was seen rather than something
 * that may be wrong. `ctx`: a brand context whose client is the server's own reader (./routeGate.ts builds it so,
 * after the gate).
 */
export async function seenFor(ctx: BrandCtx, rows?: DnaVideo[]): Promise<SeenByKind | null> {
  try {
    // A failed read of what was heard leaves what was seen on the page (it is logged); the heard section is then absent.
    const seen = await brandSeenByKind(ctx, ctx.client as Svc, rows, { heard: "optional" });
    if (seen.ok) return seen.data;
    console.error("[editing-dna] what was seen not loaded:", seen.error);
  } catch (e) {
    console.error("[editing-dna] what was seen not loaded:", e instanceof Error ? e.message : e);
  }
  return null;
}
