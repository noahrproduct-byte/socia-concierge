// "Automatic niche research": an unread setting is never reported as "on", and only an owner or admin changes it.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/crossSite", () => ({ refuseCrossSite: () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
let role = "owner";
vi.mock("@/lib/context", () => ({
  resolveContext: async () => ({ ownerId: "u1", viewerId: "u1", workspace: null, role }),
  can: (ctx: { role: string }) => ctx.role !== "member",
  forbiddenCopy: () => "Only the owner or an admin can do that.",
}));
let read: () => Promise<boolean> = async () => true;
const saved: boolean[] = [];
vi.mock("@/lib/backgroundAi/load", () => ({
  automaticAiOn: () => read(),
  setAutomaticAi: async (_ctx: unknown, on: boolean) => { saved.push(on); return true; },
}));

const { GET, POST } = await import("./route");
const req = (body?: unknown) => new Request("https://sociaos.com/api/brand/automatic-ai", body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });

beforeEach(() => { role = "owner"; read = async () => true; saved.length = 0; });

describe("the Automatic niche research setting", () => {
  it("answers what is saved", async () => {
    read = async () => false;
    const r = await GET(req());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ on: false, workspace: "none" });
  });

  it("answers an error, not 'on', when the setting can't be read", async () => {
    read = async () => { throw new Error("down"); };
    const r = await GET(req());
    expect(r.status).toBe(503);
    expect(await r.json()).not.toHaveProperty("on");
  });

  it("is changed only by the owner or an admin, and only to on or off", async () => {
    expect((await POST(req({ on: "yes" }))).status).toBe(400);
    role = "member";
    expect((await POST(req({ on: false }))).status).toBe(403);
    role = "admin";
    expect(await (await POST(req({ on: false }))).json()).toEqual({ on: false });
    expect(saved).toEqual([false]);
  });
});
