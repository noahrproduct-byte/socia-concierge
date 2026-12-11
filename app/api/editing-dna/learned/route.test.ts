// The two learning routes (app/api/editing-dna/learned, learned/remember). Everything behind them is a stand-in, so
// what is tested is the order of the checks, what each kind of caller gets, what a request may say, and that nothing
// in it chooses the brand or the value saved. The work itself is tested on the database
// (supabase/tests/editingLearning.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";

type Role = "owner" | "admin" | "member";
const state = { user: { id: "viewer-1" } as { id: string } | null, role: "owner" as Role, svc: { tag: "service" } as object | null, on: true };

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => state.svc }));
vi.mock("@/lib/context", async (orig) => ({
  ...(await orig<typeof import("@/lib/context")>()),
  resolveContext: async () => ({ viewerId: "viewer-1", ownerId: "owner-1", workspace: { id: "ws-1", name: "Brand", isDefault: true }, role: state.role, client: {}, isOwner: state.role === "owner" }),
}));
const enabled = vi.fn(async () => state.on);
vi.mock("@/lib/editingDna/runDeps", () => ({ runDeps: (svc: unknown) => ({ svc, enabled }) }));
const PREF = { id: "11111111-2222-4333-8444-555555555555", category: "captions", name: "TEST", value: { captions: { placement: { slot: "top" } } }, kind: "explicit", source: "Added in My Editing Style" };
const loadLearned = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: null }) as unknown);
const confirmProposal = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: PREF }) as unknown);
const dismissProposal = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: { key: "k" } }) as unknown);
vi.mock("@/lib/editingLearning/load", () => ({ loadLearned: (...a: unknown[]) => loadLearned(...a), confirmProposal: (...a: unknown[]) => confirmProposal(...a), dismissProposal: (...a: unknown[]) => dismissProposal(...a) }));
const rememberEdit = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: { preference: PREF, level: { level: "applied", label: "L", says: "S" }, said: "Saved." } }) as unknown);
vi.mock("@/lib/editingLearning/remember", () => ({ rememberEdit: (...a: unknown[]) => rememberEdit(...a) }));
vi.mock("@/lib/editingDna/preferenceViewLoad", () => ({ preferenceViewFor: async (_c: unknown, p: unknown) => ({ view: p }) }));
const perUserLimit = vi.fn(async (..._a: unknown[]): Promise<Response | null> => null);
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: (...a: unknown[]) => perUserLimit(...a) }));

const learned = await import("./route");
const remember = await import("./remember/route");
const req = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request("https://sociaos.com/api/editing-dna/learned", { method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
const STORE = { client: { tag: "service" }, ownerId: "owner-1", workspace: { id: "ws-1" }, viewerId: "viewer-1" };
const CUT = "aaaaaaaa-7777-4000-8000-000000000001";
const writers = [confirmProposal, dismissProposal, rememberEdit];
const untouched = () => { for (const m of writers) expect(m).not.toHaveBeenCalled(); };
const ways: [string, (h?: Record<string, string>) => Promise<Response>][] = [
  ["confirm a proposal", (h) => learned.POST(req({ confirm: 'caption_position:"top"' }, h))],
  ["dismiss a proposal", (h) => learned.POST(req({ dismiss: 'caption_position:"top"' }, h))],
  ["confirm a proposal from chosen Reels", (h) => learned.POST(req({ confirm: 'reference:captions.placement:{"slot":"top"}' }, h))],
  ["dismiss a proposal from chosen Reels", (h) => learned.POST(req({ dismiss: 'reference:captions.placement:{"slot":"top"}' }, h))],
  ["remember an edit", (h) => remember.POST(req({ kind: "caption_position", buildId: CUT, scope: "brand", value: "top" }, h))],
];

beforeEach(() => {
  Object.assign(state, { user: { id: "viewer-1" }, role: "owner", svc: { tag: "service" }, on: true });
  for (const m of [enabled, perUserLimit, loadLearned, ...writers]) m.mockClear();
  perUserLimit.mockResolvedValue(null);
});

describe("who may answer, the same on both routes", () => {
  it.each(ways)("%s: signed out 401; switched off 404; another site 403; a Member 403; nothing is changed", async (_n, call) => {
    state.user = null;
    expect((await call()).status).toBe(401);
    state.user = { id: "viewer-1" };
    state.on = false;
    for (const role of ["owner", "admin", "member"] as Role[]) { state.role = role; expect((await call()).status).toBe(404); }
    state.on = true;
    state.role = "owner";
    expect((await call({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    state.role = "member";
    const m = await call();
    expect(m.status).toBe(403);
    expect((await m.json()).error).toBe("Only the workspace owner or an admin can change this brand's editing style.");
    untouched();
    state.role = "admin";
    expect((await call()).status).toBe(200);
  });

  it("seeing the section: a Member is refused; the owner gets null where there is nothing, for the brand the server resolved", async () => {
    state.role = "member";
    expect((await learned.GET()).status).toBe(403);
    expect(loadLearned).not.toHaveBeenCalled();
    state.role = "owner";
    const r = await learned.GET();
    expect(await r.json()).toEqual({ learned: null });
    expect(loadLearned).toHaveBeenCalledWith(STORE);
  });
});

describe("what a request may say", () => {
  it("one answer, by key only: a value, a brand or anything else in the request is refused before anything is read", async () => {
    for (const body of [{}, { confirm: "k", value: { captions: {} } }, { confirm: 'caption_position:"top"', dismiss: "x" }, { confirm: "" }, { confirm: 'x', workspace: "ws-2" }, "not json"]) {
      expect((await learned.POST(req(body))).status, JSON.stringify(body)).toBe(400);
    }
    untouched();
    await learned.POST(req({ confirm: 'caption_position:"top"' }));
    expect(confirmProposal).toHaveBeenCalledWith(STORE, 'caption_position:"top"');
    await learned.POST(req({ dismiss: 'font:"anton"' }));
    expect(dismissProposal).toHaveBeenCalledWith(STORE, 'font:"anton"');
  });

  it("remember: one of the editor's things, a cut id, a scope and the value shown (only compared, never saved from); anything else refused", async () => {
    for (const body of [
      { kind: "caption_position", buildId: CUT }, { kind: "caption_position", buildId: "not-a-uuid", scope: "brand" }, { kind: "colour", buildId: CUT, scope: "brand" },
      { kind: "caption_position", buildId: CUT, scope: "everywhere", value: "top" }, { kind: "caption_position", buildId: CUT, scope: "brand", value: "top", ownerId: "owner-2" },
      // The value shown is required: a choice without it, or with none, is refused before anything is read.
      { kind: "caption_position", buildId: CUT, scope: "brand" }, { kind: "caption_position", buildId: CUT, scope: "brand", value: null }, { kind: "caption_position", buildId: CUT, scope: "brand", value: ["top"] },
    ]) expect((await remember.POST(req(body))).status, JSON.stringify(body)).toBe(400);
    untouched();
    const r = await remember.POST(req({ kind: "caption_position", buildId: CUT, scope: "project", value: "top" }));
    expect(rememberEdit).toHaveBeenCalledWith(STORE, { kind: "caption_position", buildId: CUT, scope: "project", value: "top" });
    expect(await r.json()).toEqual({ preference: { view: PREF }, level: { level: "applied", label: "L", says: "S" }, said: "Saved." });
  });

  it("remember: the request the editor's Remember this sends (lib/editingLearning/rememberRequest.ts) is taken as it is, for both scopes", async () => {
    const { rememberBody } = await import("@/lib/editingLearning/rememberRequest");
    for (const scope of ["brand", "project"] as const) {
      rememberEdit.mockClear();
      const r = await remember.POST(req(rememberBody("caption_position", CUT, scope, "middle")));
      expect(r.status, scope).toBe(200);
      expect(rememberEdit).toHaveBeenCalledWith(STORE, { kind: "caption_position", buildId: CUT, scope, value: "middle" });
    }
  });

  it("a refusal is the store's own sentence; a failure of the database is one plain sentence", async () => {
    rememberEdit.mockResolvedValueOnce({ ok: false, code: "invalid", error: "SOCIA's editing style has no place for whether captions are shown, so it can't be remembered." });
    const bad = await remember.POST(req({ kind: "captions_shown", buildId: CUT, scope: "brand", value: true }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("SOCIA's editing style has no place for whether captions are shown, so it can't be remembered.");
    confirmProposal.mockResolvedValueOnce({ ok: false, code: "db", error: "relation does not exist" });
    const down = await learned.POST(req({ confirm: "font:\"anton\"" }));
    expect(down.status).toBe(502);
    expect(JSON.stringify(await down.json())).not.toContain("relation");
  });
});
