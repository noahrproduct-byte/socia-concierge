// What each scheduled job last did. One row per job in job_health
// (supabase/job-health.sql): when it last started, last finished well, last
// failed, and why. Before this only the publisher left a heartbeat, so a job
// that stopped reaching its route was silent for weeks (weekly-plan,
// studio-purge and intel-refresh until 2026-11-04; niche-scan until 2026-12-23).
//
// Recording never throws into the job it watches and never changes the job's
// result. Until the SQL has run the table is missing and every write is a
// no-op. Server only.
import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export type JobSpec = {
  /** What an admin reads. */
  label: string;
  /** How often pg_cron calls it, in words. */
  schedule: string;
  /** Minutes without a good finish before the job counts as late. */
  lateAfterMin: number;
  /** What stops working for customers when it stops. */
  affects: string;
};

const HOUR = 60;
const DAY = 24 * HOUR;

// The schedules are the ones in supabase/*-cron.sql. A job is late after about
// three missed runs, or one missed run plus a margin for the daily and weekly ones.
export const JOBS = {
  publisher: { label: "Publisher", schedule: "every 5 minutes", lateAfterMin: 20, affects: "Scheduled posts do not go out." },
  "instagram-sync": { label: "Account sync", schedule: "every 10 minutes", lateAfterMin: 40, affects: "Analytics and first-pass alerts go stale." },
  "daily-snapshot": { label: "Daily snapshots and alerts", schedule: "once a day", lateAfterMin: DAY + 3 * HOUR, affects: "Competitor, trend, opportunity, plan result and cross-platform alerts do not fire; daily numbers stop." },
  "comment-replies": { label: "Automatic comment replies", schedule: "every 30 minutes", lateAfterMin: 2 * HOUR, affects: "Automatic replies stop." },
  "weekly-plan": { label: "Weekly plan reminders", schedule: "every 15 minutes, Sunday to Tuesday", lateAfterMin: 5 * DAY + 2 * HOUR, affects: "The weekly plan reminder is not sent." },
  "intel-refresh": { label: "Daily insights", schedule: "every 4 hours", lateAfterMin: 13 * HOUR, affects: "Insights and recommendations go stale." },
  "niche-scan": { label: "Niche scan", schedule: "every 2 minutes", lateAfterMin: 30, affects: "Niche trends and Reel research stop updating." },
  "ai-poll": { label: "AI job polling", schedule: "every minute", lateAfterMin: 15, affects: "Clips and generated media never finish." },
  autopilot: { label: "Autopilot", schedule: "every 10 minutes", lateAfterMin: 40, affects: "Autopilot stops finding and making videos." },
  "trend-watch": { label: "Trend watch", schedule: "every 6 hours", lateAfterMin: 19 * HOUR, affects: "Automatic trend discovery stops." },
  "repost-suggestions": { label: "Repost suggestions", schedule: "Mondays", lateAfterMin: 8 * DAY, affects: "Weekly repost drafts are not made." },
  "studio-purge": { label: "Studio clean-up", schedule: "once a day", lateAfterMin: DAY + 3 * HOUR, affects: "Old analyses and steps are not pruned." },
} as const satisfies Record<string, JobSpec>;
// Not listed: Editing DNA (app/api/jobs/editing-dna). It is off for every account and records its own runs.

export type JobName = keyof typeof JOBS;
export const JOB_NAMES = Object.keys(JOBS) as JobName[];

export type JobRow = {
  job: string;
  last_started_at: string | null;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
  last_duration_ms: number | null;
  consecutive_failures: number | null;
};

const COLS = "job, last_started_at, last_success_at, last_failure_at, last_error, last_duration_ms, consecutive_failures";

/** Postgres and PostgREST codes for "that table is not there". */
const missingTable = (e: { code?: string } | null | undefined) => e?.code === "42P01" || e?.code === "PGRST205";

/**
 * An error as one short line that is safe to store: the message only (no
 * stack, no database row details), with email addresses hidden, anything that
 * follows "token=", "key:" and the like, or the words "bearer" or "password", hidden, and any unbroken run of 24 or
 * more key characters hidden. Pure.
 */
export function errorLine(e: unknown): string {
  const msg = (v: unknown): string | null => (v && typeof v === "object" && typeof (v as { message?: unknown }).message === "string" ? (v as { message: string }).message : null);
  const raw = typeof e === "string" ? e : msg(e) ?? (e == null ? "" : typeof e === "object" ? "Error without a message" : String(e));
  return raw
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[hidden]")
    .replace(/\b(token|secret|password|passwd|api[_-]?key|key|authorization)(\s*[=:]\s*)("[^"]*"|\S+)/gi, "$1$2[hidden]")
    .replace(/\b(bearer|password|passwd)(\s+)(?!\[hidden\])(\S+)/gi, "$1$2[hidden]")
    .replace(/[A-Za-z0-9_\-.+/=]{24,}/g, "[hidden]")
    .replace(/\s+/g, " ").trim().slice(0, 300) || "Unknown error";
}

/** A job's own result can say it failed without throwing: `{ error: "..." }`. Pure. */
export function resultError(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const err = (result as { error?: unknown }).error;
  if (err == null || err === false || err === "") return null;
  return errorLine(err);
}

/**
 * One part of a job's work. `passed`: units that got through without an error, whether they did work, were correctly
 * skipped, or were not due because they went well lately. `failed`: units that errored.
 */
export type Tally = { what: string; passed: number; failed: number };

/** Failures a run needs before it can count as a failed run. One failing unit is that customer's, not the job's. */
export const ALL_FAILED_MIN = 2;

/**
 * A reason when two or more units failed and not one unit, in any part, got through; null otherwise.
 *
 * Why "got through" and not "succeeded this run": a broken unit is retried every run while a healthy one drops out
 * until it is next due, so a run can try only the broken ones. Counting the healthy ones that were skipped or not due
 * keeps a few expired connections from reading as a dead job. A run with nothing to do is a good run, and so is one
 * that ran out of time with units still `unreached`: broken units are tried first, so it cannot say that the rest
 * would have failed. Pure.
 */
export function allFailed(parts: (Tally | null | undefined)[], unreached = 0): string | null {
  const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const real = parts.filter((p): p is Tally => !!p).map((p) => ({ what: p.what, passed: whole(p.passed), failed: whole(p.failed) }));
  const failed = real.reduce((n, p) => n + p.failed, 0);
  if (failed < ALL_FAILED_MIN || whole(unreached) > 0 || real.some((p) => p.passed > 0)) return null;
  return `Nothing got through: ${real.filter((p) => p.failed > 0).map((p) => `${p.failed} ${p.what}`).join(", ")} failed.`;
}

async function write(svc: Supa, row: Record<string, unknown>): Promise<void> {
  try {
    const { error } = await svc.from("job_health").upsert(row, { onConflict: "job" });
    if (error && !missingTable(error)) console.error("[job-health] not recorded:", error.message);
  } catch (e) {
    console.error("[job-health] not recorded:", errorLine(e));
  }
}

async function failuresSoFar(svc: Supa, job: JobName): Promise<number> {
  try {
    const { data } = await svc.from("job_health").select("consecutive_failures").eq("job", job).maybeSingle();
    return Number((data as { consecutive_failures?: number } | null)?.consecutive_failures ?? 0) || 0;
  } catch {
    return 0;
  }
}

/**
 * Run a scheduled job's work and record how it went. The work's result (or
 * the error it throws) passes through untouched; a recording failure is only
 * logged. A result of `{ error }` counts as a failed run, and so does one
 * `opts.failed` gives a reason for.
 */
export async function trackJob<T>(svc: Supa, job: JobName, work: () => Promise<T>, opts: { clock?: () => Date; /** a reason when this result is a failed run in its own words, e.g. every account failed */ failed?: (result: T) => string | null } = {}): Promise<T> {
  const clock = opts.clock ?? (() => new Date());
  const started = clock();
  // One write per run, at the end: some jobs run every minute.
  const finish = async (err: string | null) => {
    const at = clock();
    const base = { job, last_started_at: started.toISOString(), last_duration_ms: Math.max(0, at.getTime() - started.getTime()), updated_at: at.toISOString() };
    if (err == null) await write(svc, { ...base, last_success_at: at.toISOString(), consecutive_failures: 0 });
    else await write(svc, { ...base, last_failure_at: at.toISOString(), last_error: err, consecutive_failures: (await failuresSoFar(svc, job)) + 1 });
  };
  let result: T;
  try {
    result = await work();
  } catch (e) {
    await finish(errorLine(e));
    throw e;
  }
  let said: string | null = null;
  try { said = opts.failed?.(result) ?? null; } catch { said = null; }
  await finish(resultError(result) ?? (said ? errorLine(said) : null));
  return result;
}

export type JobState = "ok" | "late" | "failing" | "never";

export type JobStatus = {
  job: JobName;
  label: string;
  schedule: string;
  affects: string;
  state: JobState;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastStartedAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  consecutiveFailures: number;
  /** Whole minutes since the last good finish; null when there has never been one. */
  minutesSinceSuccess: number | null;
};

const ms = (iso: string | null | undefined) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? t : null; };

/**
 * Each known job's state from its row. "never": no run has been recorded (not
 * scheduled, or recording began after its last run). "failing": its latest
 * finish was a failure. "late": no good finish within its limit. Pure.
 */
export function assessJobs(rows: JobRow[], now: Date): JobStatus[] {
  const by = new Map(rows.map((r) => [r.job, r]));
  return JOB_NAMES.map((job) => {
    const spec: JobSpec = JOBS[job];
    const r = by.get(job);
    const ok = ms(r?.last_success_at), bad = ms(r?.last_failure_at), begun = ms(r?.last_started_at);
    const minutesSinceSuccess = ok == null ? null : Math.max(0, Math.floor((now.getTime() - ok) / 60000));
    let state: JobState;
    if (ok == null && bad == null && begun == null) state = "never";
    else if (bad != null && (ok == null || bad > ok)) state = "failing";
    else if (minutesSinceSuccess == null || minutesSinceSuccess > spec.lateAfterMin) state = "late";
    else state = "ok";
    return {
      job, label: spec.label, schedule: spec.schedule, affects: spec.affects, state,
      lastSuccessAt: r?.last_success_at ?? null, lastFailureAt: r?.last_failure_at ?? null, lastStartedAt: r?.last_started_at ?? null,
      lastError: r?.last_error ?? null, lastDurationMs: r?.last_duration_ms ?? null,
      consecutiveFailures: Number(r?.consecutive_failures ?? 0) || 0, minutesSinceSuccess,
    };
  });
}

/** "3 days", "5 hours", "40 minutes". Pure. */
export function ago(minutes: number): string {
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (minutes >= 2 * DAY) return unit(Math.floor(minutes / DAY), "day");
  if (minutes >= 2 * HOUR) return unit(Math.floor(minutes / HOUR), "hour");
  return unit(Math.max(1, minutes), "minute");
}

export type JobNotice = { fingerprint: string; title: string; body: string };

/**
 * The notices the admins should get, one per job per UTC day:
 * - a job whose last finish was good but too long ago ("stopped running");
 * - a job whose latest finish was a failure and that has failed three times in
 *   a row, or has had no good finish within its limit, or has never had one.
 *   So a job that fails once and then stops is not missed, and a weekly job
 *   does not need three weeks of failures.
 * A job with nothing recorded gets none: it may be off on purpose, and the
 * admin page shows it. Pure.
 */
export function jobNotices(statuses: JobStatus[], now: Date): JobNotice[] {
  const day = now.toISOString().slice(0, 10);
  const out: JobNotice[] = [];
  for (const s of statuses) {
    const since = s.minutesSinceSuccess;
    const overdue = since == null || since > JOBS[s.job].lateAfterMin;
    const last = since == null ? "It has never finished well." : `It last finished well ${ago(since)} ago.`;
    if (s.state === "late" && since != null) {
      out.push({ fingerprint: `job-late:${s.job}:${day}`, title: `${s.label}: stopped running`, body: `${last} It should run ${s.schedule}. ${s.affects}` });
    } else if (s.state === "failing" && (s.consecutiveFailures >= 3 || overdue)) {
      const count = s.consecutiveFailures >= 2 ? `It has failed ${s.consecutiveFailures} times in a row.` : "Its latest run failed.";
      // The stored reason is already one safe line (errorLine); the admin page shows the same text.
      const why = s.lastError ? ` Reason: ${s.lastError}${/[.!?]$/.test(s.lastError) ? "" : "."}` : "";
      out.push({ fingerprint: `job-failing:${s.job}:${day}`, title: `${s.label}: ${s.consecutiveFailures >= 3 ? "keeps failing" : "failed"}`, body: `${count}${why} ${last} ${s.affects}` });
    }
  }
  return out;
}

/**
 * Every job's row; `ready` is false until supabase/job-health.sql has run. The
 * publisher keeps its own heartbeat (publisher_heartbeat) and is left as it
 * is, so its row is read from there.
 */
export async function loadJobHealth(svc: Supa): Promise<{ ready: boolean; failed: boolean; rows: JobRow[] }> {
  try {
    const { data, error } = await svc.from("job_health").select(COLS);
    if (error) return { ready: !missingTable(error), failed: !missingTable(error), rows: [] };
    const rows = ((data ?? []) as JobRow[]).filter((r) => r.job !== "publisher");
    const beat = await svc.from("publisher_heartbeat").select("ran_at").eq("id", 1).maybeSingle();
    const ranAt = (beat.data as { ran_at?: string | null } | null)?.ran_at ?? null;
    if (ranAt) rows.push({ job: "publisher", last_started_at: ranAt, last_success_at: ranAt, last_failure_at: null, last_error: null, last_duration_ms: null, consecutive_failures: 0 });
    return { ready: true, failed: false, rows };
  } catch {
    return { ready: true, failed: true, rows: [] };
  }
}
