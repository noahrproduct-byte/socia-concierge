// A competitor video's look (Phase 5, item 5d): the typography and the
// composition of a public Reel, from the shared per-video store
// (lib/videoObservations) under the Reel's public key (keys.ts igKey). Server
// only. Its one caller is the niche scan (./scanLook.ts), with the look setting
// on (set on no server); it is tested with stand-ins only, and no real look has
// been run (real looks are paid and deferred; docs/editing-knowledge/README.md,
// "Competitive library").
//
// Why the store: a public Reel is looked at once, by whichever brand meets it
// first, and every brand reads that one row after. The row holds what was seen
// in the video and nothing about any brand (no brand, owner or preference is
// part of its key or its columns); a brand's own use of it stays in that
// brand's reference_videos rows. Nothing heard is ever kept under a public key
// (keys.ts mayHold).
//
// What is looked at is bound to the key it is kept under. A look is made only
// from a ReelFile, which only resolveReelFile makes: the Reel's code, and the
// video file Instagram's own Business Discovery answer gives for a post with
// that code, read by SOCIA's server at that moment. No link from a job's
// state, a browser or any table a customer can write is ever taken as the
// file, so what is kept under `ig:<code>` is always a look at that Reel.
//
// Reading what is on record is free. A look that would pay goes only through
// the study's guarded path (lib/editingDna/studyLook.ts lookWithStills), and
// the guards are fixed here, not handed in: the server's look setting
// (EDITING_DNA_LOOK=1, which no server has), today's ceiling on what automatic
// jobs spend on AI (lib/jobBudget.ts; a total that cannot be read stops it),
// and the most one video may cost (lookMaxUsd, never above 10 cents). A caller
// can only add to them: its own switch is ANDed with the setting, its own
// "spent" ORed with the day's ceiling, its own ceiling only lowers the cost cap.

import type { createServiceClient } from "@/lib/supabase/service";
import { addJobSpend, jobBudgetSpent } from "@/lib/jobBudget";
import { lookMaxUsd, lookWithStills, stillsToTake, studyLookOn, type StudyLookDeps } from "@/lib/editingDna/studyLook";
import type { LookOutcome } from "@/lib/editingDna/run";
import type { Planned } from "@/lib/editingDna/framePlan";
import { reelKey } from "@/lib/discoverStyle";
import { readableVideo } from "@/lib/nicheScan/frames";
import { igKey } from "@/lib/videoObservations/keys";
import { LOOK_VERSION, type TakenFrame } from "@/lib/videoObservations/look";
import { readObservation } from "@/lib/videoObservations/store";
import type { Typography } from "@/lib/videoObservations/typography";
import type { Composition } from "@/lib/videoObservations/visual";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

/** The kinds a competitor's look is read for. */
export const COMPETITOR_LOOK_KINDS = ["typography", "composition"] as const;
/** The name today's job spending ceiling knows a competitor look by. */
export const COMPETITOR_LOOK_JOB = "competitor-look";

/** A public Reel's key in the shared store, from its Instagram short code; null when it is not one. */
export const competitorKey = (shortCode: string | null | undefined): string | null => igKey(shortCode);

export type CompetitorLook = { key: string; typography: Typography | null; composition: Composition | null };

/**
 * What the shared store holds of a public Reel's typography and composition: free, no model. Null when the code is
 * not a Reel's or the store cannot be read; a kind nobody has looked at yet (or whose look failed) is null.
 */
export async function readCompetitorLook(svc: Svc, shortCode: string | null | undefined): Promise<CompetitorLook | null> {
  const key = competitorKey(shortCode);
  if (!key) return null;
  const [t, c] = await Promise.all([
    readObservation(svc, key, "typography", LOOK_VERSION.typography),
    readObservation(svc, key, "composition", LOOK_VERSION.composition),
  ]);
  if (!t.ok || !c.ok) return null;
  const done = <T,>(r: typeof t): T | null => (r.ok && r.data?.status === "ok" && r.data.observations ? (r.data.observations as T) : null);
  return { key, typography: done<Typography>(t), composition: done<Composition>(c) };
}

/** What a caller hands in: the store, the model call and the time it has. The guards are this file's own. */
export type CompetitorLookDeps = Pick<StudyLookDeps, "svc" | "askWithin" | "model" | "leftMs" | "now"> & Partial<Pick<StudyLookDeps, "on" | "spent" | "maxUsd">>;

/** The study's deps with the guards fixed: the setting, the day's ceiling and the cost cap, which a caller can only tighten. */
export function guardedLookDeps(d: CompetitorLookDeps): StudyLookDeps {
  return {
    svc: d.svc, askWithin: d.askWithin, model: d.model, leftMs: d.leftMs, now: d.now,
    on: () => studyLookOn() && (d.on ? d.on() : true),
    spent: async () => (await jobBudgetSpent(COMPETITOR_LOOK_JOB).catch(() => true)) || (d.spent ? await d.spent().catch(() => true) : false),
    addSpend: (micros) => addJobSpend(micros),
    maxUsd: () => Math.min(lookMaxUsd(), d.maxUsd?.() ?? Number.POSITIVE_INFINITY),
  };
}

/** The moments to take stills at for a public Reel just measured, or none (the setting is off, it is on record, or a guard holds). Never throws. */
export async function competitorStills(d: CompetitorLookDeps, shortCode: string | null | undefined, measurements: Planned): Promise<number[]> {
  const key = competitorKey(shortCode);
  return key ? stillsToTake(guardedLookDeps(d), key, measurements) : [];
}

/** A Reel's own video file, as Instagram's answer gave it for the Reel's code. Made only by resolveReelFile. */
export type ReelFile = { readonly code: string; readonly video: string };
const RESOLVED = new WeakSet<ReelFile>();

/**
 * Asks Instagram, now, for an account's recent posts (lib/igCompetitorData.ts with a fresh read: Meta's answer, never
 * a saved copy). Null when it cannot be read.
 */
export type MetaRead = (handle: string) => Promise<{ permalink?: string | null; video?: string | null }[] | null>;

/**
 * The video file for a Reel's code: from Instagram's own answer for the account, the post whose link has that code,
 * its video on Instagram's servers. `handle` only chooses whose posts are asked for; a post with another code, or no
 * post, gives no file. Null when anything does not hold. Never throws.
 */
export async function resolveReelFile(read: MetaRead, handle: string | null | undefined, code: string | null | undefined): Promise<ReelFile | null> {
  try {
    if (!code || !competitorKey(code) || !handle || !/^[A-Za-z0-9._]{1,30}$/.test(handle)) return null;
    const media = await read(handle.toLowerCase());
    const post = (media ?? []).find((m) => reelKey(m.permalink ?? null) === code);
    const url = readableVideo(post?.video ?? null);
    if (!url) return null;
    const file: ReelFile = Object.freeze({ code, video: url.toString() });
    RESOLVED.add(file);
    return file;
  } catch {
    return null;
  }
}

/**
 * One look at a public Reel, under every guard (guardedLookDeps), written once under its public key for every brand.
 * Only from a file resolveReelFile made for this very code: anything else is `not_resolved`, and nothing is taken or
 * asked. The stills are taken here, from that file, at the moments the frame plan chooses; a Reel already on record
 * is not paid for again (`nothing_open`).
 */
export async function lookAtCompetitorReel(d: CompetitorLookDeps, a: { file: ReelFile; measurements: Planned; stills: (video: string, times: number[]) => Promise<TakenFrame[]> }): Promise<LookOutcome> {
  if (!a.file || !RESOLVED.has(a.file)) return { status: "not_resolved" };
  const key = competitorKey(a.file.code);
  if (!key) return { status: "no_key" };
  const deps = guardedLookDeps(d);
  const times = await stillsToTake(deps, key, a.measurements);
  if (!times.length) {
    // Why there is nothing to take: a guard (off, no time, the day's ceiling), said as the study says it; otherwise
    // nothing is open (on record, being looked at, or out of tries). With no stills, nothing is asked.
    const why = await lookWithStills(deps, { key, measurements: a.measurements, taken: [] });
    return why.status === "no_stills" ? { status: "nothing_open" } : why;
  }
  const taken = await a.stills(a.file.video, times).catch(() => [] as TakenFrame[]);
  return lookWithStills(deps, { key, measurements: a.measurements, taken });
}
