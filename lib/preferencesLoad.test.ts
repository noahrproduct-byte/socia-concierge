// The content preferences outside the welcome: the daily run (lib/intel/dailyRun.ts) works them out for a brand that
// has none, again when what they rest on changed or they are old, and reads no posts for a brand whose preferences
// stand. Against an in-memory database; no model or platform call is made.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, mediaReads: 0, runs: 0 }));

/** Enough of PostgREST's chain for the reads and writes under test. */
function fake() {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let cols = "*";
    let op: { kind: "select" } | { kind: "update"; patch: Row } = { kind: "select" };
    const rows = () => (db.tables[table] ??= []);
    const run = () => {
      const out = rows().filter((r) => filters.every((f) => f(r)));
      if (op.kind === "update") { for (const r of out) Object.assign(r, op.patch); return { data: out, error: null }; }
      if (table === "instagram_connections" && cols === "media") db.mediaReads++;
      return { data: out, error: null };
    };
    const q: Record<string, unknown> = {
      select: (c?: string) => ((cols = op.kind === "select" ? c ?? "*" : cols), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
      in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), q),
      gte: (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), q),
      order: () => q,
      limit: () => q,
      update: (patch: Row) => ((op = { kind: "update", patch }), q),
      maybeSingle: async () => { const r = run(); return { data: (r.data as Row[])[0] ?? null, error: r.error }; },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  };
  return { from };
}
const svc = fake();

// The daily run's other work, faked: the findings run and the intelligence profile.
vi.mock("@/lib/intel/runIntel", () => ({ runInsights: async () => { db.runs++; return { found: 0 }; } }));
vi.mock("@/lib/intel/profileLoad", () => ({ refreshProfileIfChanged: async () => "unchanged" }));

const { refreshPreferences } = await import("./preferencesLoad");
const { runDailyInsights } = await import("./intel/dailyRun");
const { buildPreferences, preferencesKey, readPreferences } = await import("./preferences");

const NOW = new Date("2027-01-05T12:00:00Z");
const post = (i: number, kind: string, likes: number) => ({ id: `p${i}`, media_type: kind, like_count: likes, comments_count: 0, caption: "hi", timestamp: `2026-12-${String(i + 1).padStart(2, "0")}T19:00:00Z` });
const ctx = { viewerId: "u1", ownerId: "u1", workspace: null, role: "owner", client: svc, isOwner: true } as never;
const saved = () => readPreferences((db.tables.profiles[0].brand_detail as { preferences?: unknown }).preferences);

beforeEach(() => {
  db.mediaReads = 0;
  db.runs = 0;
  db.tables = {
    profiles: [{ user_id: "u1", updated_at: "2027-01-01T10:00:00Z", brand_detail: { timezone: "UTC", growth: { main_goal: "followers" } } }],
    instagram_connections: [{
      user_id: "u1", workspace_id: null, ig_user_id: "ig1", media_count: 10, is_active: true, plan_suspended_at: null,
      media: [...Array.from({ length: 5 }, (_, i) => post(i, "VIDEO", 100)), ...Array.from({ length: 5 }, (_, i) => post(i + 5, "IMAGE", 20))],
    }],
    youtube_connections: [],
    intelligence_jobs: [],
  };
});

describe("refreshPreferences", () => {
  it("works them out for a brand that has none, and saves them with their key", async () => {
    expect(await refreshPreferences(ctx, NOW)).toBe("saved");
    expect(db.mediaReads).toBe(1);
    expect(saved()).toMatchObject({ posts: 10, key: preferencesKey({ mediaCount: 10, growth: { main_goal: "followers" } }) });
    // The rest of the brand is kept.
    expect((db.tables.profiles[0].brand_detail as { timezone?: string }).timezone).toBe("UTC");
  });

  it("reads no posts when they stand; works them out again when the post count changes or they are old", async () => {
    await refreshPreferences(ctx, NOW);
    expect(await refreshPreferences(ctx, NOW)).toBe("unchanged");
    expect(db.mediaReads).toBe(1);
    (db.tables.instagram_connections[0] as Row).media_count = 11;
    expect(await refreshPreferences(ctx, NOW)).toBe("saved");
    expect(db.mediaReads).toBe(2);
    expect(await refreshPreferences(ctx, new Date(NOW.getTime() + 31 * 86_400_000))).toBe("saved");
    expect(db.mediaReads).toBe(3);
  });

  it("saves answers-only preferences for a brand with no Instagram account, reading no posts", async () => {
    db.tables.instagram_connections = [];
    expect(await refreshPreferences(ctx, NOW)).toBe("saved");
    expect(db.mediaReads).toBe(0);
    expect(saved()?.posts).toBe(0);
  });
});

describe("the daily run", () => {
  it("gives a brand with no preferences its preferences, and reads no posts for one whose preferences stand", async () => {
    const first = await runDailyInsights(svc, NOW);
    expect(first).toMatchObject({ refreshed: 1, preferencesSaved: 1 });
    expect(saved()?.posts).toBe(10);
    expect(db.mediaReads).toBe(1);
    // The next day: unchanged, so no posts are read for them.
    const next = await runDailyInsights(svc, new Date(NOW.getTime() + 86_400_000));
    expect(next.refreshed).toBe(1);
    expect(next.preferencesSaved ?? 0).toBe(0);
    expect(db.mediaReads).toBe(1);
  });

  it("keeps a brand's preferences as they are when they stand, and never fails the brand for them", async () => {
    const p = buildPreferences({ media: [], growth: { main_goal: "followers" }, tz: "UTC", now: NOW, key: preferencesKey({ mediaCount: 10, growth: { main_goal: "followers" } }) });
    (db.tables.profiles[0].brand_detail as Row).preferences = p;
    const r = await runDailyInsights(svc, NOW);
    expect(r).toMatchObject({ refreshed: 1, errors: 0 });
    expect(saved()).toEqual(p);
    expect(db.mediaReads).toBe(0);
  });
});
