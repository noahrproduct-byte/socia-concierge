// Reference videos (app/api/editing-dna/references and [id]). Everything behind the routes is a stand-in, so what is
// tested is who may, what a request may say, and that the store is asked for the brand the server resolved. The
// writes themselves are tested on the database (supabase/tests/editingDnaReferences.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";

type Role = "owner" | "admin" | "member";
const state = { user: { id: "viewer-1" } as { id: string } | null, role: "owner" as Role, on: true };

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
vi.mock("@/lib/context", async (orig) => ({
  ...(await orig<typeof import("@/lib/context")>()),
  resolveContext: async () => ({ viewerId: "viewer-1", ownerId: "owner-1", workspace: { id: "ws-1", name: "Brand", isDefault: true }, role: state.role, client: {}, isOwner: state.role === "owner" }),
}));
vi.mock("@/lib/editingDna/runDeps", () => ({ runDeps: (svc: unknown) => ({ svc, enabled: async () => state.on }) }));
const addReferenceVideo = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: { id: "r1", created: true, lookOnRecord: false } }) as unknown);
const removeReferenceVideo = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: { id: ID } }) as unknown);
const heldSource = vi.fn(async (..._a: unknown[]) => null as unknown);
const heldChoices = vi.fn(async (..._a: unknown[]) => [] as unknown);
vi.mock("@/lib/editingDna/referenceVideosServer", () => ({
  addReferenceVideo: (...a: unknown[]) => addReferenceVideo(...a), removeReferenceVideo: (...a: unknown[]) => removeReferenceVideo(...a),
  heldSource: (...a: unknown[]) => heldSource(...a), heldChoices: (...a: unknown[]) => heldChoices(...a),
}));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));

const ID = "11111111-2222-4333-8444-555555555555";
const { GET, POST } = await import("./route");
const { DELETE } = await import("./[id]/route");
const post = (body: unknown) => POST(new Request("https://sociaos.com/api/editing-dna/references", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
const del = (id = ID) => DELETE(new Request(`https://sociaos.com/api/editing-dna/references/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });
const STORE = { client: { tag: "service" }, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" };
const untouched = () => { for (const m of [addReferenceVideo, removeReferenceVideo, heldSource, heldChoices]) expect(m).not.toHaveBeenCalled(); };

beforeEach(() => {
  Object.assign(state, { user: { id: "viewer-1" }, role: "owner", on: true });
  for (const m of [addReferenceVideo, removeReferenceVideo, heldSource, heldChoices]) m.mockClear();
});

describe("who may add, list or remove a reference", () => {
  it("signed out: 401; switched off: 404 whatever the role; a Member: 403; nothing is read or changed", async () => {
    state.user = null;
    expect((await post({ link: "https://youtu.be/TESTyt00001" })).status).toBe(401);
    state.user = { id: "viewer-1" };
    state.on = false;
    for (const role of ["owner", "admin", "member"] as const) { state.role = role; expect((await post({ link: "https://youtu.be/TESTyt00001" })).status).toBe(404); expect((await del()).status).toBe(404); }
    state.on = true;
    state.role = "member";
    for (const res of [await post({ link: "https://youtu.be/TESTyt00001" }), await del(), await GET()]) {
      expect([res.status, await res.json()]).toEqual([403, { error: "Only the workspace owner or an admin can change this brand's editing style." }]);
    }
    untouched();
  });

  it("the owner and an Admin add by link, for the brand the server resolved, with only the platform, id and link", async () => {
    for (const role of ["owner", "admin"] as const) {
      state.role = role;
      const res = await post({ link: "https://www.instagram.com/reel/TESTabc12/?igsh=x" });
      expect(res.status).toBe(201);
    }
    expect(addReferenceVideo).toHaveBeenCalledWith(STORE, { platform: "instagram", id: "TESTabc12", link: "https://www.instagram.com/reel/TESTabc12/" });
  });

  it("a link that is not a Reel or YouTube video, or a body with anything else in it, is refused with nothing saved", async () => {
    for (const body of [{ link: "https://evil.example/x" }, { link: "https://youtu.be/TESTyt00001", owner: "owner-2" }, { workspace: "ws-2" }, null]) {
      expect((await post(body)).status).toBe(400);
    }
    untouched();
  });

  it("a held video is looked up inside the resolved brand; one it does not hold is not found", async () => {
    expect((await post({ held: ID })).status).toBe(404);
    expect(heldSource).toHaveBeenCalledWith(STORE, ID);
    expect(addReferenceVideo).not.toHaveBeenCalled();
    heldSource.mockResolvedValueOnce({ platform: "youtube", id: "TESTyt00001", link: "https://www.youtube.com/watch?v=TESTyt00001" });
    expect((await post({ held: ID })).status).toBe(201);
    expect((await post({ held: "not-an-id" })).status).toBe(404);
  });

  it("remove deletes the brand's reference by id; another brand's id is not found", async () => {
    expect((await del()).status).toBe(200);
    expect(removeReferenceVideo).toHaveBeenCalledWith(STORE, ID);
    removeReferenceVideo.mockResolvedValueOnce({ ok: false, code: "not_found", error: "x" });
    expect((await del()).status).toBe(404);
    expect((await del("nope")).status).toBe(404);
  });
});
