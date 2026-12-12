// Reel observations (supabase/reel-observations.sql): the numbers Meta returned for an account's recent Reels,
// kept at every live Business Discovery read, one row per Reel per six hours. Two readings of the same Reel at
// different times are what Trending measures growth from (lib/trendMomentum.ts). Public numbers only; the
// service role reads and writes. Every call is best effort: without the table nothing is kept and nothing is
// claimed. Server only.
import { createServiceClient } from "@/lib/supabase/service";
import { allRows } from "@/lib/supabase/allRows";
import { reelKey } from "@/lib/discoverStyle";
import type { IgCompetitorPost } from "@/lib/igCompetitorData";
import type { Observation } from "@/lib/trendMomentum";

/** Only Reels this young are kept: Trending never looks further back. */
export const KEEP_DAYS = 30;
const BUCKET_MS = 6 * 3_600_000;
/** How far back Trending reads observations. */
export const READ_DAYS = 10;
/** The most observations one pool build reads: the newest, so a cap drops the oldest readings, never the latest. */
const MAX_READ = 20_000;
/** After a failure (no table), writes and reads are skipped this long. */
const BACKOFF_MS = 10 * 60_000;

let offUntil = 0;

/** The rows a read leaves: recent Reels with a code, one per six-hour window. Pure. */
export function observationRows(handle: string, media: IgCompetitorPost[], observedAt: Date): { reel_key: string; bucket: string; platform: string; handle: string; published_at: string | null; views: number | null; likes: number | null; comments: number | null; observed_at: string }[] {
  const bucket = new Date(Math.floor(observedAt.getTime() / BUCKET_MS) * BUCKET_MS).toISOString();
  const cutoff = observedAt.getTime() - KEEP_DAYS * 86_400_000;
  const seen = new Set<string>();
  const out = [];
  for (const m of media) {
    if (m.mediaType !== "VIDEO") continue;
    const k = reelKey(m.permalink);
    const t = m.timestamp ? Date.parse(m.timestamp) : NaN;
    if (!k || seen.has(k) || !Number.isFinite(t) || t < cutoff || t > observedAt.getTime()) continue;
    if (m.views == null && m.likes == null && m.comments == null) continue;
    seen.add(k);
    out.push({
      reel_key: k, bucket, platform: "instagram", handle: handle.toLowerCase(), published_at: new Date(t).toISOString(),
      views: m.views ?? null, likes: m.likes ?? null, comments: m.comments ?? null, observed_at: observedAt.toISOString(),
    });
  }
  return out;
}

/** Keep a live read's Reel numbers. The first reading in a six-hour window stands. */
export async function recordObservations(handle: string, media: IgCompetitorPost[], observedAt = new Date()): Promise<number> {
  if (Date.now() < offUntil) return 0;
  const rows = observationRows(handle, media, observedAt);
  if (!rows.length) return 0;
  const svc = createServiceClient();
  if (!svc) return 0;
  try {
    const { error } = await svc.from("reel_observations").upsert(rows, { onConflict: "reel_key,bucket", ignoreDuplicates: true });
    if (error) throw error;
    return rows.length;
  } catch (e) {
    offUntil = Date.now() + BACKOFF_MS;
    console.warn("[reel-observations] not kept:", (e as Error)?.message ?? e);
    return 0;
  }
}

/** The observations of the last READ_DAYS (newest first, up to MAX_READ), by Reel key, oldest first. Empty when the table can't be read. */
export async function recentObservations(now = new Date()): Promise<Map<string, Observation[]>> {
  const out = new Map<string, Observation[]>();
  if (Date.now() < offUntil) return out;
  const svc = createServiceClient();
  if (!svc) return out;
  const since = new Date(now.getTime() - READ_DAYS * 86_400_000).toISOString();
  const { data, error } = await allRows<{ reel_key: string; observed_at: string; views: number | null; likes: number | null; comments: number | null }>(
    (from, to) => svc.from("reel_observations").select("reel_key, observed_at, views, likes, comments").gte("observed_at", since).order("observed_at", { ascending: false }).order("reel_key", { ascending: true }).order("bucket", { ascending: true }).range(from, to),
    1000, MAX_READ,
  );
  if (error) {
    offUntil = Date.now() + BACKOFF_MS;
    console.warn("[reel-observations] unreadable:", (error as Error)?.message ?? error);
    return out;
  }
  for (const r of data) {
    const list = out.get(r.reel_key) ?? [];
    list.push({ at: r.observed_at, views: r.views == null ? null : Number(r.views), likes: r.likes, comments: r.comments });
    out.set(r.reel_key, list);
  }
  for (const list of out.values()) list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return out;
}
