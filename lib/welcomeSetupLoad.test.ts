// The welcome setup against an in-memory database: POST starts each missing piece once and only for the brand's
// owner, a second POST (or two at the same moment) starts nothing new and reads no posts, an upgrade gets its full
// scan even while the small one runs, a refused start reads as none, and a read that fails is an error, never a step
// shown as not done. No model, Stripe or Instagram call is made: the work each start does is faked here.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupView } from "./welcomeSetup";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  counters: new Map<string, { n: number; window: number }>(),
  /** Once-only claims: rows under a fixed window_start, which the primary key lets exist once (never cleared by a window). */
  claims: new Map<string, string>(),
  claimWrites: 0,
  fail: null as string | null,
  calls: { insights: 0, scan: 0, note: 0, mediaReads: 0 },
  scanArgs: [] as unknown[],
  plan: "full" as "full" | "lite",
  scanReturns: "new" as "new" | "same",
  startJobNull: false,
  readPlatforms: ["instagram"] as string[],
  noteKnown: [] as unknown[],
  /** Saves of the brand's row refused (another writer always in between). */
  saveRefused: false,
  /** Runs once before the next update of a table: another writer saving the same row in between. */
  beforeUpdate: null as null | ((table: string) => void),
}));

vi.hoisted(() => { process.env.ANTHROPIC_API_KEY = "test"; });

/** What PostgREST answers for the json paths the job read selects (lib/welcomeSetupLoad.ts JOB_COLS). */
const jobView = (r: Row) => {
  const res = (r.result ?? {}) as Row;
  return { ...r, size: res.size ?? null, phase: res.phase ?? null, counts: res.counts ?? null, found: res.found ?? null, platforms: res.platforms ?? null, scan_after: res.scan_after ?? null };
};

/** A tiny query builder over db.tables: enough of PostgREST's chain for the reads and writes under test. */
function fake() {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let order: { k: string; asc: boolean } | null = null;
    let lim = Infinity;
    let cols = "*";
    let op: { kind: "select" } | { kind: "update"; patch: Row } | { kind: "insert"; rows: Row[] } | { kind: "upsert"; row: Row } | { kind: "delete" } = { kind: "select" };
    const rows = () => (db.tables[table] ??= []);
    const run = () => {
      if (db.fail === table) return { data: null, error: { code: "57014", message: "timeout" } };
      if (table === "api_rate_counters") {
        // The server's counters, as socia_rate_hit keeps them: one row per key and window; and the claims, whose
        // primary key (key, window_start) refuses a second insert.
        if (op.kind === "insert") {
          const r = op.rows[0];
          if (db.claims.has(String(r.key))) return { data: null, error: { code: "23505", message: "duplicate key" } };
          db.claims.set(String(r.key), String(r.window_start));
          db.claimWrites++;
          return { data: null, error: null };
        }
        if (op.kind === "delete") {
          for (const [key, at] of [...db.claims]) if (filters.every((f) => f({ key, window_start: at }))) db.claims.delete(key);
          return { data: null, error: null };
        }
        const all = [
          ...[...db.counters].map(([key, c]) => ({ key, window_start: new Date(c.window).toISOString(), count: c.n })),
          ...[...db.claims].map(([key, at]) => ({ key, window_start: at, count: 1 })),
        ];
        return { data: all.filter((r) => filters.every((f) => f(r))), error: null };
      }
      if (op.kind === "insert") { rows().push(...op.rows.map((r) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...r }))); return { data: op.rows, error: null }; }
      if (op.kind === "upsert") {
        const r = op.row, at = rows().find((x) => x.user_id === r.user_id);
        if (at) Object.assign(at, r); else rows().push({ ...r });
        return { data: null, error: null };
      }
      if (op.kind === "update" && db.beforeUpdate) { const f = db.beforeUpdate; db.beforeUpdate = null; f(table); }
      if (op.kind === "update" && table === "profiles" && db.saveRefused) return { data: [], error: null };
      let out = rows().filter((r) => filters.every((f) => f(r)));
      if (op.kind === "update") { for (const r of out) Object.assign(r, op.patch); return { data: out, error: null }; }
      if (table === "instagram_connections" && cols === "media") db.calls.mediaReads++;
      if (order) { const { k, asc } = order; out = [...out].sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : 1) * (asc ? 1 : -1)); }
      return { data: out.slice(0, lim).map((r) => (table === "intelligence_jobs" ? jobView(r) : r)), error: null };
    };
    const q: Record<string, unknown> = {
      select: (c?: string) => ((cols = op.kind === "select" ? c ?? "*" : cols), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
      in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), q),
      gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), q),
      order: (k: string, o?: { ascending?: boolean }) => ((order = { k, asc: o?.ascending !== false }), q),
      limit: (n: number) => ((lim = n), q),
      insert: (r: Row | Row[]) => ((op = { kind: "insert", rows: Array.isArray(r) ? r : [r] }), q),
      update: (patch: Row) => ((op = { kind: "update", patch }), q),
      upsert: (row: Row) => ((op = { kind: "upsert", row }), q),
      delete: () => ((op = { kind: "delete" }), q),
      maybeSingle: async () => { const r = run(); return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error }; },
      single: async () => { const r = run(); return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error }; },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  };
  return { from };
}
const client = fake();

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => client }));
vi.mock("@/lib/oauth/runtime", () => ({
  rateHit: async (key: string, windowSec: number, limit: number) => {
    const window = Math.floor(Date.now() / 1000 / windowSec) * windowSec * 1000;
    const c = db.counters.get(key);
    const n = (c && c.window === window ? c.n : 0) + 1;
    db.counters.set(key, { n, window });
    return n <= limit ? "ok" : "limited";
  },
}));
vi.mock("@/lib/background", () => ({ scheduleBackground: () => false }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({ plan: "growth" }) }));
vi.mock("@/lib/aiSpend", () => ({ spendState: async () => ({ over: false, spentUsd: 0, capUsd: 28 }) }));
const job = (kind: string, status: string, extra: Row = {}) => ({ id: crypto.randomUUID(), user_id: "u1", workspace_id: null, kind, trigger: "manual", status, created_at: new Date().toISOString(), started_at: new Date().toISOString(), finished_at: null, result: null, ...extra });
vi.mock("@/lib/intel/runIntel", () => ({
  // The run finishes the job row it was handed, having read Instagram.
  runInsights: async (_ctx: unknown, _trigger: string, opts: { jobId?: string }) => {
    db.calls.insights++;
    Object.assign(db.tables.intelligence_jobs.find((j) => j.id === opts.jobId)!, { status: "done", result: { found: 3, platforms: db.readPlatforms } });
    return { found: 3 };
  },
}));
vi.mock("@/lib/intel/insightStore", () => ({
  startJob: async (_ctx: unknown, kind: string, trigger: string) => { if (db.startJobNull) return null; const j = job(kind, "running", { trigger }); db.tables.intelligence_jobs.push(j); return j.id; },
}));
vi.mock("@/lib/nicheScan/run", () => ({
  planSize: async () => db.plan,
  readStoredPlaybook: async () => ({ playbook: null, updatedAt: null }),
  startNicheScan: async (_ctx: unknown, _t: string, opts: unknown) => {
    db.calls.scan++;
    db.scanArgs.push(opts);
    if (db.scanReturns === "same") return (db.tables.intelligence_jobs.find((j) => j.kind === "niche_scan") as Row).id;
    const j = job("niche_scan", "queued", { result: { size: "full", phase: "discover" } });
    db.tables.intelligence_jobs.push(j);
    return j.id;
  },
}));
vi.mock("@/lib/manager/firstNoteLoad", () => ({
  NOTE_KIND: "manager_note",
  writeFirstNote: async (_ctx: unknown, id: string, known: unknown) => { db.calls.note++; db.noteKnown.push(known); Object.assign(db.tables.intelligence_jobs.find((j) => j.id === id)!, { status: "done" }); return true; },
}));

const { readSetup, savePreferences, setupFor, startSetup } = await import("./welcomeSetupLoad");
const { buildPreferences } = await import("./preferences");

const ctx = (viewerId = "u1", role: "owner" | "admin" | "member" = "owner") => ({ viewerId, ownerId: "u1", workspace: null, role, client, isOwner: viewerId === "u1" }) as never;
const post = (i: number, kind: string, likes: number, hour: number) => ({ id: `p${i}`, media_type: kind, like_count: likes, comments_count: 0, caption: "hi", timestamp: `2026-12-${String(i + 1).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z` });
const smallScan = (status: string) => job("niche_scan", status, { created_at: "2026-12-31T00:00:00Z", result: { size: "lite", phase: status === "done" ? "done" : "read", counts: { reelsRead: 30, accountsRead: 6, toWatch: 8, watched: 8 } } });

beforeEach(() => {
  db.fail = null;
  db.counters.clear();
  db.claims.clear();
  db.claimWrites = 0;
  db.calls = { insights: 0, scan: 0, note: 0, mediaReads: 0 };
  db.scanArgs = [];
  db.plan = "full";
  db.scanReturns = "new";
  db.startJobNull = false;
  db.readPlatforms = ["instagram"];
  db.noteKnown = [];
  db.saveRefused = false;
  db.beforeUpdate = null;
  db.tables = {
    profiles: [{ user_id: "u1", updated_at: "2027-01-01T10:00:00Z", niche: "Food & Restaurant", brand_name: "Salvo's Pizza", goals: null, brand_detail: { timezone: "UTC", growth: { main_goal: "followers", understanding: { analyzed_at: "2026-12-31T00:00:00Z", facts: [], themes: [], limitations: [] } } } }],
    instagram_connections: [{
      user_id: "u1", ig_user_id: "ig1", username: "salvoshermitage", followers_count: 1200, media_count: 10, last_synced_at: "2027-01-01T11:00:00Z", connected_at: "2026-12-31T10:00:00Z", is_active: true,
      media: [...Array.from({ length: 5 }, (_, i) => post(i, "VIDEO", 100, 19)), ...Array.from({ length: 5 }, (_, i) => post(i + 5, "IMAGE", 20, 8))],
    }],
    youtube_connections: [], facebook_connections: [], tiktok_connections: [],
    intelligence_jobs: [smallScan("done")],
    plans: [{ id: "plan1", user_id: "u1", created_at: "2027-01-01T00:00:00Z", build_status: null }],
  };
});

const state = (v: { steps: { id: string; state: string }[] }) => Object.fromEntries(v.steps.map((s) => [s.id, s.state]));
const stepOf = (v: SetupView, id: string) => v.steps.find((s) => s.id === id)!;

describe("POST /api/welcome/setup's work", () => {
  it("starts each missing piece once, and answers the steps as they now stand", async () => {
    // A GET (a replay) starts nothing, so nothing says it is starting.
    const before = await setupFor(ctx());
    expect(state(before)).toMatchObject({ presence: "done", brand: "done", content: "none", trends: "done", preferences: "none", manager: "none", workspace: "done" });
    for (const id of ["content", "preferences", "manager"]) expect(stepOf(before, id)).toMatchObject({ reason: "not_started", detail: "Not started yet" });
    expect(before.name).toBe("Salvo's Pizza");
    expect(db.calls.mediaReads, "a read reads no posts").toBe(0);
    expect(db.calls).toMatchObject({ insights: 0, scan: 0, note: 0 });

    const v = await startSetup(ctx());
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1, mediaReads: 1 });
    expect(db.scanArgs[0]).toEqual({ force: true, upgrade: true });
    expect(state(v)).toMatchObject({ content: "running", trends: "running", preferences: "done", manager: "running" });
    expect(db.tables.intelligence_jobs.filter((j) => j.kind === "refresh_insights").map((j) => j.trigger)).toEqual(["welcome"]);
    expect(v.ready).toBe(false);
    const saved = (db.tables.profiles[0].brand_detail as { preferences?: { posts: number; key?: string; items: { id: string }[] } }).preferences;
    expect(saved?.posts).toBe(10);
    expect(saved?.key).toMatch(/^10:/);
    expect(saved?.items.map((i) => i.id)).toContain("posts:format");
    // The rest of the brand is kept.
    expect((db.tables.profiles[0].brand_detail as { growth?: { main_goal?: string } }).growth?.main_goal).toBe("followers");
  });

  it("is idempotent and cheap: a second call starts nothing new and reads no posts", async () => {
    await startSetup(ctx());
    const jobs = db.tables.intelligence_jobs.length;
    const prefsAt = JSON.stringify(db.tables.profiles[0].brand_detail);
    const again = await startSetup(ctx());
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1, mediaReads: 1 });
    expect(db.tables.intelligence_jobs.length).toBe(jobs);
    expect(JSON.stringify(db.tables.profiles[0].brand_detail)).toBe(prefsAt);
    expect(state(again)).toMatchObject({ content: "done", trends: "running", preferences: "done", manager: "done" });
    // A new post changes the account's count: the preferences are worked out again, once.
    (db.tables.instagram_connections[0] as Row).media_count = 11;
    await startSetup(ctx());
    await startSetup(ctx());
    expect(db.calls.mediaReads).toBe(2);
  });

  it("starts each piece once when two calls arrive together", async () => {
    await Promise.all([startSetup(ctx()), startSetup(ctx())]);
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1 });
  });

  it("gives an upgrade its full scan while the small one is still running, and only once", async () => {
    db.tables.intelligence_jobs = [smallScan("running")];
    const v = await startSetup(ctx());
    expect(db.calls.scan).toBe(1);
    expect(db.scanArgs[0]).toEqual({ force: true, upgrade: true });
    expect(stepOf(v, "trends")).toMatchObject({ state: "running", detail: "Finding accounts in your niche" });
    db.counters.clear();
    await startSetup(ctx());
    expect(db.calls.scan, "the full one is now the latest").toBe(1);
  });

  it("says the small scan is still what runs when the full one couldn't be started", async () => {
    db.tables.intelligence_jobs = [smallScan("running")];
    db.scanReturns = "same";
    const v = await startSetup(ctx());
    expect(stepOf(v, "trends")).toMatchObject({ state: "running", detail: "Reading their recent Reels and Shorts" });
  });

  it("starts no full scan when the plan still has the small one, or the last scan was full", async () => {
    db.plan = "lite";
    await startSetup(ctx());
    expect(db.calls.scan).toBe(0);
    db.plan = "full";
    (db.tables.intelligence_jobs[0].result as { size: string }).size = "full";
    db.counters.clear();
    await startSetup(ctx());
    expect(db.calls.scan).toBe(0);
  });

  it("starts nothing for anyone but the brand's owner: not a member, not an admin of someone else's brand", async () => {
    for (const [viewer, role] of [["u2", "member"], ["u3", "admin"]] as const) {
      const v = await startSetup(ctx(viewer, role));
      expect(db.calls).toEqual({ insights: 0, scan: 0, note: 0, mediaReads: 0 });
      expect((db.tables.profiles[0].brand_detail as { preferences?: unknown }).preferences).toBeUndefined();
      for (const id of ["preferences", "manager", "content"]) expect(stepOf(v, id), `${role} ${id}`).toMatchObject({ state: "none", reason: "not_owner", detail: "Your brand's owner starts this" });
      expect(v.steps.some((s) => s.state === "waiting"), role).toBe(false);
    }
  });

  it("says none, not waiting, when the note's start is used up or its job can't be made", async () => {
    db.claims.set("welcome:once:note:u1:-", "2999-01-01T00:00:00.000Z");
    const spent = await startSetup(ctx());
    expect(stepOf(spent, "manager")).toMatchObject({ state: "none", reason: "not_started" });
    expect(db.calls.note).toBe(0);

    db.claims.clear();
    db.startJobNull = true;
    const noJob = await startSetup(ctx());
    expect(stepOf(noJob, "manager")).toMatchObject({ state: "none", reason: "not_started" });
    expect(db.calls.note).toBe(0);
    // A claim whose job couldn't be made is given back: the next POST writes the note.
    expect(db.claims.has("welcome:once:note:u1:-")).toBe(false);
    db.startJobNull = false;
    await startSetup(ctx());
    expect(db.calls.note).toBe(1);
  });

  it("starts the paid work once per brand, with no window boundary to slip through", async () => {
    await Promise.all([startSetup(ctx()), startSetup(ctx())]);
    // Every counter window rolls over, and the brand's jobs are gone: the claims still stand.
    db.counters.clear();
    db.tables.intelligence_jobs = [smallScan("done")];
    await Promise.all([startSetup(ctx()), startSetup(ctx())]);
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1 });
    expect([...db.claims.values()].every((at) => at === "2999-01-01T00:00:00.000Z")).toBe(true);
  });

  it("starts nothing past its hourly limit, and says so instead of waiting", async () => {
    db.counters.set("welcome:post:u1", { n: 10_000, window: Math.floor(Date.now() / 3_600_000) * 3_600_000 });
    const v = await startSetup(ctx());
    expect(db.calls).toMatchObject({ insights: 0, scan: 0, note: 0 });
    expect(v.steps).toHaveLength(7);
    expect(v.steps.some((s) => s.state === "waiting" && s.reason === "starting")).toBe(false);
  });

  it("throws when the brand's jobs or plans can't be read, so nothing is shown as not done", async () => {
    db.fail = "intelligence_jobs";
    await expect(readSetup(ctx())).rejects.toThrow(/jobs unreadable/);
    db.fail = "plans";
    await expect(readSetup(ctx())).rejects.toThrow(/plans unreadable/);
    db.fail = "instagram_connections";
    await expect(startSetup(ctx())).rejects.toThrow();
    expect(db.calls).toMatchObject({ insights: 0, scan: 0, note: 0 });
  });

  it("with no account connected: no name from a handle, nothing that needs one is started", async () => {
    db.tables.instagram_connections = [];
    db.tables.profiles[0].brand_name = null;
    const v = await startSetup(ctx());
    expect(v.name).toBeNull();
    expect(stepOf(v, "presence")).toMatchObject({ state: "none", reason: "no_account" });
    expect(stepOf(v, "content")).toMatchObject({ state: "none", reason: "no_account" });
    expect(db.calls.insights).toBe(0);
  });
});

describe("saving the preferences", () => {
  it("keeps a save made to the brand in between: it reads again and merges", async () => {
    db.beforeUpdate = () => Object.assign(db.tables.profiles[0], { brand_detail: { ...(db.tables.profiles[0].brand_detail as Row), voice: "Bold" }, updated_at: "2027-01-01T11:30:00Z" });
    const p = buildPreferences({ media: [], growth: null, tz: "UTC", now: new Date() });
    expect(await savePreferences(ctx(), p)).toBe(true);
    const detail = db.tables.profiles[0].brand_detail as { voice?: string; preferences?: unknown };
    expect(detail.voice).toBe("Bold");
    expect(detail.preferences).toEqual(p);
  });
});

describe("a real welcome, POSTing on every poll", () => {
  it("fits its polls in the hourly limit, starts each piece once over them, and reads the posts once", async () => {
    const { POSTS_PER_HOUR } = await import("./welcomeSetupLoad");
    expect(POSTS_PER_HOUR).toBeGreaterThanOrEqual(2 * 60);
    let last;
    for (let i = 0; i < 60; i++) last = await startSetup(ctx());
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1, mediaReads: 1 });
    expect(last!.steps.some((s) => s.reason === "starting")).toBe(false);
  });

  it("runs the findings once per welcome, even once every counter window has rolled over", async () => {
    db.readPlatforms = [];
    const v = await startSetup(ctx());
    expect(stepOf(v, "content").state).toBe("running");
    db.counters.clear();
    const after = await startSetup(ctx());
    expect(db.calls.insights).toBe(1);
    // It read nothing: not done, and not promised again.
    expect(stepOf(after, "content")).toMatchObject({ state: "none", reason: "failed" });
  });

  it("starts no findings run for a TikTok-only brand", async () => {
    db.tables.instagram_connections = [];
    db.tables.tiktok_connections = [{ user_id: "u1", username: "salvo", last_synced_at: "2027-01-01T11:00:00Z", connected_at: "2026-12-31T10:00:00Z" }];
    const v = await startSetup(ctx());
    expect(db.calls.insights).toBe(0);
    expect(stepOf(v, "content")).toMatchObject({ state: "none", reason: "unsupported_platform", detail: "SOCIA reads Instagram and YouTube posts for this" });
  });

  it("says the preferences couldn't be saved, then tries again on the next POST; a stale saved reading stays done", async () => {
    db.saveRefused = true;
    const v = await startSetup(ctx());
    expect(stepOf(v, "preferences")).toMatchObject({ state: "none", reason: "not_started", detail: "Couldn't be saved just now" });
    db.saveRefused = false;
    const next = await startSetup(ctx());
    expect(stepOf(next, "preferences").state).toBe("done");
    // New posts, and a refresh that is refused: the saved reading is still real.
    (db.tables.instagram_connections[0] as Row).media_count = 11;
    db.saveRefused = true;
    expect(stepOf(await startSetup(ctx()), "preferences").state).toBe("done");
  });

  it("never shows the workspace running on a counter, or on a plan that waits for the person", async () => {
    db.tables.plans = [];
    db.counters.set("user:u1:initial_plan", { n: 1, window: Math.floor(Date.now() / 3_600_000) * 3_600_000 });
    const v = await startSetup(ctx());
    expect(stepOf(v, "workspace")).toMatchObject({ state: "none", reason: "no_plan", detail: "No weekly plan yet" });
    expect(stepOf(v, "brand").state).toBe("done");
    const plan = (slots: Row[]) => [{ id: "plan1", user_id: "u1", created_at: "2027-01-01T00:00:00Z", build_status: "building", slots }];
    db.tables.plans = plan([{ state: "done" }, { state: "reviewing" }, { state: "waiting" }]);
    expect(stepOf(await setupFor(ctx()), "workspace")).toMatchObject({ state: "none", reason: "your_turn", detail: "Your plan is waiting for you" });
    db.tables.plans = plan([{ state: "done" }, { state: "writing", writingAt: new Date().toISOString() }, { state: "reviewing" }]);
    expect(stepOf(await setupFor(ctx()), "workspace")).toMatchObject({ state: "running", detail: "Writing your plan's posts" });
  });

  it("while onboarding writes the first plan: the workspace runs, the research waits for it, and the note doesn't", async () => {
    db.tables.plans = [];
    db.tables.intelligence_jobs = [job("initial_plan", "running", { trigger: "onboarding", result: { scan_after: true } })];
    const v = await startSetup(ctx());
    expect(stepOf(v, "workspace")).toMatchObject({ state: "running", detail: "Writing your first weekly plan" });
    expect(stepOf(v, "trends")).toMatchObject({ state: "waiting", reason: "upstream", detail: "Starts after your first plan" });
    // The note starts now: a person who leaves the welcome before the plan is written still gets it.
    expect(db.calls.note).toBe(1);
    expect(stepOf(v, "manager").state).toBe("running");
    // The plan lands after they left the welcome: the note, started before it, is done; nothing needed another POST.
    Object.assign(db.tables.intelligence_jobs[0], { status: "done", finished_at: new Date().toISOString() });
    db.tables.plans = [{ id: "plan1", user_id: "u1", created_at: new Date().toISOString(), build_status: null }];
    const after = await setupFor(ctx());
    expect(stepOf(after, "manager").state).toBe("done");
    expect(stepOf(after, "workspace").state).toBe("done");
  });

  it("reads a Facebook Page marked expired as a failed read, not one in progress", async () => {
    db.tables.instagram_connections = [];
    db.tables.facebook_connections = [{ user_id: "u1", page_id: "pg1", username: "salvo", connection_status: "expired", last_synced_at: null, created_at: new Date().toISOString() }];
    const v = await setupFor(ctx());
    expect(stepOf(v, "presence")).toMatchObject({ state: "none", reason: "not_read", detail: "Facebook couldn't be read; reconnect it" });
  });

  it("tells the note the first plan is being written, when it is", async () => {
    db.tables.plans = [];
    db.tables.intelligence_jobs = [job("initial_plan", "running", { trigger: "onboarding" })];
    await startSetup(ctx());
    expect(db.noteKnown[0]).toMatchObject({ planBeingWritten: true });
  });

  it("says the research waits for the plan only when the plan's job says the research comes after it", async () => {
    db.tables.plans = [];
    db.tables.intelligence_jobs = [job("initial_plan", "running", { trigger: "onboarding" })];
    expect(stepOf(await setupFor(ctx()), "trends")).toMatchObject({ state: "none", reason: "not_started" });
  });
});
