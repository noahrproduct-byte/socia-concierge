// Which video an observation is about, and when it may be paid for
// (supabase/video-observations.sql; Phase 3, part 14b). Pure.
//
// An observation is what a model saw in one video, kept once so the same video
// is not paid for again because another feature, or another brand, needs to
// understand it. Nothing about a brand is in it.

/**
 * What can be observed. A kind is added here, with its own shape and version, never as free text. Each is its own
 * row for a video, so one can be looked at, or looked at again, without the others (Noah, 2026-12-05: "Track
 * analysis capabilities independently").
 *
 * The four a look gives are read from the same still frames (./look.ts). The two heard kinds are read from the
 * video's sound: the words a speech recogniser wrote down with their times (./transcript.ts), and a model's reading
 * of those words for how the video is told (./story.ts). A heard kind is held only under a customer's own file
 * (mayHold, below): the words said in a video are the customer's, so they are never kept under a public post's key.
 */
export const LOOK_KINDS = ["typography", "composition", "techniques", "color"] as const;
export type LookKind = (typeof LOOK_KINDS)[number];
export const HEARD_KINDS = ["transcript", "storytelling"] as const;
export type HeardKind = (typeof HEARD_KINDS)[number];
export const OBSERVATION_KINDS = [...LOOK_KINDS, ...HEARD_KINDS] as const;
export type ObservationKind = (typeof OBSERVATION_KINDS)[number];
export const isObservationKind = (v: unknown): v is ObservationKind => OBSERVATION_KINDS.includes(v as ObservationKind);
export const isLookKind = (v: unknown): v is LookKind => LOOK_KINDS.includes(v as LookKind);
export const isHeardKind = (v: unknown): v is HeardKind => HEARD_KINDS.includes(v as HeardKind);

const SHORT_CODE = /^[A-Za-z0-9_-]{5,40}$/;
const FINGERPRINT = /^[a-f0-9]{16,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A public Instagram post, by its short code: one row for everyone who meets it. Null when the code is not one. */
export const igKey = (shortCode: string | null | undefined): string | null => (shortCode && SHORT_CODE.test(shortCode) ? `ig:${shortCode}` : null);

/** The short code in an Instagram post, Reel or IGTV link, case kept (codes are case-sensitive); null for other links. */
export function igShortCode(url: string | null | undefined): string | null {
  const m = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]{4,40})/i.exec(url ?? "");
  return m ? m[1] : null;
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** A public YouTube video or Short, by its id. Null when the id is not one. Not yet a key the observation store holds. */
export const ytKey = (videoId: string | null | undefined): string | null => (videoId && YT_ID.test(videoId) ? `yt:${videoId}` : null);

/** The id in a YouTube watch, Shorts, embed or youtu.be link; null for other links. */
export function ytVideoId(url: string | null | undefined): string | null {
  const u = url ?? "";
  const m = /(?:youtube\.com\/(?:shorts\/|embed\/|live\/|watch\?(?:[^#]*&)?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/i.exec(u);
  return m ? m[1] : null;
}

/**
 * One key for a public video however it was linked (research plan R0.4): `/reel/X`, `/reels/X/`, `/p/X?igsh=…`
 * and `/tv/X` are the same Instagram post (`ig:X`, case kept); a watch, Shorts or youtu.be link is the same
 * YouTube video (`yt:<id>`). Null for anything else, so a caller falls back to its own comparison. Pure.
 */
export function videoKeyOf(url: string | null | undefined): string | null {
  const ig = igShortCode(url);
  if (ig) return igKey(ig);
  return ytKey(ytVideoId(url));
}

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

/**
 * Whether a row of this kind may be kept under this key: the key is a video's, the kind is one, and a heard kind
 * (a transcript, or a reading of one) is under a customer's own file, never under a public post. The store asks
 * this before every claim, read, note and close (./store.ts), so a heard kind under a public post's key is refused
 * before the database is asked anything.
 */
export function mayHold(key: string, kind: string): boolean {
  if (typeof key !== "string" || !isVideoKey(key) || !isObservationKind(kind)) return false;
  return isHeardKind(kind) ? ownerOfKey(key) !== null : true;
}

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
