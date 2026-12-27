// How current a TikTok connection's numbers are, and why, from what its row already holds. Pure.
//
// "The connection has ended" is said only once TikTok itself refused to renew it: lib/tiktokData.ts then sets the
// renewal token's own expiry (refresh_expires_at) to that moment, and a renewal or a reconnect moves it forward again.
// Anything else (TikTok down, SOCIA's job down, SOCIA's own key wrong) is only late, and never the customer's to fix.

import type { TtVideo } from "./tiktokAuth";

const MIN = 60_000;
/** The background sync re-reads an account once it is this old (lib/instagramSync.ts SYNC_EVERY_MS). */
export const TT_SYNC_EVERY_MS = 30 * MIN;
/** The job that does it runs this often, so a read lands within this long of being due. */
const JOB_EVERY_MS = 10 * MIN;
/** Later than this and at least two tries in a row have not worked. */
const LATE_MS = 90 * MIN;

export type TtTokenRow = { last_synced_at?: string | null; refresh_expires_at?: string | null; plan_suspended_at?: string | null; videos?: unknown };

/** fresh: read on time. late: overdue, SOCIA keeps trying. reconnect: TikTok ended the connection. paused: by the plan, so not read. */
export type TtFreshState = "fresh" | "late" | "reconnect" | "paused";
export type TikTokFreshness = {
  state: TtFreshState;
  /** When everything on the page was last read: the older of the account's and the videos' reads. Null when never. */
  lastRead: string | null;
  /** When the next read is expected; null when none is due or the time is unknown. */
  nextRead: string | null;
};

const ms = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

/** TikTok refused to renew this connection, or the renewal token ran out: only the person can mend it. */
export function ttConnectionBroken(row: TtTokenRow, now = new Date()): boolean {
  const end = ms(row.refresh_expires_at);
  return end != null && end <= now.getTime();
}

export function tiktokFreshness(row: TtTokenRow, now = new Date()): TikTokFreshness {
  const account = ms(row.last_synced_at);
  const first = Array.isArray(row.videos) ? (row.videos[0] as (TtVideo & { readAt?: string }) | undefined) : undefined;
  // last_synced_at moves on an account read alone; the videos carry their own time.
  const videos = ms(first?.readAt) ?? account;
  const last = account == null ? null : Math.min(account, videos ?? account);
  const base = { lastRead: last == null ? null : new Date(last).toISOString(), nextRead: null };
  if (row.plan_suspended_at != null) return { ...base, state: "paused" };
  if (ttConnectionBroken(row, now)) return { ...base, state: "reconnect" };
  if (last != null && now.getTime() - last <= LATE_MS) return { ...base, state: "fresh", nextRead: new Date(Math.max(last + TT_SYNC_EVERY_MS, now.getTime()) + JOB_EVERY_MS).toISOString() };
  return { ...base, state: "late" };
}

/** Whether the stored list still says what went out lately: not once a day or more has gone unread. */
export const ttListCurrent = (f: TikTokFreshness, now = new Date()): boolean => f.lastRead != null && now.getTime() - Date.parse(f.lastRead) < 24 * 60 * MIN;
