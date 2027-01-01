// The welcome setup against an in-memory database: POST starts each missing piece once, a second POST (or two at
// the same moment) starts nothing new, a team member starts nothing, and a read that fails is an error, never a
// step shown as not done. No model, Stripe or Instagram call is made: the work each start does is faked here.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  counters: new Map<string, number>(),
  fail: null as string | null,
  calls: { insights: 0, scan: 0, note: 0, prefs: 0 },
  plan: "full" as "full" | "lite",
}));

vi.hoisted(() => { process.env.ANTHROPIC_API_KEY = "test"; });

/** A tiny query builder over db.tables: enough of PostgREST's chain for the reads and writes under test. */
function fake() {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let order: { k: string; asc: boolean } | null = null;
    let lim = Infinity;
    let op: { kind: "select" } | { kind: "update"; patch: Row } | { kind: "insert"; rows: Row[] } | { kind: "upsert"; row: Row } = { kind: "select" };
    const rows = () => (db.tables[table] ??= []);
    const run = () => {
      if (db.fail === table) return { data: null, error: { code: "57014", message: "timeout" } };
      if (op.kind === "insert") { rows().push(...op.rows.map((r) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...r }))); return { data: op.rows, error: null }; }
      if (op.kind === "upsert") {
        const r = op.row, at = rows().find((x) => x.user_id === r.user_id);
        if (at) Object.assign(at, r); else rows().push({ ...r });
        return { data: null, error: null };
      }
      let out = rows().filter((r) => filters.every((f) => f(r)));
      if (op.kind === "update") { for (const r of out) Object.assign(r, op.patch); return { data: out, error: null }; }
      if (order) { const { k, asc } = order; out = [...out].sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : 1) * (asc ? 1 : -1)); }
      return { data: out.slice(0, lim), error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
      gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), q),
      order: (k: string, o?: { ascending?: boolean }) => ((order = { k, asc: o?.ascending !== false }), q),
      limit: (n: number) => ((lim = n), q),
      insert: (r: Row | Row[]) => ((op = { kind: "insert", rows: Array.isArray(r) ? r : [r] }), q),
      update: (patch: Row) => ((op = { kind: "update", patch }), q),
      upsert: (row: Row) => ((op = { kind: "upsert", row }), q),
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
  rateHit: async (key: string, _w: number, limit: number) => {
    const n = (db.counters.get(key) ?? 0) + 1;
    db.counters.set(key, n);
    return n <= limit ? "ok" : "limited";
  },
}));
vi.mock("@/lib/background", () => ({ scheduleBackground: () => false }));
vi.mock("@/lib/initialPlan", () => ({ initialPlanGiven: async () => true }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({ plan: "growth" }) }));
vi.mock("@/lib/aiSpend", () => ({ spendState: async () => ({ over: false, spentUsd: 0, capUsd: 28 }) }));
const job = (kind: string, status: string, extra: Row = {}) => ({ id: crypto.randomUUID(), user_id: "u1", workspace_id: null, kind, status, created_at: new Date().toISOString(), started_at: new Date().toISOString(), finished_at: null, result: null, ...extra });
vi.mock("@/lib/intel/runIntel", () => ({
  runInsights: async () => { db.calls.insights++; db.tables.intelligence_jobs.push(job("refresh_insights", "done", { result: { found: 3 } })); return { found: 3 }; },
}));
vi.mock("@/lib/intel/insightStore", () => ({
  startJob: async (_ctx: unknown, kind: string) => { const j = job(kind, "running"); db.tables.intelligence_jobs.push(j); return j.id; },
}));
vi.mock("@/lib/nicheScan/run", () => ({
  planSize: async () => db.plan,
  readStoredPlaybook: async () => ({ playbook: null, updatedAt: null }),
  startNicheScan: async () => { db.calls.scan++; const j = job("niche_scan", "queued"); db.tables.intelligence_jobs.push(j); return j.id; },
}));
vi.mock("@/lib/manager/firstNoteLoad", () => ({
  NOTE_KIND: "manager_note",
  writeFirstNote: async (_ctx: unknown, id: string) => { db.calls.note++; Object.assign(db.tables.intelligence_jobs.find((j) => j.id === id)!, { status: "done" }); return true; },
}));
vi.mock("@/lib/nicheScan/state", () => ({ viewState: (r: unknown) => (r as object | null) }));

const { readSetup, setupFor, startSetup } = await import("./welcomeSetupLoad");

const ctx = (role: "owner" | "admin" | "member" = "owner") => ({ viewerId: "u1", ownerId: "u1", workspace: null, role, client, isOwner: role === "owner" }) as never;
const post = (i: number, kind: string, likes: number, hour: number) => ({ id: `p${i}`, media_type: kind, like_count: likes, comments_count: 0, caption: "hi", timestamp: `2026-12-${String(i + 1).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z` });

beforeEach(() => {
  db.fail = null;
  db.counters.clear();
  db.calls = { insights: 0, scan: 0, note: 0, prefs: 0 };
  db.plan = "full";
  db.tables = {
    profiles: [{ user_id: "u1", niche: "Food & Restaurant", brand_name: "Salvo's Pizza", goals: null, brand_detail: { timezone: "UTC", growth: { main_goal: "followers", understanding: { analyzed_at: "2026-12-31T00:00:00Z", facts: [], themes: [], limitations: [] } } } }],
    instagram_connections: [{
      user_id: "u1", username: "salvoshermitage", followers_count: 1200, last_synced_at: "2027-01-01T11:00:00Z", connected_at: "2026-12-31T10:00:00Z", is_active: true,
      media: [...Array.from({ length: 5 }, (_, i) => post(i, "VIDEO", 100, 19)), ...Array.from({ length: 5 }, (_, i) => post(i + 5, "IMAGE", 20, 8))],
    }],
    youtube_connections: [], facebook_connections: [], tiktok_connections: [],
    intelligence_jobs: [job("niche_scan", "done", { created_at: "2026-12-31T00:00:00Z", result: { size: "lite", phase: "done", counts: { reelsRead: 30, accountsRead: 6, toWatch: 8, watched: 8 } } })],
    plans: [{ id: "plan1", user_id: "u1", created_at: "2027-01-01T00:00:00Z", build_status: null }],
    api_rate_counters: [],
  };
});

const state = (v: { steps: { id: string; state: string }[] }) => Object.fromEntries(v.steps.map((s) => [s.id, s.state]));

describe("POST /api/welcome/setup's work", () => {
  it("starts each missing piece once, and answers the steps as they now stand", async () => {
    const before = await setupFor(ctx());
    expect(state(before)).toMatchObject({ presence: "done", brand: "done", content: "waiting", trends: "done", preferences: "waiting", manager: "waiting", workspace: "done" });
    expect(before.name).toBe("Salvo's Pizza");

    const v = await startSetup(ctx());
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1 });
    expect(state(v)).toMatchObject({ content: "running", trends: "running", preferences: "done", manager: "running" });
    expect(v.ready).toBe(false);
    const saved = (db.tables.profiles[0].brand_detail as { preferences?: { posts: number; items: { id: string }[] } }).preferences;
    expect(saved?.posts).toBe(10);
    expect(saved?.items.map((i) => i.id)).toContain("posts:format");
    // The rest of the brand is kept.
    expect((db.tables.profiles[0].brand_detail as { growth?: { main_goal?: string } }).growth?.main_goal).toBe("followers");
  });

  it("is idempotent: a second call starts nothing new", async () => {
    await startSetup(ctx());
    const jobs = db.tables.intelligence_jobs.length;
    const prefsAt = JSON.stringify(db.tables.profiles[0].brand_detail);
    const again = await startSetup(ctx());
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1 });
    expect(db.tables.intelligence_jobs.length).toBe(jobs);
    expect(JSON.stringify(db.tables.profiles[0].brand_detail)).toBe(prefsAt);
    expect(state(again)).toMatchObject({ content: "done", trends: "running", preferences: "done", manager: "done" });
  });

  it("starts each piece once when two calls arrive together", async () => {
    await Promise.all([startSetup(ctx()), startSetup(ctx())]);
    expect(db.calls).toMatchObject({ insights: 1, scan: 1, note: 1 });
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

  it("starts nothing for a team member, and only reads", async () => {
    const v = await startSetup(ctx("member"));
    expect(db.calls).toEqual({ insights: 0, scan: 0, note: 0, prefs: 0 });
    expect((db.tables.profiles[0].brand_detail as { preferences?: unknown }).preferences).toBeUndefined();
    expect(state(v).manager).toBe("waiting");
  });

  it("starts nothing when its counters refuse, and still answers", async () => {
    db.counters.set("welcome:post:u1", 10_000);
    const v = await startSetup(ctx());
    expect(db.calls).toMatchObject({ insights: 0, scan: 0, note: 0 });
    expect(v.steps).toHaveLength(7);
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
    expect(state(v)).toMatchObject({ presence: "none", content: "none" });
    expect(db.calls.insights).toBe(0);
  });
});
