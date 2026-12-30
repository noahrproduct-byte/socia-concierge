import { describe, it, expect } from "vitest";
import { JOBS, JOB_NAMES, assessJobs, jobNotices, errorLine, resultError, trackJob, loadJobHealth, ago, type JobRow } from "./jobHealth";

const NOW = new Date("2026-12-26T12:00:00Z");
const minsAgo = (m: number) => new Date(NOW.getTime() - m * 60000).toISOString();
const row = (job: string, p: Partial<JobRow> = {}): JobRow => ({ job, last_started_at: null, last_success_at: null, last_failure_at: null, last_error: null, last_duration_ms: null, consecutive_failures: 0, ...p });
const stateOf = (rows: JobRow[], job: string) => assessJobs(rows, NOW).find((s) => s.job === job)!;

/** A stand-in for the service client that keeps one job_health row per job, as the upsert does. */
function fakeDb(opts: { broken?: boolean } = {}) {
  const rows = new Map<string, Record<string, unknown>>();
  let writes = 0;
  const svc = {
    from: () => ({
      upsert: async (r: Record<string, unknown>) => {
        if (opts.broken) throw new Error("database is down");
        writes++; rows.set(String(r.job), { ...(rows.get(String(r.job)) ?? {}), ...r }); return { error: null };
      },
      select: () => ({ eq: (_c: string, job: string) => ({ maybeSingle: async () => ({ data: rows.get(job) ?? null }) }) }),
    }),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { svc: svc as any, rows, writes: () => writes };
}

describe("job health: every scheduled job is known", () => {
  it("covers each cron route and gives each a limit longer than its schedule", () => {
    expect(JOB_NAMES.sort()).toEqual(["ai-poll", "autopilot", "comment-replies", "daily-snapshot", "instagram-sync", "intel-refresh", "niche-scan", "publisher", "repost-suggestions", "studio-purge", "trend-watch", "weekly-plan"]);
    for (const j of JOB_NAMES) expect(JOBS[j].lateAfterMin).toBeGreaterThanOrEqual(15);
    expect(JOBS["weekly-plan"].lateAfterMin).toBeGreaterThan(4 * 24 * 60); // quiet from Wednesday to Saturday by design
  });
});

describe("job health: state from the record", () => {
  it("says never when nothing was recorded, and never calls that late", () => {
    expect(stateOf([], "daily-snapshot").state).toBe("never");
    expect(stateOf([], "daily-snapshot").minutesSinceSuccess).toBeNull();
  });
  it("is ok inside the limit and late past it", () => {
    expect(stateOf([row("niche-scan", { last_success_at: minsAgo(30) })], "niche-scan").state).toBe("ok");
    expect(stateOf([row("niche-scan", { last_success_at: minsAgo(31) })], "niche-scan").state).toBe("late");
  });
  it("is failing when the latest finish was a failure, and recovers on the next good one", () => {
    expect(stateOf([row("autopilot", { last_success_at: minsAgo(20), last_failure_at: minsAgo(5), consecutive_failures: 1 })], "autopilot").state).toBe("failing");
    expect(stateOf([row("autopilot", { last_success_at: minsAgo(5), last_failure_at: minsAgo(20) })], "autopilot").state).toBe("ok");
    expect(stateOf([row("autopilot", { last_failure_at: minsAgo(5), consecutive_failures: 4 })], "autopilot").state).toBe("failing");
  });
  it("ignores rows for jobs it does not know and dates it cannot read", () => {
    expect(assessJobs([row("mystery", { last_success_at: minsAgo(1) })], NOW)).toHaveLength(JOB_NAMES.length);
    expect(stateOf([row("ai-poll", { last_success_at: "not a date" })], "ai-poll").state).toBe("never");
  });
});

describe("job health: who gets told", () => {
  const notices = (rows: JobRow[]) => jobNotices(assessJobs(rows, NOW), NOW);
  it("tells the admins once a day about a job that stopped, with what it breaks", () => {
    const n = notices([row("daily-snapshot", { last_success_at: minsAgo(3 * 24 * 60) })]);
    expect(n).toEqual([{ fingerprint: "job-late:daily-snapshot:2026-12-26", title: "Daily snapshots and alerts: stopped running", body: expect.stringContaining("It last finished well 3 days ago. It should run once a day.") }]);
    expect(n[0].body).toContain("alerts do not fire");
  });
  it("says a job keeps failing after three failures in a row, even with a recent good finish", () => {
    const failing = (k: number) => notices([row("intel-refresh", { last_success_at: minsAgo(600), last_failure_at: minsAgo(10), consecutive_failures: k })]);
    expect(failing(1)).toEqual([]);
    expect(failing(2)).toEqual([]);
    expect(failing(3)[0]).toMatchObject({ fingerprint: "job-failing:intel-refresh:2026-12-26", title: "Daily insights: keeps failing", body: expect.stringContaining("It has failed 3 times in a row.") });
  });
  it("gives the stored reason in the notice, so the admin need not open the page to learn what failed", () => {
    const n = notices([row("instagram-sync", { last_success_at: minsAgo(200), last_failure_at: minsAgo(5), consecutive_failures: 4, last_error: "Nothing got through: 8 Instagram accounts failed." })]);
    expect(n[0].body).toContain("It has failed 4 times in a row. Reason: Nothing got through: 8 Instagram accounts failed. It last finished well");
    // A thrown message has no full stop of its own.
    const t = notices([row("instagram-sync", { last_success_at: minsAgo(200), last_failure_at: minsAgo(5), consecutive_failures: 4, last_error: "fetch failed" })]);
    expect(t[0].body).toContain("Reason: fetch failed. It last finished well");
  });
  it("does not miss a job that failed once and then went quiet", () => {
    const n = notices([row("daily-snapshot", { last_success_at: minsAgo(40 * 24 * 60), last_failure_at: minsAgo(30 * 24 * 60), consecutive_failures: 1 })]);
    expect(n).toEqual([{ fingerprint: "job-failing:daily-snapshot:2026-12-26", title: "Daily snapshots and alerts: failed", body: expect.stringContaining("Its latest run failed. It last finished well 40 days ago.") }]);
  });
  it("speaks up at the first failure of a job that has never finished well", () => {
    const n = notices([row("repost-suggestions", { last_failure_at: minsAgo(5), consecutive_failures: 1 })]);
    expect(n[0]).toMatchObject({ title: "Repost suggestions: failed", body: expect.stringContaining("It has never finished well.") });
  });
  it("does not wait three weeks for a weekly job: one failure past its limit is enough", () => {
    expect(notices([row("repost-suggestions", { last_success_at: minsAgo(14 * 24 * 60), last_failure_at: minsAgo(60), consecutive_failures: 1 })])).toHaveLength(1);
    expect(notices([row("repost-suggestions", { last_success_at: minsAgo(6 * 24 * 60), last_failure_at: minsAgo(60), consecutive_failures: 1 })])).toEqual([]);
  });
  it("sends nothing for jobs that never ran or are fine", () => {
    expect(notices([row("publisher", { last_success_at: minsAgo(2) })])).toEqual([]);
  });
  it("writes notices without em dashes", () => {
    const all = JOB_NAMES.flatMap((j) => [row(j, { last_success_at: minsAgo(60 * 24 * 30) })]);
    const bad = JOB_NAMES.map((j) => row(j, { last_failure_at: minsAgo(1), consecutive_failures: 5 }));
    for (const n of [...notices(all), ...notices(bad)]) expect(n.title + n.body).not.toMatch(/—/);
    expect(notices(all)).toHaveLength(JOB_NAMES.length);
    expect(notices(bad)).toHaveLength(JOB_NAMES.length);
  });
});

describe("job health: what gets stored about a failure", () => {
  it("keeps the reason short and hides anything shaped like a key", () => {
    const line = errorLine(new Error("401 from provider with Bearer abcdefghijklmnopqrstuvwxyz0123456789ABCD\n   at stack"));
    expect(line).toBe("401 from provider with Bearer [hidden] at stack");
    expect(errorLine("x".repeat(20) + " " + "word ".repeat(200)).length).toBeLessThanOrEqual(300);
    expect(errorLine(undefined)).toBe("Unknown error");
  });
  it("hides email addresses and short secrets that follow a key word", () => {
    expect(errorLine("jane@gmail.com token=abc123shortsecret refused")).toBe("[hidden] token=[hidden] refused");
    expect(errorLine('api_key: "k1" and password hunter2 failed')).toBe("api_key: [hidden] and password [hidden] failed");
  });
  it("stores a database error's message only, never its row details", () => {
    expect(errorLine({ message: "duplicate key value", details: "Key (email)=(jane@gmail.com) already exists.", code: "23505" })).toBe("duplicate key value");
    expect(errorLine({ details: "Key (email)=(jane@gmail.com)" })).toBe("Error without a message");
  });
  it("reads a failure a job reports in its result", () => {
    expect(resultError({ error: "The plan was too long" })).toBe("The plan was too long");
    for (const ok of [null, undefined, "done", { started: true }, { error: null }, { error: "" }, { error: false }]) expect(resultError(ok)).toBeNull();
  });
});

describe("job health: recording a run", () => {
  const clock = () => { let t = NOW.getTime(); return () => new Date((t += 1000)); };
  it("records a good run with one write and passes the result through", async () => {
    const db = fakeDb();
    expect(await trackJob(db.svc, "niche-scan", async () => ({ scanned: 3 }), { clock: clock() })).toEqual({ scanned: 3 });
    expect(db.writes()).toBe(1);
    expect(db.rows.get("niche-scan")).toMatchObject({ consecutive_failures: 0, last_duration_ms: 1000 });
    expect(db.rows.get("niche-scan")!.last_success_at).toBeTruthy();
    expect(db.rows.get("niche-scan")!.last_failure_at).toBeUndefined();
  });
  it("records a thrown error, counts failures in a row, and still throws", async () => {
    const db = fakeDb();
    const boom = () => trackJob(db.svc, "autopilot", async () => { throw new Error("TikTok said no"); }, { clock: clock() });
    await expect(boom()).rejects.toThrow("TikTok said no");
    await expect(boom()).rejects.toThrow("TikTok said no");
    expect(db.rows.get("autopilot")).toMatchObject({ last_error: "TikTok said no", consecutive_failures: 2 });
    await trackJob(db.svc, "autopilot", async () => "fine", { clock: clock() });
    expect(db.rows.get("autopilot")).toMatchObject({ consecutive_failures: 0, last_error: "TikTok said no" });
  });
  it("counts a result of { error } as a failed run without changing the result", async () => {
    const db = fakeDb();
    expect(await trackJob(db.svc, "daily-snapshot", async () => ({ error: "These steps failed: alert detection" }), { clock: clock() })).toEqual({ error: "These steps failed: alert detection" });
    expect(db.rows.get("daily-snapshot")).toMatchObject({ last_error: "These steps failed: alert detection", consecutive_failures: 1 });
  });
  it("lets a job say in its own words that a run failed, and survives a judge that throws", async () => {
    const db = fakeDb();
    const run = { due: 4, synced: 0, failed: 4 };
    expect(await trackJob(db.svc, "instagram-sync", async () => run, { clock: clock(), failed: (r) => (r.synced === 0 && r.failed > 0 ? "Every account failed" : null) })).toBe(run);
    expect(db.rows.get("instagram-sync")).toMatchObject({ last_error: "Every account failed", consecutive_failures: 1 });
    await trackJob(db.svc, "instagram-sync", async () => ({ due: 4, synced: 3, failed: 1 }), { clock: clock(), failed: (r) => (r.synced === 0 && r.failed > 0 ? "Every account failed" : null) });
    expect(db.rows.get("instagram-sync")).toMatchObject({ consecutive_failures: 0 });
    expect(await trackJob(db.svc, "ai-poll", async () => 1, { clock: clock(), failed: () => { throw new Error("judge broke"); } })).toBe(1);
    expect(db.rows.get("ai-poll")).toMatchObject({ consecutive_failures: 0 });
  });
  it("never lets a recording problem reach the job", async () => {
    const db = fakeDb({ broken: true });
    expect(await trackJob(db.svc, "ai-poll", async () => 7, { clock: clock() })).toBe(7);
    await expect(trackJob(db.svc, "ai-poll", async () => { throw new Error("real"); }, { clock: clock() })).rejects.toThrow("real");
  });
});

describe("job health: plain durations", () => {
  it("reads as a person would say it", () => {
    expect([ago(0), ago(1), ago(45), ago(120), ago(300), ago(2880), ago(4320)]).toEqual(["1 minute", "1 minute", "45 minutes", "2 hours", "5 hours", "2 days", "3 days"]);
  });
});

describe("job health: reading the records", () => {
  /** A stand-in that answers the two reads loadJobHealth makes. */
  const db = (health: { data?: unknown; error?: { code?: string; message?: string } | null }, beat: string | null = null) => ({
    from: (table: string) => table === "job_health"
      ? { select: async () => ({ data: health.data ?? null, error: health.error ?? null }) }
      : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: beat ? { ran_at: beat } : null }) }) }) },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;

  it("takes the publisher from its own heartbeat, never from job_health", async () => {
    const out = await loadJobHealth(db({ data: [row("publisher", { last_success_at: minsAgo(9999) }), row("niche-scan", { last_success_at: minsAgo(1) })] }, minsAgo(2)));
    expect(out).toMatchObject({ ready: true, failed: false });
    expect(out.rows.filter((r) => r.job === "publisher")).toEqual([row("publisher", { last_started_at: minsAgo(2), last_success_at: minsAgo(2) })]);
    expect(stateOf(out.rows, "publisher").state).toBe("ok");
  });
  it("a publisher with an old heartbeat is late, and one with none has no run recorded", async () => {
    expect(stateOf((await loadJobHealth(db({ data: [] }, minsAgo(60)))).rows, "publisher").state).toBe("late");
    expect(stateOf((await loadJobHealth(db({ data: [] }, null))).rows, "publisher").state).toBe("never");
  });
  it("says not ready, without failing, while the table does not exist", async () => {
    for (const code of ["42P01", "PGRST205"]) expect(await loadJobHealth(db({ error: { code } }))).toEqual({ ready: false, failed: false, rows: [] });
  });
  it("says failed for any other read problem, so no alert is sent from a bad read", async () => {
    expect(await loadJobHealth(db({ error: { code: "57014", message: "timeout" } }))).toEqual({ ready: true, failed: true, rows: [] });
    const throws = { from: () => { throw new Error("down"); } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await loadJobHealth(throws as any)).toEqual({ ready: true, failed: true, rows: [] });
  });
});
