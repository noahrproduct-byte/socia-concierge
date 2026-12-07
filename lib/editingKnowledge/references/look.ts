// A competitor video's look (Phase 5, item 5d): the typography and the
// composition of a public Reel, from the shared per-video store
// (lib/videoObservations) under the Reel's public key (keys.ts igKey). Server
// only. Built and tested with stand-ins: no job calls it, and no real look has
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

/**
 * One look at a public Reel with stills in hand, under every guard (guardedLookDeps), written once under its
 * public key for every brand. A Reel already on record is not paid for again. `no_key` when the code is not a Reel's.
 */
export async function lookAtCompetitorReel(d: CompetitorLookDeps, a: { shortCode: string | null | undefined; measurements: Planned; taken: TakenFrame[] }): Promise<LookOutcome> {
  const key = competitorKey(a.shortCode);
  if (!key) return { status: "no_key" };
  return lookWithStills(guardedLookDeps(d), { key, measurements: a.measurements, taken: a.taken });
}
