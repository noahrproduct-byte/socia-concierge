// The one store of what was seen in a video (supabase/video-observations.sql;
// Phase 3, part 14b). Server only: every call takes the service client.
//
// The order that keeps a video from being paid for twice:
//   1. claimObservation, BEFORE the paid call. Of two requests for the same
//      video, kind and version, one gets the claim; the other is told why not.
//   2. the paid call (not here).
//   3. finishObservation or failObservation, naming the try that was claimed,
//      so a try that was taken over meanwhile cannot write over its successor.
// Nothing here knows about a brand: who may read an observation is decided by
// the caller, from a video the brand already holds (the key is built from that
// video, never taken from a request).

import type { createServiceClient } from "@/lib/supabase/service";
import { OBSERVATION_LIMITS, isObservationKind, isVideoKey, notNow, ownerOfKey, type NotNow, type ObservationKind } from "./keys";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;

export type ObservationRow = {
  videoKey: string;
  kind: ObservationKind;
  version: number;
  status: "pending" | "ok" | "failed";
  attempts: number;
  observations: unknown;
  frames: unknown;
  model: string | null;
  costMicros: number;
  error: string | null;
  claimedAt: string;
  observedAt: string | null;
};
export type ObservationResult<T> = { ok: true; data: T } | { ok: false; error: string };

const COLS = "video_key, kind, version, status, attempts, observations, frames, model, cost_micros, error, claimed_at, observed_at";
const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toRow = (r: any): ObservationRow => ({
  videoKey: r.video_key, kind: r.kind, version: r.version, status: r.status, attempts: r.attempts, observations: r.observations ?? null, frames: r.frames ?? null,
  model: r.model ?? null, costMicros: Number(r.cost_micros ?? 0), error: r.error ?? null, claimedAt: iso(r.claimed_at)!, observedAt: iso(r.observed_at),
});
const BAD_KEY = "That is not a video SOCIA keeps observations for.";
const named = (key: string, kind: string, version: number): boolean => isVideoKey(key) && isObservationKind(kind) && Number.isInteger(version) && version >= 1 && version <= 9999;

/** What is on record for one video, kind and version; null when nothing is. */
export async function readObservation(svc: Svc, key: string, kind: ObservationKind, version: number): Promise<ObservationResult<ObservationRow | null>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  const { data, error } = await svc.from("video_observations").select(COLS).eq("video_key", key).eq("kind", kind).eq("version", version).maybeSingle();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data ? toRow(data) : null };
}

export type Claim =
  /** This request may make the paid call: `attempt` is the try it holds, `priorCostMicros` what earlier tries cost. */
  | { claimed: true; attempt: number; priorCostMicros: number }
  /** It may not. "done" comes with the row: the observation is already there to read. */
  | { claimed: false; why: NotNow | "taken" | "error"; row: ObservationRow | null; error?: string };

/**
 * Claims a video before it is paid for. A video nobody has tried is claimed by inserting its row (of two requests
 * only one insert is kept). A failed or abandoned try is taken over only if nobody else took it since it was read.
 */
export async function claimObservation(svc: Svc, key: string, kind: ObservationKind, version: number, now: Date): Promise<Claim> {
  if (!named(key, kind, version)) return { claimed: false, why: "error", row: null, error: BAD_KEY };
  const at = now.toISOString();
  const read = await readObservation(svc, key, kind, version);
  if (!read.ok) return { claimed: false, why: "error", row: null, error: read.error };
  const row = read.data;
  if (!row) {
    const { data, error } = await svc.from("video_observations")
      .upsert({ video_key: key, kind, version, owner_id: ownerOfKey(key), status: "pending", attempts: 1, claimed_at: at }, { onConflict: "video_key,kind,version", ignoreDuplicates: true })
      .select("video_key");
    if (error) return { claimed: false, why: "error", row: null, error: error.message };
    return (data ?? []).length === 1 ? { claimed: true, attempt: 1, priorCostMicros: 0 } : { claimed: false, why: "taken", row: null };
  }
  const why = notNow(row, now);
  if (why) return { claimed: false, why, row };
  const { data, error } = await svc.from("video_observations")
    .update({ status: "pending", attempts: row.attempts + 1, claimed_at: at, error: null })
    .eq("video_key", key).eq("kind", kind).eq("version", version).eq("attempts", row.attempts).eq("status", row.status)
    .select("video_key");
  if (error) return { claimed: false, why: "error", row, error: error.message };
  return (data ?? []).length === 1 ? { claimed: true, attempt: row.attempts + 1, priorCostMicros: row.costMicros } : { claimed: false, why: "taken", row };
}

/**
 * Writes what was seen, for the try that was claimed. `costMicros` is this try's own cost; what earlier tries cost
 * is added to it. False when the try is no longer the one on record (it was taken over): nothing is written then.
 */
export async function finishObservation(svc: Svc, key: string, kind: ObservationKind, version: number, claim: { attempt: number; priorCostMicros: number }, done: { observations: unknown; frames: unknown; model: string; costMicros: number }, now: Date): Promise<ObservationResult<boolean>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  if (done.observations == null || typeof done.observations !== "object") return { ok: false, error: "An observation is an object; nothing was written." };
  const { data, error } = await svc.from("video_observations")
    .update({ status: "ok", observations: done.observations, frames: done.frames ?? null, model: done.model, cost_micros: Math.max(0, Math.round(claim.priorCostMicros + done.costMicros)), error: null, observed_at: now.toISOString() })
    .eq("video_key", key).eq("kind", kind).eq("version", version).eq("attempts", claim.attempt).eq("status", "pending")
    .select("video_key");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).length === 1 };
}

/** Writes that the claimed try failed, with what it cost all the same. False when the try is no longer the one on record. */
export async function failObservation(svc: Svc, key: string, kind: ObservationKind, version: number, claim: { attempt: number; priorCostMicros: number }, failed: { error: string; costMicros: number }): Promise<ObservationResult<boolean>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  const { data, error } = await svc.from("video_observations")
    .update({ status: "failed", cost_micros: Math.max(0, Math.round(claim.priorCostMicros + failed.costMicros)), error: failed.error.slice(0, 500) })
    .eq("video_key", key).eq("kind", kind).eq("version", version).eq("attempts", claim.attempt).eq("status", "pending")
    .select("video_key");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).length === 1 };
}

export { OBSERVATION_LIMITS };
