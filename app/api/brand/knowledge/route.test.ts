// "What you offer" is saved to the workspace its page was showing, or not at all (lib/workspacePin.ts). On
// 2026-11-24 a read of a pizzeria's website was saved as the Socia workspace's list: the page had been opened for
// one workspace and the account was on the other when the save arrived.
import { beforeEach, describe, expect, it, vi } from "vitest";

const socia = { id: "w-socia", name: "Socia", isDefault: false };
const saved: { workspace: string; patch: unknown }[] = [];
let siteReads = 0;
let modelCalls = 0;

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/lib/context", () => ({
  resolveContext: async () => ({ ownerId: "u1", viewerId: "u1", workspace: socia, role: "owner", client: {}, isOwner: true }),
  brandWorkspace: () => socia,
  can: () => true,
  forbiddenCopy: () => "",
}));
vi.mock("@/lib/crossSite", () => ({ refuseCrossSite: () => null }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/workspaces", () => ({ updateWorkspace: async (_c: unknown, _u: string, workspace: string, patch: unknown) => { saved.push({ workspace, patch }); return true; } }));
vi.mock("@/lib/intel/understandLoad", () => ({ currentDetail: async () => ({}), freshDetail: async () => ({}) }));
vi.mock("@/lib/brandKnowledgeLoad", () => ({
  readSite: async () => { siteReads++; return { ok: true, pages: [{ url: "https://salvopizza.com/", text: "Pizza" }] }; },
  learnFromPages: async () => { modelCalls++; return { summary: "A pizzeria", offerings: [{ name: "Margherita", detail: null }], facts: [], source: { url: "https://salvopizza.com/", pages: [], at: "2026-11-24T22:18:25Z" }, updatedAt: "2026-11-24T22:18:25Z" }; },
}));

process.env.ANTHROPIC_API_KEY = "test";
const { GET, POST, PUT, DELETE } = await import("./route");
const call = (method: string, pin: string | null, body?: unknown) =>
  new Request("https://sociaos.com/api/brand/knowledge", { method, headers: pin ? { "x-socia-workspace": pin } : {}, body: body ? JSON.stringify(body) : undefined });

beforeEach(() => { saved.length = 0; siteReads = 0; modelCalls = 0; });

describe("what you offer", () => {
  it("is loaded with the workspace it belongs to", async () => {
    expect(((await (await GET()).json()) as { workspace: string }).workspace).toBe("w-socia");
  });

  it("refuses a website read from a page opened for another workspace, before the site is fetched or the AI is asked", async () => {
    const r = await POST(call("POST", "w-salvos", { website: "salvopizza.com" }));
    expect(r.status).toBe(409);
    expect(((await r.json()) as { code: string }).code).toBe("workspace_changed");
    expect([siteReads, modelCalls, saved.length]).toEqual([0, 0, 0]);
  });

  it("refuses an edit and a removal from a page opened for another workspace", async () => {
    expect((await PUT(call("PUT", "w-salvos", { knowledge: { summary: "A pizzeria", offerings: [], facts: [] } }))).status).toBe(409);
    expect((await DELETE(call("DELETE", "w-salvos"))).status).toBe(409);
    expect(saved).toEqual([]);
  });

  it("saves a read to the workspace the page was showing", async () => {
    const r = await POST(call("POST", "w-socia", { website: "salvopizza.com" }));
    expect(r.status).toBe(200);
    expect(saved.map((s) => s.workspace)).toEqual(["w-socia"]);
  });
});
