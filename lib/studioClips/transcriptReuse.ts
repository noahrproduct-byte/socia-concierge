// One transcription per piece of the owner's footage (docs/finance/analysis-reuse-map.md, overlap 6). The words
// said in a clip are found once and reused wherever the same file turns up again for the same owner: in another
// project, at the Video editor, in Quick Analyze or the caption writer. Kept where they already are
// (studio_clips.transcript, by owner and content fingerprint), so this needs no new table.
//
// Transcripts are the customer's own words: every read here is scoped to one owner, never shared across owners.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Transcript } from "@/lib/transcribe";
import type { ClipCard, ClipFacts } from "./types";

/** The parts of a studio_clips row this needs. */
type ClipRowLike = { id: string; user_id: string; fingerprint: string; duration_s: number | null };
import { cardIsCurrent } from "./teach";
import { noteReused } from "@/lib/analysisCache";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

const FINGERPRINT = /^[a-f0-9]{16,128}$/;
export const isFingerprint = (v: unknown): v is string => typeof v === "string" && FINGERPRINT.test(v);

type Held = { facts: ClipFacts | null; transcript: Transcript | null; card: ClipCard | null; created_at?: string | null };

const usable = (t: Transcript | null | undefined): t is Transcript => Boolean(t && typeof t === "object" && Array.isArray(t.words) && typeof t.text === "string");

/**
 * What an owner's earlier copies of one file lend a new copy, from those copies newest first: the newest
 * transcript, the newest card that is current (lib/studioClips/teach.ts cardIsCurrent), and the newest facts. A copy
 * with a transcript and no card (one transcribed at the Video editor) lends its transcript. `hadCard` is whether any
 * earlier copy has a card at all, current or not: the condition main showed "Analysis reused" on. Null when no copy
 * lends anything. Pure.
 */
export function pickReuse(rows: Held[]): (Pick<Held, "facts" | "transcript" | "card"> & { hadCard: boolean }) | null {
  const transcript = rows.find((r) => usable(r.transcript))?.transcript ?? null;
  const card = rows.find((r) => r.card && cardIsCurrent(r.card))?.card ?? null;
  const facts = rows.find((r) => r.facts)?.facts ?? null;
  const hadCard = rows.some((r) => r.card != null);
  if (!transcript && !card && !hadCard) return null;
  return { facts, transcript, card, hadCard };
}

/** The owner's earlier copies of one file that have a transcript or a card, newest first. Empty when it can't be read. */
async function heldCopies(client: Supa, ownerId: string, fingerprint: string): Promise<Held[]> {
  if (!isFingerprint(fingerprint)) return [];
  try {
    const { data, error } = await client.from("studio_clips").select("facts, transcript, card, created_at").eq("user_id", ownerId).eq("fingerprint", fingerprint)
      .or("card.not.is.null,transcript.not.is.null").order("created_at", { ascending: false }).limit(10);
    if (error) return [];
    return (data ?? []) as Held[];
  } catch {
    return [];
  }
}

/** What an owner's earlier copies of this file lend a new one (registerClip). */
export async function reuseForNewClip(client: Supa, ownerId: string, fingerprint: string): Promise<ReturnType<typeof pickReuse>> {
  return pickReuse(await heldCopies(client, ownerId, fingerprint));
}

/** A transcript of this file the owner already has, for Quick Analyze and the caption writer; null when none. */
export async function heldTranscript(client: Supa, ownerId: string, fingerprint: unknown): Promise<Transcript | null> {
  if (!isFingerprint(fingerprint)) return null;
  return (await heldCopies(client, ownerId, fingerprint)).map((r) => r.transcript).find(usable) ?? null;
}

/**
 * Before clips are sent for transcription: each clip whose file the owner already has a transcript of (another copy,
 * in any project) takes that transcript and is not sent. Returns the clips still to send. Reads only the owner's rows;
 * anything that can't be read leaves every clip to be sent, as before.
 */
export async function withoutHeldTranscripts<R extends ClipRowLike>(client: Supa, rows: R[]): Promise<R[]> {
  const ownerId = rows[0]?.user_id;
  const fps = Array.from(new Set(rows.map((r) => r.fingerprint).filter(isFingerprint)));
  if (!ownerId || !fps.length) return rows;
  const held = new Map<string, Transcript>();
  try {
    const { data, error } = await client.from("studio_clips").select("id, fingerprint, transcript, created_at").eq("user_id", ownerId).in("fingerprint", fps).order("created_at", { ascending: false }).limit(200);
    if (error) return rows;
    const own = new Set(rows.map((r) => r.id));
    for (const r of (data ?? []) as { id: string; fingerprint: string; transcript: Transcript | null }[]) {
      if (!own.has(r.id) && !held.has(r.fingerprint) && usable(r.transcript)) held.set(r.fingerprint, r.transcript);
    }
  } catch {
    return rows;
  }
  const rest: R[] = [];
  for (const r of rows) {
    const t = r.user_id === ownerId ? held.get(r.fingerprint) : undefined;
    if (!t) { rest.push(r); continue; }
    const { error } = await client.from("studio_clips").update({ transcript: t, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (error) { rest.push(r); continue; }
    noteReused(ownerId, "transcribe", { purpose: "studio_clip", seconds: Math.round(r.duration_s ?? 0) });
  }
  return rest;
}
