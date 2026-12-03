// Who may see a brand's editing profile (app/api/editing-dna/profile). Everything behind the route is a stand-in,
// so what is tested is the order of the checks, what each kind of caller gets, and that the route reads for the
// brand the server resolved and nothing else. What the view holds is tested in lib/editingDna/profileView.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";

type Role = "owner" | "admin" | "member";
const state = { user: { id: "viewer-1" } as { id: string } | null, role: "owner" as Role, svc: { tag: "service" } as object | null, on: true, workspace: { id: "ws-1", name: "Brand", isDefault: true } as { id: string } | null };

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => state.svc }));
vi.mock("@/lib/context", async (orig) => ({
  ...(await orig<typeof import("@/lib/context")>()),
  resolveContext: async () => ({ viewerId: "viewer-1", ownerId: "owner-1", workspace: state.workspace, role: state.role, client: {}, isOwner: state.role === "owner" }),
}));
const enabled = vi.fn(async () => state.on);
vi.mock("@/lib/editingDna/runDeps", () => ({ runDeps: (svc: unknown) => ({ svc, enabled, instagram: async () => { throw new Error("no media is loaded by this route"); }, read: async () => { throw new Error("no file is read by this route"); } }) }));
const PROFILE = {
  workspaceId: "ws-1", userId: "owner-1", analysisStatus: "completed", analysisStartedAt: "2026-12-02T15:00:00.000Z", analysisFinishedAt: "2026-12-02T15:10:00.000Z", analysisError: null,
  progress: null, sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 12, runs: 3 }, confirmedAt: null, confirmedBy: null, legacyReadAt: null, version: 4, createdAt: "", updatedAt: "",
};
const getProfile = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: PROFILE }) as unknown);
const listVideos = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: [] }) as unknown);
vi.mock("@/lib/editingDna/store", () => ({ getProfile: (...a: unknown[]) => getProfile(...a), listVideos: (...a: unknown[]) => listVideos(...a) }));
const listPreferences = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: [] }) as unknown);
vi.mock("@/lib/editingKnowledge/store", () => ({ listPreferences: (...a: unknown[]) => listPreferences(...a) }));

const { GET } = await import("./route");
const route = await import("./route");

beforeEach(() => {
  Object.assign(state, { user: { id: "viewer-1" }, role: "owner", svc: { tag: "service" }, on: true, workspace: { id: "ws-1", name: "Brand", isDefault: true } });
  for (const m of [enabled, getProfile, listVideos, listPreferences]) m.mockClear();
});
const nothingRead = () => { for (const m of [getProfile, listVideos, listPreferences]) expect(m).not.toHaveBeenCalled(); };

describe("the editing profile route", () => {
  it("only reads: it has no way to change anything", () => {
    expect(Object.keys(route).filter((k) => ["POST", "PUT", "PATCH", "DELETE"].includes(k))).toEqual([]);
  });

  it("a signed-out visitor is refused before anything is looked up", async () => {
    state.user = null;
    const res = await GET();
    expect([res.status, await res.json()]).toEqual([401, { error: "Not signed in." }]);
    expect(enabled).not.toHaveBeenCalled();
    nothingRead();
  });

  it("an account Personal Editing DNA is not switched on for is told the route does not exist, whoever asks, and nothing is read", async () => {
    state.on = false;
    for (const role of ["owner", "admin", "member"] as const) {
      state.role = role;
      const res = await GET();
      expect([role, res.status, await res.json()]).toEqual([role, 404, { error: "Not found." }]);
    }
    enabled.mockRejectedValueOnce(new Error("TEST the list could not be read"));
    state.on = true;
    expect((await GET()).status).toBe(404);
    state.svc = null;
    expect((await GET()).status).toBe(404);
    state.svc = { tag: "service" };
    state.workspace = null;
    expect((await GET()).status).toBe(404);
    nothingRead();
  });

  it("a Member of the brand is refused, told what they tried to do, and nothing is read", async () => {
    state.role = "member";
    const res = await GET();
    expect([res.status, await res.json()]).toEqual([403, { error: "Only the workspace owner or an admin can see this brand's editing style." }]);
    nothingRead();
  });

  it("the owner and an Admin see the profile, read for the brand the server resolved, with the server's own access", async () => {
    for (const role of ["owner", "admin"] as const) {
      state.role = role;
      const res = await GET();
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.profile).toMatchObject({ run: { status: "completed", sample: { considered: 30, chosen: 15 } }, lastStudiedAt: "2026-12-02T15:10:00.000Z", confirmedAt: null, videos: [], preferences: [] });
      expect(JSON.stringify(body)).not.toMatch(/"cost"|"seconds"|"runs"|"version"|userId|owner-1/);
    }
    for (const m of [getProfile, listVideos, listPreferences]) {
      expect(m).toHaveBeenCalledTimes(2);
      expect(m.mock.calls[0][0]).toEqual({ client: { tag: "service" }, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" });
      // Nothing but the brand is passed: no filter a request could have shaped.
      expect(m.mock.calls[0].length).toBe(1);
    }
    expect(enabled).toHaveBeenCalledWith({ ownerId: "owner-1", wsId: "ws-1" });
  });

  it("a load that fails is said plainly, without the reason from inside, whichever part failed", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const m of [getProfile, listVideos, listPreferences]) {
        m.mockResolvedValueOnce({ ok: false, code: "db", error: "TEST relation editing_dna_videos does not exist" });
        const res = await GET();
        const body = await res.json();
        expect([res.status, body]).toEqual([502, { error: "SOCIA couldn't load this just now. Try again in a minute." }]);
      }
      expect(spy).toHaveBeenCalledTimes(3);
    } finally { spy.mockRestore(); }
  });
});
