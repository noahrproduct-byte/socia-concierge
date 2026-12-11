// The one store of what was seen in a video (supabase/video-observations.sql;
// Phase 3, part 14b). Server only: every call takes the service client.
//
// The order that keeps a video from being paid for twice:
//   1. claimObservation, BEFORE the paid call. Of two requests for the same
//      video, kind and version, one gets the claim; the other is told why not.
//   2. the paid call (not here). A try that hands work to someone else and
//      waits for it (a transcript: the sound is sent, then collected) notes
//      what it sent on its own try with noteTry, so a try that is abandoned
//      can be collected by the next one and is never paid for twice.
//   3. finishObservation or failObservation, naming the try that was claimed,
//      so a try that was taken over meanwhile cannot write over its successor.
//      What a try cost is added to the row either way: a late try's result is
//      dropped, its cost is not.
// Nothing here knows about a brand: who may read an observation is decided by
// the caller, from a video the brand already holds (the key is built from that
// video, never taken from a request).

import type { createServiceClient } from "@/lib/supabase/service";
import { OBSERVATION_LIMITS, isObservationKind, isVideoKey, mayHold, notNow, ownerOfKey, type NotNow, type ObservationKind } from "./keys";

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
// A key, a kind and a version that a row may be kept under: a heard kind only under a customer's own file (./keys.ts mayHold).
const named = (key: string, kind: string, version: number): boolean => mayHold(key, kind) && Number.isInteger(version) && version >= 1 && version <= 9999;

/** What is on record for one video, kind and version; null when nothing is. */
export async function readObservation(svc: Svc, key: string, kind: ObservationKind, version: number): Promise<ObservationResult<ObservationRow | null>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  const { data, error } = await svc.from("video_observations").select(COLS).eq("video_key", key).eq("kind", kind).eq("version", version).maybeSingle();
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data ? toRow(data) : null };
}

/**
 * What was seen in several videos at once: the finished observations among `keys`, by key. A key that is not one, a
 * video nobody has looked at, and a try that failed or is still under way are simply not in the answer. Asked in
 * parts, so a brand with many videos is not one long query.
 *
 * This reads whatever keys it is given and checks nothing about whose they are: a caller must build each key
 * itself, from the customer it is acting for and a file that customer holds (as lib/editingDna/textPatternsLoad.ts
 * does), and never pass on a key from a request.
 */
export const READ_MANY_AT_ONCE = 25;
export async function readObservations(svc: Svc, keys: string[], kind: ObservationKind, version: number): Promise<ObservationResult<Map<string, ObservationRow>>> {
  if (!isObservationKind(kind) || !Number.isInteger(version) || version < 1) return { ok: false, error: BAD_KEY };
  // A key this kind may not be kept under (a heard kind under a public post) is not asked about: it has no row.
  const wanted = Array.from(new Set(keys.filter((k) => mayHold(k, kind))));
  const out = new Map<string, ObservationRow>();
  // A few at a time: the keys travel in the address of the request, and a file's key can be up to about 170
  // characters (usually about 106), so 25 of them keep the address under five thousand characters.
  for (let i = 0; i < wanted.length; i += READ_MANY_AT_ONCE) {
    const { data, error } = await svc.from("video_observations").select(COLS).in("video_key", wanted.slice(i, i + READ_MANY_AT_ONCE)).eq("kind", kind).eq("version", version).eq("status", "ok");
    if (error) return { ok: false, error: error.message };
    for (const r of data ?? []) { const row = toRow(r); if (row.observations) out.set(row.videoKey, row); }
  }
  return { ok: true, data: out };
}

/** Where one kind of observation of one video stands, at one version of its shape: no observation itself is read. */
export type ObservationState = { videoKey: string; kind: ObservationKind; version: number; status: "pending" | "ok" | "failed"; attempts: number; claimedAt: string; observedAt: string | null };

/**
 * Where every kind of observation stands for several videos, whatever its state and version (a row that is being
 * looked at, one that failed, one at an older version of its shape). For telling what a video still needs. The same
 * rule as readObservations: the caller builds the keys itself, for the customer it is acting for.
 */
export async function readObservationStates(svc: Svc, keys: string[]): Promise<ObservationResult<ObservationState[]>> {
  const wanted = Array.from(new Set(keys.filter(isVideoKey)));
  const out: ObservationState[] = [];
  for (let i = 0; i < wanted.length; i += READ_MANY_AT_ONCE) {
    const { data, error } = await svc.from("video_observations").select("video_key, kind, version, status, attempts, claimed_at, observed_at").in("video_key", wanted.slice(i, i + READ_MANY_AT_ONCE));
    if (error) return { ok: false, error: error.message };
    for (const r of (data ?? []) as { video_key: string; kind: string; version: number; status: ObservationState["status"]; attempts: number; claimed_at: unknown; observed_at: unknown }[]) {
      // A heard kind under a public post cannot be written here (named, above); one found there is not taken as on record.
      if (isObservationKind(r.kind) && mayHold(r.video_key, r.kind)) out.push({ videoKey: r.video_key, kind: r.kind, version: r.version, status: r.status, attempts: r.attempts, claimedAt: iso(r.claimed_at)!, observedAt: iso(r.observed_at) });
    }
  }
  return { ok: true, data: out };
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

/** Said when a try closes on a row that is no longer there (a customer's file that left their profiles while it was being looked at). */
export const OBSERVATION_GONE = "The video is no longer on record, so what was seen was not kept and what this try cost is on no row.";
export const NOT_AN_OBSERVATION = "An observation is an object; nothing was kept.";

/**
 * Writes what was seen, for the try that was claimed. `costMicros` is this try's own cost. It is added to the row
 * once, whether or not the result is: if the try is no longer the one on record (it was abandoned, taken over, and
 * came back late), what it saw is not written, and what it cost is still counted, because it was spent. Something
 * that is not an observation is written as a failed try, with its cost. One function in the database does it
 * (socia_video_observation_close). `data` is whether the result was written. The one case in which a cost reaches
 * no row is a row that is gone: that is an error here (OBSERVATION_GONE), so the caller knows.
 */
export async function finishObservation(svc: Svc, key: string, kind: ObservationKind, version: number, claim: { attempt: number }, done: { observations: unknown; frames: unknown; model: string; costMicros: number }, now: Date): Promise<ObservationResult<boolean>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  if (done.observations == null || typeof done.observations !== "object" || Array.isArray(done.observations)) {
    const closed = await close(svc, key, kind, version, claim.attempt, { ok: false, observations: null, frames: null, model: done.model, error: NOT_AN_OBSERVATION, costMicros: done.costMicros, at: null });
    return { ok: false, error: closed.ok ? NOT_AN_OBSERVATION : `${NOT_AN_OBSERVATION} ${closed.error}` };
  }
  return close(svc, key, kind, version, claim.attempt, { ok: true, observations: done.observations, frames: done.frames ?? null, model: done.model, error: null, costMicros: done.costMicros, at: now });
}

export const NOT_A_NOTE = "A note on a try is an object; nothing was written.";

/**
 * Notes, on the try that was claimed and while it is still the try on record (the same attempt, still pending),
 * what it is being made from, in the row's `frames` column: for a look, nothing (the frames are written when it
 * closes); for a transcript, the sound sent and the provider's job (`{ sound: { seconds }, wavPath, job: { provider,
 * id } }`), so that a try that is abandoned after the job was sent leaves the job's id behind and the next try
 * collects that job instead of paying for another. `note` replaces what is there whole: pass everything the try has
 * noted so far. Nothing is written when the try is no longer the one on record. A failed try keeps its note when it
 * closes; a finished one has `frames` replaced by what it finished with (supabase/video-observations.sql).
 * `data` is whether the note was written.
 */
export async function noteTry(svc: Svc, key: string, kind: ObservationKind, version: number, claim: { attempt: number }, note: unknown): Promise<ObservationResult<boolean>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  if (note == null || typeof note !== "object" || Array.isArray(note)) return { ok: false, error: NOT_A_NOTE };
  if (!Number.isInteger(claim?.attempt) || claim.attempt < 1) return { ok: true, data: false };
  const { data, error } = await svc.from("video_observations")
    .update({ frames: note })
    .eq("video_key", key).eq("kind", kind).eq("version", version).eq("attempts", claim.attempt).eq("status", "pending")
    .select("video_key");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).length === 1 };
}

/**
 * Replaces the note (`frames`) of an observation that is DONE, and nothing else about it: for what happened after it
 * was kept (a transcript: whether the recogniser's copy was deleted). Nothing is written on a row that is not done.
 * `data` is whether the note was written.
 */
export async function noteDone(svc: Svc, key: string, kind: ObservationKind, version: number, note: unknown): Promise<ObservationResult<boolean>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  if (note == null || typeof note !== "object" || Array.isArray(note)) return { ok: false, error: NOT_A_NOTE };
  const { data, error } = await svc.from("video_observations")
    .update({ frames: note })
    .eq("video_key", key).eq("kind", kind).eq("version", version).eq("status", "ok")
    .select("video_key");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).length === 1 };
}

/**
 * Replaces the note (`frames`) of a try that is CLOSED (done or failed), as it was read: the same status and count of
 * tries, so a row that was claimed since is not written over. For what happens after a try closed that the next one
 * must know (a transcript: whether the recogniser's copy was deleted, or a job given up on). `data` is whether the
 * note was written.
 */
export async function noteClosed(svc: Svc, key: string, kind: ObservationKind, version: number, was: { status: "ok" | "failed"; attempts: number }, note: unknown): Promise<ObservationResult<boolean>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  if (note == null || typeof note !== "object" || Array.isArray(note)) return { ok: false, error: NOT_A_NOTE };
  if ((was?.status !== "ok" && was?.status !== "failed") || !Number.isInteger(was?.attempts)) return { ok: true, data: false };
  const { data, error } = await svc.from("video_observations")
    .update({ frames: note })
    .eq("video_key", key).eq("kind", kind).eq("version", version).eq("status", was.status).eq("attempts", was.attempts)
    .select("video_key");
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).length === 1 };
}

/**
 * Claims a row only to COLLECT what an earlier try already handed to someone else and paid for (a transcript: the
 * recogniser's job). Unlike claimObservation it is not held to OBSERVATION_LIMITS.maxAttempts or the wait after a
 * failed try: those limit new paid calls, never the collecting of one already made. It is held to `maxAttempts`
 * (the caller's own bound, under the table's limit of 20), takes over a failed or abandoned try only as it was read,
 * and never a row that is done or is being worked on.
 */
export async function claimToCollect(svc: Svc, key: string, kind: ObservationKind, version: number, now: Date, maxAttempts: number): Promise<Claim> {
  if (!named(key, kind, version)) return { claimed: false, why: "error", row: null, error: BAD_KEY };
  const read = await readObservation(svc, key, kind, version);
  if (!read.ok) return { claimed: false, why: "error", row: null, error: read.error };
  const row = read.data;
  if (!row) return { claimed: false, why: "error", row: null, error: "There is nothing on record to collect." };
  if (row.status === "ok") return { claimed: false, why: "done", row };
  if (row.status === "pending" && now.getTime() - Date.parse(row.claimedAt) < OBSERVATION_LIMITS.staleClaimMinutes * 60_000) return { claimed: false, why: "busy", row };
  if (row.attempts >= Math.min(maxAttempts, 20)) return { claimed: false, why: "out_of_tries", row };
  const { data, error } = await svc.from("video_observations")
    .update({ status: "pending", attempts: row.attempts + 1, claimed_at: now.toISOString(), error: null })
    .eq("video_key", key).eq("kind", kind).eq("version", version).eq("attempts", row.attempts).eq("status", row.status)
    .select("video_key");
  if (error) return { claimed: false, why: "error", row, error: error.message };
  return (data ?? []).length === 1 ? { claimed: true, attempt: row.attempts + 1, priorCostMicros: row.costMicros } : { claimed: false, why: "taken", row };
}

/** Where one kind stands, with its note, for several videos, whatever its state: for finding work left behind (a job not collected, a copy not deleted). Same rule as readObservations about keys. */
export async function readNotes(svc: Svc, keys: string[], kind: ObservationKind, version: number): Promise<ObservationResult<Map<string, Pick<ObservationRow, "status" | "attempts" | "claimedAt" | "frames">>>> {
  if (!isObservationKind(kind) || !Number.isInteger(version) || version < 1) return { ok: false, error: BAD_KEY };
  const wanted = Array.from(new Set(keys.filter((k) => mayHold(k, kind))));
  const out = new Map<string, Pick<ObservationRow, "status" | "attempts" | "claimedAt" | "frames">>();
  for (let i = 0; i < wanted.length; i += READ_MANY_AT_ONCE) {
    const { data, error } = await svc.from("video_observations").select("video_key, status, attempts, claimed_at, frames").in("video_key", wanted.slice(i, i + READ_MANY_AT_ONCE)).eq("kind", kind).eq("version", version);
    if (error) return { ok: false, error: error.message };
    for (const r of (data ?? []) as { video_key: string; status: ObservationRow["status"]; attempts: number; claimed_at: unknown; frames: unknown }[]) out.set(r.video_key, { status: r.status, attempts: r.attempts, claimedAt: iso(r.claimed_at)!, frames: r.frames ?? null });
  }
  return { ok: true, data: out };
}

/** Writes that the claimed try failed. What it cost is counted in the same way, whether or not it is still the try on record. */
export async function failObservation(svc: Svc, key: string, kind: ObservationKind, version: number, claim: { attempt: number }, failed: { error: string; costMicros: number; model?: string | null }): Promise<ObservationResult<boolean>> {
  if (!named(key, kind, version)) return { ok: false, error: BAD_KEY };
  return close(svc, key, kind, version, claim.attempt, { ok: false, observations: null, frames: null, model: failed.model ?? null, error: failed.error, costMicros: failed.costMicros, at: null });
}

async function close(svc: Svc, key: string, kind: ObservationKind, version: number, attempt: number, w: { ok: boolean; observations: unknown; frames: unknown; model: string | null; error: string | null; costMicros: number; at: Date | null }): Promise<ObservationResult<boolean>> {
  // A cost is a count of what was spent: never negative, never a fraction of a millionth.
  const micros = Number.isFinite(w.costMicros) ? Math.max(0, Math.round(w.costMicros)) : 0;
  const { data, error } = await svc.rpc("socia_video_observation_close", {
    p_key: key, p_kind: kind, p_version: version, p_attempt: attempt, p_ok: w.ok, p_observations: w.observations, p_frames: w.frames, p_model: w.model, p_error: w.error, p_micros: micros, p_at: w.at ? w.at.toISOString() : null,
  });
  if (error) return { ok: false, error: error.message };
  if (data === "gone") return { ok: false, error: OBSERVATION_GONE };
  if (data !== "written" && data !== "not_current") return { ok: false, error: "The try could not be closed: the database gave an answer that is not one of its three." };
  return { ok: true, data: data === "written" };
}

export { OBSERVATION_LIMITS };
