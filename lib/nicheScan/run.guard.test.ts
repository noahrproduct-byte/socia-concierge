// Niche-scan jobs SOCIA could not have written are failed before any paid step, and a job (or a playbook key) naming
// a workspace its user does not own runs nothing. Rows like these could be planted by a browser session before
// supabase/competitor-snapshots-server-only.sql made intelligence_jobs and playbook keys server only.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrendingReel } from "../trendSignals";

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "bbbbbbbb-0000-4000-8000-000000000002";
const NOW = Date.now();
const state = { job: null as Record<string, unknown> | null, updates: [] as Record<string, unknown>[], where: [] as [string, unknown][], plan: "free", entCalls: 0 };

const query = () => {
  let upd: Record<string, unknown> | null = null;
  const q: Record<string, unknown> = {};
  for (const op of ["select", "in", "or", "limit", "order", "is", "gte", "lt"]) q[op] = () => q;
  q.eq = (c: string, v: unknown) => { if (upd) state.where.push([c, v]); return q; };
  q.update = (v: Record<string, unknown>) => { upd = v; state.updates.push(v); return q; };
  q.then = (res: (v: unknown) => unknown) => {
    // claim(): the update that takes the job returns it, attempts counted.
    const data = upd ? (upd.status === "running" && state.job ? [{ ...state.job, ...upd }] : []) : state.job ? [state.job] : [];
    return Promise.resolve({ data, error: null }).then(res);
  };
  return q;
};
const svc = { from: () => query() };
vi.mock("../supabase/service", () => ({ createServiceClient: () => svc }));
vi.mock("../workspaces", async (orig) => ({
  ...(await orig<typeof import("../workspaces")>()),
  workspacesByIds: async (_s: unknown, ids: string[]) => new Map(ids.map((id) => [id, { id, ownerId: id === "ws-mine" || id === "ws-paused" ? ME : OTHER, suspended: id === "ws-paused", name: "x" }])),
}));
vi.mock("../entitlements", async (orig) => ({
  ...(await orig<typeof import("../entitlements")>()),
  getEntitlements: async () => { state.entCalls++; return { plan: state.plan }; },
  canUseFeature: (ent: { plan: string }) => ent.plan === "pro",
}));

const { ctxFor, refreshBrand, runSlice } = await import("./run");
const { initialState, pickReels } = await import("./plan");

const reel = (i: number): TrendingReel => ({
  platform: "instagram", url: `https://www.instagram.com/reel/CODE${i}/`, accountName: `acct${i % 5}`, accountHandle: `acct${i % 5}`, thumb: null, title: `Reel ${i}`,
  publishedAt: new Date(NOW - 86_400_000).toISOString(), views: 100_000 + i, likes: 100, comments: 10, multiplier: 3, basis: "views", proven: true,
} as unknown as TrendingReel);

const job = (over: Record<string, unknown> = {}, result: unknown = initialState("lite", "pizza", new Date(NOW))) => ({
  id: "job-1", user_id: ME, workspace_id: "ws-mine", status: "queued", attempts: 0, started_at: null,
  created_at: new Date(NOW - 60_000).toISOString(), finished_at: null, result, error: null, ...over,
});
const failedWith = () => state.updates.find((u) => u.status === "failed")?.error;

beforeEach(() => { state.updates = []; state.where = []; state.plan = "free"; state.entCalls = 0; });

describe("ctxFor", () => {
  it("refuses a workspace the user does not own, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await ctxFor(svc, ME, "ws-theirs")).toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
  it("runs as the owner in the owner's own workspace, and in the default brand", async () => {
    expect((await ctxFor(svc, ME, "ws-mine"))?.workspace?.id).toBe("ws-mine");
    expect((await ctxFor(svc, ME, null))?.ownerId).toBe(ME);
  });
});

describe("runSlice refuses a job SOCIA could not have written, before any paid step", () => {
  const silence = () => vi.spyOn(console, "error").mockImplementation(() => undefined);

  it("a job dated in the future", async () => {
    const s = silence();
    state.job = job({ created_at: new Date(NOW + 86_400_000).toISOString() });
    await runSlice(svc, "job-1");
    expect(failedWith()).toBe("This research job isn't valid.");
    expect(state.entCalls).toBe(0);
    s.mockRestore();
  });

  it("a job with negative attempts", async () => {
    const s = silence();
    state.job = job({ attempts: -5 });
    await runSlice(svc, "job-1");
    expect(failedWith()).toBe("This research job isn't valid.");
    s.mockRestore();
  });

  it("a job naming another customer's workspace", async () => {
    const s = silence();
    state.job = job({ workspace_id: "ws-theirs" });
    await runSlice(svc, "job-1");
    expect(failedWith()).toBe("This brand is paused or was removed.");
    expect(state.entCalls).toBe(0);
    s.mockRestore();
  });

  it("a full scan on a plan without niche research (a downgrade between steps) says so plainly", async () => {
    const s = silence();
    state.job = job({}, initialState("full", "pizza", new Date(NOW)));
    await runSlice(svc, "job-1");
    expect(failedWith()).toBe("Your plan no longer includes full niche research, so this research stopped.");
    s.mockRestore();
  });

  it("Reels to watch that are not SOCIA's own pick from what was read", async () => {
    const s = silence();
    state.plan = "pro";
    const st = { ...initialState("full", "pizza", new Date(NOW)), phase: "watch", reels: [reel(1), reel(2)] };
    const planted = { ...st, picked: [{ ...pickReels(st.reels, "full")[0], url: "https://www.instagram.com/reel/NOTREAD/" }] };
    state.job = job({}, planted);
    await runSlice(svc, "job-1");
    expect(failedWith()).toBe("This research job isn't valid.");
    s.mockRestore();
  });
});

describe("the weekly refresh", () => {
  it("a paused brand's playbook, or one naming another customer's workspace, goes to the back of the list with no paid work", async () => {
    const s = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const ws of ["ws-paused", "ws-theirs"]) {
      state.updates = []; state.where = [];
      const key = `${ME}:${ws}:playbook:v1`;
      expect(await refreshBrand(svc, { userId: ME, workspaceId: ws, key })).toBeNull();
      expect(state.updates).toHaveLength(1);
      expect(Object.keys(state.updates[0])).toEqual(["updated_at"]);
      expect(state.where).toEqual([["niche", key]]);
    }
    expect(state.entCalls).toBe(0);
    s.mockRestore();
  });
});
