// One transcription per piece of the owner's footage (docs/finance/analysis-reuse-map.md, overlap 6). The words
// said in a clip are found once and reused wherever the same file turns up again for the same owner: in another
// project, at the Video editor, in Quick Analyze or the caption writer. Kept where they already are
// (studio_clips.transcript, by owner and content fingerprint), so this needs no new table.
//
// A transcription that was sent and not collected before its deadline is not paid for again: its provider job is
// noted on the clip (facts.stt) when it is sent, and the next run collects that job instead of sending the sound
// again.
//
// Transcripts are the customer's own words: every read here is scoped to one owner, never shared across owners.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Transcript, TranscriptionJob } from "@/lib/transcribe";
import type { ClipCard, ClipFacts } from "./types";
import { cardIsCurrent } from "./teach";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

const FINGERPRINT = /^[a-f0-9]{16,128}$/;
export const isFingerprint = (v: unknown): v is string => typeof v === "string" && FINGERPRINT.test(v);

/** A transcription sent and not yet collected is collected for this long; after that it is sent again. */
export const PENDING_STT_MAX_AGE_MS = 7 * 86_400_000;

type Held = { facts: ClipFacts | null; transcript: Transcript | null; card: ClipCard | null; created_at?: string | null };

const usable = (t: Transcript | null | undefined): t is Transcript => Boolean(t && typeof t === "object" && Array.isArray(t.words) && typeof t.text === "string");

/**
 * What an owner's earlier copies of one file lend a new copy, from those copies newest first: the newest
 * transcript, the newest card that is current (lib/studioClips/teach.ts cardIsCurrent), and the newest facts. A
 * copy with a transcript and no card (one transcribed at the Video editor) lends its transcript. Null when none
 * lends anything. Pure.
 */
export function pickReuse(rows: Held[]): Pick<Held, "facts" | "transcript" | "card"> | null {
  const transcript = rows.find((r) => usable(r.transcript))?.transcript ?? null;
  const card = rows.find((r) => r.card && cardIsCurrent(r.card))?.card ?? null;
  const facts = rows.find((r) => r.facts)?.facts ?? null;
  if (!transcript && !card) return null;
  return { facts, transcript, card };
}

/** The owner's earlier copies of one file that have a transcript or a card, newest first. Empty when it can't be read. */
async function heldCopies(client: Supa, ownerId: string, fingerprint: string, excludeIds: string[] = []): Promise<(Held & { id: string })[]> {
  if (!isFingerprint(fingerprint)) return [];
  try {
    let q = client.from("studio_clips").select("id, facts, transcript, card, created_at").eq("user_id", ownerId).eq("fingerprint", fingerprint)
      .or("card.not.is.null,transcript.not.is.null");
    if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(10);
    if (error) return [];
    return (data ?? []) as (Held & { id: string })[];
  } catch {
    return [];
  }
}

/** What an owner's earlier copies of this file lend a new one (registerClip). */
export async function reuseForNewClip(client: Supa, ownerId: string, fingerprint: string): Promise<Pick<Held, "facts" | "transcript" | "card"> | null> {
  return pickReuse(await heldCopies(client, ownerId, fingerprint));
}

/** A transcript of this file the owner already has, for Quick Analyze and the caption writer; null when none. */
export async function heldTranscript(client: Supa, ownerId: string, fingerprint: unknown): Promise<Transcript | null> {
  if (!isFingerprint(fingerprint)) return null;
  return (await heldCopies(client, ownerId, fingerprint)).map((r) => r.transcript).find(usable) ?? null;
}

// ---------------------------------------------------------- a job not yet collected ----

/** facts.stt: a transcription that was sent for this clip's sound and not yet collected. */
export type SttNote = { provider: string; id: string; at: string };

/** The provider job noted on a clip, while it is young enough to collect; null otherwise. Pure. */
export function pendingJob(facts: ClipFacts | null | undefined, now: Date = new Date()): TranscriptionJob | null {
  const n = (facts as { stt?: unknown } | null | undefined)?.stt as Partial<SttNote> | null | undefined;
  if (!n || typeof n.provider !== "string" || typeof n.id !== "string" || !n.id || typeof n.at !== "string") return null;
  const at = Date.parse(n.at);
  if (!Number.isFinite(at) || now.getTime() - at > PENDING_STT_MAX_AGE_MS || at - now.getTime() > 60_000) return null;
  return { provider: n.provider, id: n.id };
}

/** Facts with a sent job noted, or with the note taken away (`job` null). Null facts stay null: there is nowhere to note it. Pure. */
export function withSttNote(facts: ClipFacts | null, job: TranscriptionJob | null, now: Date = new Date()): ClipFacts | null {
  if (!facts) return null;
  const { stt: _old, ...rest } = facts as ClipFacts & { stt?: unknown };
  return job ? ({ ...rest, stt: { provider: job.provider, id: job.id, at: now.toISOString() } } as ClipFacts) : (rest as ClipFacts);
}

/**
 * Facts the browser measured, to be stored over `current`: a job note the browser sent is dropped (only the server
 * notes one, so a request can never point a clip at someone else's transcription), and the note the server already
 * keeps on the clip stays as it is. Pure.
 */
export function factsFromBrowser(sent: ClipFacts, current: ClipFacts | null): ClipFacts {
  const { stt: _drop, ...rest } = sent as ClipFacts & { stt?: unknown };
  const kept = (current as { stt?: unknown } | null)?.stt;
  return (kept && pendingJob(current) ? { ...rest, stt: kept } : rest) as ClipFacts;
}

/**
 * For clips about to be transcribed: per fingerprint, a transcript another of the owner's copies already has, or a
 * job another copy sent that is still to be collected. Rows of other owners are never read.
 */
export async function heldForRows(client: Supa, ownerId: string, rows: { id: string; fingerprint: string }[], now: Date = new Date()): Promise<Map<string, { transcript: Transcript | null; job: TranscriptionJob | null }>> {
  const out = new Map<string, { transcript: Transcript | null; job: TranscriptionJob | null }>();
  const fps = Array.from(new Set(rows.map((r) => r.fingerprint).filter(isFingerprint)));
  if (!fps.length) return out;
  try {
    const { data, error } = await client.from("studio_clips").select("id, fingerprint, facts, transcript, created_at").eq("user_id", ownerId).in("fingerprint", fps).order("created_at", { ascending: false }).limit(200);
    if (error) return out;
    const own = new Set(rows.map((r) => r.id));
    for (const r of (data ?? []) as { id: string; fingerprint: string; facts: ClipFacts | null; transcript: Transcript | null }[]) {
      if (own.has(r.id)) continue;
      const cur = out.get(r.fingerprint) ?? { transcript: null, job: null };
      if (!cur.transcript && usable(r.transcript)) cur.transcript = r.transcript;
      if (!cur.job) cur.job = pendingJob(r.facts, now);
      out.set(r.fingerprint, cur);
    }
  } catch {
    return out;
  }
  return out;
}
