// Who may see and start a brand's study of its own videos (app/api/editing-dna/run). The run itself is tested on
// the database (supabase/tests/editingDnaRun.test.ts, editingDnaJob.test.ts); here everything behind the route is
// a stand-in, so what is tested is the order of the checks and what each kind of caller gets.

import { beforeEach, describe, expect, it, vi } from "vitest";

type Role = "owner" | "admin" | "member";
const state = { user: { id: "viewer-1" } as { id: string } | null, role: "owner" as Role, svc: {} as object | null, on: true, workspace: { id: "ws-1", name: "Brand", isDefault: true } as { id: string } | null };

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => state.svc }));
vi.mock("@/lib/context", async (orig) => ({
  ...(await orig<typeof import("@/lib/context")>()),
  resolveContext: async () => ({ viewerId: "viewer-1", ownerId: "owner-1", workspace: state.workspace, role: state.role, client: {}, isOwner: state.role === "owner" }),
}));
const enabled = vi.fn(async () => state.on);
vi.mock("@/lib/editingDna/runDeps", () => ({ runDeps: (svc: unknown) => ({ svc, enabled, instagram: async () => null, read: async () => { throw new Error("no file is read by this route"); } }) }));
const startBrandRun = vi.fn();
vi.mock("@/lib/editingDna/runJob", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/runJob")>()), startBrandRun: (...a: unknown[]) => startBrandRun(...a) }));
const PROFILE = {
  workspaceId: "ws-1", userId: "owner-1", analysisStatus: "queued", analysisStartedAt: "2026-12-02T15:00:00.000Z", analysisFinishedAt: null, analysisError: null,
  progress: null, sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 12, runs: 3 }, confirmedAt: null, confirmedBy: null, legacyReadAt: null, version: 4, createdAt: "", updatedAt: "",
};
const getProfile = vi.fn(async () => ({ ok: true, data: PROFILE }));
vi.mock("@/lib/editingDna/store", () => ({ getProfile: (...a: unknown[]) => getProfile(...(a as [])) }));
const perUserLimit = vi.fn(async (): Promise<Response | null> => null);
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: (...a: unknown[]) => perUserLimit(...(a as [])) }));
const scheduled: string[] = [];
vi.mock("@/lib/background", () => ({ scheduleBackground: (label: string) => { scheduled.push(label); return true; } }));

const { GET, POST } = await import("./route");
const post = (headers: Record<string, string> = {}) => POST(new Request("https://sociaos.com/api/editing-dna/run", { method: "POST", headers }));

beforeEach(() => {
  Object.assign(state, { user: { id: "viewer-1" }, role: "owner", svc: {}, on: true, workspace: { id: "ws-1", name: "Brand", isDefault: true } });
  for (const m of [enabled, startBrandRun, getProfile, perUserLimit]) m.mockClear();
  startBrandRun.mockResolvedValue({ ok: true, data: { started: true, listed: 15, toRead: 15, refused: [] } });
  perUserLimit.mockResolvedValue(null);
  scheduled.length = 0;
  process.env.CRON_SECRET = "test-cron-secret";
});

describe("a signed-out visitor", () => {
  it("is refused before anything is looked up", async () => {
    state.user = null;
    for (const res of [await GET(), await post()]) expect(res.status).toBe(401);
    expect(enabled).not.toHaveBeenCalled();
    expect(startBrandRun).not.toHaveBeenCalled();
    expect(getProfile).not.toHaveBeenCalled();
  });
});

describe("an account Personal Editing DNA is not switched on for", () => {
  it("is told the route does not exist, whoever asks, and nothing is read or started", async () => {
    state.on = false;
    for (const role of ["owner", "admin", "member"] as const) {
      state.role = role;
      for (const res of [await GET(), await post()]) {
        expect([role, res.status, await res.json()]).toEqual([role, 404, { error: "Not found." }]);
      }
    }
    expect(startBrandRun).not.toHaveBeenCalled();
    expect(getProfile).not.toHaveBeenCalled();
    expect(perUserLimit).not.toHaveBeenCalled();
    expect(scheduled).toEqual([]);
  });

  it("the same when the switch cannot be read, there is no server access, or there is no brand", async () => {
    enabled.mockRejectedValueOnce(new Error("TEST the list could not be read"));
    expect((await GET()).status).toBe(404);
    state.svc = null;
    expect((await post()).status).toBe(404);
    state.svc = {};
    state.workspace = null;
    expect((await GET()).status).toBe(404);
    expect(startBrandRun).not.toHaveBeenCalled();
  });

  it("the switch is asked for the brand's owner and brand as the server knows them, not for the person asking", async () => {
    await GET();
    expect(enabled).toHaveBeenCalledWith({ ownerId: "owner-1", wsId: "ws-1" });
  });
});

describe("a Member of the brand", () => {
  it("may neither see nor start the study", async () => {
    state.role = "member";
    for (const res of [await GET(), await post()]) {
      // Said as what they tried to do, not as some other setting.
      expect([res.status, await res.json()]).toEqual([403, { error: "Only the workspace owner or an admin can have SOCIA study this brand's videos." }]);
    }
    expect(startBrandRun).not.toHaveBeenCalled();
    expect(getProfile).not.toHaveBeenCalled();
  });
});

describe("the brand's owner or an Admin", () => {
  it("sees how the study stands, and nothing of what it cost", async () => {
    for (const role of ["owner", "admin"] as const) {
      state.role = role;
      const res = await GET();
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.run).toMatchObject({ status: "queued", underWay: true, sample: { considered: 30, chosen: 15 }, ready: false });
      expect(JSON.stringify(body)).not.toMatch(/cost|seconds|runs|version|userId/);
    }
    expect(getProfile).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "owner-1", workspace: { id: "ws-1" } }));
  });

  it("starts it for their brand, as themselves, and the job is asked to pick it up", async () => {
    const res = await post();
    expect([res.status, (await res.json()).started]).toEqual([202, true]);
    expect(startBrandRun).toHaveBeenCalledTimes(1);
    expect(startBrandRun.mock.calls[0].slice(1)).toEqual([{ ownerId: "owner-1", wsId: "ws-1" }, "viewer-1"]);
    expect(scheduled).toEqual(["editing-dna kick"]);
  });

  it("a study already under way is not started again, and nothing is kicked", async () => {
    startBrandRun.mockResolvedValue({ ok: true, data: { started: false, reason: "already_running" } });
    const res = await post();
    expect([res.status, (await res.json()).started]).toEqual([200, false]);
    expect(scheduled).toEqual([]);
  });

  it("a start that fails is said plainly, without the reason from inside", async () => {
    startBrandRun.mockResolvedValue({ ok: false, code: "error", error: "TEST relation editing_dna_profiles does not exist" });
    const res = await post();
    const body = await res.json();
    expect(res.status).toBe(502);
    expect(body.error).toBe("SOCIA couldn't start studying your videos just now. Try again in a minute.");
    expect(JSON.stringify(body)).not.toMatch(/relation|editing_dna/);
    // Switched off between the route's check and the start: the same answer as never having been on.
    startBrandRun.mockResolvedValue({ ok: false, code: "off", error: "x" });
    expect((await post()).status).toBe(404);
    expect(scheduled).toEqual([]);
  });

  it("media that could not be loaded: nothing is started, and it is said as that, without the reason from inside", async () => {
    startBrandRun.mockResolvedValue({ ok: false, code: "no_media", error: "The Instagram connection could not be read: TEST permission denied for table instagram_connections" });
    const res = await post();
    const body = await res.json();
    expect([res.status, body]).toEqual([503, { error: "SOCIA could not load this brand's videos just now, so nothing was started. Try again in a few minutes." }]);
    expect(JSON.stringify(body)).not.toMatch(/permission|instagram_connections/);
    expect(scheduled).toEqual([]);
  });

  it("is held to an hourly limit, counted per person, before anything is started", async () => {
    perUserLimit.mockResolvedValue(new Response(JSON.stringify({ error: "limit" }), { status: 429 }));
    expect((await post()).status).toBe(429);
    expect(perUserLimit).toHaveBeenCalledWith("viewer-1", "editing_dna_run", 6, "studying your videos", "owner-1");
    expect(startBrandRun).not.toHaveBeenCalled();
  });

  it("a load that fails says so", async () => {
    getProfile.mockResolvedValueOnce({ ok: false, code: "db", error: "TEST down" } as never);
    expect((await GET()).status).toBe(502);
  });
});

describe("a request from another site", () => {
  it("starts nothing: refused for an account that is on, before anything is started", async () => {
    const res = await post({ "sec-fetch-site": "cross-site" });
    expect(res.status).toBe(403);
    expect(startBrandRun).not.toHaveBeenCalled();
  });

  it("to an account that is off the route does not exist, from another site as from the app: the switch is asked first", async () => {
    state.on = false;
    for (const headers of [undefined, { "sec-fetch-site": "cross-site" }]) {
      const res = await post(headers);
      expect([res.status, await res.json()]).toEqual([404, { error: "Not found." }]);
    }
    // Signed out is 401 from anywhere, as on every route of the app.
    state.user = null;
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(401);
    expect(startBrandRun).not.toHaveBeenCalled();
  });
});
