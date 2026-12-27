// How current a TikTok connection's numbers are, and why, from what its row already holds. Pure.
//
// TikTok's access token lasts a day and SOCIA renews it on the sync that finds it expired, so token_expires_at moves
// forward daily while the connection works. A token that expired more than a day ago means every renewal since then was
// refused or never happened: SOCIA cannot read the account until the person connects it again. That is how a broken
// connection is told from a sync that is merely late, with no extra column.

import type { TtVideo } from "./tiktokAuth";

const MIN = 60_000, HOUR = 60 * MIN;
/** The background sync re-reads an account once it is this old (lib/instagramSync.ts SYNC_EVERY_MS). */
export const TT_SYNC_EVERY_MS = 30 * MIN;
/** The job that does it runs this often, so a read lands within this long of being due. */
const JOB_EVERY_MS = 10 * MIN;
/** Later than this and at least two tries in a row have not worked. */
const LATE_MS = 90 * MIN;
const BROKEN_AFTER_MS = 24 * HOUR;

export type TtTokenRow = { last_synced_at?: string | null; token_expires_at?: string | null; refresh_expires_at?: string | null; videos?: unknown };

/** fresh: read on time. late: overdue, SOCIA keeps trying. reconnect: the connection has stopped working. */
export type TtFreshState = "fresh" | "late" | "reconnect";
export type TikTokFreshness = {
  state: TtFreshState;
  /** The last successful read, or null when there is none on record. */
  lastRead: string | null;
  /** When the video counts were read; earlier than lastRead when TikTok only answered for the profile. */
  videosRead: string | null;
  /** When the next read is expected; null when none can succeed or the time is unknown. */
  nextRead: string | null;
};

const ms = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

/** The renewal has been failing for over a day, or the renewal token itself has run out. */
export function ttConnectionBroken(row: TtTokenRow, now = new Date()): boolean {
  const refreshEnd = ms(row.refresh_expires_at);
  if (refreshEnd != null && refreshEnd <= now.getTime()) return true;
  const end = ms(row.token_expires_at);
  return end != null && now.getTime() - end > BROKEN_AFTER_MS;
}

export function tiktokFreshness(row: TtTokenRow, now = new Date()): TikTokFreshness {
  const last = ms(row.last_synced_at);
  const first = Array.isArray(row.videos) ? (row.videos[0] as (TtVideo & { readAt?: string }) | undefined) : undefined;
  const base = { lastRead: row.last_synced_at ?? null, videosRead: first?.readAt ?? row.last_synced_at ?? null };
  const age = last == null ? Infinity : now.getTime() - last;
  // A read on time beats an old expiry date: the numbers on screen are current.
  if (age <= LATE_MS) return { ...base, state: "fresh", nextRead: new Date(Math.max(last! + TT_SYNC_EVERY_MS, now.getTime()) + JOB_EVERY_MS).toISOString() };
  if (ttConnectionBroken(row, now)) return { ...base, state: "reconnect", nextRead: null };
  return { ...base, state: "late", nextRead: null };
}
