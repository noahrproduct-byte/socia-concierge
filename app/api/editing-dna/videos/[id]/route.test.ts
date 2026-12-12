// The customer's marks on one video (app/api/editing-dna/videos/[id]). Everything behind the route is a stand-in,
// so what is tested is the order of the checks, what each kind of caller gets, what a request may and may not
// say, and that the store is asked for the brand the server resolved. The marks themselves are tested on the
// database (supabase/tests/editingDna.test.ts).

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
const ID = "11111111-2222-4333-8444-555555555555";
const ROW = {
  id: ID, userId: "owner-1", workspaceId: "ws-1", origin: "connected", platform: "instagram", sourceRef: "TEST-1", fingerprint: "f".repeat(64), permalink: null, publishedAt: null, label: "TEST video",
  availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual", sampleReasons: ["recent"], metrics: { views: 900 }, metricsAt: null, performance: "typical",
  format: null, formatBasis: "unknown", analysisStatus: "completed", analysisVersion: 1, analyzedAt: null, measurements: { durationSec: 12 }, characteristics: {}, observations: [], limitations: [], cost: { seconds: 2 },
  isSynthetic: true, excludedAt: null, excludedBy: null, version: 5, createdAt: "", updatedAt: "",
};
const ok = (over: object = {}) => ({ ok: true, data: { ...ROW, ...over } });
const setVideoExcluded = vi.fn(async (..._a: unknown[]) => ok({ excludedAt: "2026-12-03T00:00:00.000Z" }) as unknown);
const setVideoKind = vi.fn(async (..._a: unknown[]) => ok({ format: "TEST talking", formatBasis: "customer" }) as unknown);
const setVideoFavorite = vi.fn(async (..._a: unknown[]) => ok({ sampleReasons: ["recent", "customer_favorite"] }) as unknown);
vi.mock("@/lib/editingDna/store", async (orig) => ({
  ROW_BUSY: (await orig<typeof import("@/lib/editingDna/store")>()).ROW_BUSY,
  setVideoExcluded: (...a: unknown[]) => setVideoExcluded(...a), setVideoKind: (...a: unknown[]) => setVideoKind(...a), setVideoFavorite: (...a: unknown[]) => setVideoFavorite(...a),
}));
const perUserLimit = vi.fn(async (..._a: unknown[]): Promise<Response | null> => null);
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: (...a: unknown[]) => perUserLimit(...a) }));

const { PATCH } = await import("./route");
const { ROW_BUSY } = await vi.importActual<typeof import("@/lib/editingDna/store")>("@/lib/editingDna/store");
const patch = (body: unknown, id = ID, headers: Record<string, string> = {}) =>
  PATCH(new Request(`https://sociaos.com/api/editing-dna/videos/${id}`, { method: "PATCH", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ id }) });
const STORE = { client: { tag: "service" }, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" };
const untouched = () => { for (const m of [setVideoExcluded, setVideoKind, setVideoFavorite]) expect(m).not.toHaveBeenCalled(); };

beforeEach(() => {
  Object.assign(state, { user: { id: "viewer-1" }, role: "owner", svc: { tag: "service" }, on: true, workspace: { id: "ws-1", name: "Brand", isDefault: true } });
  for (const m of [enabled, setVideoExcluded, setVideoKind, setVideoFavorite, perUserLimit]) m.mockClear();
  perUserLimit.mockResolvedValue(null);
});

describe("who may mark a video", () => {
  it("a request from another site is refused for an account that is on, before anything is changed; to one that is off the route does not exist either way", async () => {
    const res = await patch({ excluded: true }, ID, { "sec-fetch-site": "cross-site" });
    expect(res.status).toBe(403);
    untouched();
    state.on = false;
    const off = await patch({ excluded: true }, ID, { "sec-fetch-site": "cross-site" });
    expect([off.status, await off.json()]).toEqual([404, { error: "Not found." }]);
    state.on = true;
    untouched();
  });

  it("signed out: 401; an account the feature is not switched on for: 404 whatever the role; a Member: 403 saying what they tried; nothing is changed", async () => {
    state.user = null;
    expect((await patch({ excluded: true })).status).toBe(401);
    state.user = { id: "viewer-1" };
    state.on = false;
    for (const role of ["owner", "admin", "member"] as const) { state.role = role; const res = await patch({ excluded: true }); expect([role, res.status, await res.json()]).toEqual([role, 404, { error: "Not found." }]); }
    state.on = true;
    state.role = "member";
    const res = await patch({ kind: "TEST talking" });
    expect([res.status, await res.json()]).toEqual([403, { error: "Only the workspace owner or an admin can change this brand's editing style." }]);
    expect(perUserLimit).not.toHaveBeenCalled();
    untouched();
  });

  it("the owner and an Admin may, within an hourly limit counted per person, before anything is changed", async () => {
    for (const role of ["owner", "admin"] as const) { state.role = role; expect((await patch({ favorite: true })).status).toBe(200); }
    expect(perUserLimit).toHaveBeenCalledWith("viewer-1", "editing_dna_marks", 240, "changing your editing style", "owner-1");
    setVideoFavorite.mockClear();
    perUserLimit.mockResolvedValue(new Response(JSON.stringify({ error: "limit" }), { status: 429 }));
    expect((await patch({ favorite: true })).status).toBe(429);
    untouched();
  });
});

describe("what a request may say", () => {
  it("one change, made for the brand the server resolved, as the person asking", async () => {
    const out = await patch({ excluded: true });
    expect(setVideoExcluded.mock.calls).toEqual([[STORE, ID, true]]);
    expect((await out.json()).video).toMatchObject({ id: ID, excluded: true });
    await patch({ excluded: false });
    expect(setVideoExcluded.mock.calls[1]).toEqual([STORE, ID, false]);
    const kind = await patch({ kind: "  TEST talking " });
    // The name goes to the store as it was sent; the store keeps it in its own form.
    expect(setVideoKind.mock.calls).toEqual([[STORE, ID, "  TEST talking "]]);
    expect((await kind.json()).video.kind).toEqual({ name: "TEST talking", by: "you" });
    await patch({ kind: null });
    expect(setVideoKind.mock.calls[1]).toEqual([STORE, ID, null]);
    const fav = await patch({ favorite: true });
    expect(setVideoFavorite.mock.calls).toEqual([[STORE, ID, true]]);
    expect((await fav.json()).video.reasons).toEqual(["recent", "customer_favorite"]);
  });

  it("what comes back is the video as a person is shown it: nothing of cost, owners, fingerprints, versions or the post's numbers", async () => {
    const body = JSON.stringify(await (await patch({ favorite: true })).json());
    expect(body).not.toMatch(/"cost"|"seconds"|userId|owner-1|workspaceId|fingerprint|ffff|"version"|sourceRef|"metrics"|900/);
  });

  it("anything else is refused and nothing is changed: two changes at once, a field nobody defined, a brand or owner named, wrong types, no body", async () => {
    const bad: unknown[] = [
      { excluded: true, favorite: true }, { excluded: true, kind: "TEST" }, {}, { excluded: "yes" }, { favorite: 1 }, { kind: "x".repeat(401) }, { kind: 5 }, { kind: ["TEST"] },
      { excluded: true, workspaceId: "ws-2" }, { excluded: true, ownerId: "owner-2" }, { format: "TEST", formatBasis: "customer" }, { sampleReasons: ["customer_favorite"] }, [], "not json", null,
    ];
    for (const body of bad) {
      const res = await patch(body);
      expect([JSON.stringify(body), res.status]).toEqual([JSON.stringify(body), 400]);
      expect((await res.json()).error).toMatch(/^Send one change: /);
    }
    untouched();
  });

  it("a kind's name is the store's to judge: it is handed on as sent, and the store's own sentence about it comes back as a 400", async () => {
    const { KIND_NAME } = await vi.importActual<typeof import("@/lib/editingDna/store")>("@/lib/editingDna/store");
    for (const kind of ["", "   ", "  TEST   offer  ", "x".repeat(81)]) {
      setVideoKind.mockClear();
      setVideoKind.mockResolvedValueOnce({ ok: false, code: "invalid", error: KIND_NAME });
      const res = await patch({ kind });
      expect([kind, res.status, await res.json()]).toEqual([kind, 400, { error: "A kind of video needs a name you can see, of 1 to 80 characters." }]);
      expect(setVideoKind.mock.calls).toEqual([[STORE, ID, kind]]);
    }
  });

  it("the order of the checks: the gate before the id, and the limit before the id and the body", async () => {
    const BAD_ID = "not-an-id";
    // Signed out, or on an account that is not switched on: the answer is the gate's, whatever the id looks like.
    state.user = null;
    expect((await patch({ excluded: true }, BAD_ID)).status).toBe(401);
    state.user = { id: "viewer-1" }; state.on = false;
    expect([(await patch({ excluded: true }, BAD_ID)).status, (await patch("not json", BAD_ID)).status]).toEqual([404, 404]);
    state.on = true; state.role = "member";
    expect((await patch({ excluded: true }, BAD_ID)).status).toBe(403);
    expect(perUserLimit).not.toHaveBeenCalled();
    // Past the gate, a request over the limit is told so before its id or its body is looked at.
    state.role = "owner";
    for (const [body, id] of [[{ excluded: true }, BAD_ID], ["not json", ID], [{ nothing: 1 }, ID]] as const) {
      perUserLimit.mockResolvedValueOnce(Response.json({ error: "TEST limited", code: "rate_limited" }, { status: 429 }));
      expect([id, (await patch(body, id)).status]).toEqual([id, 429]);
    }
    // And a bad id is answered before the body is read.
    const res = await patch("not json", BAD_ID);
    expect([res.status, await res.json()]).toEqual([404, { error: "That video is not in this brand's editing profile." }]);
    untouched();
  });

  it("an id that is not a video's id is not found, without the store being asked", async () => {
    for (const id of ["1", "not-an-id", "11111111-2222-4333-8444-55555555555", "'; drop table editing_dna_videos; --"]) {
      const res = await patch({ excluded: true }, id);
      expect([id, res.status, await res.json()]).toEqual([id, 404, { error: "That video is not in this brand's editing profile." }]);
    }
    untouched();
  });
});

describe("what the store answers", () => {
  it("a video of another brand is not found; a row changed at the same moment says so; anything else is said plainly without the reason from inside", async () => {
    setVideoExcluded.mockResolvedValueOnce({ ok: false, code: "not_found", error: "That video is not in this brand's editing profile." });
    const missing = await patch({ excluded: true });
    expect([missing.status, await missing.json()]).toEqual([404, { error: "That video is not in this brand's editing profile." }]);
    setVideoFavorite.mockResolvedValueOnce({ ok: false, code: "db", error: ROW_BUSY });
    const busy = await patch({ favorite: true });
    expect([busy.status, await busy.json()]).toEqual([409, { error: "This video was being changed at the same moment. Try again." }]);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      setVideoKind.mockResolvedValueOnce({ ok: false, code: "db", error: "SOCIA couldn't save the editing profile: TEST permission denied for table editing_dna_videos" });
      const failed = await patch({ kind: "TEST talking" });
      expect([failed.status, await failed.json()]).toEqual([502, { error: "SOCIA couldn't save that just now. Try again in a minute." }]);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally { spy.mockRestore(); }
  });
});
