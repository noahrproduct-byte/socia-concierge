// Which video an observation is about, and when it may be paid for
// (supabase/video-observations.sql; Phase 3, part 14b). Pure.
//
// An observation is what a model saw in one video, kept once so the same video
// is not paid for again because another feature, or another brand, needs to
// understand it. Nothing about a brand is in it.

/**
 * What can be observed. A kind is added here, with its own shape and version, never as free text. Each is its own
 * row for a video, so one can be looked at, or looked at again, without the others (Noah, 2026-12-05: "Track
 * analysis capabilities independently"). All four are read from the same still frames (./look.ts).
 */
export const OBSERVATION_KINDS = ["typography", "composition", "techniques", "color"] as const;
export type ObservationKind = (typeof OBSERVATION_KINDS)[number];
export const isObservationKind = (v: unknown): v is ObservationKind => OBSERVATION_KINDS.includes(v as ObservationKind);

const SHORT_CODE = /^[A-Za-z0-9_-]{5,40}$/;
const FINGERPRINT = /^[a-f0-9]{16,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A public Instagram post, by its short code: one row for everyone who meets it. Null when the code is not one. */
export const igKey = (shortCode: string | null | undefined): string | null => (shortCode && SHORT_CODE.test(shortCode) ? `ig:${shortCode}` : null);

/**
 * A file one customer gave SOCIA, by its content fingerprint (lib/editingDna/fingerprint.ts; the editor's
 * fingerprintFile is the same). The customer is part of the key: the fingerprint samples a large file and is not a
 * full hash, so one customer's file is never taken for another's, and a row made from one customer's file is
 * never read for another's. Null when either part is not what it should be.
 */
export const fileKey = (ownerId: string | null | undefined, fingerprint: string | null | undefined): string | null =>
  ownerId && fingerprint && UUID.test(ownerId) && FINGERPRINT.test(fingerprint) ? `file:${ownerId.toLowerCase()}:${fingerprint}` : null;

/** The customer a key belongs to, for a file; null for a public post, and for anything that is not a key. */
export function ownerOfKey(key: string): string | null {
  const m = /^file:([0-9a-f-]{36}):[a-f0-9]{16,128}$/.exec(key);
  return m ? m[1] : null;
}
export const isVideoKey = (key: string): boolean => (key.startsWith("ig:") ? SHORT_CODE.test(key.slice(3)) : ownerOfKey(key) !== null);

export const OBSERVATION_LIMITS = {
  /** A video is tried this many times in all; after that its row says it failed and is left. */
  maxAttempts: 3,
  /** A try not finished after this long was abandoned (the request died) and may be taken over. */
  staleClaimMinutes: 10,
  /** A failed try is not tried again sooner than this. */
  retryAfterHours: 6,
} as const;

export type ClaimState = { status: "pending" | "ok" | "failed"; attempts: number; claimedAt: string };
export type NotNow = "done" | "out_of_tries" | "busy" | "failed_recently";

/**
 * Why a video is not to be paid for now, or null when it may be: it is done; it is out of tries (final, whether
 * the last try failed or never finished); another request has it; or it failed a short while ago.
 */
export function notNow(row: ClaimState | null | undefined, now: Date): NotNow | null {
  if (!row) return null;
  if (row.status === "ok") return "done";
  if (row.attempts >= OBSERVATION_LIMITS.maxAttempts) return "out_of_tries";
  const age = now.getTime() - Date.parse(row.claimedAt);
  if (row.status === "pending") return age < OBSERVATION_LIMITS.staleClaimMinutes * 60_000 ? "busy" : null;
  return age < OBSERVATION_LIMITS.retryAfterHours * 3_600_000 ? "failed_recently" : null;
}
