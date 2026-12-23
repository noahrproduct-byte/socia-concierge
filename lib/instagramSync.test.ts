import { describe, it, expect, vi, afterEach } from "vitest";
import { getActiveConnection, reelOnlyMetrics, MEDIA_FIELDS, mediaInsightMetrics, fetchInsights } from "./instagramSync";

// A tiny in-memory stand-in for the Supabase query builder: enough of
// from/select/eq/is/limit/maybeSingle to exercise which row the reader picks.
type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      const run = () => ({ data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = {
        select() { return b; },
        eq(k: string, v: unknown) { filters.push((r) => r[k] === v); return b; },
        is(k: string, v: unknown) { filters.push((r) => (v === null ? r[k] == null : r[k] === v)); return b; },
        limit() { return b; },
        maybeSingle() { const r = run(); return Promise.resolve({ data: r.data[0] ?? null, error: null }); },
        then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) { return Promise.resolve(run()).then(res, rej); },
      };
      return b;
    },
  };
}

const A = { user_id: "u", ig_user_id: "A", username: "brand_a", workspace_id: "wsA", is_active: true, plan_suspended_at: null };
const B = { user_id: "u", ig_user_id: "B", username: "brand_b", workspace_id: "wsB", is_active: false, plan_suspended_at: null };

describe("getActiveConnection (Brand Workspaces)", () => {
  it("reads the row IN the given workspace, not the owner's is_active pointer", async () => {
    const db = fakeDb({ instagram_connections: [A, B] });
    const row = await getActiveConnection(db, "u", "username", "wsB");
    expect(row?.username).toBe("brand_b");
  });

  it("a workspace without an Instagram account is not connected — never another workspace's account", async () => {
    const db = fakeDb({ instagram_connections: [A, B] });
    expect(await getActiveConnection(db, "u", "username", "wsC")).toBeNull();
  });

  it("looks the owner's active workspace up when the caller has no context", async () => {
    const db = fakeDb({ instagram_connections: [A, B], profiles: [{ user_id: "u", active_workspace_id: "wsB" }] });
    const row = await getActiveConnection(db, "u", "username");
    expect(row?.username).toBe("brand_b");
  });

  it("never returns an account paused by the plan", async () => {
    const paused = { ...B, plan_suspended_at: "2026-10-01T00:00:00Z" };
    const db = fakeDb({ instagram_connections: [A, paused] });
    expect(await getActiveConnection(db, "u", "username", "wsB")).toBeNull();
  });

  it("pre-workspaces: the active row, else the person's only row", async () => {
    const active = fakeDb({ instagram_connections: [{ ...A, workspace_id: null }, { ...B, workspace_id: null }] });
    expect((await getActiveConnection(active, "u", "username", null))?.username).toBe("brand_a");
    const single = fakeDb({ instagram_connections: [{ ...B, workspace_id: null }] });
    expect((await getActiveConnection(single, "u", "username", null))?.username).toBe("brand_b");
  });
});

describe("the numbers asked only of Reels (stage 5)", () => {
  it("asks for watch time and skip rate, and IG_SKIP_RATE=0 stops asking for skip rate", () => {
    expect(reelOnlyMetrics({})).toEqual(["ig_reels_avg_watch_time", "reels_skip_rate"]);
    expect(reelOnlyMetrics({ IG_SKIP_RATE: "0" })).toEqual(["ig_reels_avg_watch_time"]);
  });
});

describe("the insights request for a Reel and for a photo (stage 5)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const asked = (calls: string[]) => calls.map((u) => new URL(u).searchParams.get("metric"));

  it("reads the post type with the post list, so a Reel can be told apart", () => {
    expect(MEDIA_FIELDS.split(",")).toContain("media_product_type");
  });

  it("asks a Reel for watch time and skip rate after the usual five, and a photo for the usual five only", () => {
    expect(mediaInsightMetrics({ media_product_type: "REELS" }, {})).toEqual(["views", "reach", "saved", "shares", "total_interactions", "ig_reels_avg_watch_time", "reels_skip_rate"]);
    expect(mediaInsightMetrics({ media_product_type: "FEED" }, {})).toEqual(["views", "reach", "saved", "shares", "total_interactions"]);
    expect(mediaInsightMetrics({}, {})).toEqual(["views", "reach", "saved", "shares", "total_interactions"]);
  });

  it("keeps the other numbers when Instagram refuses one by name", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: URL) => {
      calls.push(String(u));
      const m = new URL(String(u)).searchParams.get("metric")!;
      if (m.includes("reels_skip_rate")) return { json: async () => ({ error: { code: 100, message: "The Media Insights API does not support the reels_skip_rate metric for this media product type." } }) };
      return { json: async () => ({ data: m.split(",").map((name) => ({ name, values: [{ value: name === "ig_reels_avg_watch_time" ? 9741 : 10 }] })) }) };
    });
    const r = await fetchInsights("/1/insights", mediaInsightMetrics({ media_product_type: "REELS" }, {}), {}, "t");
    expect(r.values).toEqual({ views: 10, reach: 10, saved: 10, shares: 10, total_interactions: 10, ig_reels_avg_watch_time: 9741 });
    expect(asked(calls)).toHaveLength(2);
  });

  it("still keeps views and reach when a refusal names no metric, as before the Reel numbers were added", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: URL) => {
      calls.push(String(u));
      const m = new URL(String(u)).searchParams.get("metric")!;
      if (m.includes("shares")) return { json: async () => ({ error: { code: 100, message: "Unsupported request" } }) };
      return { json: async () => ({ data: m.split(",").map((name) => ({ name, values: [{ value: 7 }] })) }) };
    });
    const r = await fetchInsights("/1/insights", mediaInsightMetrics({ media_product_type: "REELS" }, {}), {}, "t");
    expect(r.values).toEqual({ views: 7, reach: 7, saved: 7 });
    expect(asked(calls).at(-1)).toBe("views,reach,saved");
  });
});
