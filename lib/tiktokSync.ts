// Daily TikTok refresh (service role, cron). Kept apart from tiktokData.ts,
// whose reads are all for one signed-in owner: this job reads every
// connection row, like the other platforms' snapshot jobs.

import { allRows } from "./supabase/allRows";
import type { SupabaseClient } from "@supabase/supabase-js";
import { syncTikTok } from "./tiktokData";
import type { TtVideoWithBase } from "./tiktokDaily";
import { ttConnectionBroken } from "./tiktokFreshness";
import { recordAlerts } from "./alerts";
import type { AlertCandidate } from "./alertDetectors";
import { writePlatformSnapshot } from "./platformSnapshots";

export type TikTokSyncRun = { platform: "tiktok"; day: string; accounts: number; synced: number; skipped: number; errors: number; /** Connections TikTok refused to renew, in errors too. */ refused: number; /** Working connections read within the window, so not due. `skipped` also holds broken ones held back for the hour (lib/jobVerdicts.ts). */ notDue?: number };

/** Default for the daily job; the 30-minute job (lib/igSyncJob.ts) passes its own. */
const SYNC_EVERY_MS = 20 * 60 * 60 * 1000;
const PARALLEL = 3;

export type TtSyncRow = {
  user_id: string; workspace_id?: string | null; open_id: string | null; access_token: string | null; last_synced_at: string | null;
  plan_suspended_at?: string | null; connected_at?: string | null; refresh_expires_at?: string | null; username?: string | null; videos?: unknown;
};

const COLS = [
  "user_id, workspace_id, open_id, username, access_token, last_synced_at, connected_at, refresh_expires_at, plan_suspended_at, videos",
  "user_id, workspace_id, open_id, access_token, last_synced_at, plan_suspended_at",
  "user_id, open_id, access_token, last_synced_at",
];

const time = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);

/**
 * Which accounts this run reads: working ones first, longest unread first, so a slow run never leaves the same account
 * out twice. A connection that has stopped working is tried last and once an hour, not every run: it can only fail
 * until the person reconnects, and it used to take its turn ahead of accounts that work.
 */
export function dueTikTok(rows: TtSyncRow[], now: Date, everyMs: number): TtSyncRow[] {
  const due = rows.filter((r) => !r.last_synced_at || now.getTime() - time(r.last_synced_at) >= everyMs).sort((a, b) => time(a.last_synced_at) - time(b.last_synced_at));
  const broken = (r: TtSyncRow) => ttConnectionBroken(r, now);
  return [...due.filter((r) => !broken(r)), ...(now.getUTCMinutes() < 10 ? due.filter(broken) : [])];
}

/** Tells the owner once that TikTok ended the connection. Keyed to when it was connected, so a break after a reconnect is told again. */
export function reconnectAlert(r: TtSyncRow): AlertCandidate {
  const who = r.username ? `@${r.username}` : "your TikTok account";
  return {
    type: "connection", platform: "tiktok", severity: "warning",
    fingerprint: `tiktok-reconnect:${r.workspace_id ?? "-"}:${r.open_id ?? "-"}:${r.connected_at ?? "-"}`,
    title: "Reconnect TikTok",
    body: `TikTok no longer accepts SOCIA's connection to ${who}, so its numbers have stopped updating and posts can't go out. Reconnecting takes a minute.`,
    evidence: { lastRead: r.last_synced_at }, entityRef: "/settings",
    // Only owners and admins can reconnect, and the owner is the one who always can.
    recipientId: r.user_id,
  };
}

/**
 * Read one account from TikTok and record today's point. Shared by the job and "Update now", so whichever comes first on
 * a day measures it.
 */
export async function syncTikTokAccount(supabase: SupabaseClient, r: TtSyncRow, now = new Date()): Promise<"synced" | "partial" | "refused" | "failed"> {
  const previous = Array.isArray(r.videos) ? (r.videos as TtVideoWithBase[]) : r.videos === undefined ? undefined : null;
  const res = await syncTikTok(supabase, r.user_id, r.workspace_id ?? null, previous, now).catch(() => null);
  if (res?.refused) {
    await recordAlerts(supabase, { userId: r.user_id, workspaceId: r.workspace_id ?? null }, [reconnectAlert(r)]).catch(() => 0);
    return "refused";
  }
  if (!res || (!res.profile && !res.videos)) return "failed";
  const accountId = res.profile?.openId ?? r.open_id;
  if (res.profile?.followers != null && accountId) {
    await writePlatformSnapshot(
      supabase,
      { user_id: r.user_id, workspace_id: r.workspace_id ?? null, platform: "tiktok", account_id: accountId, day: now.toISOString().slice(0, 10) },
      // Views: the observed change at today's first sync (null when not measurable), never a lifetime total.
      {
        followers: res.profile.followers,
        ...(res.observed && [res.observed.views, res.observed.likes, res.observed.comments, res.observed.shares].some((x) => x != null)
          ? { views: res.observed.views, likes: res.observed.likes, comments: res.observed.comments, shares: res.observed.shares, source: "tiktok_observed" }
          : {}),
      },
    ).catch(() => false);
  }
  // The account answered and the video list didn't: the videos on screen are still the old ones.
  return res.videos ? "synced" : "partial";
}

/** One workspace's TikTok row, as the sync reads it. */
export async function tiktokSyncRow(supabase: SupabaseClient, userId: string, workspaceId: string | null): Promise<TtSyncRow | null> {
  let q = supabase.from("tiktok_connections").select(COLS[0]).eq("user_id", userId);
  if (workspaceId) q = q.eq("workspace_id", workspaceId);
  const { data } = await q.limit(1);
  return ((data as unknown as TtSyncRow[] | null) ?? [])[0] ?? null;
}

/**
 * Refresh of every connected TikTok account that is due (service role, cron). Until this ran, the counts were read once
 * at connect and never again. Each account is synced in its own workspace. The follower count also goes into
 * platform_snapshots as that day's point, so a real follower trend starts accumulating. Best effort throughout.
 */
export async function runTikTokDailySync(supabase: SupabaseClient, now = new Date(), budgetMs = 8000, everyMs = SYNC_EVERY_MS): Promise<TikTokSyncRun> {
  const deadline = Date.now() + budgetMs;
  const run: TikTokSyncRun = { platform: "tiktok", day: now.toISOString().slice(0, 10), accounts: 0, synced: 0, skipped: 0, errors: 0, refused: 0 };

  let rows: TtSyncRow[] | null = null;
  for (const cols of COLS) {
    const { data, error } = await allRows<TtSyncRow>((from, to) => supabase.from("tiktok_connections").select(cols).order("user_id").range(from, to));
    if (!error) { rows = (data ?? []) as unknown as TtSyncRow[]; break; }
  }
  if (!rows) return run;

  const usable = rows.filter((r) => r.access_token && r.plan_suspended_at == null);
  const due = dueTikTok(usable, now, everyMs);
  run.accounts = usable.length;
  run.skipped = usable.length - due.length;
  run.notDue = usable.filter((r) => r.last_synced_at && now.getTime() - time(r.last_synced_at) < everyMs && !ttConnectionBroken(r, now)).length;
  let next = 0;
  const worker = async () => {
    while (next < due.length && Date.now() < deadline) {
      const out = await syncTikTokAccount(supabase, due[next++], now);
      if (out === "synced" || out === "partial") run.synced++;
      else { run.errors++; if (out === "refused") run.refused++; }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return run;
}
