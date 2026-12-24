// The research status page's summary (research plan R0.6), from facts the server read. Pure.
//
// It answers what the 2026-12-20 audit could not: is editing knowledge on, is the research account set up and
// connected, is the YouTube key set, when each brand's playbook was last built and why the latest scan stopped,
// how often frame reads fail and why, how many Reel studies saw only the cover, and how many brands have the trend
// watch on automatically. Only whether a secret is set is shown, never its value. A fact that couldn't be read is
// null and shown as "couldn't be read", never as zero.

import { frameFailureOf, isFrameFailure, type FrameFailure } from "@/lib/nicheScan/frameFailures";

export type ResearchSwitches = {
  /** EDITING_KNOWLEDGE is "1" on this server. */
  editingKnowledge: boolean;
  /** RELEVANCE_CHECK is "1": the model check for account suggestions runs (research plan R0.5). */
  relevanceCheck: boolean;
  /** LIBRARY_WRITE is "1": each Instagram read is also kept in public_reels (R1.1). Absent on facts built before it. */
  libraryWrite?: boolean;
  /** LIBRARY_READ is "1": the playbook text says how long a format has held up (R1.7). */
  libraryRead?: boolean;
  /** SOCIA_RESEARCH_USER_ID or SOCIA_RESEARCH_IG_USERNAME is set. */
  researchConfigured: boolean;
  /** The research account has a connected Facebook Page; null when it couldn't be checked. */
  researchConnected: boolean | null;
  youtubeKey: boolean;
  anthropicKey: boolean;
};

export type JobRow = { workspace_id: string | null; user_id: string; status: string; error: string | null; created_at: string; finished_at: string | null; trigger?: string | null; frameFailures?: unknown };
export type PlaybookRow = { niche: string; updated_at: string };
export type WatchRow = { status: string; error: string | null };
export type StudyRow = { read: string | null };

export type ResearchFacts = {
  switches: ResearchSwitches;
  playbooks: PlaybookRow[] | null;
  scans: JobRow[] | null;
  watches: WatchRow[] | null;
  studies: StudyRow[] | null;
  autoWatchBrands: number | null;
  /** When the weekly refresh last recorded a run (product_events background_ai_run for niche_scan); [] when none; null when unreadable. */
  refreshRuns?: { created_at: string }[] | null;
  /** The shared Reel record by availability (public_reels); null when unreadable or the table is missing. */
  library?: LibraryCounts | null;
  now: Date;
};

export type LibraryCounts = { total: number; noFile: number; linkExpired: number; gone: number };

/** The scheduled job closes a scan after this long (lib/nicheScan/run.ts JOB_MAX_AGE_MS). */
export const SCAN_MAX_AGE_MS = 6 * 3_600_000;

export type FailureCount = { reason: FrameFailure | "unknown"; count: number };

export type ResearchStatus = {
  switches: ResearchSwitches;
  playbooks: { total: number; newest: string | null; olderThan14Days: number } | null;
  /** Each scope's latest scan, newest first. */
  latestScans: { scope: string; status: string; at: string; why: string | null; trigger: string | null }[] | null;
  watches: { total: number; ok: number; failed: number; pending: number; failures: FailureCount[] } | null;
  scanFrameFailures: FailureCount[] | null;
  studies: { total: number; frames: number; cover: number; caption: number; coverOnlyShare: number | null } | null;
  autoWatchBrands: number | null;
  /**
   * Whether the scheduled job (supabase/niche-scan-cron.sql) is doing its work: when the weekly refresh last recorded
   * a run, when it last started a scan, and how many scans have been open longer than the job allows. The job closes
   * those, so any above zero means it is not reaching the app (2026-12-22: refused for six weeks, unseen).
   */
  job: { lastRefreshAt: string | null; lastStartedScanAt: string | null; overdueOpen: number } | null;
  library: (LibraryCounts & { noFileShare: number | null }) | null;
};

const DAY = 86_400_000;

const byCount = (m: Map<FailureCount["reason"], number>): FailureCount[] =>
  [...m.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));

/** Why a scan stopped, in a short phrase; null when it finished. */
export function scanWhy(j: Pick<JobRow, "status" | "error">): string | null {
  if (j.status === "done") return null;
  if (j.error) return j.error.slice(0, 160);
  if (j.status === "queued" || j.status === "running") return "still running or waiting";
  return j.status;
}

export function summariseResearch(f: ResearchFacts): ResearchStatus {
  const playbooks = f.playbooks && {
    total: f.playbooks.length,
    newest: f.playbooks.map((p) => p.updated_at).sort().at(-1) ?? null,
    olderThan14Days: f.playbooks.filter((p) => f.now.getTime() - Date.parse(p.updated_at) > 14 * DAY).length,
  };

  let latestScans: ResearchStatus["latestScans"] = null;
  let scanFrameFailures: FailureCount[] | null = null;
  if (f.scans) {
    const latest = new Map<string, JobRow>();
    for (const j of [...f.scans].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
      const scope = j.workspace_id ?? `owner:${j.user_id}`;
      if (!latest.has(scope)) latest.set(scope, j);
    }
    latestScans = [...latest.entries()].map(([scope, j]) => ({ scope, status: j.status, at: j.finished_at ?? j.created_at, why: scanWhy(j), trigger: j.trigger ?? null }));
    const m = new Map<FailureCount["reason"], number>();
    for (const j of latest.values()) {
      const ff = j.frameFailures;
      if (!ff || typeof ff !== "object") continue;
      for (const [k, v] of Object.entries(ff as Record<string, unknown>)) if (isFrameFailure(k) && typeof v === "number" && v > 0) m.set(k, (m.get(k) ?? 0) + v);
    }
    scanFrameFailures = byCount(m);
  }

  let watches: ResearchStatus["watches"] = null;
  if (f.watches) {
    const m = new Map<FailureCount["reason"], number>();
    for (const w of f.watches) {
      if (w.status !== "failed") continue;
      const r = frameFailureOf(w.error);
      if (r) m.set(r, (m.get(r) ?? 0) + 1);
    }
    watches = {
      total: f.watches.length,
      ok: f.watches.filter((w) => w.status === "ok").length,
      failed: f.watches.filter((w) => w.status === "failed").length,
      pending: f.watches.filter((w) => w.status === "pending").length,
      failures: byCount(m),
    };
  }

  const studies = f.studies && (() => {
    const n = (r: string) => f.studies!.filter((s) => s.read === r).length;
    const total = f.studies!.length;
    const cover = n("cover");
    return { total, frames: n("frames"), cover, caption: n("caption"), coverOnlyShare: total ? cover / total : null };
  })();

  const job = f.scans && {
    lastRefreshAt: f.refreshRuns?.map((r) => r.created_at).sort().at(-1) ?? null,
    lastStartedScanAt: f.scans.filter((j) => j.trigger === "cron").map((j) => j.created_at).sort().at(-1) ?? null,
    overdueOpen: f.scans.filter((j) => (j.status === "queued" || j.status === "running") && f.now.getTime() - Date.parse(j.created_at) > SCAN_MAX_AGE_MS).length,
  };
  const library = f.library ? { ...f.library, noFileShare: f.library.total ? f.library.noFile / f.library.total : null } : null;

  return { switches: f.switches, playbooks, latestScans, watches, scanFrameFailures, studies, autoWatchBrands: f.autoWatchBrands, job, library };
}

/** A failure reason in plain words, for the page. */
export const FAILURE_WORDS: Record<FailureCount["reason"], string> = {
  no_file: "No video file (licensed audio or downloads off)",
  bad_host: "Video on a host SOCIA doesn't read",
  no_ffmpeg: "No ffmpeg on the server",
  link_expired: "Video link expired",
  not_found: "Video gone",
  timeout: "Took too long",
  unreadable: "Couldn't decode",
  no_id: "YouTube link without an id",
  no_thumbs: "YouTube frames missing",
  unknown: "Before reasons were kept",
};
