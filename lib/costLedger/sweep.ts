// Reservations nobody closed, and the ones whose outcome is unknown (cost-efficiency slice A2). Called by the
// existing every-minute AI poll (app/api/jobs/ai-poll; supabase/ai-studio-cron.sql already schedules it, so no
// new cron SQL is needed):
//
//   1. socia_cost_sweep: a reservation past its expiry becomes uncertain (it keeps counting); an uncertain one
//      older than two days from a provider whose status can't be read again (Claude, AssemblyAI, ElevenLabs,
//      Microlink) is settled with its cost unknown, counting what was reserved (the worst case).
//   2. reconcile: Higgsfield and Vizard reservations still open or uncertain after RECONCILE_AFTER_MS are read
//      against their job, which says what the provider did:
//        Higgsfield  job done: settled at its quote (the recorder would have); never accepted (no request id,
//                    no longer queued): released; accepted and then failed, or gone: settled unknown (whether
//                    Higgsfield bills a failed generation isn't documented); still processing: left.
//        Vizard      the job holds a project id: Vizard accepted it, settled at the job's price; never accepted
//                    and no longer queued: released; still queued: left.
//      A row neither can decide after GIVE_UP_MS is settled unknown, so nothing counts forever.
//   A settle or release that failed earlier is retried here by the same rules (review note 8).
// Never throws into the job. Server only.

import { createServiceClient } from "@/lib/supabase/service";
import { CLIP_MODEL_FACTOR, CLIP_SOURCE_USD_PER_MINUTE } from "@/lib/credits/config";
import { generationEntry, vizardEntry } from "./core";
import { pendingReservations, releaseCost, settleCost, sweepLedger, type PendingRow } from "./store";

export const RECONCILE_AFTER_MS = 30 * 60_000;
export const GIVE_UP_MS = 7 * 86_400_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

export type Decision = { action: "settle"; micros: number | null; basis: string } | { action: "release" } | { action: "leave" };

type GenJob = { id: string; user_id: string; workspace_id: string | null; kind: string; model: string; status: string; provider_request_id: string | null; input?: { durationSec?: number; quotedUsd?: number } | null; credits_reserved?: number | null; idea?: { id?: unknown } | null };
type ClipJob = { id: string; user_id: string; workspace_id: string | null; status: string; provider_job_id: string | null; source_minutes: number; options?: { clipModel?: string } | null; credits_reserved?: number | null };

/** What a Higgsfield reservation's job says (see the top of this file). Pure. */
export function decideGeneration(job: GenJob | null, ageMs: number): Decision {
  if (!job) return ageMs > GIVE_UP_MS ? { action: "settle", micros: null, basis: "job_gone" } : { action: "leave" };
  if (job.status === "done") return { action: "settle", micros: generationEntry(job).micros, basis: "provider_quote" };
  if (!job.provider_request_id && job.status !== "queued") return { action: "release" };
  if (job.status === "failed" || job.status === "cancelled") return { action: "settle", micros: null, basis: "failed_after_accept" };
  return ageMs > GIVE_UP_MS ? { action: "settle", micros: null, basis: "gave_up" } : { action: "leave" };
}

/** What a Vizard reservation's job says. Pure. */
export function decideClip(job: ClipJob | null, ageMs: number): Decision {
  if (!job) return ageMs > GIVE_UP_MS ? { action: "settle", micros: null, basis: "job_gone" } : { action: "leave" };
  if (job.provider_job_id) {
    return { action: "settle", micros: vizardEntry(job, job.provider_job_id, { usdPerMinute: CLIP_SOURCE_USD_PER_MINUTE, factor: CLIP_MODEL_FACTOR }).micros, basis: "socia_placeholder" };
  }
  if (job.status !== "queued") return { action: "release" };
  return ageMs > GIVE_UP_MS ? { action: "settle", micros: null, basis: "gave_up" } : { action: "leave" };
}

/** The job id a reservation is for: its ref, else its key ('reserve:generation_job:<id>#n', 'reserve:vizard:clip_job:<id>#n'). Pure. */
export function jobIdOf(r: Pick<PendingRow, "ref_kind" | "ref_id" | "idempotency_key">): string | null {
  if (r.ref_id && (r.ref_kind === "generation_job" || r.ref_kind === "clip_job")) return r.ref_id;
  const m = /^reserve:(?:generation_job|vizard:clip_job):([^#]+)/.exec(r.idempotency_key ?? "");
  return m ? m[1] : null;
}

export type SweepResult = { toUncertain: number; settledUnknown: number; reconciled: { settled: number; released: number; left: number } } | null;

/** The sweep, then the reconciliation of Higgsfield and Vizard rows. Null when the ledger can't be reached. */
export async function sweepAndReconcile(now = Date.now(), svc: Svc | null = null): Promise<SweepResult> {
  try {
    const client = svc ?? createServiceClient();
    if (!client) return null;
    const swept = await sweepLedger({}, client);
    if (!swept) return null;
    const out = { ...swept, reconciled: { settled: 0, released: 0, left: 0 } };
    const rows = (await pendingReservations({ olderThan: new Date(now - RECONCILE_AFTER_MS), limit: 100 }, client))
      .filter((r) => r.provider === "higgsfield" || r.provider === "vizard");
    for (const r of rows) {
      const id = jobIdOf(r);
      const age = now - new Date(r.created_at).getTime();
      let d: Decision = { action: "leave" };
      if (id && r.provider === "higgsfield") {
        const { data } = await client.from("generation_jobs").select("id, user_id, workspace_id, kind, model, status, provider_request_id, input, credits_reserved, idea").eq("id", id).maybeSingle();
        d = decideGeneration((data as GenJob | null) ?? null, age);
      } else if (id && r.provider === "vizard") {
        const { data } = await client.from("clip_jobs").select("id, user_id, workspace_id, status, provider_job_id, source_minutes, options, credits_reserved").eq("id", id).maybeSingle();
        d = decideClip((data as ClipJob | null) ?? null, age);
      } else if (age > GIVE_UP_MS) {
        d = { action: "settle", micros: null, basis: "no_job" };
      }
      if (d.action === "settle") {
        if (await settleCost(r.id, d.micros, { price_basis: d.basis, estimated: true }, null, client)) out.reconciled.settled++;
      } else if (d.action === "release") {
        if (await releaseCost(r.id, { price_basis: "never_accepted" }, client)) out.reconciled.released++;
      } else out.reconciled.left++;
    }
    return out;
  } catch (e) {
    console.error("[cost-ledger] sweep failed:", (e as Error)?.message ?? e);
    return null;
  }
}
