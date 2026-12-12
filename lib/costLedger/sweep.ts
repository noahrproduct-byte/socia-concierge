// Reservations nobody closed, and the ones whose outcome is unknown (cost-efficiency slice A2). Called after the
// response of the existing every-minute AI poll (app/api/jobs/ai-poll; supabase/ai-studio-cron.sql already
// schedules it, so no new cron SQL is needed), within SWEEP_BUDGET_MS:
//
//   1. socia_cost_sweep: a reservation past its expiry becomes uncertain (it keeps counting); an uncertain one
//      older than two days from a provider whose status can't be read again (Claude, AssemblyAI, ElevenLabs,
//      Microlink) is settled with its cost unknown, counting what was reserved (the worst case); totals rows of
//      deleted accounts are removed. A deadlock (40P01) is tried once more.
//   2. reconcile: Higgsfield and Vizard reservations still open after RECONCILE_AFTER_MS, selected by provider
//      (so other providers' rows can't crowd them out), are read against their job:
//        a recorder row for the same job already holds its cost (the reservation timed out in its caller and
//        committed later): released, so the job counts once;
//        Higgsfield  job done: settled at its quote; never accepted (no request id, no longer queued):
//                    released; accepted and then failed, or gone: settled unknown (whether Higgsfield bills a
//                    failed generation isn't documented); still processing: left.
//        Vizard      the job holds a project id: settled at the job's price; never accepted and no longer
//                    queued: released; still queued: left.
//      A row neither can decide after GIVE_UP_MS is settled unknown, so nothing counts forever.
//   3. transcription reserved at the 4-hour bound for a clip job: corrected to the job's own length with an
//      adjustment row (the in-process correction needs the same process to see the transcript finish).
// Never throws into the job. Server only.

import { createServiceClient } from "@/lib/supabase/service";
import { transcriptionMicros } from "@/lib/aiSpend";
import { CLIP_MODEL_FACTOR, CLIP_SOURCE_USD_PER_MINUTE } from "@/lib/credits/config";
import { generationEntry, vizardEntry } from "./core";
import { adjustCost, pendingReservations, releaseCost, settleCost, sweepLedger, sweepPlaceholders, type PendingRow } from "./store";

export const RECONCILE_AFTER_MS = 30 * 60_000;
export const GIVE_UP_MS = 7 * 86_400_000;
/** The most the sweep and reconciliation take, in all: well under the poll route's 300 s. */
export const SWEEP_BUDGET_MS = 20_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

/** `p`, or `fallback` once `ms` have passed (or when it fails): no read waits past the sweep's deadline. */
function bounded<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([Promise.resolve(p).catch(() => fallback), new Promise<T>((r) => { timer = setTimeout(() => r(fallback), Math.max(0, ms)); })])
    .finally(() => { if (timer) clearTimeout(timer); });
}

export type Decision = { action: "settle"; micros: number | null; basis: string } | { action: "release" } | { action: "leave" };

type GenJob = { id: string; user_id: string; workspace_id: string | null; kind: string; model: string; status: string; provider_request_id: string | null; input?: { durationSec?: number; quotedUsd?: number } | null; credits_reserved?: number | null; idea?: { id?: unknown } | null };
type ClipJob = { id: string; user_id: string; workspace_id: string | null; status: string; provider_job_id: string | null; source_minutes: number; options?: { clipModel?: string } | null; credits_reserved?: number | null };

/** What a Higgsfield reservation's job says (see the top of this file). Pure. */
export function decideGeneration(job: GenJob | null, ageMs: number, recordedSeparately = false): Decision {
  if (recordedSeparately) return { action: "release" };
  if (!job) return ageMs > GIVE_UP_MS ? { action: "settle", micros: null, basis: "job_gone" } : { action: "leave" };
  if (job.status === "done") return { action: "settle", micros: generationEntry(job).micros, basis: "provider_quote" };
  if (!job.provider_request_id && job.status !== "queued") return { action: "release" };
  if (job.status === "failed" || job.status === "cancelled") return { action: "settle", micros: null, basis: "failed_after_accept" };
  return ageMs > GIVE_UP_MS ? { action: "settle", micros: null, basis: "gave_up" } : { action: "leave" };
}

/** What a Vizard reservation's job says. Pure. */
export function decideClip(job: ClipJob | null, ageMs: number, recordedSeparately = false): Decision {
  if (recordedSeparately) return { action: "release" };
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

export type SweepResult = { toUncertain: number; settledUnknown: number; placeholdersReleased?: number; reconciled: { settled: number; released: number; left: number }; corrected: number; outOfTime: boolean } | null;

/** The sweep, then the reconciliation and corrections. Null when the ledger can't be reached. */
export async function sweepAndReconcile(now = Date.now(), svc: Svc | null = null, budgetMs = SWEEP_BUDGET_MS): Promise<SweepResult> {
  // One deadline for every step: each database call is given only what is left of it.
  const deadline = Date.now() + budgetMs;
  const left = () => deadline - Date.now();
  const late = () => left() <= 0;
  try {
    const client = svc ?? createServiceClient();
    if (!client) return null;
    // (The store tries a deadlocked call once more by itself, within the time it is given.)
    const swept = await sweepLedger({ timeoutMs: left() }, client);
    if (!swept) return null;
    // Placeholders, by their own call (one totals-changing statement per call; also tried once more on a deadlock).
    const placeholders = late() ? 0 : (await sweepPlaceholders({ timeoutMs: left() }, client)) ?? 0;
    const out = { ...swept, placeholdersReleased: placeholders, reconciled: { settled: 0, released: 0, left: 0 }, corrected: 0, outOfTime: false };
    if (late()) return { ...out, outOfTime: true };
    const rows = await bounded(pendingReservations({ olderThan: new Date(now - RECONCILE_AFTER_MS), limit: 100, providers: ["higgsfield", "vizard"] }, client), left(), [] as PendingRow[]);
    for (const r of rows) {
      if (late()) { out.outOfTime = true; break; }
      // A placeholder (made before its job was known) never stands for a cost: socia_cost_sweep_placeholders releases it.
      if (r.guard_note === "placeholder") { out.reconciled.left++; continue; }
      const id = jobIdOf(r);
      const age = now - new Date(r.created_at).getTime();
      let d: Decision = { action: "leave" };
      if (id && r.provider === "higgsfield") {
        const [{ data }, rec] = await bounded(Promise.all([
          client.from("generation_jobs").select("id, user_id, workspace_id, kind, model, status, provider_request_id, input, credits_reserved, idea").eq("id", id).maybeSingle(),
          client.from("cost_ledger").select("id").eq("idempotency_key", `generation_job:${id}`).eq("status", "settled").limit(1),
        ]), left(), [{ data: null }, { data: null }] as never);
        if (late()) { out.outOfTime = true; break; }
        d = decideGeneration((data as GenJob | null) ?? null, age, Boolean((rec?.data ?? []).length));
      } else if (id && r.provider === "vizard") {
        const [{ data }, rec] = await bounded(Promise.all([
          client.from("clip_jobs").select("id, user_id, workspace_id, status, provider_job_id, source_minutes, options, credits_reserved").eq("id", id).maybeSingle(),
          // A recorder's row for this job's project (no reservation key: lib/clipper/cost.ts recorded it itself).
          client.from("cost_ledger").select("id").eq("provider", "vizard").eq("ref_kind", "clip_job").eq("ref_id", id).eq("status", "settled").is("reservation_key", null).limit(1),
        ]), left(), [{ data: null }, { data: null }] as never);
        if (late()) { out.outOfTime = true; break; }
        d = decideClip((data as ClipJob | null) ?? null, age, Boolean((rec?.data ?? []).length));
      } else if (age > GIVE_UP_MS) {
        d = { action: "settle", micros: null, basis: "no_job" };
      }
      if (d.action === "settle") {
        if (await settleCost(r.id, d.micros, { price_basis: d.basis, estimated: true }, null, client, Math.max(1, left()))) out.reconciled.settled++;
      } else if (d.action === "release") {
        if (await releaseCost(r.id, { price_basis: "recorded_or_never_accepted" }, client, Math.max(1, left()))) out.reconciled.released++;
      } else out.reconciled.left++;
    }
    if (!late()) out.corrected = await correctTranscriptionBounds(client, late, left);
    else out.outOfTime = true;
    return out;
  } catch (e) {
    console.error("[cost-ledger] sweep failed:", (e as Error)?.message ?? e);
    return null;
  }
}

/** Transcriptions settled at the 4-hour bound for a clip job: corrected to the job's length (adjustment rows). */
async function correctTranscriptionBounds(client: Svc, late: () => boolean, left: () => number): Promise<number> {
  let n = 0;
  try {
    const { data } = await bounded(client.from("cost_ledger").select("id, ref_id, units").eq("provider", "assemblyai").eq("status", "settled").eq("ref_kind", "clip_job")
      .order("settled_at", { ascending: false }).limit(50) as Promise<{ data: unknown }>, left(), { data: null });
    const bound = ((data ?? []) as { id: string; ref_id: string | null; units: { estimate_basis?: string } | null }[]).filter((r) => r.units?.estimate_basis === "longest_audio");
    for (const r of bound) {
      if (late() || !r.ref_id) break;
      const { data: job } = await bounded(client.from("clip_jobs").select("source_minutes").eq("id", r.ref_id).maybeSingle() as Promise<{ data: unknown }>, left(), { data: null });
      if (late()) break;
      const minutes = Number((job as { source_minutes?: number } | null)?.source_minutes);
      if (!(minutes > 0)) continue;
      const a = await adjustCost(r.id, transcriptionMicros(minutes * 60), `adjust:clip_length:${r.id}`, { audio_seconds: Math.round(minutes * 60), price_basis: "list_price" }, client, Math.max(1, left()));
      if (a?.created) n++;
    }
  } catch {
    // A correction left for the next sweep.
  }
  return n;
}
