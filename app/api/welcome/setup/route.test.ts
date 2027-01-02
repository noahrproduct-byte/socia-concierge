// The welcome setup's route: signed in only, the contract's shape, and a failed read is a 503, never steps.
import { beforeEach, describe, expect, it, vi } from "vitest";

let user: { id: string } | null = { id: "u1" };
vi.mock("@/lib/crossSite", () => ({ refuseCrossSite: () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) }));
vi.mock("@/lib/context", () => ({ resolveContext: async () => ({ ownerId: "u1", viewerId: "u1", workspace: null, role: "owner" }) }));
const view = { name: "Salvo's Pizza", steps: [{ id: "presence", state: "done", detail: "Instagram connected", reason: null, progress: null }], ready: true };
let fail = false;
const calls: string[] = [];
vi.mock("@/lib/welcomeSetupLoad", () => ({
  setupFor: async () => { calls.push("get"); if (fail) throw new Error("down"); return view; },
  startSetup: async () => { calls.push("post"); if (fail) throw new Error("down"); return view; },
}));

const { GET, POST } = await import("./route");
const req = (method = "GET") => new Request("https://sociaos.com/api/welcome/setup", { method });

beforeEach(() => { user = { id: "u1" }; fail = false; calls.length = 0; vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("/api/welcome/setup", () => {
  it("answers { data } for GET (read only) and POST (starts first)", async () => {
    const g = await GET(req());
    expect(g.status).toBe(200);
    expect(await g.json()).toEqual({ data: view });
    const p = await POST(req("POST"));
    expect(await p.json()).toEqual({ data: view });
    expect(calls).toEqual(["get", "post"]);
  });
  it("refuses when not signed in, and reads nothing", async () => {
    user = null;
    expect((await GET(req())).status).toBe(401);
    expect((await POST(req("POST"))).status).toBe(401);
    expect(calls).toEqual([]);
  });
  it("is a 503 with a plain message when the setup can't be read", async () => {
    fail = true;
    const r = await GET(req());
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "SOCIA couldn't read your setup just now. Try again in a moment." });
    expect((await POST(req("POST"))).status).toBe(503);
  });
});
